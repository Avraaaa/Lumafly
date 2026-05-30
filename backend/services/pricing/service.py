from __future__ import annotations

import csv
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.competitor import CompetitorProduct, Platform, PriceSnapshot
from backend.models.product import Product
from backend.models.recommendation import ApprovalQueue, Recommendation, VarianceScore

ROOT_DIR = Path(__file__).resolve().parents[3]
SEEDED_COMPETITOR_DIR = ROOT_DIR / "scraper demo"
SCRAPED_PRICES_CSV = SEEDED_COMPETITOR_DIR / "demo_competitor_scraped_prices.csv"
PRICE_HISTORY_CSV = SEEDED_COMPETITOR_DIR / "demo_competitor_price_history.csv"

SAFE_VARIANCE_PCT = Decimal("15")
CRITICAL_VARIANCE_PCT = Decimal("40")
MIN_MARGIN_PCT = Decimal("15")
MONEY = Decimal("0.01")


@dataclass(frozen=True)
class ProductMarketSummary:
    product_id: UUID
    sku: str | None
    product_name: str
    category: str | None
    our_price: Decimal
    cost_price: Decimal | None
    stock_qty: int
    sales_count: int
    competitor_count: int
    market_min_price: Decimal | None
    market_avg_price: Decimal | None
    market_max_price: Decimal | None
    cheapest_competitor: str | None
    our_vs_market_avg_pct: Decimal | None
    variance_score: Decimal | None
    variance_tier: str
    suggested_action: str


def money(value: Decimal | int | str | None) -> Decimal:
    return Decimal(value or "0").quantize(MONEY, rounding=ROUND_HALF_UP)


def pct(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def parse_decimal(value: str | None) -> Decimal | None:
    if value is None or value == "":
        return None
    return Decimal(value)


def parse_datetime(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def stock_status_to_bool(value: str | None) -> bool:
    return value != "out_of_stock"


def classify_variance(score: Decimal | None) -> str:
    if score is None:
        return "safe"
    if score < SAFE_VARIANCE_PCT:
        return "safe"
    if score <= CRITICAL_VARIANCE_PCT:
        return "opportunity"
    return "critical"


def classify_suggested_action(
    our_vs_market_avg_pct: Decimal | None,
    variance_tier: str,
) -> str:
    if our_vs_market_avg_pct is None or variance_tier == "safe":
        return "monitor"
    if our_vs_market_avg_pct > 0:
        return "reduce_price"
    return "increase_price"


def estimate_price_impact(
    *,
    current_price: Decimal,
    proposed_price: Decimal,
    cost_price: Decimal | None,
    baseline_units: int,
) -> dict[str, Any]:
    if current_price <= 0:
        raise ValueError("Current price must be greater than zero")
    if proposed_price <= 0:
        raise ValueError("Proposed price must be greater than zero")

    units = max(1, baseline_units)
    price_delta_pct = (proposed_price - current_price) / current_price
    demand_multiplier = Decimal("1") - (price_delta_pct * Decimal("0.8"))
    demand_multiplier = max(Decimal("0.50"), min(Decimal("1.50"), demand_multiplier))
    estimated_units = max(1, int((Decimal(units) * demand_multiplier).to_integral_value(rounding=ROUND_HALF_UP)))
    current_revenue = money(current_price * units)
    projected_revenue = money(proposed_price * estimated_units)
    unit_cost = cost_price or Decimal("0")
    current_margin = money((current_price - unit_cost) * units)
    projected_margin = money((proposed_price - unit_cost) * estimated_units)
    margin_pct = Decimal("0")
    if proposed_price > 0:
        margin_pct = pct(((proposed_price - unit_cost) / proposed_price) * Decimal("100"))

    warnings: list[str] = []
    if cost_price is not None and margin_pct < MIN_MARGIN_PCT:
        warnings.append("Projected gross margin is below 15%.")
    if projected_margin < current_margin:
        warnings.append("Projected gross margin is lower than the current baseline.")

    return {
        "baseline_units": units,
        "estimated_units": estimated_units,
        "demand_multiplier": pct(demand_multiplier),
        "current_revenue": current_revenue,
        "projected_revenue": projected_revenue,
        "revenue_delta": money(projected_revenue - current_revenue),
        "current_margin": current_margin,
        "projected_margin": projected_margin,
        "margin_delta": money(projected_margin - current_margin),
        "projected_margin_pct": margin_pct,
        "warnings": warnings,
    }


def build_pricing_suggestion(summary: ProductMarketSummary) -> dict[str, Any] | None:
    if summary.market_avg_price is None or summary.our_vs_market_avg_pct is None:
        return None
    if summary.variance_tier == "safe":
        return None

    if summary.our_vs_market_avg_pct > 0:
        proposed = money(summary.market_avg_price * Decimal("0.98"))
        action_type = "reduce_price"
        verb = "Reduce"
        reason = "Current price is above the competitor average."
    else:
        proposed = money(summary.market_avg_price * Decimal("0.97"))
        action_type = "increase_price"
        verb = "Increase"
        reason = "Current price is materially below the competitor average."

    if summary.cost_price is not None:
        min_profitable_price = money(summary.cost_price / (Decimal("1") - (MIN_MARGIN_PCT / Decimal("100"))))
        if proposed < min_profitable_price:
            proposed = min_profitable_price

    impact = estimate_price_impact(
        current_price=summary.our_price,
        proposed_price=proposed,
        cost_price=summary.cost_price,
        baseline_units=summary.sales_count or 30,
    )
    priority = "critical" if summary.variance_tier == "critical" else "high"

    return {
        "action_type": action_type,
        "priority": priority,
        "summary": f"{verb} {summary.product_name} to BDT {proposed} based on competitor pricing.",
        "details": {
            "product_id": str(summary.product_id),
            "product_name": summary.product_name,
            "sku": summary.sku,
            "current_price": str(summary.our_price),
            "recommended_price": str(proposed),
            "market_avg_price": str(summary.market_avg_price),
            "market_min_price": str(summary.market_min_price) if summary.market_min_price is not None else None,
            "market_max_price": str(summary.market_max_price) if summary.market_max_price is not None else None,
            "variance_score": str(summary.variance_score or Decimal("0")),
            "variance_tier": summary.variance_tier,
            "competitor_count": summary.competitor_count,
            "expected_revenue_delta": str(impact["revenue_delta"]),
            "expected_margin_delta": str(impact["margin_delta"]),
            "warnings": impact["warnings"],
            "reasoning": reason,
        },
    }


async def load_seeded_competitor_data(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    if not SCRAPED_PRICES_CSV.exists() or not PRICE_HISTORY_CSV.exists():
        raise FileNotFoundError("Seeded competitor CSV files were not found")

    product_ids = {
        product_id
        for product_id in (
            await db.execute(select(Product.id).where(Product.shop_id == shop_id))
        ).scalars().all()
    }
    if not product_ids:
        return {"platforms": 0, "competitor_products": 0, "price_snapshots": 0, "variance_scores": 0}

    competitor_ids = select(CompetitorProduct.id).where(CompetitorProduct.product_id.in_(product_ids))
    await db.execute(delete(PriceSnapshot).where(PriceSnapshot.competitor_product_id.in_(competitor_ids)))
    await db.execute(delete(VarianceScore).where(VarianceScore.product_id.in_(product_ids)))
    await db.execute(delete(CompetitorProduct).where(CompetitorProduct.product_id.in_(product_ids)))
    await db.flush()

    platform_rows: dict[str, Platform] = {}
    existing_platforms = (await db.execute(select(Platform))).scalars().all()
    for platform in existing_platforms:
        platform_rows[platform.name] = platform

    scraped_rows = list(read_csv(SCRAPED_PRICES_CSV))
    platform_names = sorted({row["competitor"] for row in scraped_rows if row.get("competitor")})
    created_platforms = 0
    for name in platform_names:
        if name in platform_rows:
            continue
        platform = Platform(name=name, base_url="https://demo-scrape.local", scrape_config={"source": "seeded_demo"})
        db.add(platform)
        platform_rows[name] = platform
        created_platforms += 1
    await db.flush()

    competitors_by_key: dict[tuple[UUID, str], CompetitorProduct] = {}
    inserted_competitors = 0
    inserted_snapshots = 0

    for row in scraped_rows:
        product_id = UUID(row["product_id"])
        if product_id not in product_ids:
            continue
        competitor_sku = row["competitor_sku"]
        platform = platform_rows[row["competitor"]]
        competitor = CompetitorProduct(
            product_id=product_id,
            platform_id=platform.id,
            external_url=row["source_url"],
            external_name=row["competitor_product_name"],
            external_seller=row["seller_name"],
            match_confidence=parse_decimal(row["match_score"]),
            is_verified=True,
        )
        db.add(competitor)
        await db.flush()
        competitors_by_key[(product_id, competitor_sku)] = competitor
        inserted_competitors += 1
        db.add(
            PriceSnapshot(
                competitor_product_id=competitor.id,
                price=money(row["competitor_price_bdt"]),
                original_price=parse_decimal(row["competitor_original_price_bdt"]),
                in_stock=stock_status_to_bool(row["stock_status"]),
                scraped_at=parse_datetime(row["scraped_at"]),
            )
        )
        inserted_snapshots += 1

    for row in read_csv(PRICE_HISTORY_CSV):
        product_id = UUID(row["product_id"])
        competitor = competitors_by_key.get((product_id, row["competitor_sku"]))
        if competitor is None:
            continue
        db.add(
            PriceSnapshot(
                competitor_product_id=competitor.id,
                price=money(row["observed_price_bdt"]),
                original_price=None,
                in_stock=stock_status_to_bool(row["stock_status"]),
                scraped_at=parse_datetime(row["scraped_at"]),
            )
        )
        inserted_snapshots += 1

    await db.flush()
    variance_count = await recompute_variance_scores(db, shop_id)
    return {
        "platforms": created_platforms,
        "competitor_products": inserted_competitors,
        "price_snapshots": inserted_snapshots,
        "variance_scores": variance_count,
    }


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


async def get_market_summaries(db: AsyncSession, shop_id: UUID) -> list[ProductMarketSummary]:
    rows = await get_latest_competitor_rows(db, shop_id)
    grouped: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    products: dict[UUID, Product] = {}
    for row in rows:
        product: Product = row["product"]
        grouped[product.id].append(row)
        products[product.id] = product

    product_result = await db.execute(
        select(Product)
        .where(Product.shop_id == shop_id, Product.is_active.is_(True))
        .order_by(Product.name.asc())
    )
    for product in product_result.scalars().all():
        products[product.id] = product

    summaries: list[ProductMarketSummary] = []
    for product in sorted(products.values(), key=lambda item: item.name.lower()):
        competitor_rows = grouped.get(product.id, [])
        prices = [row["snapshot"].price for row in competitor_rows if row["snapshot"].in_stock]
        avg_price = money(sum(prices) / len(prices)) if prices else None
        min_price = min(prices) if prices else None
        max_price = max(prices) if prices else None
        cheapest_competitor = None
        if min_price is not None:
            cheapest_row = next(row for row in competitor_rows if row["snapshot"].price == min_price)
            cheapest_competitor = cheapest_row["platform"].name
        gap_pct = None
        score = None
        if avg_price and avg_price > 0:
            gap_pct = pct(((product.price - avg_price) / avg_price) * Decimal("100"))
            score = min(Decimal("100"), abs(gap_pct))
        tier = classify_variance(score)
        summaries.append(
            ProductMarketSummary(
                product_id=product.id,
                sku=product.sku,
                product_name=product.name,
                category=product.category,
                our_price=money(product.price),
                cost_price=money(product.cost_price) if product.cost_price is not None else None,
                stock_qty=product.stock_qty,
                sales_count=product.sales_count,
                competitor_count=len(competitor_rows),
                market_min_price=min_price,
                market_avg_price=avg_price,
                market_max_price=max_price,
                cheapest_competitor=cheapest_competitor,
                our_vs_market_avg_pct=gap_pct,
                variance_score=score,
                variance_tier=tier,
                suggested_action=classify_suggested_action(gap_pct, tier),
            )
        )
    return summaries


async def get_latest_competitor_rows(db: AsyncSession, shop_id: UUID) -> list[dict[str, Any]]:
    result = await db.execute(
        select(Product, CompetitorProduct, Platform, PriceSnapshot)
        .join(CompetitorProduct, CompetitorProduct.product_id == Product.id)
        .join(Platform, Platform.id == CompetitorProduct.platform_id)
        .join(PriceSnapshot, PriceSnapshot.competitor_product_id == CompetitorProduct.id)
        .where(Product.shop_id == shop_id, Product.is_active.is_(True))
        .order_by(Product.name.asc(), Platform.name.asc(), PriceSnapshot.scraped_at.desc())
    )
    latest: dict[UUID, dict[str, Any]] = {}
    for product, competitor, platform, snapshot in result.all():
        if competitor.id in latest:
            continue
        latest[competitor.id] = {
            "product": product,
            "competitor": competitor,
            "platform": platform,
            "snapshot": snapshot,
        }
    return list(latest.values())


async def recompute_variance_scores(db: AsyncSession, shop_id: UUID) -> int:
    product_ids = select(Product.id).where(Product.shop_id == shop_id)
    await db.execute(delete(VarianceScore).where(VarianceScore.product_id.in_(product_ids)))
    summaries = await get_market_summaries(db, shop_id)
    count = 0
    for summary in summaries:
        if summary.variance_score is None:
            continue
        db.add(
            VarianceScore(
                product_id=summary.product_id,
                score=summary.variance_score,
                tier=summary.variance_tier,
            )
        )
        count += 1
    await db.flush()
    return count


async def get_pricing_analysis(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    summaries = await get_market_summaries(db, shop_id)
    tracked = [summary for summary in summaries if summary.competitor_count > 0]
    tiers = {"safe": 0, "opportunity": 0, "critical": 0}
    actions = {"monitor": 0, "reduce_price": 0, "increase_price": 0}
    for summary in tracked:
        tiers[summary.variance_tier] += 1
        actions[summary.suggested_action] += 1
    avg_gap = None
    gaps = [summary.our_vs_market_avg_pct for summary in tracked if summary.our_vs_market_avg_pct is not None]
    if gaps:
        avg_gap = pct(sum(gaps) / len(gaps))
    return {
        "summary": {
            "total_products": len(summaries),
            "tracked_products": len(tracked),
            "safe": tiers["safe"],
            "opportunity": tiers["opportunity"],
            "critical": tiers["critical"],
            "avg_market_gap_pct": avg_gap,
            "reduce_price_count": actions["reduce_price"],
            "increase_price_count": actions["increase_price"],
        },
        "items": [serialize_market_summary(summary) for summary in summaries],
    }


async def get_competitor_comparisons(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    rows = await get_latest_competitor_rows(db, shop_id)
    items = []
    for row in rows:
        product: Product = row["product"]
        competitor: CompetitorProduct = row["competitor"]
        platform: Platform = row["platform"]
        snapshot: PriceSnapshot = row["snapshot"]
        gap_pct = None
        if snapshot.price > 0:
            gap_pct = pct(((product.price - snapshot.price) / snapshot.price) * Decimal("100"))
        items.append(
            {
                "product_id": str(product.id),
                "sku": product.sku,
                "product_name": product.name,
                "category": product.category,
                "our_price": money(product.price),
                "platform": platform.name,
                "competitor_name": competitor.external_name,
                "seller_name": competitor.external_seller,
                "competitor_price": money(snapshot.price),
                "competitor_original_price": money(snapshot.original_price) if snapshot.original_price is not None else None,
                "price_gap": money(product.price - snapshot.price),
                "price_gap_pct": gap_pct,
                "match_confidence": competitor.match_confidence,
                "in_stock": snapshot.in_stock,
                "scraped_at": snapshot.scraped_at,
                "source_url": competitor.external_url,
            }
        )
    return {"items": items}


async def list_pricing_suggestions(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    result = await db.execute(
        select(ApprovalQueue)
        .where(
            ApprovalQueue.shop_id == shop_id,
            ApprovalQueue.module == "pricing",
            ApprovalQueue.status == "pending",
        )
        .order_by(ApprovalQueue.created_at.desc())
    )
    return {
        "items": [
            {
                "id": str(item.id),
                "action_type": item.action_type,
                "summary": item.summary,
                "details": item.details,
                "priority": item.priority,
                "created_at": item.created_at.isoformat(),
            }
            for item in result.scalars().all()
        ]
    }


async def generate_pricing_suggestions(
    db: AsyncSession,
    shop_id: UUID,
) -> dict[str, Any]:
    await recompute_variance_scores(db, shop_id)
    summaries = await get_market_summaries(db, shop_id)
    pending_product_ids = await get_pending_pricing_product_ids(db, shop_id)
    latest_variance_ids = await get_latest_variance_ids(db, shop_id)
    created = 0
    skipped = 0

    for summary in summaries:
        if summary.product_id in pending_product_ids:
            skipped += 1
            continue
        suggestion = build_pricing_suggestion(summary)
        if suggestion is None:
            continue
        recommendation = Recommendation(
            shop_id=shop_id,
            product_id=summary.product_id,
            variance_score_id=latest_variance_ids.get(summary.product_id),
            module="pricing",
            type="pricing",
            content=suggestion["details"],
            source_citations={"source": "seeded competitor demo data"},
            priority=suggestion["priority"],
            status="pending",
        )
        db.add(recommendation)
        await db.flush()
        db.add(
            ApprovalQueue(
                shop_id=shop_id,
                recommendation_id=recommendation.id,
                module="pricing",
                action_type=suggestion["action_type"],
                summary=suggestion["summary"],
                details=suggestion["details"],
                priority=suggestion["priority"],
                status="pending",
            )
        )
        created += 1

    await db.flush()
    msg = f"{created} pricing suggestion(s) added to approval queue."
    if skipped:
        msg += f" {skipped} duplicate(s) ignored."
    return {"created": created, "message": msg}


async def clear_pricing_suggestions(db: AsyncSession, shop_id: UUID) -> None:
    """Delete all pending pricing suggestions for the shop."""
    from sqlalchemy import text as _text
    await db.execute(
        _text("""
            DELETE FROM approval_queue
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND module = 'pricing'
              AND status = 'pending'
        """),
        {"shop_id": str(shop_id)},
    )
    await db.flush()


async def get_pending_pricing_product_ids(db: AsyncSession, shop_id: UUID) -> set[UUID]:
    result = await db.execute(
        select(ApprovalQueue.details)
        .where(
            ApprovalQueue.shop_id == shop_id,
            ApprovalQueue.module == "pricing",
            ApprovalQueue.status == "pending",
        )
    )
    product_ids: set[UUID] = set()
    for details in result.scalars().all():
        product_id = details.get("product_id") if isinstance(details, dict) else None
        if product_id:
            product_ids.add(UUID(str(product_id)))
    return product_ids


async def get_latest_variance_ids(db: AsyncSession, shop_id: UUID) -> dict[UUID, UUID]:
    result = await db.execute(
        select(VarianceScore, Product)
        .join(Product, Product.id == VarianceScore.product_id)
        .where(Product.shop_id == shop_id)
        .order_by(VarianceScore.product_id.asc(), VarianceScore.computed_at.desc())
    )
    latest: dict[UUID, UUID] = {}
    for variance, product in result.all():
        if product.id not in latest:
            latest[product.id] = variance.id
    return latest


async def simulate_product_price_change(
    db: AsyncSession,
    shop_id: UUID,
    product_id: UUID,
    proposed_price: Decimal,
) -> dict[str, Any]:
    product = await db.scalar(
        select(Product).where(Product.id == product_id, Product.shop_id == shop_id)
    )
    if product is None:
        raise ValueError("Product not found")
    impact = estimate_price_impact(
        current_price=money(product.price),
        proposed_price=money(proposed_price),
        cost_price=money(product.cost_price) if product.cost_price is not None else None,
        baseline_units=product.sales_count or 30,
    )
    return {
        "product_id": str(product.id),
        "product_name": product.name,
        "current_price": money(product.price),
        "proposed_price": money(proposed_price),
        "cost_price": money(product.cost_price) if product.cost_price is not None else None,
        **impact,
    }


def serialize_market_summary(summary: ProductMarketSummary) -> dict[str, Any]:
    return {
        "product_id": str(summary.product_id),
        "sku": summary.sku,
        "product_name": summary.product_name,
        "category": summary.category,
        "our_price": summary.our_price,
        "cost_price": summary.cost_price,
        "stock_qty": summary.stock_qty,
        "sales_count": summary.sales_count,
        "competitor_count": summary.competitor_count,
        "market_min_price": summary.market_min_price,
        "market_avg_price": summary.market_avg_price,
        "market_max_price": summary.market_max_price,
        "cheapest_competitor": summary.cheapest_competitor,
        "our_vs_market_avg_pct": summary.our_vs_market_avg_pct,
        "variance_score": summary.variance_score,
        "variance_tier": summary.variance_tier,
        "suggested_action": summary.suggested_action,
    }
