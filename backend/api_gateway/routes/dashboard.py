"""
Dashboard route — GET /api/v1/dashboard/overview
Returns aggregated market health summary for the authenticated shop.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from database.connection import get_db
from api_gateway.auth import get_current_user
from services.ingest.models import User, Product
from services.scoring.elasticity import score_product_list
from services.scraper.mock_loader import get_all_mock_products

router = APIRouter(prefix="/api/v1/dashboard", tags=["Dashboard"])


@router.get("/overview")
async def get_dashboard_overview(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Market health summary for the shop.

    Returns:
      - total_products: int
      - tier_breakdown: {safe, opportunity, critical} counts + percentages
      - avg_score: float (0-100)
      - critical_products: list of top-5 critical products (name, variance_pct, score)
      - market_snapshot: category-level competitor price averages from mock data
    """
    # Fetch shop products
    stmt = select(Product).where(
        Product.shop_id == current_user.shop_id,
        Product.is_active == True,
    )
    result = await db.execute(stmt)
    products = result.scalars().all()

    total = len(products)

    if total == 0:
        return {
            "total_products": 0,
            "tier_breakdown": {"safe": 0, "opportunity": 0, "critical": 0},
            "avg_score": None,
            "critical_products": [],
            "market_snapshot": _build_market_snapshot(),
        }

    product_dicts = [
        {"id": str(p.id), "name": p.name, "price": float(p.price), "category": p.category}
        for p in products
    ]

    scored = score_product_list(product_dicts)

    tier_counts = {"safe": 0, "opportunity": 0, "critical": 0}
    total_score = 0.0
    critical_list = []

    # Build quick lookup for sme_price
    price_by_id = {p["id"]: p["price"] for p in product_dicts}

    for s in scored:
        tier = s.get("tier", "safe")
        tier_counts[tier] = tier_counts.get(tier, 0) + 1
        total_score += s.get("score", 100.0)
        if tier == "critical":
            pid = s.get("product_id")
            critical_list.append({
                "product_id": pid,
                "product_name": s.get("product_name"),
                "sme_price": price_by_id.get(pid),
                "market_avg": s.get("market_avg"),
                "variance_pct": s.get("variance_pct"),
                "score": s.get("score"),
            })


    avg_score = round(total_score / total, 2)

    # Sort critical by worst variance first
    critical_list.sort(key=lambda x: abs(x.get("variance_pct") or 0), reverse=True)

    tier_breakdown = {
        tier: {
            "count": count,
            "pct": round(count / total * 100, 1) if total > 0 else 0,
        }
        for tier, count in tier_counts.items()
    }

    return {
        "total_products": total,
        "tier_breakdown": tier_breakdown,
        "avg_score": avg_score,
        "critical_products": critical_list[:5],
        "market_snapshot": _build_market_snapshot(),
    }


def _build_market_snapshot() -> dict:
    """Category-level average prices from mock Daraz data."""
    all_products = get_all_mock_products()
    categories: dict = {}
    for p in all_products:
        cat = p.get("category", "other")
        if cat not in categories:
            categories[cat] = {"prices": [], "count": 0}
        categories[cat]["prices"].append(float(p["price"]))
        categories[cat]["count"] += 1

    snapshot = {}
    for cat, data in categories.items():
        prices = data["prices"]
        snapshot[cat] = {
            "avg_price": round(sum(prices) / len(prices), 2),
            "min_price": round(min(prices), 2),
            "max_price": round(max(prices), 2),
            "product_count": data["count"],
        }
    return snapshot
