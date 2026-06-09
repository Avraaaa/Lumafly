from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, require_role
from backend.models.finance import CALENDAR_EVENT_TYPES
from backend.models.shop import User
from backend.services.finance.service import (
    EXPENSE_CATEGORIES,
    create_calendar_event,
    create_expense,
    delete_calendar_event,
    delete_expense,
    export_monthly_report_csv,
    get_campaign_profitability,
    get_cashflow_timeline,
    get_financial_summary,
    get_monthly_report,
    get_product_profitability,
    get_tax_estimate,
    list_calendar_events,
    list_expenses,
    record_to_response,
    update_calendar_event,
    update_expense,
)

router = APIRouter(tags=["finance"])


# ── Schemas ──────────────────────────────────────────────────────────────────

class ExpenseCreate(BaseModel):
    description: Optional[str] = None
    amount: float = Field(..., ge=0)
    category: Optional[str] = None
    recorded_date: date


class ExpenseUpdate(BaseModel):
    description: Optional[str] = None
    amount: Optional[float] = Field(None, ge=0)
    category: Optional[str] = None
    recorded_date: Optional[date] = None


# ── Helpers ───────────────────────────────────────────────────────────────────

def _require_shop(user: User) -> UUID:
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    return user.shop_id


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/summary")
async def financial_summary(
    period_days: int = Query(30, ge=1, le=365),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Revenue, cost, and profit summary for the shop."""
    shop_id = _require_shop(user)
    return await get_financial_summary(db, shop_id, period_days=period_days)


@router.get("/products")
async def product_profitability(
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Per-product profitability breakdown (all time, paid orders)."""
    shop_id = _require_shop(user)
    return await get_product_profitability(db, shop_id, limit=limit)


@router.get("/monthly")
async def monthly_report(
    months: int = Query(6, ge=1, le=24),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Monthly P&L report grouped by calendar month."""
    shop_id = _require_shop(user)
    return await get_monthly_report(db, shop_id, months=months)


@router.get("/tax-estimate")
async def tax_estimate(
    year_month: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}$"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Estimated BD VAT (15%) for a given month (default: current month)."""
    shop_id = _require_shop(user)
    return await get_tax_estimate(db, shop_id, year_month=year_month)


@router.get("/expenses")
async def list_expenses_route(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List manual expense records for the shop."""
    shop_id = _require_shop(user)
    items, total = await list_expenses(db, shop_id, limit=limit, offset=offset)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.post("/expenses", status_code=status.HTTP_201_CREATED)
async def create_expense_route(
    body: ExpenseCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Record a manual expense entry."""
    shop_id = _require_shop(user)
    if body.category and body.category not in EXPENSE_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid category. Valid: {EXPENSE_CATEGORIES}",
        )
    record = await create_expense(db, shop_id, user.id, body.model_dump())
    return record_to_response(record)


@router.put("/expenses/{expense_id}")
async def update_expense_route(
    expense_id: UUID,
    body: ExpenseUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Update a manual expense record."""
    shop_id = _require_shop(user)
    if body.category and body.category not in EXPENSE_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid category. Valid: {EXPENSE_CATEGORIES}",
        )
    try:
        record = await update_expense(db, shop_id, expense_id, body.model_dump(exclude_unset=True))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    return record_to_response(record)


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense_route(
    expense_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Delete a manual expense record."""
    shop_id = _require_shop(user)
    try:
        await delete_expense(db, shop_id, expense_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


# ── Finance Calendar ───────────────────────────────────────────────────────────

class CalendarEventCreate(BaseModel):
    title: str = Field(..., max_length=255)
    event_type: str = "other"
    amount: Optional[Decimal] = Field(None, ge=0)
    due_date: date
    is_recurring: bool = False
    recurrence_period: Optional[str] = None
    notes: Optional[str] = None
    reference_type: Optional[str] = None
    reference_id: Optional[UUID] = None


class CalendarEventUpdate(BaseModel):
    title: Optional[str] = Field(None, max_length=255)
    amount: Optional[Decimal] = Field(None, ge=0)
    due_date: Optional[date] = None
    is_recurring: Optional[bool] = None
    recurrence_period: Optional[str] = None
    is_completed: Optional[bool] = None
    notes: Optional[str] = None


@router.get("/calendar")
async def list_calendar_route(
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    include_completed: bool = Query(False),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List finance calendar events (upcoming obligations) for a date range."""
    shop_id = _require_shop(user)
    events = await list_calendar_events(db, shop_id, start_date=start_date, end_date=end_date, include_completed=include_completed)
    return {"items": events, "count": len(events)}


@router.post("/calendar", status_code=status.HTTP_201_CREATED)
async def create_calendar_route(
    body: CalendarEventCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Create a new finance calendar event (planned obligation)."""
    shop_id = _require_shop(user)
    if body.event_type not in CALENDAR_EVENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid event_type. Valid: {CALENDAR_EVENT_TYPES}",
        )
    try:
        event = await create_calendar_event(db, shop_id, body.model_dump())
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    return event


@router.put("/calendar/{event_id}")
async def update_calendar_route(
    event_id: UUID,
    body: CalendarEventUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Update or mark a finance calendar event as completed."""
    shop_id = _require_shop(user)
    try:
        event = await update_calendar_event(db, shop_id, event_id, body.model_dump(exclude_unset=True))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    return event


@router.delete("/calendar/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_calendar_route(
    event_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Delete a finance calendar event."""
    shop_id = _require_shop(user)
    try:
        await delete_calendar_event(db, shop_id, event_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


# ── Cash Flow & Profitability ──────────────────────────────────────────────────

@router.get("/cashflow")
async def cashflow_timeline(
    weeks: int = Query(12, ge=1, le=52),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Weekly cash flow timeline combining revenue and planned expenses."""
    shop_id = _require_shop(user)
    return {"weeks": await get_cashflow_timeline(db, shop_id, weeks=weeks)}


@router.get("/campaign-profitability")
async def campaign_profitability_route(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Campaign profitability with budget, revenue, gross profit, ROAS, and ROI."""
    shop_id = _require_shop(user)
    return {"items": await get_campaign_profitability(db, shop_id)}


@router.get("/export/monthly")
async def export_monthly_route(
    year_month: str = Query(..., pattern=r"^\d{4}-\d{2}$"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Export monthly finance report as CSV."""
    shop_id = _require_shop(user)
    csv_content = await export_monthly_report_csv(db, shop_id, year_month)
    filename = f"finance_{year_month}.csv"
    return StreamingResponse(
        iter([csv_content]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
