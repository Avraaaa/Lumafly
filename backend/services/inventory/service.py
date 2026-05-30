from __future__ import annotations

import json
import logging
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.models.product import Product
from backend.models.recommendation import ApprovalQueue

logger = logging.getLogger(__name__)

LOW_STOCK_THRESHOLD = 10
EXPIRY_WARNING_DAYS = 30


async def get_stock_status(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    result = await db.execute(
        text("""
            SELECT
                COUNT(*) FILTER (WHERE is_active)                                        AS total_active,
                COUNT(*) FILTER (WHERE is_active AND stock_qty = 0)                      AS out_of_stock,
                COUNT(*) FILTER (WHERE is_active AND stock_qty > 0 AND stock_qty <= :low) AS low_stock,
                COUNT(*) FILTER (
                    WHERE is_active
                      AND expiry_date IS NOT NULL
                      AND expiry_date <= CURRENT_DATE + :exp_days * INTERVAL '1 day'
                      AND expiry_date > CURRENT_DATE
                )                                                                         AS expiring_soon,
                COALESCE(SUM(stock_qty) FILTER (WHERE is_active), 0)                     AS total_units
            FROM products
            WHERE shop_id = CAST(:shop_id AS uuid)
        """),
        {"shop_id": str(shop_id), "low": LOW_STOCK_THRESHOLD, "exp_days": EXPIRY_WARNING_DAYS},
    )
    row = dict(result.mappings().one())
    return {
        "total_active": int(row["total_active"]),
        "out_of_stock": int(row["out_of_stock"]),
        "low_stock": int(row["low_stock"]),
        "expiring_soon": int(row["expiring_soon"]),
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
        }
        for p in products
        if include_out_of_stock or p.stock_qty > 0
    ]


async def get_expiring_products(
    db: AsyncSession,
    shop_id: UUID,
    days_ahead: int = EXPIRY_WARNING_DAYS,
) -> list[dict[str, Any]]:
    cutoff = date.today() + timedelta(days=days_ahead)
    q = (
        select(Product)
        .where(
            Product.shop_id == shop_id,
            Product.is_active.is_(True),
            Product.expiry_date.is_not(None),
            Product.expiry_date <= cutoff,
            Product.expiry_date > date.today(),
        )
        .order_by(Product.expiry_date.asc())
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
            "expiry_date": p.expiry_date.isoformat() if p.expiry_date else None,
            "days_until_expiry": (p.expiry_date - date.today()).days if p.expiry_date else None,
            "price": str(p.price),
            "sales_count": p.sales_count,
        }
        for p in products
    ]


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
    return {"product_id": str(product_id), "old_qty": old_qty, "new_qty": new_qty}


async def generate_reorder_suggestions(
    db: AsyncSession,
    shop_id: UUID,
    requested_by_id: UUID,
) -> dict[str, Any]:
    """Use Groq to generate inventory suggestions and queue them for approval."""
    low_stock = await get_low_stock_products(db, shop_id, threshold=LOW_STOCK_THRESHOLD)
    expiring = await get_expiring_products(db, shop_id)

    if not low_stock and not expiring:
        return {"created": 0, "message": "No inventory issues detected — all products are well-stocked."}

    prompt = _build_suggestion_prompt(low_stock, expiring)
    raw = await _call_groq(prompt)

    suggestions = _parse_suggestions(raw, low_stock, expiring)

    # Deduplicate against existing pending suggestions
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
        "Return ONLY a JSON array. Each item must have these exact keys:",
        '  product_id, product_name, action_type ("reorder"|"discount_expiring"|"write_off"), priority ("low"|"normal"|"high"|"critical"), summary (one sentence), recommended_qty (integer or null), discount_pct (integer 0-80 or null), reasoning (1-2 sentences)',
        "",
    ]

    if low_stock:
        lines.append("=== LOW / OUT-OF-STOCK PRODUCTS ===")
        for p in low_stock[:20]:
            status = "OUT OF STOCK" if p["stock_qty"] == 0 else f"only {p['stock_qty']} left"
            lines.append(
                f"- {p['name']} (ID: {p['id']}) | {status} | sold {p['sales_count']} total | price {p['price']} BDT"
            )

    if expiring:
        lines.append("\n=== EXPIRING PRODUCTS ===")
        for p in expiring[:20]:
            lines.append(
                f"- {p['name']} (ID: {p['id']}) | expires in {p['days_until_expiry']} days | stock: {p['stock_qty']} | sold {p['sales_count']} total"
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

    # Rule-based fallback when Groq is unavailable or parse fails
    result = []
    for p in low_stock:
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
    for p in expiring:
        days = p["days_until_expiry"]
        disc = 30 if days > 14 else (50 if days > 7 else 70)
        result.append({
            "action_type": "discount_expiring",
            "priority": "high" if days <= 14 else "normal",
            "summary": f"Discount {p['name']} by {disc}% — expires in {days} days with {p['stock_qty']} units",
            "details": {
                "product_id": p["id"],
                "product_name": p["name"],
                "expiry_date": p["expiry_date"],
                "days_until_expiry": days,
                "current_stock": p["stock_qty"],
                "discount_pct": disc,
                "reasoning": f"Product expires in {days} days. Discounting to clear stock.",
            },
        })
    return result
