from __future__ import annotations

import json
import logging
from datetime import date, timedelta
from decimal import Decimal
from enum import Enum
from typing import Any
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.models.product import Category, Product
from backend.models.recommendation import ApprovalQueue

logger = logging.getLogger(__name__)

LOW_STOCK_THRESHOLD = 10
EXPIRY_WARNING_DAYS = 60  # default window shown in admin


class ExpiryStatus(str, Enum):
    NOT_APPLICABLE = "not_applicable"
    SAFE = "safe"
    WATCH = "watch"
    EXPIRING_SOON = "expiring_soon"
    CRITICAL_EXPIRY = "critical_expiry"
    EXPIRED = "expired"


def compute_expiry_status(expiry_date: date | None, today: date | None = None) -> ExpiryStatus:
    if today is None:
        today = date.today()
    if expiry_date is None:
        return ExpiryStatus.NOT_APPLICABLE
    days = (expiry_date - today).days
    if days < 0:
        return ExpiryStatus.EXPIRED
    if days <= 7:
        return ExpiryStatus.CRITICAL_EXPIRY
    if days <= 30:
        return ExpiryStatus.EXPIRING_SOON
    if days <= 60:
        return ExpiryStatus.WATCH
    return ExpiryStatus.SAFE


async def get_stock_status(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    today = date.today()
    result = await db.execute(
        text("""
            SELECT
                COUNT(*) FILTER (WHERE p.is_active)                                           AS total_active,
                COUNT(*) FILTER (WHERE p.is_active AND p.stock_qty = 0)                       AS out_of_stock,
                COUNT(*) FILTER (WHERE p.is_active AND p.stock_qty > 0 AND p.stock_qty <= :low) AS low_stock,
                COUNT(*) FILTER (
                    WHERE p.is_active
                      AND p.expiry_date IS NOT NULL
                      AND p.expiry_date < :today
                      AND (c.expiry_relevant IS NULL OR c.expiry_relevant = true)
                )                                                                               AS expired,
                COUNT(*) FILTER (
                    WHERE p.is_active
                      AND p.expiry_date IS NOT NULL
                      AND p.expiry_date >= :today
                      AND p.expiry_date < :today + INTERVAL '8 days'
                      AND (c.expiry_relevant IS NULL OR c.expiry_relevant = true)
                )                                                                               AS critical_expiry,
                COUNT(*) FILTER (
                    WHERE p.is_active
                      AND p.expiry_date IS NOT NULL
                      AND p.expiry_date >= :today + INTERVAL '8 days'
                      AND p.expiry_date < :today + INTERVAL '31 days'
                      AND (c.expiry_relevant IS NULL OR c.expiry_relevant = true)
                )                                                                               AS expiring_soon,
                COUNT(*) FILTER (
                    WHERE p.is_active
                      AND p.expiry_date IS NOT NULL
                      AND p.expiry_date >= :today + INTERVAL '31 days'
                      AND p.expiry_date < :today + INTERVAL '61 days'
                      AND (c.expiry_relevant IS NULL OR c.expiry_relevant = true)
                )                                                                               AS watch,
                COALESCE(SUM(p.stock_qty) FILTER (WHERE p.is_active), 0)                       AS total_units
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            WHERE p.shop_id = CAST(:shop_id AS uuid)
        """),
        {"shop_id": str(shop_id), "low": LOW_STOCK_THRESHOLD, "today": today.isoformat()},
    )
    row = dict(result.mappings().one())
    return {
        "total_active": int(row["total_active"]),
        "out_of_stock": int(row["out_of_stock"]),
        "low_stock": int(row["low_stock"]),
        "expired": int(row["expired"]),
        "critical_expiry": int(row["critical_expiry"]),
        "expiring_soon": int(row["expiring_soon"]),
        "watch": int(row["watch"]),
        "total_units": int(row["total_units"]),
    }


async def get_low_stock_products(
    db: AsyncSession,
    shop_id: UUID,
    threshold: int = LOW_STOCK_THRESHOLD,
    include_out_of_stock: bool = True,
) -> list[dict[str, Any]]:
    q = (
        select(Product)
        .where(
            Product.shop_id == shop_id,
            Product.is_active.is_(True),
            Product.stock_qty <= threshold,
        )
        .order_by(Product.stock_qty.asc(), Product.sales_count.desc())
        .limit(50)
    )
    result = await db.execute(q)
    products = result.scalars().all()

    return [
        {
            "id": str(p.id),
            "name": p.name,
            "sku": p.sku,
            "stock_qty": p.stock_qty,
            "sales_count": p.sales_count,
            "price": str(p.price),
            "cost_price": str(p.cost_price) if p.cost_price else None,
            "category": p.category,
            "is_out_of_stock": p.stock_qty == 0,
            "expiry_date": p.expiry_date.isoformat() if p.expiry_date else None,
            "expiry_status": compute_expiry_status(p.expiry_date).value,
        }
        for p in products
        if include_out_of_stock or p.stock_qty > 0
    ]


async def get_expiring_products(
    db: AsyncSession,
    shop_id: UUID,
    days_ahead: int = EXPIRY_WARNING_DAYS,
    status_filter: ExpiryStatus | None = None,
) -> list[dict[str, Any]]:
    """Return products with expiry dates set, sorted by urgency.

    By default (days_ahead=60) returns all tiers from expired to watch.
    Pass status_filter to narrow to a single tier.
    """
    today = date.today()
    cutoff = today + timedelta(days=days_ahead)

    result = await db.execute(
        text("""
            SELECT
                p.id::text AS id,
                p.name,
                p.sku,
                p.stock_qty,
                p.expiry_date::text AS expiry_date_str,
                p.price::numeric AS price,
                p.sales_count,
                p.category,
                c.expiry_relevant
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            WHERE p.shop_id = CAST(:shop_id AS uuid)
              AND p.is_active = true
              AND p.expiry_date IS NOT NULL
              AND p.expiry_date <= :cutoff
              AND (
                  p.expiry_date IS NOT NULL
                  AND (c.expiry_relevant IS NULL OR c.expiry_relevant = true)
              )
            ORDER BY p.expiry_date ASC
            LIMIT 100
        """),
        {"shop_id": str(shop_id), "cutoff": cutoff.isoformat()},
    )
    rows = result.mappings().all()

    products = []
    for row in rows:
        expiry_date = date.fromisoformat(row["expiry_date_str"])
        days_until = (expiry_date - today).days
        es = compute_expiry_status(expiry_date, today)
        if status_filter is not None and es != status_filter:
            continue
        products.append({
            "id": row["id"],
            "name": row["name"],
            "sku": row["sku"],
            "stock_qty": row["stock_qty"],
            "expiry_date": row["expiry_date_str"],
            "days_until_expiry": days_until,
            "expiry_status": es.value,
            "price": str(row["price"]),
            "sales_count": row["sales_count"],
            "category": row["category"],
        })
    return products


async def adjust_stock(
    db: AsyncSession,
    shop_id: UUID,
    product_id: UUID,
    adjustment: int,
    reason: str,
) -> dict[str, Any]:
    result = await db.execute(
        select(Product).where(Product.id == product_id, Product.shop_id == shop_id)
    )
    product = result.scalar_one_or_none()
    if product is None:
        raise ValueError(f"Product {product_id} not found in shop")

    old_qty = product.stock_qty
    new_qty = max(0, old_qty + adjustment)
    product.stock_qty = new_qty
    await db.flush()

    logger.info(
        "Stock adjusted for product %s: %d -> %d (reason: %s)",
        product_id, old_qty, new_qty, reason,
    )
    return {"product_id": str(product_id), "old_qty": old_qty, "new_qty": new_qty, "product_name": product.name}


async def generate_reorder_suggestions(
    db: AsyncSession,
    shop_id: UUID,
    requested_by_id: UUID,
) -> dict[str, Any]:
    """Generate inventory suggestions using Groq AI with rule-based fallback."""
    low_stock = await get_low_stock_products(db, shop_id, threshold=LOW_STOCK_THRESHOLD)
    expiring = await get_expiring_products(db, shop_id, days_ahead=EXPIRY_WARNING_DAYS)

    if not low_stock and not expiring:
        return {"created": 0, "message": "No inventory issues detected — all products are well-stocked."}

    prompt = _build_suggestion_prompt(low_stock, expiring)
    raw = await _call_groq(prompt)

    suggestions = _parse_suggestions(raw, low_stock, expiring)

    existing_rows = await db.execute(
        text("""
            SELECT summary
            FROM approval_queue
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND module = 'inventory'
              AND status = 'pending'
        """),
        {"shop_id": str(shop_id)},
    )
    existing_summaries = {r[0] for r in existing_rows.all()}

    created = 0
    for s in suggestions:
        if s["summary"] in existing_summaries:
            continue
        item = ApprovalQueue(
            shop_id=shop_id,
            module="inventory",
            action_type=s["action_type"],
            summary=s["summary"],
            details=s["details"],
            priority=s["priority"],
            status="pending",
        )
        db.add(item)
        created += 1

    if created:
        await db.flush()

    skipped = len(suggestions) - created
    msg = f"{created} suggestion(s) added to approval queue."
    if skipped:
        msg += f" {skipped} duplicate(s) ignored."
    return {"created": created, "message": msg}


async def clear_inventory_suggestions(db: AsyncSession, shop_id: UUID) -> None:
    """Delete all pending inventory suggestions for the shop."""
    await db.execute(
        text("""
            DELETE FROM approval_queue
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND module = 'inventory'
              AND status = 'pending'
        """),
        {"shop_id": str(shop_id)},
    )
    await db.flush()


def _build_suggestion_prompt(low_stock: list[dict], expiring: list[dict]) -> str:
    lines = [
        "You are an inventory management advisor for a Bangladeshi SME shop.",
        "Analyze the inventory data below and generate actionable suggestions.",
        "IMPORTANT RULES:",
        "  - Do NOT suggest reorder for products that are expired, critical_expiry (0-7 days), or expiring_soon (8-30 days).",
        "  - For expired products: suggest write_off only.",
        "  - For critical_expiry (0-7 days): suggest discount_expiring at 60% off, priority critical.",
        "  - For expiring_soon (8-30 days): suggest discount_expiring at 35% off, priority high.",
        "  - For watch (31-60 days): suggest discount_expiring at 15% off, priority normal.",
        "  - Reorder is only valid for safe/watch products with healthy stock trajectory.",
        "Return ONLY a JSON array. Each item must have these exact keys:",
        '  product_id, product_name, action_type ("reorder"|"discount_expiring"|"write_off"), priority ("low"|"normal"|"high"|"critical"), summary (one sentence), recommended_qty (integer or null), discount_pct (integer 0-80 or null), reasoning (1-2 sentences)',
        "",
    ]

    if low_stock:
        lines.append("=== LOW / OUT-OF-STOCK PRODUCTS ===")
        for p in low_stock[:20]:
            status = "OUT OF STOCK" if p["stock_qty"] == 0 else f"only {p['stock_qty']} left"
            expiry_note = f" | expiry_status: {p['expiry_status']}" if p.get("expiry_date") else ""
            lines.append(
                f"- {p['name']} (ID: {p['id']}) | {status} | sold {p['sales_count']} total | price {p['price']} BDT{expiry_note}"
            )

    if expiring:
        lines.append("\n=== EXPIRING PRODUCTS ===")
        for p in expiring[:20]:
            lines.append(
                f"- {p['name']} (ID: {p['id']}) | status: {p['expiry_status']} | expires in {p['days_until_expiry']} days | stock: {p['stock_qty']} | sold {p['sales_count']} total"
            )

    lines.append('\nReturn only valid JSON array, no markdown, no explanation.')
    return "\n".join(lines)


async def _call_groq(prompt: str) -> str:
    settings = get_settings()
    if not settings.groq_api_key:
        logger.warning("GROQ_API_KEY not set — using rule-based suggestions")
        return ""
    try:
        from groq import AsyncGroq
        client = AsyncGroq(api_key=settings.groq_api_key)
        response = await client.chat.completions.create(
            model=settings.groq_model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=2048,
            temperature=0.3,
        )
        return response.choices[0].message.content or ""
    except Exception as e:
        logger.error("Groq call failed for inventory suggestions: %s", e)
        return ""


def _parse_suggestions(
    raw: str,
    low_stock: list[dict],
    expiring: list[dict],
) -> list[dict[str, Any]]:
    if raw:
        try:
            start = raw.find("[")
            end = raw.rfind("]") + 1
            if start != -1 and end > start:
                items = json.loads(raw[start:end])
                result = []
                for item in items:
                    if not isinstance(item, dict):
                        continue
                    action = item.get("action_type", "reorder")
                    rec_qty = item.get("recommended_qty")
                    disc_pct = item.get("discount_pct")
                    details: dict[str, Any] = {
                        "product_id": item.get("product_id", ""),
                        "product_name": item.get("product_name", ""),
                        "reasoning": item.get("reasoning", ""),
                    }
                    if rec_qty is not None:
                        details["recommended_qty"] = rec_qty
                    if disc_pct is not None:
                        details["discount_pct"] = disc_pct
                    result.append({
                        "action_type": action,
                        "priority": item.get("priority", "normal"),
                        "summary": item.get("summary", f"Inventory action needed for {item.get('product_name', 'unknown')}"),
                        "details": details,
                    })
                if result:
                    return result
        except (json.JSONDecodeError, KeyError, TypeError) as e:
            logger.warning("Could not parse AI suggestions JSON: %s", e)

    # Rule-based fallback
    result = []

    # Reorder suggestions — only for products that are NOT expiring/expired
    SAFE_FOR_REORDER = {ExpiryStatus.NOT_APPLICABLE.value, ExpiryStatus.SAFE.value, ExpiryStatus.WATCH.value}
    for p in low_stock:
        es = p.get("expiry_status", ExpiryStatus.NOT_APPLICABLE.value)
        if es not in SAFE_FOR_REORDER:
            # Expiring/expired product is in low-stock list — handle via expiry logic below
            continue
        priority = "critical" if p["stock_qty"] == 0 else ("high" if p["stock_qty"] <= 3 else "normal")
        sales = p["sales_count"]
        suggested = max(20, min(200, sales * 2)) if sales > 0 else 50
        result.append({
            "action_type": "reorder",
            "priority": priority,
            "summary": f"Reorder {suggested} units of {p['name']} — " + ("out of stock" if p["stock_qty"] == 0 else f"{p['stock_qty']} remaining"),
            "details": {
                "product_id": p["id"],
                "product_name": p["name"],
                "current_stock": p["stock_qty"],
                "recommended_qty": suggested,
                "reasoning": f"Product has {p['stock_qty']} units left and {sales} total sales.",
            },
        })

    # Expiry-based suggestions — tiered discounts and write-offs
    for p in expiring:
        days = p["days_until_expiry"]
        es = p["expiry_status"]
        stock = p["stock_qty"]

        if es == ExpiryStatus.EXPIRED.value:
            result.append({
                "action_type": "write_off",
                "priority": "critical",
                "summary": f"Write off {p['name']} — expired {abs(days)} day(s) ago with {stock} units remaining",
                "details": {
                    "product_id": p["id"],
                    "product_name": p["name"],
                    "expiry_date": p["expiry_date"],
                    "days_until_expiry": days,
                    "current_stock": stock,
                    "reasoning": f"Product expired {abs(days)} day(s) ago. Remove from sale and write off remaining {stock} units.",
                },
            })
        elif es == ExpiryStatus.CRITICAL_EXPIRY.value:
            disc = 60
            result.append({
                "action_type": "discount_expiring",
                "priority": "critical",
                "summary": f"Urgent: discount {p['name']} by {disc}% — expires in {days} day(s) with {stock} units",
                "details": {
                    "product_id": p["id"],
                    "product_name": p["name"],
                    "expiry_date": p["expiry_date"],
                    "days_until_expiry": days,
                    "current_stock": stock,
                    "discount_pct": disc,
                    "reasoning": f"Product expires in {days} day(s). Apply {disc}% discount immediately to clear {stock} units.",
                },
            })
        elif es == ExpiryStatus.EXPIRING_SOON.value:
            disc = 35
            result.append({
                "action_type": "discount_expiring",
                "priority": "high",
                "summary": f"Discount {p['name']} by {disc}% — expires in {days} days with {stock} units",
                "details": {
                    "product_id": p["id"],
                    "product_name": p["name"],
                    "expiry_date": p["expiry_date"],
                    "days_until_expiry": days,
                    "current_stock": stock,
                    "discount_pct": disc,
                    "reasoning": f"Product expires in {days} days. Apply {disc}% discount to accelerate clearance.",
                },
            })
        elif es == ExpiryStatus.WATCH.value:
            disc = 15
            result.append({
                "action_type": "discount_expiring",
                "priority": "normal",
                "summary": f"Start early clearance for {p['name']} — expires in {days} days ({stock} units)",
                "details": {
                    "product_id": p["id"],
                    "product_name": p["name"],
                    "expiry_date": p["expiry_date"],
                    "days_until_expiry": days,
                    "current_stock": stock,
                    "discount_pct": disc,
                    "reasoning": f"Product expires in {days} days. A gentle {disc}% early-bird discount can move stock before urgency peaks.",
                },
            })

    return result
