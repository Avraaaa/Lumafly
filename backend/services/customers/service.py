from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.models.customer import Customer
from backend.models.order import Order
from backend.services.customers.schemas import CustomerResponse, SegmentSummary
from backend.services.orders.service import ZERO_MONEY, money, order_to_response
from backend.services.orders.schemas import OrderResponse


def customer_to_response(customer: Customer) -> CustomerResponse:
    return CustomerResponse(
        id=customer.id,
        shop_id=customer.shop_id,
        auth_user_id=customer.auth_user_id,
        email=customer.email,
        name=customer.name,
        phone=customer.phone,
        address_json=customer.address_json,
        segment=customer.segment,
        lifetime_value=money(customer.lifetime_value or ZERO_MONEY),
        total_orders=customer.total_orders or 0,
        first_purchase_at=customer.first_purchase_at,
        last_purchase_at=customer.last_purchase_at,
        created_at=customer.created_at,
    )


async def get_customer_or_404(db: AsyncSession, *, customer_id: UUID, shop_id: UUID) -> Customer:
    customer = await db.scalar(
        select(Customer).where(Customer.id == customer_id, Customer.shop_id == shop_id)
    )
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found")
    return customer


async def list_customer_responses(
    db: AsyncSession,
    *,
    shop_id: UUID,
    search: str | None,
    segment: str | None,
    limit: int,
    offset: int,
) -> tuple[list[CustomerResponse], int]:
    stmt = select(Customer).where(Customer.shop_id == shop_id)

    if segment:
        stmt = stmt.where(Customer.segment == segment)

    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Customer.email.ilike(pattern),
                Customer.name.ilike(pattern),
                Customer.phone.ilike(pattern),
            )
        )

    total = await db.scalar(select(func.count()).select_from(stmt.subquery()))
    result = await db.execute(
        stmt.order_by(Customer.last_purchase_at.desc().nullslast(), Customer.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    customers = result.scalars().all()
    return [customer_to_response(customer) for customer in customers], total or 0


async def get_segment_summaries(db: AsyncSession, *, shop_id: UUID) -> list[SegmentSummary]:
    result = await db.execute(
        select(
            Customer.segment,
            func.count(Customer.id),
            func.coalesce(func.sum(Customer.lifetime_value), 0),
            func.coalesce(func.sum(Customer.total_orders), 0),
        )
        .where(Customer.shop_id == shop_id)
        .group_by(Customer.segment)
        .order_by(Customer.segment.asc())
    )
    return [
        SegmentSummary(
            segment=segment,
            customer_count=customer_count,
            lifetime_value=money(lifetime_value or ZERO_MONEY),
            total_orders=int(total_orders or 0),
        )
        for segment, customer_count, lifetime_value, total_orders in result.all()
    ]


async def get_customer_order_history(
    db: AsyncSession,
    *,
    customer_id: UUID,
    shop_id: UUID,
    limit: int,
    offset: int,
) -> tuple[CustomerResponse, list[OrderResponse], int]:
    customer = await get_customer_or_404(db, customer_id=customer_id, shop_id=shop_id)
    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.shop_id == shop_id, Order.customer_id == customer_id)
    )
    total = await db.scalar(select(func.count()).select_from(stmt.subquery()))
    result = await db.execute(
        stmt.order_by(Order.created_at.desc()).offset(offset).limit(limit)
    )
    orders = result.scalars().all()
    return (
        customer_to_response(customer),
        [await order_to_response(db, order) for order in orders],
        total or 0,
    )
