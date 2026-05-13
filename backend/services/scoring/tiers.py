"""
Tier classification for price variance scoring.

Tiers (based on roadmap spec):
  - safe:        variance < 15%   — SME price within healthy range of market
  - opportunity: 15% ≤ var < 40% — SME price notably above market avg
  - critical:    variance ≥ 40%   — SME price severely above market; immediate action needed

Note: variance_pct is signed:
  positive → SME is MORE expensive than market
  negative → SME is CHEAPER (below market avg — also worth flagging but still 'safe')
"""

TIER_SAFE_THRESHOLD = 15.0        # %
TIER_OPPORTUNITY_THRESHOLD = 40.0  # %


def classify_tier(variance_pct: float) -> str:
    """
    Classify variance into a tier string.

    Args:
        variance_pct: signed percentage — (sme_price - market_avg) / market_avg * 100

    Returns:
        'safe' | 'opportunity' | 'critical'
    """
    abs_var = abs(variance_pct)
    if abs_var < TIER_SAFE_THRESHOLD:
        return "safe"
    elif abs_var < TIER_OPPORTUNITY_THRESHOLD:
        return "opportunity"
    else:
        return "critical"


def compute_score(variance_pct: float) -> float:
    """
    Convert variance percentage to a 0–100 score where:
      100 = perfectly priced (0% variance)
      0   = extreme variance (≥ 100%)

    Args:
        variance_pct: signed percentage

    Returns:
        float in [0.0, 100.0]
    """
    abs_var = min(abs(variance_pct), 100.0)
    score = max(0.0, 100.0 - abs_var)
    return round(score, 2)
