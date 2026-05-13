"""
Price variance elasticity scoring engine.

Flow:
  1. Receive SME product (name, price, category)
  2. Find mock Daraz competitor prices via mock_loader
  3. Compute market stats (avg, min, max)
  4. Compute variance % and normalised score
  5. Classify tier
  6. Optionally persist to DB
"""
from typing import List, Dict, Any, Optional
from decimal import Decimal

from services.scraper.mock_loader import find_mock_matches, get_mock_products
from services.scoring.tiers import classify_tier, compute_score


def compute_variance(sme_price: float, market_avg: float) -> float:
    """Signed variance: positive = SME more expensive."""
    if market_avg == 0:
        return 0.0
    return round((sme_price - market_avg) / market_avg * 100, 4)


def score_product(
    product_name: str,
    sme_price: float,
    category: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Score a single SME product against mock Daraz market data.

    Args:
        product_name: Product name for fuzzy matching
        sme_price:    SME's current selling price (BDT)
        category:     Optional category hint ('electronics'|'grocery'|'clothing')

    Returns:
        Dict with keys:
          - matched_competitors: list of matched items with prices
          - market_avg: float
          - market_min: float
          - market_max: float
          - competitor_count: int
          - variance_pct: signed float
          - score: 0-100
          - tier: 'safe'|'opportunity'|'critical'
    """
    # Find competitors via keyword match
    matched = find_mock_matches(product_name, category)

    if not matched:
        # Fallback: use all products in category, no name filter
        fallback = get_mock_products(category) if category else []
        if not fallback:
            return {
                "matched_competitors": [],
                "market_avg": None,
                "market_min": None,
                "market_max": None,
                "competitor_count": 0,
                "variance_pct": 0.0,
                "score": 100.0,
                "tier": "safe",
                "note": "No competitor data found; defaulting to safe tier.",
            }
        prices = [float(p["price"]) for p in fallback]
        matched = fallback
    else:
        prices = [float(p["price"]) for p in matched]

    market_avg = sum(prices) / len(prices)
    market_min = min(prices)
    market_max = max(prices)
    variance_pct = compute_variance(sme_price, market_avg)
    score = compute_score(variance_pct)
    tier = classify_tier(variance_pct)

    return {
        "matched_competitors": [
            {
                "name": p["name"],
                "price": float(p["price"]),
                "seller": p.get("seller"),
                "platform": p.get("platform", "daraz"),
                "url": p.get("url"),
                "confidence_score": p.get("confidence_score", 1.0),
            }
            for p in matched[:5]  # cap at 5 for response size
        ],
        "market_avg": round(market_avg, 2),
        "market_min": round(market_min, 2),
        "market_max": round(market_max, 2),
        "competitor_count": len(prices),
        "variance_pct": variance_pct,
        "score": score,
        "tier": tier,
    }


def score_product_list(
    products: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Batch score multiple products.

    Args:
        products: list of dicts with keys: id, name, price, category (optional)

    Returns:
        List of score result dicts with product_id injected.
    """
    results = []
    for p in products:
        result = score_product(
            product_name=p["name"],
            sme_price=float(p["price"]),
            category=p.get("category"),
        )
        results.append({"product_id": p.get("id"), "product_name": p["name"], **result})
    return results
