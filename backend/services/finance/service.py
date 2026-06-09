from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.finance import CALENDAR_EVENT_TYPES, FinancialRecord, FinanceCalendarEvent

logger = logging.getLogger(__name__)

EXPENSE_CATEGORIES = ["rent", "salary", "utilities", "marketing", "supplies", "transport", "other"]

VAT_RATE = Decimal("0.15")


async def get_financial_summary(db: AsyncSession, shop_id: UUID, period_days: int = 30) -> dict[str, Any]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=period_days)
    expense_cutoff = date.today() - timedelta(days=period_days)

    order_result = await db.execute(
        text("""
            SELECT
                COALESCE(SUM(o.total), 0)                                        AS revenue,
                COALESCE(SUM(
                    (SELECT COALESCE(SUM(oi.cost_price * oi.quantity), 0)
                     FROM order_items oi
                     WHERE oi.order_id = o.id AND oi.cost_price IS NOT NULL)
                ), 0)                                                             AS estimated_cost,
                COUNT(*)                                                          AS order_count
            FROM orders o
            WHERE o.shop_id = CAST(:shop_id AS uuid)
              AND o.payment_status = 'paid'
              AND o.status NOT IN ('cancelled', 'returned')
              AND o.created_at >= :cutoff
        """),
        {"shop_id": str(shop_id), "cutoff": cutoff},
    )
    row = dict(order_result.mappings().one())

    expense_result = await db.execute(
        text("""
            SELECT COALESCE(SUM(amount), 0) AS total_expenses
            FROM financial_records
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND type = 'expense'
              AND recorded_date >= CAST(:cutoff_date AS date)
        """),
        {"shop_id": str(shop_id), "cutoff_date": expense_cutoff},
    )
    exp_row = dict(expense_result.mappings().one())

    revenue = Decimal(str(row["revenue"]))
    estimated_cost = Decimal(str(row["estimated_cost"]))
    gross_profit = revenue - estimated_cost
    total_expenses = Decimal(str(exp_row["total_expenses"]))
    net_profit = gross_profit - total_expenses
    vat_estimate = revenue * VAT_RATE
    gross_margin_pct = float(gross_profit / revenue * 100) if revenue > 0 else 0.0

    return {
        "revenue": float(revenue),
        "estimated_cost": float(estimated_cost),
        "gross_profit": float(gross_profit),
        "gross_margin_pct": round(gross_margin_pct, 2),
        "total_expenses": float(total_expenses),
        "net_profit": float(net_profit),
        "vat_estimate": float(vat_estimate),
        "order_count": int(row["order_count"]),
        "period_days": period_days,
    }


async def get_product_profitability(db: AsyncSession, shop_id: UUID, limit: int = 50) -> list[dict[str, Any]]:
    result = await db.execute(
        text("""
            SELECT
                p.id                                                          AS product_id,
                p.name                                                        AS product_name,
                p.sku                                                         AS sku,
                COALESCE(SUM(oi.quantity), 0)                                 AS units_sold,
                COALESCE(SUM(oi.total), 0)                                   AS revenue,
                COALESCE(SUM(
                    CASE WHEN oi.cost_price IS NOT NULL
                         THEN oi.cost_price * oi.quantity ELSE 0 END
                ), 0)                                                         AS estimated_cost,
                BOOL_AND(oi.cost_price IS NULL)                              AS all_cost_null
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            JOIN products p ON p.id = oi.product_id
            WHERE o.shop_id = CAST(:shop_id AS uuid)
              AND o.payment_status = 'paid'
              AND o.status NOT IN ('cancelled', 'returned')
            GROUP BY p.id, p.name, p.sku
            ORDER BY revenue DESC
            LIMIT :limit
        """),
        {"shop_id": str(shop_id), "limit": limit},
    )
    rows = result.mappings().all()

    out = []
    for row in rows:
        revenue = Decimal(str(row["revenue"]))
        estimated_cost = Decimal(str(row["estimated_cost"]))
        gross_profit = revenue - estimated_cost
        gross_margin_pct = float(gross_profit / revenue * 100) if revenue > 0 else 0.0
        has_cost_data = not bool(row["all_cost_null"])
        out.append({
            "product_id": str(row["product_id"]),
            "product_name": row["product_name"],
            "sku": row["sku"],
            "units_sold": int(row["units_sold"]),
            "revenue": float(revenue),
            "estimated_cost": float(estimated_cost),
            "gross_profit": float(gross_profit),
            "gross_margin_pct": round(gross_margin_pct, 2),
            "has_cost_data": has_cost_data,
        })
    return out


async def get_monthly_report(db: AsyncSession, shop_id: UUID, months: int = 6) -> list[dict[str, Any]]:
    today = date.today()
    month_start = date(today.year, today.month, 1)
    # go back (months-1) full months
    if month_start.month <= months - 1:
        year = month_start.year - ((months - 1 - month_start.month) // 12 + 1)
        month = 12 - ((months - 1 - month_start.month) % 12)
    else:
        year = month_start.year
        month = month_start.month - (months - 1)
    cutoff_month = date(year, month, 1)

    order_result = await db.execute(
        text("""
            SELECT
                TO_CHAR(DATE_TRUNC('month', o.created_at), 'YYYY-MM') AS month,
                COALESCE(SUM(o.total), 0)                              AS revenue,
                COALESCE(SUM(
                    (SELECT COALESCE(SUM(oi.cost_price * oi.quantity), 0)
                     FROM order_items oi
                     WHERE oi.order_id = o.id AND oi.cost_price IS NOT NULL)
                ), 0)                                                  AS estimated_cost,
                COUNT(*)                                               AS order_count
            FROM orders o
            WHERE o.shop_id = CAST(:shop_id AS uuid)
              AND o.payment_status = 'paid'
              AND o.status NOT IN ('cancelled', 'returned')
              AND o.created_at >= CAST(:cutoff AS date)
            GROUP BY DATE_TRUNC('month', o.created_at)
            ORDER BY DATE_TRUNC('month', o.created_at) DESC
        """),
        {"shop_id": str(shop_id), "cutoff": cutoff_month},
    )
    order_rows = {row["month"]: dict(row) for row in order_result.mappings().all()}

    expense_result = await db.execute(
        text("""
            SELECT
                TO_CHAR(DATE_TRUNC('month', recorded_date::timestamp), 'YYYY-MM') AS month,
                COALESCE(SUM(amount), 0)                                           AS expenses
            FROM financial_records
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND type = 'expense'
              AND recorded_date >= CAST(:cutoff AS date)
            GROUP BY DATE_TRUNC('month', recorded_date::timestamp)
        """),
        {"shop_id": str(shop_id), "cutoff": cutoff_month},
    )
    expense_rows = {row["month"]: Decimal(str(row["expenses"])) for row in expense_result.mappings().all()}

    all_months = set(order_rows.keys()) | set(expense_rows.keys())
    out = []
    for month_key in sorted(all_months, reverse=True):
        if month_key in order_rows:
            revenue = Decimal(str(order_rows[month_key]["revenue"]))
            estimated_cost = Decimal(str(order_rows[month_key]["estimated_cost"]))
            order_count = int(order_rows[month_key]["order_count"])
        else:
            revenue = Decimal("0")
            estimated_cost = Decimal("0")
            order_count = 0

        expenses = expense_rows.get(month_key, Decimal("0"))
        gross_profit = revenue - estimated_cost
        net_profit = gross_profit - expenses
        vat_estimate = revenue * VAT_RATE

        out.append({
            "month": month_key,
            "revenue": float(revenue),
            "estimated_cost": float(estimated_cost),
            "gross_profit": float(gross_profit),
            "expenses": float(expenses),
            "net_profit": float(net_profit),
            "vat_estimate": float(vat_estimate),
            "order_count": order_count,
        })
    return out


async def get_tax_estimate(db: AsyncSession, shop_id: UUID, year_month: Optional[str] = None) -> dict[str, Any]:
    if year_month:
        year, month = (int(part) for part in year_month.split("-"))
        period_start = date(year, month, 1)
        period_label = year_month
    else:
        today = date.today()
        period_start = today.replace(day=1)
        period_label = today.strftime("%Y-%m")

    result = await db.execute(
        text("""
            SELECT COALESCE(SUM(total), 0) AS revenue
            FROM orders
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND payment_status = 'paid'
              AND status NOT IN ('cancelled', 'returned')
              AND DATE_TRUNC('month', created_at) = DATE_TRUNC('month', CAST(:period_start AS date))
        """),
        {"shop_id": str(shop_id), "period_start": period_start},
    )
    row = result.mappings().one()
    revenue = Decimal(str(row["revenue"]))
    estimated_vat = revenue * VAT_RATE

    return {
        "period": period_label,
        "revenue": float(revenue),
        "vat_rate": float(VAT_RATE),
        "estimated_vat": float(estimated_vat),
        "disclaimer": "Estimated BD VAT at 15% of revenue. Consult a tax advisor.",
    }


async def list_expenses(
    db: AsyncSession,
    shop_id: UUID,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], int]:
    count_result = await db.execute(
        text("""
            SELECT COUNT(*) AS total
            FROM financial_records
            WHERE shop_id = CAST(:shop_id AS uuid) AND type = 'expense'
        """),
        {"shop_id": str(shop_id)},
    )
    total = int(count_result.mappings().one()["total"])

    result = await db.execute(
        select(FinancialRecord)
        .where(FinancialRecord.shop_id == shop_id, FinancialRecord.type == "expense")
        .order_by(FinancialRecord.recorded_date.desc(), FinancialRecord.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    items = result.scalars().all()
    return [record_to_response(r) for r in items], total


async def create_expense(
    db: AsyncSession,
    shop_id: UUID,
    user_id: UUID,
    data: dict[str, Any],
) -> FinancialRecord:
    record = FinancialRecord(
        shop_id=shop_id,
        type="expense",
        category=data.get("category"),
        amount=Decimal(str(data["amount"])),
        description=data.get("description"),
        recorded_date=data["recorded_date"],
    )
    db.add(record)
    await db.flush()
    await db.refresh(record)
    return record


async def update_expense(
    db: AsyncSession,
    shop_id: UUID,
    record_id: UUID,
    data: dict[str, Any],
) -> FinancialRecord:
    result = await db.execute(
        select(FinancialRecord).where(
            FinancialRecord.id == record_id,
            FinancialRecord.shop_id == shop_id,
            FinancialRecord.type == "expense",
        )
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise ValueError(f"Expense {record_id} not found")

    if "description" in data:
        record.description = data["description"]
    if "amount" in data:
        record.amount = Decimal(str(data["amount"]))
    if "category" in data:
        record.category = data["category"]
    if "recorded_date" in data:
        record.recorded_date = data["recorded_date"]

    await db.flush()
    await db.refresh(record)
    return record


async def delete_expense(db: AsyncSession, shop_id: UUID, record_id: UUID) -> None:
    result = await db.execute(
        select(FinancialRecord).where(
            FinancialRecord.id == record_id,
            FinancialRecord.shop_id == shop_id,
            FinancialRecord.type == "expense",
        )
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise ValueError(f"Expense {record_id} not found")
    await db.delete(record)
    await db.flush()


def record_to_response(r: FinancialRecord) -> dict[str, Any]:
    return {
        "id": str(r.id),
        "description": r.description,
        "amount": str(r.amount),
        "category": r.category,
        "recorded_date": r.recorded_date.isoformat() if r.recorded_date else None,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


# ── Finance Calendar Events ────────────────────────────────────────────────────

def calendar_event_to_dict(e: FinanceCalendarEvent) -> dict[str, Any]:
    return {
        "id": str(e.id),
        "title": e.title,
        "event_type": e.event_type,
        "amount": str(e.amount) if e.amount is not None else None,
        "due_date": e.due_date.isoformat() if e.due_date else None,
        "is_recurring": e.is_recurring,
        "recurrence_period": e.recurrence_period,
        "is_completed": e.is_completed,
        "notes": e.notes,
        "reference_type": e.reference_type,
        "reference_id": str(e.reference_id) if e.reference_id else None,
        "created_at": e.created_at.isoformat() if e.created_at else None,
    }


async def list_calendar_events(
    db: AsyncSession,
    shop_id: UUID,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    include_completed: bool = False,
) -> list[dict[str, Any]]:
    today = date.today()
    if start_date is None:
        start_date = today
    if end_date is None:
        end_date = today + timedelta(days=90)

    q = (
        select(FinanceCalendarEvent)
        .where(
            FinanceCalendarEvent.shop_id == shop_id,
            FinanceCalendarEvent.due_date >= start_date,
            FinanceCalendarEvent.due_date <= end_date,
        )
        .order_by(FinanceCalendarEvent.due_date.asc())
    )
    if not include_completed:
        q = q.where(FinanceCalendarEvent.is_completed.is_(False))
    result = await db.execute(q)
    return [calendar_event_to_dict(e) for e in result.scalars().all()]


async def create_calendar_event(
    db: AsyncSession,
    shop_id: UUID,
    data: dict[str, Any],
) -> dict[str, Any]:
    event_type = data.get("event_type", "other")
    if event_type not in CALENDAR_EVENT_TYPES:
        raise ValueError(f"Invalid event_type. Valid: {CALENDAR_EVENT_TYPES}")
    amount = data.get("amount")
    event = FinanceCalendarEvent(
        shop_id=shop_id,
        title=data["title"],
        event_type=event_type,
        amount=Decimal(str(amount)) if amount is not None else None,
        due_date=data["due_date"],
        is_recurring=data.get("is_recurring", False),
        recurrence_period=data.get("recurrence_period"),
        notes=data.get("notes"),
        reference_type=data.get("reference_type"),
        reference_id=data.get("reference_id"),
    )
    db.add(event)
    await db.flush()
    await db.refresh(event)
    return calendar_event_to_dict(event)


async def update_calendar_event(
    db: AsyncSession,
    shop_id: UUID,
    event_id: UUID,
    data: dict[str, Any],
) -> dict[str, Any]:
    result = await db.execute(
        select(FinanceCalendarEvent).where(
            FinanceCalendarEvent.id == event_id,
            FinanceCalendarEvent.shop_id == shop_id,
        )
    )
    event = result.scalar_one_or_none()
    if event is None:
        raise ValueError(f"Calendar event {event_id} not found")

    for field in ("title", "event_type", "due_date", "is_recurring", "recurrence_period", "is_completed", "notes"):
        if field in data and data[field] is not None:
            setattr(event, field, data[field])
    if "amount" in data:
        event.amount = Decimal(str(data["amount"])) if data["amount"] is not None else None
    if "is_completed" in data:
        event.is_completed = bool(data["is_completed"])

    await db.flush()
    await db.refresh(event)
    return calendar_event_to_dict(event)


async def delete_calendar_event(db: AsyncSession, shop_id: UUID, event_id: UUID) -> None:
    result = await db.execute(
        select(FinanceCalendarEvent).where(
            FinanceCalendarEvent.id == event_id,
            FinanceCalendarEvent.shop_id == shop_id,
        )
    )
    event = result.scalar_one_or_none()
    if event is None:
        raise ValueError(f"Calendar event {event_id} not found")
    await db.delete(event)
    await db.flush()


# ── Cash Flow Timeline ─────────────────────────────────────────────────────────

async def get_cashflow_timeline(
    db: AsyncSession,
    shop_id: UUID,
    weeks: int = 12,
) -> list[dict[str, Any]]:
    today = date.today()
    # Start from the beginning of this week (Monday)
    week_start = today - timedelta(days=today.weekday())
    buckets = []
    for i in range(weeks):
        ws = week_start + timedelta(weeks=i)
        we = ws + timedelta(days=6)
        buckets.append({"week_start": ws, "week_end": we})

    overall_start = buckets[0]["week_start"]
    overall_end = buckets[-1]["week_end"]

    # Actual paid revenue per week (historical)
    revenue_result = await db.execute(
        text("""
            SELECT
                DATE_TRUNC('week', created_at)::date AS week_start,
                COALESCE(SUM(total), 0)::float AS incoming
            FROM orders
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND payment_status = 'paid'
              AND status NOT IN ('cancelled', 'returned')
              AND created_at::date BETWEEN :start AND :end
            GROUP BY DATE_TRUNC('week', created_at)
        """),
        {"shop_id": str(shop_id), "start": overall_start, "end": overall_end},
    )
    revenue_by_week: dict[str, float] = {}
    for row in revenue_result.mappings().all():
        revenue_by_week[row["week_start"].isoformat()] = float(row["incoming"])

    # Confirmed/pending orders as projected incoming (unpaid, not cancelled)
    projected_result = await db.execute(
        text("""
            SELECT
                DATE_TRUNC('week', created_at)::date AS week_start,
                COALESCE(SUM(total), 0)::float AS projected
            FROM orders
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND payment_status IN ('unpaid', 'partial')
              AND status IN ('confirmed', 'shipped')
              AND created_at::date BETWEEN :start AND :end
            GROUP BY DATE_TRUNC('week', created_at)
        """),
        {"shop_id": str(shop_id), "start": overall_start, "end": overall_end},
    )
    projected_by_week: dict[str, float] = {}
    for row in projected_result.mappings().all():
        projected_by_week[row["week_start"].isoformat()] = float(row["projected"])

    # Actual expenses per week (recorded_date)
    expense_result = await db.execute(
        text("""
            SELECT
                DATE_TRUNC('week', recorded_date::timestamp)::date AS week_start,
                COALESCE(SUM(amount), 0)::float AS outgoing
            FROM financial_records
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND type = 'expense'
              AND recorded_date BETWEEN :start AND :end
            GROUP BY DATE_TRUNC('week', recorded_date::timestamp)
        """),
        {"shop_id": str(shop_id), "start": overall_start, "end": overall_end},
    )
    expense_by_week: dict[str, float] = {}
    for row in expense_result.mappings().all():
        expense_by_week[row["week_start"].isoformat()] = float(row["outgoing"])

    # Planned calendar events per week (due_date)
    calendar_result = await db.execute(
        text("""
            SELECT
                DATE_TRUNC('week', due_date::timestamp)::date AS week_start,
                COALESCE(SUM(amount), 0)::float AS planned_outgoing
            FROM finance_calendar_events
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND is_completed = false
              AND amount IS NOT NULL
              AND due_date BETWEEN :start AND :end
            GROUP BY DATE_TRUNC('week', due_date::timestamp)
        """),
        {"shop_id": str(shop_id), "start": overall_start, "end": overall_end},
    )
    calendar_by_week: dict[str, float] = {}
    for row in calendar_result.mappings().all():
        calendar_by_week[row["week_start"].isoformat()] = float(row["planned_outgoing"])

    result = []
    for bucket in buckets:
        ws_key = bucket["week_start"].isoformat()
        actual_in = revenue_by_week.get(ws_key, 0.0)
        projected_in = projected_by_week.get(ws_key, 0.0)
        actual_out = expense_by_week.get(ws_key, 0.0)
        planned_out = calendar_by_week.get(ws_key, 0.0)
        incoming = actual_in + projected_in
        outgoing = actual_out + planned_out
        result.append({
            "week_start": bucket["week_start"].isoformat(),
            "week_end": bucket["week_end"].isoformat(),
            "incoming": round(incoming, 2),
            "outgoing": round(outgoing, 2),
            "net": round(incoming - outgoing, 2),
            "sources": {
                "revenue_paid": round(actual_in, 2),
                "revenue_projected": round(projected_in, 2),
                "expenses_recorded": round(actual_out, 2),
                "calendar_obligations": round(planned_out, 2),
            },
        })
    return result


# ── Campaign Profitability ─────────────────────────────────────────────────────

async def get_campaign_profitability(db: AsyncSession, shop_id: UUID) -> list[dict[str, Any]]:
    result = await db.execute(
        text("""
            SELECT
                id::text AS campaign_id,
                name,
                type,
                status,
                budget::float AS budget,
                starts_at,
                ends_at,
                results
            FROM marketing_campaigns
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND budget IS NOT NULL
            ORDER BY created_at DESC
            LIMIT 20
        """),
        {"shop_id": str(shop_id)},
    )
    rows = result.mappings().all()
    out = []
    for row in rows:
        results_data = row["results"] or {}
        revenue = float(results_data.get("revenue", 0) or 0)
        gross_profit = float(results_data.get("gross_profit", 0) or 0)
        conversions = int(results_data.get("conversions", 0) or 0)
        budget = float(row["budget"]) if row["budget"] else 0.0
        roas = round(revenue / budget, 2) if budget > 0 else None
        roi = round((revenue - budget) / budget * 100, 1) if budget > 0 else None
        out.append({
            "campaign_id": row["campaign_id"],
            "name": row["name"],
            "type": row["type"],
            "status": row["status"],
            "budget": budget,
            "starts_at": row["starts_at"].isoformat() if row["starts_at"] else None,
            "ends_at": row["ends_at"].isoformat() if row["ends_at"] else None,
            "revenue": round(revenue, 2),
            "gross_profit": round(gross_profit, 2),
            "conversions": conversions,
            "roas": roas,
            "roi": roi,
        })
    return out


# ── CSV Export ─────────────────────────────────────────────────────────────────

async def export_monthly_report_csv(db: AsyncSession, shop_id: UUID, year_month: str) -> str:
    import csv
    import io

    monthly = await get_monthly_report(db, shop_id, months=24)
    row_data = next((r for r in monthly if r["month"] == year_month), None)

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(["CloudCamp Finance Export"])
    writer.writerow(["Period", year_month])
    writer.writerow(["Generated", date.today().isoformat()])
    writer.writerow([])
    writer.writerow(["Metric", "Amount (BDT)"])

    if row_data:
        writer.writerow(["Revenue", f"{row_data['revenue']:.2f}"])
        writer.writerow(["Estimated Cost", f"{row_data['estimated_cost']:.2f}"])
        writer.writerow(["Gross Profit", f"{row_data['gross_profit']:.2f}"])
        writer.writerow(["Manual Expenses", f"{row_data['expenses']:.2f}"])
        writer.writerow(["Net Profit", f"{row_data['net_profit']:.2f}"])
        writer.writerow(["VAT Estimate (15%)", f"{row_data['vat_estimate']:.2f}"])
        writer.writerow(["Orders", str(row_data["order_count"])])
    else:
        writer.writerow(["No data for this period", "—"])

    writer.writerow([])
    writer.writerow(["Note: Costs are estimated from order item cost_price where available."])
    writer.writerow(["Note: VAT estimate is 15% of revenue — consult a tax advisor for exact liability."])

    # Expense detail
    expenses, _ = await list_expenses(db, shop_id, limit=200, offset=0)
    month_expenses = [
        e for e in expenses
        if e.get("recorded_date", "").startswith(year_month)
    ]
    if month_expenses:
        writer.writerow([])
        writer.writerow(["Expense Detail"])
        writer.writerow(["Date", "Category", "Description", "Amount (BDT)"])
        for e in month_expenses:
            writer.writerow([
                e.get("recorded_date", ""),
                e.get("category", ""),
                e.get("description", ""),
                e.get("amount", ""),
            ])

    return output.getvalue()
