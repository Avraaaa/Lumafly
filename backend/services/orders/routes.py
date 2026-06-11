from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_current_customer, get_db, require_role
from backend.services.notifications.service import NotificationService
from backend.models.customer import Customer
from backend.models.order import Order
from backend.models.shop import User
from backend.services.orders.schemas import (
    ORDER_STATUSES,
    CheckoutRequest,
    OrderListResponse,
    OrderResponse,
    OrderStatusUpdate,
    PaymentStatusUpdate,
)
from backend.services.orders.service import (
    create_checkout_order,
    get_order_response,
    list_order_responses,
)

router = APIRouter(tags=["orders"])
notification_service = NotificationService()


def require_shop_context(current_user: User) -> UUID:
    if current_user.shop_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User account is not linked to a shop",
        )
    return current_user.shop_id


@router.post("/checkout", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
async def checkout(
    data: CheckoutRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create a public guest checkout order using server-side prices and stock."""
    return await create_checkout_order(db, data)


@router.get("/", response_model=OrderListResponse)
async def list_orders(
    status_filter: str | None = Query(None, alias="status"),
    search: str | None = Query(None, max_length=200),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List orders with pagination and status/search filtering."""
    if status_filter is not None:
        status_filter = status_filter.strip().lower()
        if status_filter not in ORDER_STATUSES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid order status")

    shop_id = require_shop_context(current_user)
    items, total = await list_order_responses(
        db,
        shop_id=shop_id,
        status_filter=status_filter,
        search=search,
        limit=limit,
        offset=offset,
    )
    return OrderListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/my-orders", response_model=OrderListResponse)
async def my_orders(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    customer: Customer = Depends(get_current_customer),
):
    """List orders for the currently authenticated customer."""
    items, total = await list_order_responses(
        db,
        shop_id=customer.shop_id,
        status_filter=None,
        search=None,
        limit=limit,
        offset=offset,
        customer_id=customer.id,
    )
    return OrderListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/{order_id}", response_model=OrderResponse)
async def get_order(
    order_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Get full order details including line items."""
    return await get_order_response(db, order_id, require_shop_context(current_user))


@router.put("/{order_id}/status", response_model=OrderResponse)
async def update_order_status(
    order_id: UUID,
    data: OrderStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Update order fulfillment status."""
    shop_id = require_shop_context(current_user)
    result = await db.execute(
        select(Order)
        .where(Order.id == order_id, Order.shop_id == shop_id)
        .with_for_update()
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    order.status = data.status
    await db.flush()
    return await get_order_response(db, order_id, shop_id)


@router.put("/{order_id}/payment-status", response_model=OrderResponse)
async def update_payment_status(
    order_id: UUID,
    data: PaymentStatusUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Manually update order payment status (e.g. mark as paid)."""
    shop_id = require_shop_context(current_user)
    result = await db.execute(
        select(Order)
        .where(Order.id == order_id, Order.shop_id == shop_id)
        .with_for_update()
    )
    order = result.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    prev_payment_status = order.payment_status
    order.payment_status = data.payment_status
    await db.flush()
    if prev_payment_status != "paid" and data.payment_status == "paid":
        await notification_service.create_event(
            db,
            shop_id=shop_id,
            event_type="order_paid",
            payload={"order_id": str(order.id), "total": float(order.total or 0)},
            source="orders.update_payment_status",
        )
    return await get_order_response(db, order_id, shop_id)
