from decimal import Decimal
from uuid import uuid4

from backend.services.pricing.service import (
    ProductMarketSummary,
    build_pricing_suggestion,
    classify_variance,
    estimate_price_impact,
)


def test_classify_variance_thresholds() -> None:
    assert classify_variance(Decimal("14.99")) == "safe"
    assert classify_variance(Decimal("15.00")) == "opportunity"
    assert classify_variance(Decimal("40.00")) == "opportunity"
    assert classify_variance(Decimal("40.01")) == "critical"


def test_estimate_price_impact_warns_when_margin_falls() -> None:
    result = estimate_price_impact(
        current_price=Decimal("100.00"),
        proposed_price=Decimal("90.00"),
        cost_price=Decimal("85.00"),
        baseline_units=20,
    )

    assert result["projected_revenue"] > 0
    assert "Projected gross margin is below 15%." in result["warnings"]


def test_build_pricing_suggestion_reduces_overpriced_product() -> None:
    product_id = uuid4()
    summary = ProductMarketSummary(
        product_id=product_id,
        sku="SKU-1",
        product_name="Demo Product",
        category="Demo",
        our_price=Decimal("150.00"),
        cost_price=Decimal("80.00"),
        stock_qty=12,
        sales_count=30,
        competitor_count=4,
        market_min_price=Decimal("100.00"),
        market_avg_price=Decimal("110.00"),
        market_max_price=Decimal("125.00"),
        cheapest_competitor="Daraz",
        our_vs_market_avg_pct=Decimal("36.36"),
        variance_score=Decimal("36.36"),
        variance_tier="opportunity",
        suggested_action="reduce_price",
    )

    suggestion = build_pricing_suggestion(summary)

    assert suggestion is not None
    assert suggestion["action_type"] == "reduce_price"
    assert suggestion["details"]["product_id"] == str(product_id)
    assert Decimal(str(suggestion["details"]["recommended_price"])) < summary.our_price
