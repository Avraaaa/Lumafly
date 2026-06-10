import secrets
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.models.analytics import AnalyticsEvent
from backend.models.customer import Customer
from backend.models.marketing import MarketingCampaign
from backend.models.order import Order, OrderItem
from backend.models.product import Product
from backend.models.shop import Shop
from backend.services.orders.schemas import (
    CheckoutCustomer,
    CheckoutRequest,
    OrderCustomerSummary,
    OrderItemResponse,
    OrderResponse,
)

ZERO_MONEY = Decimal("0.00")
HIGH_VALUE_THRESHOLD = Decimal("10000.00")
DEFAULT_CHECKOUT_PAYMENT_STATUS = "paid"


def normalize_email(email: str | None) -> str | None:
    return email.strip().lower() if email else None


def money(value: Decimal | int | str) -> Decimal:
    return Decimal(value).quantize(Decimal("0.01"))


async def ensure_shop_exists(db: AsyncSession, shop_id: UUID) -> Shop:
    shop = await db.scalar(select(Shop).where(Shop.id == shop_id))
    if shop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shop not found")
    return shop


def compute_segment(total_orders: int, lifetime_value: Decimal) -> str:
    if lifetime_value >= HIGH_VALUE_THRESHOLD:
        return "high_value"
    if total_orders >= 2:
        return "repeat"
    return "new"


async def generate_order_number(db: AsyncSession, shop_id: UUID) -> str:
    for _ in range(10):
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        suffix = secrets.token_hex(3).upper()
        order_number = f"CC-{timestamp}-{suffix}"
        exists = await db.scalar(
            select(Order.id).where(Order.shop_id == shop_id, Order.order_number == order_number)
        )
        if exists is None:
            return order_number
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Could not generate order number",
    )


async def get_or_update_customer(
    db: AsyncSession,
    *,
    shop_id: UUID,
    customer_data: CheckoutCustomer | None,
    shipping_address: dict | None,
    order_total: Decimal,
) -> Customer | None:
    if customer_data is None:
        return None

    email = normalize_email(str(customer_data.email) if customer_data.email else None)
    if email is None:
        return None

    customer = await db.scalar(
        select(Customer).where(Customer.shop_id == shop_id, Customer.email == email)
    )
    now = datetime.now(timezone.utc)

    if customer is None:
        customer = Customer(
            shop_id=shop_id,
            email=email,
            name=customer_data.name,
            phone=customer_data.phone,
            address_json=shipping_address,
            total_orders=0,
            lifetime_value=ZERO_MONEY,
        )
        db.add(customer)

    if customer_data.name:
        customer.name = customer_data.name
    if customer_data.phone:
        customer.phone = customer_data.phone
    if shipping_address is not None:
        customer.address_json = shipping_address

    previous_orders = customer.total_orders or 0
    previous_value = money(customer.lifetime_value or ZERO_MONEY)
    customer.total_orders = previous_orders + 1
    customer.lifetime_value = money(previous_value + order_total)
    customer.first_purchase_at = customer.first_purchase_at or now
    customer.last_purchase_at = now
    customer.segment = compute_segment(customer.total_orders, customer.lifetime_value)
    return customer


async def load_checkout_products(
    db: AsyncSession,
    *,
    shop_id: UUID,
    checkout: CheckoutRequest,
) -> dict[UUID, Product]:
    quantities: dict[UUID, int] = {}
    for item in checkout.items:
        if item.product_id in quantities:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Duplicate products are not allowed in checkout items",
            )
        quantities[item.product_id] = item.quantity

    result = await db.execute(
        select(Product)
        .where(Product.shop_id == shop_id, Product.id.in_(quantities.keys()))
        .with_for_update()
    )
    products = {product.id: product for product in result.scalars().all()}

    missing = set(quantities) - set(products)
    if missing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more products are not available for this shop",
        )

    for product_id, quantity in quantities.items():
        product = products[product_id]
        if not product.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{product.name} is not active",
            )
        if product.stock_qty < quantity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient stock for {product.name}",
            )

    return products


async def create_checkout_order(db: AsyncSession, checkout: CheckoutRequest) -> OrderResponse:
    shop = await ensure_shop_exists(db, checkout.shop_id)
    products = await load_checkout_products(db, shop_id=shop.id, checkout=checkout)

    subtotal = ZERO_MONEY
    for item in checkout.items:
        product = products[item.product_id]
        subtotal += money(product.price) * item.quantity
    subtotal = money(subtotal)
    discount_amount = ZERO_MONEY
    tax_amount = ZERO_MONEY
    total = money(subtotal + tax_amount - discount_amount)

    customer = await get_or_update_customer(
        db,
        shop_id=shop.id,
        customer_data=checkout.customer,
        shipping_address=checkout.shipping_address,
        order_total=total,
    )
    if customer is not None:
        await db.flush()

    order = Order(
        shop_id=shop.id,
        customer_id=customer.id if customer else None,
        order_number=await generate_order_number(db, shop.id),
        status="pending",
        subtotal=subtotal,
        discount_amount=discount_amount,
        tax_amount=tax_amount,
        total=total,
        currency=shop.currency,
        payment_method=checkout.payment_method,
        payment_status=DEFAULT_CHECKOUT_PAYMENT_STATUS,
        shipping_address=checkout.shipping_address,
        notes=checkout.notes,
    )
    db.add(order)
    await db.flush()

    for item in checkout.items:
        product = products[item.product_id]
        unit_price = money(product.price)
        line_total = money(unit_price * item.quantity)
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=product.id,
                product_name=product.name,
                quantity=item.quantity,
                unit_price=unit_price,
                cost_price=money(product.cost_price) if product.cost_price is not None else None,
                discount_amount=ZERO_MONEY,
                total=line_total,
            )
        )
        product.stock_qty -= item.quantity
        product.sales_count += item.quantity
        product.recent_sales_7d += item.quantity
        product.recent_sales_30d += item.quantity

    await db.flush()
    await track_campaign_conversion(db, checkout=checkout, order=order, total=total)
    return await get_order_response(db, order.id, shop.id)


async def track_campaign_conversion(
    db: AsyncSession,
    *,
    checkout: CheckoutRequest,
    order: Order,
    total: Decimal,
) -> None:
    campaign_id = checkout.campaign_id
    if campaign_id is None and checkout.session_id:
        campaign_id = await get_session_campaign_id(db, checkout.shop_id, checkout.session_id)
    if campaign_id is None:
        return

    campaign_id = await db.scalar(
        select(MarketingCampaign.id).where(
            MarketingCampaign.id == campaign_id,
            MarketingCampaign.shop_id == checkout.shop_id,
        )
    )
    if campaign_id is None:
        return

    db.add(
        AnalyticsEvent(
            shop_id=checkout.shop_id,
            event_type="conversion",
            session_id=checkout.session_id,
            metadata_json={
                "campaign_id": str(campaign_id),
                "order_id": str(order.id),
                "order_number": order.order_number,
                "revenue": str(total),
            },
        )
    )


async def get_session_campaign_id(db: AsyncSession, shop_id: UUID, session_id: str) -> UUID | None:
    result = await db.execute(
        select(AnalyticsEvent.metadata_json)
        .where(
            AnalyticsEvent.shop_id == shop_id,
            AnalyticsEvent.session_id == session_id,
            AnalyticsEvent.metadata_json["campaign_id"].as_string().isnot(None),
        )
        .order_by(AnalyticsEvent.created_at.desc())
        .limit(1)
    )
    metadata = result.scalar_one_or_none()
    if not isinstance(metadata, dict) or not metadata.get("campaign_id"):
        return None
    try:
        return UUID(str(metadata["campaign_id"]))
    except ValueError:
        return None


def customer_summary(customer: Customer | None) -> OrderCustomerSummary | None:
    if customer is None:
        return None
    return OrderCustomerSummary(
        id=customer.id,
        email=customer.email,
        name=customer.name,
        phone=customer.phone,
        segment=customer.segment,
        lifetime_value=money(customer.lifetime_value or ZERO_MONEY),
        total_orders=customer.total_orders or 0,
    )


async def get_order_customer(db: AsyncSession, order: Order) -> Customer | None:
    if order.customer_id is None:
        return None
    return await db.scalar(
        select(Customer).where(Customer.id == order.customer_id, Customer.shop_id == order.shop_id)
    )


async def order_to_response(db: AsyncSession, order: Order) -> OrderResponse:
    customer = await get_order_customer(db, order)
    return OrderResponse(
        id=order.id,
        shop_id=order.shop_id,
        customer_id=order.customer_id,
        customer=customer_summary(customer),
        order_number=order.order_number,
        status=order.status,
        subtotal=money(order.subtotal),
        discount_amount=money(order.discount_amount or ZERO_MONEY),
        tax_amount=money(order.tax_amount or ZERO_MONEY),
        shipping_amount=ZERO_MONEY,
        total=money(order.total),
        currency=order.currency,
        payment_method=order.payment_method,
        payment_status=order.payment_status,
        shipping_address=order.shipping_address,
        notes=order.notes,
        items=[OrderItemResponse.model_validate(item) for item in order.items],
        created_at=order.created_at,
        updated_at=order.updated_at,
    )


async def get_order_response(db: AsyncSession, order_id: UUID, shop_id: UUID) -> OrderResponse:
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id, Order.shop_id == shop_id)
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return await order_to_response(db, order)


async def list_order_responses(
    db: AsyncSession,
    *,
    shop_id: UUID,
    status_filter: str | None,
    search: str | None,
    limit: int,
    offset: int,
    customer_id: UUID | None = None,
) -> tuple[list[OrderResponse], int]:
    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .outerjoin(Customer, Customer.id == Order.customer_id)
        .where(Order.shop_id == shop_id)
    )

    if customer_id is not None:
        stmt = stmt.where(Order.customer_id == customer_id)

    if status_filter:
        stmt = stmt.where(Order.status == status_filter)

    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Order.order_number.ilike(pattern),
                Customer.email.ilike(pattern),
                Customer.name.ilike(pattern),
                Customer.phone.ilike(pattern),
            )
        )

    total = await db.scalar(select(func.count()).select_from(stmt.subquery()))
    result = await db.execute(
        stmt.order_by(Order.created_at.desc()).offset(offset).limit(limit)
    )
    orders = result.scalars().unique().all()
    return [await order_to_response(db, order) for order in orders], total or 0
