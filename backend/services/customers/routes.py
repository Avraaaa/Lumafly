from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, require_role
from backend.models.shop import User
from backend.services.customers.schemas import (
    CUSTOMER_SEGMENTS,
    CustomerListResponse,
    CustomerOrderHistoryResponse,
    CustomerResponse,
    SegmentSummaryResponse,
)
from backend.services.customers.service import (
    customer_to_response,
    get_customer_or_404,
    get_customer_order_history,
    get_segment_summaries,
    list_customer_responses,
)

router = APIRouter(tags=["customers"])


def require_shop_context(current_user: User) -> UUID:
    if current_user.shop_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User account is not linked to a shop",
        )
    return current_user.shop_id


@router.get("/", response_model=CustomerListResponse)
async def list_customers(
    search: str | None = Query(None, max_length=200),
    segment: str | None = Query(None),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List customers with pagination and filtering."""
    if segment is not None:
        segment = segment.strip().lower()
        if segment not in CUSTOMER_SEGMENTS:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid customer segment")

    shop_id = require_shop_context(current_user)
    items, total = await list_customer_responses(
        db,
        shop_id=shop_id,
        search=search,
        segment=segment,
        limit=limit,
        offset=offset,
    )
    return CustomerListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/segments", response_model=SegmentSummaryResponse)
async def get_customer_segments(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Return customer segment summaries for the current shop."""
    items = await get_segment_summaries(db, shop_id=require_shop_context(current_user))
    return SegmentSummaryResponse(items=items)


@router.get("/{customer_id}", response_model=CustomerResponse)
async def get_customer(
    customer_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Get a single customer's profile and summary stats."""
    customer = await get_customer_or_404(
        db,
        customer_id=customer_id,
        shop_id=require_shop_context(current_user),
    )
    return customer_to_response(customer)


@router.get("/{customer_id}/orders", response_model=CustomerOrderHistoryResponse)
async def get_customer_orders(
    customer_id: UUID,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Admin order history for a specific customer."""
    customer, orders, total = await get_customer_order_history(
        db,
        customer_id=customer_id,
        shop_id=require_shop_context(current_user),
        limit=limit,
        offset=offset,
    )
    return CustomerOrderHistoryResponse(
        customer=customer,
        orders=orders,
        total=total,
        limit=limit,
        offset=offset,
    )
