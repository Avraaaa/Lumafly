from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.finance import FinancialRecord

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
