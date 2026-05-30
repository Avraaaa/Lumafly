from datetime import date, timedelta
from decimal import Decimal
from uuid import uuid4

from backend.services.pricing.service import (
    ProductMarketSummary,
    build_pricing_suggestion,
    classify_tier,
    estimate_price_impact,
)


def test_classify_tier_thresholds() -> None:
    assert classify_tier(Decimal("9.99"), 3) == "safe"
    assert classify_tier(Decimal("10.00"), 3) == "overpriced"
    assert classify_tier(Decimal("24.99"), 3) == "overpriced"
    assert classify_tier(Decimal("25.00"), 3) == "critical_overpriced"


def test_estimate_price_impact_warns_when_margin_falls() -> None:
    result = estimate_price_impact(
        current_price=Decimal("100.00"),
        proposed_price=Decimal("90.00"),
        cost_price=Decimal("85.00"),
        baseline_units=20,
    )

    assert result["projected_revenue"] > 0
    assert any("Projected gross margin" in w and "minimum floor" in w for w in result["warnings"])


def test_build_pricing_suggestion_reduces_overpriced_product() -> None:
    product_id = uuid4()
    summary = ProductMarketSummary(
        product_id=product_id,
        sku="SKU-1",
        product_name="Demo Product",
        category="Demo",
        our_price=Decimal("150.00"),
        cost_price=Decimal("80.00"),
        stock_qty=100,
        sales_count=30,
        expiry_date=date.today() + timedelta(days=15),
        shelf_life_days=None,
        competitor_count=4,
        valid_competitor_count=4,
        market_min_price=Decimal("100.00"),
        market_avg_price=Decimal("110.00"),
        market_median_price=Decimal("110.00"),
        market_max_price=Decimal("125.00"),
        cheapest_competitor="Daraz",
        our_vs_market_avg_pct=Decimal("36.36"),
        variance_score=Decimal("36.36"),
        variance_tier="overpriced",
        suggested_action="reduce_price",
    )

    suggestion = build_pricing_suggestion(summary)

    assert suggestion is not None
    assert suggestion["action_type"] == "reduce_price"
    assert suggestion["details"]["product_id"] == str(product_id)
    assert Decimal(str(suggestion["details"]["recommended_price"])) < summary.our_price
