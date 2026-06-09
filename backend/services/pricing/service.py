from __future__ import annotations

import csv
from collections import defaultdict
from dataclasses import dataclass
from datetime import date as _date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select, text as _sql_text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.competitor import CompetitorProduct, Platform, PriceSnapshot
from backend.models.product import Product
from backend.models.recommendation import ApprovalQueue, Recommendation, VarianceScore
from backend.services.analytics.service import get_product_behavior_signals

ROOT_DIR = Path(__file__).resolve().parents[3]
SEEDED_COMPETITOR_DIR = ROOT_DIR / "scraper demo"
SCRAPED_PRICES_CSV = SEEDED_COMPETITOR_DIR / "demo_competitor_scraped_prices.csv"
PRICE_HISTORY_CSV = SEEDED_COMPETITOR_DIR / "demo_competitor_price_history.csv"

# Tier thresholds: gap = (our_price - market_avg) / market_avg * 100
# positive gap → we are MORE expensive than market
# negative gap → we are CHEAPER than market
SAFE_THRESHOLD_PCT = Decimal("10")       # abs(gap) < 10% → competitive/safe
CRITICAL_THRESHOLD_PCT = Decimal("25")   # abs(gap) >= 25% → critical situation
MIN_MARGIN_PCT = Decimal("15")
MIN_MATCH_CONFIDENCE = Decimal("0.70")   # exclude weak competitor matches
LOW_CONFIDENCE_MIN_COMPETITORS = 2       # need at least 2 valid competitors for reliable score
MONEY = Decimal("0.01")

# Behavioral friction signal thresholds
HIGH_VIEWS_THRESHOLD = 50          # 30-day views considered "high"
LOW_CART_RATE_THRESHOLD = 0.05     # view-to-cart < 5% signals conversion friction
PRICE_QUESTION_THRESHOLD = 3       # min price-topic chat mentions to confirm price friction

_PRICE_KEYWORDS = {"price", "দাম", "cost", "expensive", "cheap", "discount", "offer", "rate", "কত", "মূল্য"}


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
    expiry_date: _date | None
    shelf_life_days: int | None
    competitor_count: int
    valid_competitor_count: int  # competitors passing confidence + in-stock filters
    market_min_price: Decimal | None
    market_avg_price: Decimal | None
    market_median_price: Decimal | None
    market_max_price: Decimal | None
    cheapest_competitor: str | None
    our_vs_market_avg_pct: Decimal | None
    variance_score: Decimal | None
    variance_tier: str
    suggested_action: str


@dataclass(frozen=True)
class CustomerBehaviorSignals:
    views_30d: int
    view_to_cart_rate: float | None
    cart_to_checkout_rate: float | None
    price_question_count: int
    friction_signal: str  # "price_friction" | "page_trust_issue" | "none"
    rating: Decimal | None
    review_count: int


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


def compute_median(prices: list[Decimal]) -> Decimal | None:
    if not prices:
        return None
    sorted_prices = sorted(prices)
    n = len(sorted_prices)
    if n % 2 == 1:
        return sorted_prices[n // 2]
    return money((sorted_prices[n // 2 - 1] + sorted_prices[n // 2]) / 2)


def classify_tier(gap_pct: Decimal | None, valid_count: int) -> str:
    """Directional tier from signed gap_pct = (our_price - market_avg) / market_avg * 100.

    Positive gap  → we are more expensive than market.
    Negative gap  → we are cheaper than market.
    """
    if valid_count < LOW_CONFIDENCE_MIN_COMPETITORS:
        return "low_confidence"
    if gap_pct is None:
        return "safe"
    if gap_pct >= CRITICAL_THRESHOLD_PCT:
        return "critical_overpriced"
    if gap_pct >= SAFE_THRESHOLD_PCT:
        return "overpriced"
    if gap_pct <= -CRITICAL_THRESHOLD_PCT:
        return "critical_underpriced"
    if gap_pct <= -SAFE_THRESHOLD_PCT:
        return "underpriced"
    return "safe"


def classify_suggested_action(gap_pct: Decimal | None, variance_tier: str) -> str:
    if variance_tier == "low_confidence":
        return "review_matches"
    if gap_pct is None or variance_tier == "safe":
        return "hold_price"
    if gap_pct > 0:
        return "reduce_price"
    return "increase_price"


SIMULATION_WINDOW_UNITS = 30  # demo fallback monthly demand estimate

# Stepped candidate price moves tried during suggestion generation (% from current price)
CANDIDATE_STEPS = [Decimal("5"), Decimal("10"), Decimal("15")]

DIAGNOSIS_LABELS = {
    "critical_overpriced": "Your price is noticeably higher than most competitors — customers shopping around will likely choose a cheaper option.",
    "overpriced": "Your price is a bit above the market average. You may be losing sales to lower-priced competitors.",
    "underpriced": "Your price is lower than most competitors. You could be making more profit without losing customers.",
    "critical_underpriced": "Your price is well below the market average. There is a strong opportunity to increase your profit margin.",
}

# Inventory verdict thresholds
LOW_STOCK_THRESHOLD = 10                  # fewer than 10 units = low stock
OVERSTOCK_MULTIPLIER = 3                  # stock > 3× monthly window = overstock risk
EXPIRY_RISK_DAYS = 60                     # expiry within 60 days = urgent
SIGNIFICANT_VOLUME_DROP_PCT = Decimal("30")  # >30% unit reduction = volume-risky


def build_inventory_verdict(
    *,
    impact: dict[str, Any],
    current_price: Decimal,
    proposed_price: Decimal,
    stock_qty: int,
    expiry_date: _date | None,
    shelf_life_days: int | None,
    baseline_units: int,
) -> dict[str, Any]:
    """Classify the inventory risk/opportunity of the proposed price change.

    Returns verdict string, prose explanation, and inventory metrics so the
    frontend can render them without further calculations.
    """
    projected_units: int = impact["estimated_units"]
    revenue_delta: Decimal = impact["revenue_delta"]
    margin_delta: Decimal = impact["margin_delta"]
    projected_margin_pct: Decimal = impact["projected_margin_pct"]
    price_going_up: bool = proposed_price > current_price

    # Unit change vs baseline window
    unit_delta: int = projected_units - baseline_units  # negative = fewer sold
    unit_change_pct = (
        pct(Decimal(unit_delta) / Decimal(baseline_units) * Decimal("100"))
        if baseline_units > 0
        else Decimal("0")
    )
    unsold_increase = max(0, -unit_delta)  # extra units left unsold vs baseline

    # Sales velocity (units / day on 30-day basis)
    daily_rate_current = Decimal(baseline_units) / Decimal("30") if baseline_units > 0 else Decimal("0")
    daily_rate_projected = Decimal(projected_units) / Decimal("30") if projected_units > 0 else Decimal("0")

    days_to_clear_current: int | None = (
        int(Decimal(stock_qty) / daily_rate_current)
        if daily_rate_current > 0 and stock_qty > 0
        else None
    )
    days_to_clear_projected: int | None = (
        int(Decimal(stock_qty) / daily_rate_projected)
        if daily_rate_projected > 0 and stock_qty > 0
        else None
    )

    # Expiry signals
    today = _date.today()
    days_until_expiry: int | None = (expiry_date - today).days if expiry_date else None
    expiry_risk = days_until_expiry is not None and days_until_expiry <= EXPIRY_RISK_DAYS
    wont_clear_before_expiry = (
        days_to_clear_projected is not None
        and days_until_expiry is not None
        and days_to_clear_projected > days_until_expiry
    )

    # Stock level signals
    is_no_stock = stock_qty == 0
    is_low_stock = 0 < stock_qty <= LOW_STOCK_THRESHOLD
    is_high_stock = stock_qty >= baseline_units * OVERSTOCK_MULTIPLIER

    # Quality signals
    significant_drop = unit_change_pct <= -SIGNIFICANT_VOLUME_DROP_PCT
    profit_improves = margin_delta > 0
    below_margin_floor = projected_margin_pct < MIN_MARGIN_PCT

    # --- Verdict classification (priority-ordered) ---
    if below_margin_floor:
        verdict = "unsafe_low_margin"
        explanation = (
            f"Unsafe: the proposed price puts gross margin at {projected_margin_pct:.1f}%, "
            f"below the {MIN_MARGIN_PCT:.0f}% minimum floor. "
            "Do not apply without reviewing the cost structure."
        )
    elif expiry_risk and price_going_up and wont_clear_before_expiry:
        verdict = "bad_for_overstock_expiry"
        explanation = (
            f"Expiry risk: product expires in {days_until_expiry} day(s) but at the projected "
            f"rate it would take ~{days_to_clear_projected} day(s) to clear stock. "
            "Raising price when expiry is near risks unsold, expired inventory."
        )
    elif is_high_stock and price_going_up and significant_drop:
        verdict = "bad_for_overstock"
        explanation = (
            f"Overstock risk: {stock_qty} units in stock would take ~{days_to_clear_projected} day(s) "
            f"to clear at the projected rate (vs ~{days_to_clear_current} at current rate). "
            f"Raising price reduces projected sales by {unsold_increase} units; not recommended with high stock."
        )
    elif profit_improves and significant_drop and not is_high_stock and not expiry_risk:
        verdict = "profit_positive_volume_risky"
        low_stock_note = (
            " Low stock means limited downside — raising price here captures margin efficiently."
            if is_low_stock
            else " Monitor inventory turnover: fewer units sold means slower stock rotation."
        )
        explanation = (
            f"Profit-positive but volume-risky. "
            f"Raising price improves gross profit (BDT {margin_delta:+.2f}), "
            f"but projected sales drop by {unsold_increase} unit(s) ({abs(unit_change_pct):.0f}%). "
            "Good for margin optimization, not ideal if the goal is inventory clearance."
            + low_stock_note
        )
    elif not price_going_up and margin_delta < 0 and revenue_delta >= 0:
        verdict = "revenue_positive_margin_risky"
        explanation = (
            "Revenue-positive but margin-risky. "
            f"Lowering price projects +{abs(unit_delta)} more unit(s) and positive revenue impact, "
            f"but gross profit drops by BDT {abs(margin_delta):.2f}. "
            "Consider if volume or cashflow is the current priority."
        )
    elif not price_going_up and is_high_stock:
        verdict = "good_for_clearance"
        clear_note = (
            f"Estimated days to clear drops from {days_to_clear_current} to {days_to_clear_projected}."
            if days_to_clear_current and days_to_clear_projected
            else "Higher volume helps move excess inventory."
        )
        explanation = (
            f"Good for inventory clearance. "
            f"Lowering price projects {projected_units} unit(s) sold vs {baseline_units} baseline, "
            f"helping clear {stock_qty} units of stock. "
            + clear_note
        )
    elif profit_improves:
        verdict = "good_for_profit"
        if is_no_stock:
            explanation = (
                "No stock on hand — price change affects future orders only. "
                f"Gross profit improves by BDT {margin_delta:.2f} per 30-unit window."
            )
        elif is_low_stock:
            explanation = (
                f"Good for profit optimization. Stock is low ({stock_qty} units) so raising price "
                f"captures margin with minimal clearance risk. "
                f"Gross profit improves by BDT {margin_delta:.2f}."
            )
        else:
            explanation = (
                f"Good for profit optimization. "
                f"Gross profit improves by BDT {margin_delta:.2f} "
                f"with {unit_delta:+d} unit change in the 30-day window. "
                "No significant inventory or expiry risk detected."
            )
    else:
        verdict = "neutral_tradeoff"
        explanation = (
            f"Mixed impact: revenue {revenue_delta:+.2f} BDT, gross profit {margin_delta:+.2f} BDT. "
            f"Projected units: {projected_units} vs {baseline_units} baseline. "
            "Review against current stock levels and business priority (margin vs volume)."
        )

    return {
        "verdict": verdict,
        "verdict_explanation": explanation,
        "stock_qty": stock_qty,
        "expiry_date": expiry_date.isoformat() if expiry_date else None,
        "shelf_life_days": shelf_life_days,
        "days_until_expiry": days_until_expiry,
        "expiry_risk": expiry_risk,
        "is_low_stock": is_low_stock,
        "is_high_stock": is_high_stock,
        "unit_delta": unit_delta,
        "unit_change_pct": unit_change_pct,
        "unsold_increase": unsold_increase,
        "days_to_clear_current": days_to_clear_current,
        "days_to_clear_projected": days_to_clear_projected,
    }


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

    revenue_delta = money(projected_revenue - current_revenue)
    margin_delta = money(projected_margin - current_margin)
    revenue_delta_pct = pct((revenue_delta / current_revenue) * Decimal("100")) if current_revenue != 0 else Decimal("0")
    margin_delta_pct = pct((margin_delta / current_margin) * Decimal("100")) if current_margin != 0 else Decimal("0")

    price_going_up = proposed_price > current_price
    warnings: list[str] = []

    if unit_cost > 0 and proposed_price <= unit_cost:
        warnings.append(
            f"Proposed price (৳{proposed_price}) is at or below cost (৳{unit_cost}), creating zero or negative gross profit."
        )
    elif cost_price is not None and margin_pct < MIN_MARGIN_PCT:
        warnings.append(
            f"Projected gross margin ({margin_pct:.1f}%) is below the {MIN_MARGIN_PCT:.0f}% minimum floor."
        )

    if revenue_delta < 0:
        if price_going_up:
            warnings.append(
                "Raising the price reduces projected revenue because the demand drop exceeds the per-unit price gain."
            )
        else:
            warnings.append(
                "Lowering the price reduces projected revenue because the unit volume increase does not offset the price decrease."
            )

    if margin_delta < 0 and not (unit_cost > 0 and proposed_price <= unit_cost):
        if price_going_up:
            warnings.append(
                "Gross profit decreases because the higher price reduces unit volume significantly."
            )
        else:
            warnings.append(
                "Gross profit decreases because the proposed price is too close to cost — volume gains do not compensate."
            )

    demand_change_pct = pct((demand_multiplier - Decimal("1")) * Decimal("100"))

    return {
        "baseline_units": units,
        "simulation_window": f"{units} units · 30-day window",
        "estimated_units": estimated_units,
        "demand_multiplier": pct(demand_multiplier),
        "demand_change_pct": demand_change_pct,
        "current_revenue": current_revenue,
        "projected_revenue": projected_revenue,
        "revenue_delta": revenue_delta,
        "revenue_delta_pct": revenue_delta_pct,
        "current_margin": current_margin,
        "projected_margin": projected_margin,
        "margin_delta": margin_delta,
        "margin_delta_pct": margin_delta_pct,
        "projected_margin_pct": margin_pct,
        "warnings": warnings,
    }


def _score_candidate(
    impact: dict[str, Any],
    inventory_result: dict[str, Any],
    price_going_up: bool,
) -> int:
    """Score 0–3 indicating how beneficial a candidate price is.

    Direction matters:
    - Price raise: reward revenue OR gross profit improvement.
    - Price cut: only reward if gross profit improves, OR inventory clearance justifies it.
      Revenue gain from a price cut at the expense of gross profit is not worth recommending.

    3 = both revenue and gross profit improve meaningfully
    2 = gross profit improves (even if revenue is slightly down)
    1 = price raise with revenue improvement, OR clearance benefit for price cut
    0 = no meaningful business benefit
    """
    if inventory_result["verdict"] == "unsafe_low_margin":
        return 0
    revenue_delta: Decimal = impact["revenue_delta"]
    margin_delta: Decimal = impact["margin_delta"]
    if revenue_delta < 0 and margin_delta < 0:
        if price_going_up:
            return 0
        meaningful_clearance = bool(inventory_result.get("expiry_risk"))
        return 1 if meaningful_clearance else 0

    rev_delta_pct: Decimal = impact["revenue_delta_pct"]
    margin_delta: Decimal = impact["margin_delta"]
    margin_delta_pct: Decimal = impact["margin_delta_pct"]
    verdict = inventory_result["verdict"]
    rev_improves = rev_delta_pct > Decimal("1")
    margin_improves = margin_delta > 0 and margin_delta_pct > Decimal("1")
    if rev_improves and margin_improves:
        return 3
    if margin_improves:
        return 2
    # For price raises: revenue improvement alone is a valid goal
    if price_going_up and rev_improves:
        return 1
    # For price cuts: only inventory clearance justifies accepting margin loss
    if not price_going_up and verdict == "good_for_clearance":
        return 1
    return 0


def _select_best_candidate(
    *,
    current_price: Decimal,
    direction: str,  # "reduce" or "increase"
    cost_price: Decimal | None,
    stock_qty: int,
    expiry_date: _date | None,
    shelf_life_days: int | None,
    baseline_units: int,
) -> tuple[Decimal, dict[str, Any], dict[str, Any], int] | None:
    """Try each CANDIDATE_STEPS % move in `direction`.

    Returns (price, impact, inventory, score) for the highest-scoring candidate
    that scores > 0, or None if every candidate scores 0.
    Smallest step wins ties (most conservative change preferred).
    """
    best: tuple[Decimal, dict[str, Any], dict[str, Any], int] | None = None
    best_score = 0

    for step in CANDIDATE_STEPS:
        if direction == "reduce":
            candidate = money(current_price * (Decimal("1") - step / Decimal("100")))
        else:
            candidate = money(current_price * (Decimal("1") + step / Decimal("100")))

        # Apply cost floor guardrail — never go below cost + minimum margin
        if cost_price is not None:
            min_profitable = money(cost_price / (Decimal("1") - (MIN_MARGIN_PCT / Decimal("100"))))
            if candidate < min_profitable:
                candidate = min_profitable

        if candidate == current_price:
            continue

        try:
            impact = estimate_price_impact(
                current_price=current_price,
                proposed_price=candidate,
                cost_price=cost_price,
                baseline_units=baseline_units,
            )
            inv = build_inventory_verdict(
                impact=impact,
                current_price=current_price,
                proposed_price=candidate,
                stock_qty=stock_qty,
                expiry_date=expiry_date,
                shelf_life_days=shelf_life_days,
                baseline_units=impact["baseline_units"],
            )
        except ValueError:
            continue

        score = _score_candidate(impact, inv, price_going_up=direction == "increase")
        if score > best_score:
            best_score = score
            best = (candidate, impact, inv, score)

    return best  # None if best_score remained 0


def _select_best_candidate_v2(
    *,
    current_price: Decimal,
    direction: str,
    market_reference_price: Decimal | None,
    cost_price: Decimal | None,
    stock_qty: int,
    expiry_date: _date | None,
    shelf_life_days: int | None,
    baseline_units: int,
) -> tuple[Decimal, dict[str, Any], dict[str, Any], int] | None:
    """Try current, stepped moves, partial market move, and margin floor."""
    candidates: set[Decimal] = {current_price}
    for step in CANDIDATE_STEPS:
        multiplier = (
            Decimal("1") - step / Decimal("100")
            if direction == "reduce"
            else Decimal("1") + step / Decimal("100")
        )
        candidates.add(money(current_price * multiplier))

    if market_reference_price is not None:
        halfway_to_market = money((current_price + market_reference_price) / 2)
        if direction == "reduce" and halfway_to_market < current_price:
            candidates.add(halfway_to_market)
        if direction == "increase" and halfway_to_market > current_price:
            candidates.add(halfway_to_market)

    if cost_price is not None:
        safe_margin_price = money(cost_price / (Decimal("1") - (MIN_MARGIN_PCT / Decimal("100"))))
        if direction == "increase" and safe_margin_price > current_price:
            candidates.add(safe_margin_price)

    best: tuple[Decimal, dict[str, Any], dict[str, Any], int] | None = None
    best_score = 0
    for candidate in sorted(candidates, key=lambda value: abs(value - current_price)):
        if cost_price is not None:
            min_profitable = money(cost_price / (Decimal("1") - (MIN_MARGIN_PCT / Decimal("100"))))
            if candidate < min_profitable:
                candidate = min_profitable
        if candidate == current_price:
            continue

        try:
            impact = estimate_price_impact(
                current_price=current_price,
                proposed_price=candidate,
                cost_price=cost_price,
                baseline_units=baseline_units,
            )
            inventory = build_inventory_verdict(
                impact=impact,
                current_price=current_price,
                proposed_price=candidate,
                stock_qty=stock_qty,
                expiry_date=expiry_date,
                shelf_life_days=shelf_life_days,
                baseline_units=impact["baseline_units"],
            )
        except ValueError:
            continue

        score = _score_candidate(impact, inventory, price_going_up=direction == "increase")
        if score > best_score:
            best_score = score
            best = (candidate, impact, inventory, score)

    return best


def build_pricing_suggestion(
    summary: ProductMarketSummary,
    *,
    baseline_units: int | None = None,
    demand_source: str = "demo_default",
    customer_signals: CustomerBehaviorSignals | None = None,
) -> dict[str, Any] | None:
    """Return a structured suggestion dict, or None if tier is safe/low_confidence.

    Tries stepped candidate prices (5–25% from current) and selects the one with
    the best impact score. If no candidate improves business metrics, returns a
    monitoring suggestion (should_recommend=False) that goes to Recommendations
    only, not the approval queue.
    """
    tier = summary.variance_tier
    if tier == "safe":
        return None
    if summary.market_avg_price is None or summary.our_vs_market_avg_pct is None:
        return None
    if tier == "low_confidence":
        return {
            "should_recommend": False,
            "action_type": "review_competitor_match",
            "priority": "normal",
            "summary": f"Review competitor matches for {summary.product_name}",
            "details": {
                "product_id": str(summary.product_id),
                "product_name": summary.product_name,
                "sku": summary.sku,
                "current_price": str(summary.our_price),
                "recommended_price": None,
                "variance_tier": "weak_match",
                "diagnosis": "We don't have enough reliable competitor data yet to suggest a price change for this product.",
                "proposed_action": "Check that the right competitor products are being compared before making any price changes.",
                "objective": "competitor_match_review",
                "should_recommend": False,
                "rejection_reason": "Not enough verified competitor data to make an automatic recommendation.",
                "confidence": "low",
                "reasoning": "There is a price difference vs. competitors, but the comparison data isn't strong enough to act on. Review the matched listings first.",
            },
        }

    direction = "reduce" if tier in ("critical_overpriced", "overpriced") else "increase"
    reference_price = summary.market_median_price or summary.market_avg_price
    gap_str = f"{summary.our_vs_market_avg_pct:+.1f}%"
    base_diagnosis = DIAGNOSIS_LABELS.get(tier, f"Pricing variance detected ({gap_str} vs market).")
    friction_note = ""
    if customer_signals and customer_signals.friction_signal == "price_friction":
        friction_note = (
            " Shoppers are viewing this product but not buying, and several have asked about the price"
            " — a lower price may help convert more browsers into buyers."
        )
    elif customer_signals and customer_signals.friction_signal == "page_trust_issue":
        friction_note = (
            " People are viewing but not buying, though price doesn't seem to be the main issue"
            " — improving the product photos, description, or reviews may help more than a price change."
        )
    diagnosis = (
        f"{base_diagnosis} "
        f"The middle market price is {reference_price:.2f} BDT; "
        f"your current price is {summary.our_price:.2f} BDT ({gap_str} difference). "
        f"This is based on {summary.valid_competitor_count} verified competitor listing(s)."
        f"{friction_note}"
    )

    # Suggestion generation caps at SIMULATION_WINDOW_UNITS — avoids inflated
    # deltas from all-time sales_count. The interactive simulator uses real
    # 30-day order data via get_demand_baseline instead.
    demand_units = baseline_units or min(summary.sales_count or SIMULATION_WINDOW_UNITS, SIMULATION_WINDOW_UNITS)
    demand_source_label = _DEMAND_SOURCE_LABELS.get(demand_source, demand_source)
    candidate_result = _select_best_candidate_v2(
        current_price=summary.our_price,
        direction=direction,
        market_reference_price=reference_price,
        cost_price=summary.cost_price,
        stock_qty=summary.stock_qty,
        expiry_date=summary.expiry_date,
        shelf_life_days=summary.shelf_life_days,
        baseline_units=demand_units,
    )

    if candidate_result is not None:
        proposed, impact, inv_result, score = candidate_result
        should_recommend = True
        action_type = "reduce_price" if direction == "reduce" else "increase_price"
        priority = "critical" if tier in ("critical_overpriced", "critical_underpriced") else "high"
        confidence = "high" if score == 3 else "medium" if score == 2 else "low"

        verdict = inv_result["verdict"]
        objective_map = {
            "good_for_profit": "Increase gross profit margin while staying competitive.",
            "good_for_clearance": "Accelerate inventory clearance and reduce overstock exposure.",
            "profit_positive_volume_risky": "Capture margin upside; monitor sales velocity after applying.",
            "revenue_positive_margin_risky": "Improve competitive positioning; margin impact is within acceptable range.",
        }
        objective = objective_map.get(verdict, "Improve business metrics through better market alignment.")

        tradeoffs: list[str] = list(impact["warnings"])
        ud: int = inv_result["unit_delta"]
        ucp: Decimal = inv_result["unit_change_pct"]
        if ud < 0:
            tradeoffs.append(
                f"You may sell roughly {abs(ud)} fewer unit(s) over the next 30 days ({ucp:+.0f}%)."
            )
        elif ud > 0:
            tradeoffs.append(
                f"You could sell around {ud} more unit(s) over the next 30 days ({ucp:+.0f}%)."
            )
        if customer_signals:
            if customer_signals.friction_signal == "price_friction" and direction == "reduce":
                tradeoffs.append(
                    "Shoppers are browsing but not buying, and some are asking about the price."
                    " Lowering the price may turn more of those views into actual sales."
                )
            elif customer_signals.friction_signal == "page_trust_issue":
                tradeoffs.append(
                    "People are viewing but not buying, though price doesn't appear to be the main reason."
                    " Consider improving product photos, description, or reviews before changing the price."
                )

        step_pct = abs(((proposed - summary.our_price) / summary.our_price) * 100)
        verb = "Lower" if direction == "reduce" else "Raise"
        proposed_action = (
            f"{verb} the price from {summary.our_price:.2f} BDT to {proposed:.2f} BDT "
            f"({step_pct:.1f}% {'reduction' if direction == 'reduce' else 'increase'})."
        )
        objective_prefix = ""
        if direction == "reduce" and impact["revenue_delta"] < 0 and impact["margin_delta"] < 0:
            objective_prefix = "Only lower this price if your main goal is to clear stock quickly. "
        elif direction == "increase" and impact["margin_delta"] > 0 and impact["revenue_delta"] < 0:
            objective_prefix = "This could increase your profit margin, but you may sell slightly fewer units. "
        reason = (
            objective_prefix +
            f"{base_diagnosis} "
            f"Changing to {proposed:.2f} BDT ({step_pct:.1f}% {'reduction' if direction == 'reduce' else 'increase'}) "
            f"is projected to change your monthly revenue by {impact['revenue_delta']:+.2f} BDT "
            f"and gross profit by {impact['margin_delta']:+.2f} BDT, "
            f"based on {demand_source_label}."
        )
        summary_text = f"{verb} {summary.product_name} to {proposed:.2f} BDT — {tier.replace('_', ' ')} ({gap_str} vs market)."

    else:
        should_recommend = False
        proposed = None
        impact = None
        inv_result = None
        action_type = "hold_price" if direction == "reduce" else "manual_review"
        objective = "avoid_negative_business_impact"
        proposed_action = "Keep the current price for now and review before making any changes."
        confidence = "low"
        priority = "normal" if tier in ("critical_overpriced", "critical_underpriced") else "low"

        if direction == "reduce":
            tradeoffs = [
                "Based on current sales patterns, cutting this price would likely bring in less total "
                "revenue and lower profit — customers for this product don't respond strongly to discounts. "
                "It's better to keep the price as is, unless you urgently need to clear stock."
            ]
            reason = (
                f"{base_diagnosis} "
                "Lowering the price is unlikely to make up for the revenue you'd lose. "
                "Keep the current price and check back if stock starts piling up or products are nearing their expiry date."
            )
        else:
            tradeoffs = [
                "None of the price increase options showed enough benefit to justify the change. "
                "Make sure your cost price is entered correctly and that the right competitor products are being compared."
            ]
            reason = (
                f"{base_diagnosis} "
                "None of the tested price increases showed a clear profit benefit. "
                "Double-check that your cost price is accurate and that competitor comparisons are reliable before deciding."
            )
        summary_text = f"Keep an eye on {summary.product_name} — {tier.replace('_', ' ')} ({gap_str} vs market)."

    details: dict[str, Any] = {
        "product_id": str(summary.product_id),
        "product_name": summary.product_name,
        "sku": summary.sku,
        "current_price": str(summary.our_price),
        "proposed_price": str(proposed) if proposed is not None else None,
        "recommended_price": str(proposed) if proposed is not None else None,
        "market_avg_price": str(summary.market_avg_price),
        "market_median_price": str(summary.market_median_price) if summary.market_median_price is not None else None,
        "market_min_price": str(summary.market_min_price) if summary.market_min_price is not None else None,
        "market_max_price": str(summary.market_max_price) if summary.market_max_price is not None else None,
        "variance_score": str(summary.variance_score or Decimal("0")),
        "variance_tier": tier,
        "valid_competitor_count": summary.valid_competitor_count,
        "competitor_count": summary.competitor_count,
        "should_recommend": should_recommend,
        "diagnosis": diagnosis,
        "proposed_action": proposed_action,
        "objective": objective,
        "tradeoffs": tradeoffs,
        "confidence": confidence,
        "baseline_units": impact["baseline_units"] if impact else demand_units,
        "projected_units": impact["estimated_units"] if impact else None,
        "demand_source": demand_source,
        "demand_source_label": demand_source_label,
        "current_revenue": str(impact["current_revenue"]) if impact else None,
        "projected_revenue": str(impact["projected_revenue"]) if impact else None,
        "current_gross_profit": str(impact["current_margin"]) if impact else None,
        "projected_gross_profit": str(impact["projected_margin"]) if impact else None,
        "expected_revenue_delta": str(impact["revenue_delta"]) if impact else None,
        "expected_revenue_delta_pct": str(impact["revenue_delta_pct"]) if impact else None,
        "expected_gross_profit_delta": str(impact["margin_delta"]) if impact else None,
        "expected_profit_delta": str(impact["margin_delta"]) if impact else None,
        "expected_gross_profit_delta_pct": str(impact["margin_delta_pct"]) if impact else None,
        "expected_units_delta": inv_result["unit_delta"] if inv_result else None,
        "rejection_reason": None if should_recommend else reason,
        "inventory_verdict": inv_result["verdict"] if inv_result else None,
        "inventory_risk": (
            "expiry_risk" if (inv_result and inv_result.get("expiry_risk"))
            else "overstock" if (inv_result and inv_result.get("is_high_stock"))
            else "low_stock" if (inv_result and inv_result.get("is_low_stock"))
            else None
        ),
        "margin_risk": (
            "below_cost" if (
                impact
                and summary.cost_price is not None
                and proposed is not None
                and proposed <= summary.cost_price
            )
            else "low_margin" if (
                impact
                and impact["projected_margin_pct"] < MIN_MARGIN_PCT
            )
            else None
        ),
        "warnings": impact["warnings"] if impact else [],
        "reasoning": reason,
        "views_30d": customer_signals.views_30d if customer_signals else None,
        "view_to_cart_rate": customer_signals.view_to_cart_rate if customer_signals else None,
        "cart_to_checkout_rate": customer_signals.cart_to_checkout_rate if customer_signals else None,
        "price_question_count": customer_signals.price_question_count if customer_signals else None,
        "customer_friction_signal": customer_signals.friction_signal if customer_signals else None,
        "rating": str(customer_signals.rating) if customer_signals and customer_signals.rating is not None else None,
        "review_count": customer_signals.review_count if customer_signals else None,
    }

    return {
        "should_recommend": should_recommend,
        "action_type": action_type,
        "priority": priority,
        "summary": summary_text,
        "details": details,
    }


async def load_seeded_competitor_data(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    if not SCRAPED_PRICES_CSV.exists() or not PRICE_HISTORY_CSV.exists():
        raise FileNotFoundError("Seeded competitor CSV files were not found")

    shop_products = (
        await db.execute(select(Product).where(Product.shop_id == shop_id))
    ).scalars().all()
    product_ids = {product.id for product in shop_products}
    products_by_sku = {
        product.sku: product.id
        for product in shop_products
        if product.sku
    }
    if not product_ids:
        return {"platforms": 0, "competitor_products": 0, "price_snapshots": 0, "variance_scores": 0}

    competitor_ids = select(CompetitorProduct.id).where(CompetitorProduct.product_id.in_(product_ids))
    await db.execute(delete(PriceSnapshot).where(PriceSnapshot.competitor_product_id.in_(competitor_ids)))
    # Nullify FK in recommendations before deleting variance scores to avoid FK violation
    await db.execute(
        Recommendation.__table__.update()
        .where(Recommendation.variance_score_id.in_(
            select(VarianceScore.id).where(VarianceScore.product_id.in_(product_ids))
        ))
        .values(variance_score_id=None)
    )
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
            product_id = products_by_sku.get(row.get("sku") or "")
        if product_id is None or product_id not in product_ids:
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
        if product_id not in product_ids:
            product_id = products_by_sku.get(row.get("sku") or "")
        if product_id is None:
            continue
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
        # Valid rows: in-stock AND meet minimum match confidence threshold
        valid_rows = [
            row for row in competitor_rows
            if row["snapshot"].in_stock
            and row["competitor"].match_confidence is not None
            and row["competitor"].match_confidence >= MIN_MATCH_CONFIDENCE
        ]
        # All in-stock rows for min/max range (even low-confidence entries inform boundaries)
        all_in_stock_rows = [row for row in competitor_rows if row["snapshot"].in_stock]

        valid_prices = [row["snapshot"].price for row in valid_rows]
        all_in_stock_prices = [row["snapshot"].price for row in all_in_stock_rows]

        avg_price = money(sum(valid_prices) / len(valid_prices)) if valid_prices else None
        median_price = compute_median(valid_prices)
        min_price = min(all_in_stock_prices) if all_in_stock_prices else None
        max_price = max(all_in_stock_prices) if all_in_stock_prices else None
        cheapest_competitor = None
        if min_price is not None:
            cheapest_row = next(row for row in all_in_stock_rows if row["snapshot"].price == min_price)
            cheapest_competitor = cheapest_row["platform"].name

        gap_pct = None
        score = None
        if avg_price and avg_price > 0:
            gap_pct = pct(((product.price - avg_price) / avg_price) * Decimal("100"))
            score = min(Decimal("100"), abs(gap_pct))

        tier = classify_tier(gap_pct, len(valid_prices))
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
                expiry_date=product.expiry_date,
                shelf_life_days=product.shelf_life_days,
                competitor_count=len(competitor_rows),
                valid_competitor_count=len(valid_prices),
                market_min_price=min_price,
                market_avg_price=avg_price,
                market_median_price=median_price,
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
    summaries = await get_market_summaries(db, shop_id)

    product_ids = [s.product_id for s in summaries if s.variance_score is not None]
    existing_result = await db.execute(
        select(VarianceScore).where(VarianceScore.product_id.in_(product_ids))
    )
    existing: dict[UUID, VarianceScore] = {
        row.product_id: row for row in existing_result.scalars().all()
    }

    count = 0
    for summary in summaries:
        if summary.variance_score is None:
            continue
        if summary.product_id in existing:
            row = existing[summary.product_id]
            row.score = summary.variance_score
            row.tier = summary.variance_tier
        else:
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
    tiers: dict[str, int] = {
        "safe": 0, "overpriced": 0, "critical_overpriced": 0,
        "underpriced": 0, "critical_underpriced": 0, "low_confidence": 0,
    }
    actions: dict[str, int] = {
        "hold_price": 0, "reduce_price": 0, "increase_price": 0, "review_matches": 0,
    }
    for summary in tracked:
        tiers[summary.variance_tier] = tiers.get(summary.variance_tier, 0) + 1
        actions[summary.suggested_action] = actions.get(summary.suggested_action, 0) + 1
    avg_gap = None
    gaps = [
        summary.our_vs_market_avg_pct
        for summary in tracked
        if summary.our_vs_market_avg_pct is not None and summary.variance_tier != "low_confidence"
    ]
    if gaps:
        avg_gap = pct(sum(gaps) / len(gaps))
    return {
        "summary": {
            "total_products": len(summaries),
            "tracked_products": len(tracked),
            "safe": tiers["safe"],
            "overpriced": tiers["overpriced"],
            "critical_overpriced": tiers["critical_overpriced"],
            "underpriced": tiers["underpriced"],
            "critical_underpriced": tiers["critical_underpriced"],
            "low_confidence": tiers["low_confidence"],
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


def _decimal_from_detail(value: Any) -> Decimal:
    if value is None or value == "":
        return Decimal("0")
    try:
        return Decimal(str(value))
    except Exception:
        return Decimal("0")


async def stale_invalid_pricing_suggestions(db: AsyncSession, shop_id: UUID) -> int:
    """Expire pending pricing approvals that fail the new impact gate."""
    result = await db.execute(
        select(ApprovalQueue).where(
            ApprovalQueue.shop_id == shop_id,
            ApprovalQueue.module == "pricing",
            ApprovalQueue.status == "pending",
            ApprovalQueue.action_type.in_(("reduce_price", "increase_price")),
        )
    )
    stale_count = 0
    for item in result.scalars().all():
        details = item.details if isinstance(item.details, dict) else {}
        revenue_delta = _decimal_from_detail(details.get("expected_revenue_delta"))
        profit_delta = _decimal_from_detail(
            details.get("expected_gross_profit_delta")
            or details.get("expected_profit_delta")
        )
        inventory_risk = str(details.get("inventory_risk") or "")
        unit_delta = int(_decimal_from_detail(details.get("expected_units_delta")))
        meaningful_clearance = inventory_risk == "expiry_risk" and unit_delta >= 3
        harmful_price_change = revenue_delta < 0 and profit_delta < 0
        if harmful_price_change and not meaningful_clearance:
            item.status = "expired"
            item.decision_notes = (
                "Expired by pricing impact gate: pending price change projected "
                "negative revenue and gross profit without a clear clearance objective."
            )
            stale_count += 1

    if stale_count:
        await db.flush()
    return stale_count


async def get_customer_behavior_for_pricing(
    db: AsyncSession,
    product: Product,
    shop_id: UUID,
) -> CustomerBehaviorSignals:
    """Fetch behavioral signals for a product and classify friction type."""
    behavior = await get_product_behavior_signals(db, shop_id, product.id, days=30)
    views = behavior["views"]
    view_to_cart_rate = behavior["view_to_cart_rate"]
    cart_to_checkout_rate = behavior["cart_to_checkout_rate"]

    # Count price-related chat topics for this product's SKU
    price_question_count = 0
    if product.sku:
        since = datetime.now(timezone.utc) - timedelta(days=30)
        row = (
            await db.execute(
                _sql_text("""
                    SELECT COUNT(*)::int AS cnt
                    FROM chat_conversations c
                    JOIN chat_messages m ON m.conversation_id = c.id
                    JOIN LATERAL jsonb_array_elements_text(
                        COALESCE(m.metadata->'features'->'feature_topics', '[]'::jsonb)
                    ) AS t(topic) ON TRUE
                    WHERE c.shop_id = CAST(:shop_id AS uuid)
                      AND m.role = 'customer'
                      AND m.created_at >= :since
                      AND (
                          m.metadata->'context'->>'context_sku' = :sku
                          OR m.metadata->'context'->>'primary_sku' = :sku
                      )
                      AND LOWER(t.topic) = ANY(:keywords)
                """),
                {
                    "shop_id": str(shop_id),
                    "since": since,
                    "sku": product.sku.upper(),
                    "keywords": list(_PRICE_KEYWORDS),
                },
            )
        ).mappings().one_or_none()
        if row:
            price_question_count = int(row["cnt"])

    high_views = views >= HIGH_VIEWS_THRESHOLD
    low_cart = view_to_cart_rate is not None and view_to_cart_rate < LOW_CART_RATE_THRESHOLD
    if high_views and low_cart:
        friction = "price_friction" if price_question_count >= PRICE_QUESTION_THRESHOLD else "page_trust_issue"
    else:
        friction = "none"

    return CustomerBehaviorSignals(
        views_30d=views,
        view_to_cart_rate=view_to_cart_rate,
        cart_to_checkout_rate=cart_to_checkout_rate,
        price_question_count=price_question_count,
        friction_signal=friction,
        rating=product.rating,
        review_count=product.review_count,
    )


async def generate_pricing_suggestions(
    db: AsyncSession,
    shop_id: UUID,
) -> dict[str, Any]:
    await recompute_variance_scores(db, shop_id)
    stale_invalid = await stale_invalid_pricing_suggestions(db, shop_id)
    summaries = await get_market_summaries(db, shop_id)
    pending_product_ids = await get_pending_pricing_product_ids(db, shop_id)
    latest_variance_ids = await get_latest_variance_ids(db, shop_id)
    created = 0
    monitoring = 0
    skipped = 0

    for summary in summaries:
        if summary.product_id in pending_product_ids:
            skipped += 1
            continue
        product = await db.scalar(
            select(Product).where(Product.id == summary.product_id, Product.shop_id == shop_id)
        )
        baseline_units = None
        demand_source = "demo_default"
        customer_signals = None
        if product is not None:
            baseline_units, demand_source = await get_demand_baseline(db, product, shop_id)
            customer_signals = await get_customer_behavior_for_pricing(db, product, shop_id)
        suggestion = build_pricing_suggestion(
            summary,
            baseline_units=baseline_units,
            demand_source=demand_source,
            customer_signals=customer_signals,
        )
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

        queue_visible_actions = {"review_competitor_match", "manual_review", "hold_price"}
        if suggestion["should_recommend"] or suggestion["action_type"] in queue_visible_actions:
            # Only actionable suggestions with positive impact go into the approval queue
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
            if suggestion["should_recommend"]:
                created += 1
            else:
                monitoring += 1
        else:
            # Monitoring-only: recorded in recommendations but not surfaced as an approval action
            monitoring += 1

    await db.flush()
    msg = f"{created} pricing suggestion(s) added to approval queue."
    if monitoring:
        msg += f" {monitoring} product(s) flagged for monitoring (no beneficial price change found)."
    if skipped:
        msg += f" {skipped} duplicate(s) ignored."
    if stale_invalid:
        msg += f" {stale_invalid} stale harmful pending suggestion(s) expired."
    return {
        "created": created,
        "monitoring": monitoring,
        "stale_invalid": stale_invalid,
        "message": msg,
    }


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


_DEMAND_SOURCE_LABELS: dict[str, str] = {
    "actual_30_day_sales": "your last 30 days of sales",
    "product_sales_count_estimate": "an estimate based on your overall sales history",
    "category_average": "typical sales for this category",
    "demo_default": "sample data (no real sales recorded yet)",
}


async def get_demand_baseline(
    db: AsyncSession,
    product: Product,
    shop_id: UUID,
) -> tuple[int, str]:
    """Return (baseline_units_per_month, source_key) for the simulator.

    Priority:
      1. actual_30_day_sales   — real paid orders in the last 30 days
      2. product_sales_count_estimate — all-time sales_count ÷ months active
      3. category_average      — mean monthly sales of sibling products
      4. demo_default          — 30 units placeholder (no real data)
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    row = (
        await db.execute(
            _sql_text(
                """
                SELECT COALESCE(SUM(oi.quantity), 0)::int AS units_sold
                FROM order_items oi
                JOIN orders o ON o.id = oi.order_id
                WHERE oi.product_id = CAST(:product_id AS uuid)
                  AND o.shop_id    = CAST(:shop_id AS uuid)
                  AND o.status NOT IN ('cancelled', 'returned')
                  AND o.payment_status = 'paid'
                  AND o.created_at >= :cutoff
                """
            ),
            {"product_id": str(product.id), "shop_id": str(shop_id), "cutoff": cutoff},
        )
    ).mappings().one()
    units_30d = int(row["units_sold"])
    if units_30d > 0:
        return (units_30d, "actual_30_day_sales")

    # Monthly estimate from all-time sales_count ÷ months since product creation
    if product.sales_count and product.sales_count > 0 and product.created_at:
        created = product.created_at
        ref_now = datetime.now(timezone.utc)
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        days_active = max(30, (ref_now - created).days)
        monthly_estimate = max(1, round(product.sales_count / (days_active / 30.0)))
        return (min(monthly_estimate, 500), "product_sales_count_estimate")

    # Category average: mean monthly sales of other active products in same category
    if product.category:
        row2 = (
            await db.execute(
                _sql_text(
                    """
                    SELECT COALESCE(
                        AVG(
                            p.sales_count::float
                            / GREATEST(1.0, EXTRACT(EPOCH FROM (NOW() - p.created_at)) / 2592000.0)
                        ), 0
                    )::float AS avg_monthly
                    FROM products p
                    WHERE p.shop_id  = CAST(:shop_id AS uuid)
                      AND p.category = :category
                      AND p.is_active = TRUE
                      AND p.id       != CAST(:product_id AS uuid)
                      AND p.sales_count > 0
                    """
                ),
                {
                    "shop_id": str(shop_id),
                    "category": product.category,
                    "product_id": str(product.id),
                },
            )
        ).mappings().one_or_none()
        if row2 and row2["avg_monthly"] and float(row2["avg_monthly"]) > 0:
            return (min(max(1, round(float(row2["avg_monthly"]))), 500), "category_average")

    return (30, "demo_default")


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
    current_price = money(product.price)
    proposed = money(proposed_price)
    cost_price = money(product.cost_price) if product.cost_price is not None else None

    baseline_units, demand_source = await get_demand_baseline(db, product, shop_id)
    demand_source_label = _DEMAND_SOURCE_LABELS.get(demand_source, demand_source)

    impact = estimate_price_impact(
        current_price=current_price,
        proposed_price=proposed,
        cost_price=cost_price,
        baseline_units=baseline_units,
    )
    inventory = build_inventory_verdict(
        impact=impact,
        current_price=current_price,
        proposed_price=proposed,
        stock_qty=product.stock_qty,
        expiry_date=product.expiry_date,
        shelf_life_days=product.shelf_life_days,
        baseline_units=impact["baseline_units"],
    )
    return {
        "product_id": str(product.id),
        "product_name": product.name,
        "current_price": current_price,
        "proposed_price": proposed,
        "cost_price": cost_price,
        **impact,
        # Override the generic label from estimate_price_impact with source-aware wording
        "simulation_window": f"{impact['baseline_units']} units/month · 30-day window",
        "demand_source": demand_source,
        "demand_source_label": demand_source_label,
        "inventory": inventory,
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
        "valid_competitor_count": summary.valid_competitor_count,
        "market_min_price": summary.market_min_price,
        "market_avg_price": summary.market_avg_price,
        "market_median_price": summary.market_median_price,
        "market_max_price": summary.market_max_price,
        "cheapest_competitor": summary.cheapest_competitor,
        "our_vs_market_avg_pct": summary.our_vs_market_avg_pct,
        "variance_score": summary.variance_score,
        "variance_tier": summary.variance_tier,
        "suggested_action": summary.suggested_action,
    }
