from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any
from urllib.parse import urlencode
from uuid import UUID

from sqlalchemy import case, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.models.analytics import AnalyticsEvent
from backend.models.marketing import MarketingCampaign
from backend.models.order import Order, OrderItem
from backend.models.recommendation import ApprovalQueue
from backend.services.analytics.service import get_chat_feature_topics_by_sku

logger = logging.getLogger(__name__)

VALID_STATUSES = {"draft", "scheduled", "active", "paused", "completed", "cancelled"}
VALID_TYPES = {
    "discount", "bundle", "seasonal", "loyalty", "flash_sale", "general",
    "facebook_ads", "whatsapp", "sms", "google_ads", "in_store",
}

# Allowed transitions: current_status -> set of allowed next statuses
STATUS_TRANSITIONS: dict[str, set[str]] = {
    "draft":     {"scheduled", "active", "cancelled"},
    "scheduled": {"active", "cancelled", "draft"},
    "active":    {"paused", "completed", "cancelled"},
    "paused":    {"active", "completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
}


def _derive_status(campaign: MarketingCampaign) -> str:
    """Compute effective status from dates. Manual paused/cancelled override is preserved."""
    if campaign.status in ("paused", "cancelled"):
        return campaign.status
    now = datetime.now(timezone.utc)
    starts = campaign.starts_at
    ends = campaign.ends_at
    if starts and starts.tzinfo is None:
        starts = starts.replace(tzinfo=timezone.utc)
    if ends and ends.tzinfo is None:
        ends = ends.replace(tzinfo=timezone.utc)
    if ends and ends <= now:
        return "completed"
    if starts and starts <= now:
        return "active"
    if starts and starts > now:
        return "scheduled"
    return "draft"


BASELINE_WINDOW_DAYS = 30
_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


async def _fetch_scope_metrics(
    db: AsyncSession,
    shop_id: UUID,
    product_ids: list[str] | None,
    window_start: datetime,
    window_end: datetime,
) -> dict[str, Any]:
    """Fetch views, orders, units_sold, revenue for a product scope and time window."""
    uuids = [UUID(p) for p in product_ids] if product_ids else []

    # Views
    view_q = select(func.count().label("n")).where(
        AnalyticsEvent.shop_id == shop_id,
        AnalyticsEvent.event_type == "product_view",
        AnalyticsEvent.created_at >= window_start,
        AnalyticsEvent.created_at < window_end,
    )
    if uuids:
        view_q = view_q.where(AnalyticsEvent.product_id.in_(uuids))
    views = (await db.execute(view_q)).scalar_one() or 0

    base_order_where = [
        Order.shop_id == shop_id,
        Order.created_at >= window_start,
        Order.created_at < window_end,
        Order.status.notin_(["cancelled", "returned"]),
    ]

    if uuids:
        item_q = (
            select(
                func.count(Order.id.distinct()).label("orders"),
                func.coalesce(func.sum(OrderItem.quantity), 0).label("units_sold"),
                func.coalesce(func.sum(OrderItem.total), 0).label("revenue"),
            )
            .select_from(OrderItem)
            .join(Order, OrderItem.order_id == Order.id)
            .where(*base_order_where, OrderItem.product_id.in_(uuids))
        )
        row = (await db.execute(item_q)).mappings().one()
        orders = int(row["orders"] or 0)
        units_sold = int(row["units_sold"] or 0)
        revenue = float(row["revenue"] or 0)
    else:
        ord_q = select(
            func.count().label("orders"),
            func.coalesce(func.sum(Order.total), 0).label("revenue"),
        ).where(*base_order_where)
        ord_row = (await db.execute(ord_q)).mappings().one()
        orders = int(ord_row["orders"] or 0)
        revenue = float(ord_row["revenue"] or 0)

        units_q = (
            select(func.coalesce(func.sum(OrderItem.quantity), 0).label("u"))
            .select_from(OrderItem)
            .join(Order, OrderItem.order_id == Order.id)
            .where(*base_order_where)
        )
        units_sold = int((await db.execute(units_q)).scalar_one() or 0)

    return {"views": int(views), "orders": orders, "units_sold": units_sold, "revenue": revenue}


async def _capture_baseline(db: AsyncSession, campaign: MarketingCampaign) -> None:
    """Store before-campaign metrics snapshot with both 30d and 7d windows in campaign.config['_baseline']."""
    now = datetime.now(timezone.utc)
    window_end = campaign.starts_at or now
    if window_end.tzinfo is None:
        window_end = window_end.replace(tzinfo=timezone.utc)

    cfg = campaign.config or {}
    raw_ids = cfg.get("product_ids") or []
    product_ids = [str(pid) for pid in raw_ids if _UUID_RE.match(str(pid))]
    scope = "specific_products" if product_ids else "shop_wide"
    pids = product_ids if product_ids else None

    try:
        metrics_30d = await _fetch_scope_metrics(
            db, campaign.shop_id, pids,
            window_end - timedelta(days=30), window_end,
        )
        metrics_7d = await _fetch_scope_metrics(
            db, campaign.shop_id, pids,
            window_end - timedelta(days=7), window_end,
        )
    except Exception as exc:
        logger.warning("Failed to capture campaign baseline for %s: %s", campaign.id, exc)
        return

    updated_config = dict(cfg)
    updated_config["_baseline"] = {
        "captured_at": now.isoformat(),
        "scope": scope,
        "product_ids": product_ids,
        "window_end": window_end.isoformat(),
        "30d": {
            "window_days": 30,
            "window_start": (window_end - timedelta(days=30)).isoformat(),
            **metrics_30d,
        },
        "7d": {
            "window_days": 7,
            "window_start": (window_end - timedelta(days=7)).isoformat(),
            **metrics_7d,
        },
    }
    campaign.config = updated_config


async def compute_campaign_lift(db: AsyncSession, campaign: MarketingCampaign) -> dict[str, Any] | None:
    """Compute before/after lift vs stored baselines. Returns {lift_30d, lift_7d} or None."""
    cfg = campaign.config or {}
    baseline_raw = cfg.get("_baseline")
    if not baseline_raw:
        return None

    # Detect new nested format (has "30d" key) vs old flat format
    if "30d" in baseline_raw:
        scope = baseline_raw.get("scope", "shop_wide")
        product_ids = baseline_raw.get("product_ids") or []
        window_end_str = baseline_raw.get("window_end", "")
        b30 = baseline_raw.get("30d") or {}
        b7 = baseline_raw.get("7d")
    else:
        # Old flat format — treat as 30d only
        scope = baseline_raw.get("scope", "shop_wide")
        product_ids = baseline_raw.get("product_ids") or []
        window_end_str = baseline_raw.get("window_end", "")
        b30 = baseline_raw
        b7 = None

    try:
        period_start = datetime.fromisoformat(window_end_str)
    except (ValueError, TypeError):
        return None
    if period_start.tzinfo is None:
        period_start = period_start.replace(tzinfo=timezone.utc)

    now = datetime.now(timezone.utc)
    period_end = now
    if campaign.ends_at:
        ends = campaign.ends_at
        if ends.tzinfo is None:
            ends = ends.replace(tzinfo=timezone.utc)
        period_end = min(now, ends)

    campaign_days = max((period_end - period_start).total_seconds() / 86400, 0.0)
    pids = product_ids if product_ids else None

    if campaign_days > 0:
        try:
            current = await _fetch_scope_metrics(db, campaign.shop_id, pids, period_start, period_end)
        except Exception as exc:
            logger.warning("Failed to compute campaign lift for %s: %s", campaign.id, exc)
            return None
    else:
        current = {"views": 0, "orders": 0, "units_sold": 0, "revenue": 0.0}

    def _build_lift(baseline: dict) -> dict:
        baseline_days = float(baseline.get("window_days", BASELINE_WINDOW_DAYS))

        def _pct(b_val: float, c_val: float) -> float | None:
            b_pd = b_val / max(baseline_days, 1)
            c_pd = c_val / max(campaign_days, 0.5)
            if b_pd <= 0:
                return None
            return round(((c_pd - b_pd) / b_pd) * 100, 1)

        b_rev_pd = baseline["revenue"] / max(baseline_days, 1)
        c_rev_pd = current["revenue"] / max(campaign_days, 0.5)
        est_incremental = round((c_rev_pd - b_rev_pd) * campaign_days, 2)
        return {
            "scope": scope,
            "baseline_days": baseline_days,
            "campaign_days_elapsed": round(campaign_days, 1),
            "views_before": baseline["views"],
            "views_after": current["views"],
            "views_pct_change": _pct(baseline["views"], current["views"]),
            "orders_before": baseline["orders"],
            "orders_after": current["orders"],
            "orders_pct_change": _pct(baseline["orders"], current["orders"]),
            "units_before": baseline["units_sold"],
            "units_after": current["units_sold"],
            "revenue_before": baseline["revenue"],
            "revenue_after": current["revenue"],
            "revenue_pct_change": _pct(baseline["revenue"], current["revenue"]),
            "estimated_incremental_revenue": est_incremental,
            "note": "Estimated lift: observed change in product metrics, not causal attribution.",
        }

    lift_30d = _build_lift(b30) if b30 and "views" in b30 else None
    lift_7d = _build_lift(b7) if b7 and "views" in b7 else None
    return {"lift_30d": lift_30d, "lift_7d": lift_7d}


def _derive_medium(campaign_type: str) -> str:
    if campaign_type in ("facebook_ads", "google_ads"):
        return "paid"
    if campaign_type in ("whatsapp", "sms"):
        return "messaging"
    if campaign_type == "in_store":
        return "offline"
    return "campaign"


def generate_campaign_link(campaign: MarketingCampaign, base_url: str = "https://yourshop.com") -> dict[str, Any]:
    slug = re.sub(r"[^a-z0-9]+", "_", (campaign.name or "campaign").lower()).strip("_") or "campaign"
    medium = _derive_medium(campaign.type or "general")
    cfg = campaign.config or {}
    raw_src = str(cfg.get("platform") or campaign.type or "campaign")
    source = re.sub(r"[^a-z0-9]+", "_", raw_src.lower()).strip("_").split("_")[0] or "campaign"
    params = {
        "utm_source": source,
        "utm_medium": medium,
        "utm_campaign": slug,
        "cc_campaign": str(campaign.id),
    }
    return {
        "campaign_id": str(campaign.id),
        "full_url": f"{base_url}?{urlencode(params)}",
        "utm_source": source,
        "utm_medium": medium,
        "utm_campaign": slug,
        "cc_campaign": str(campaign.id),
    }


async def compute_campaign_financials(
    db: AsyncSession, campaign: MarketingCampaign
) -> dict[str, Any]:
    """Compute ROAS, ROI, and gross profit for the campaign period."""
    result: dict[str, Any] = {"gross_profit": None, "campaign_cost": None, "roas": None, "roi": None, "has_cost_data": False}

    if not campaign.starts_at or campaign.budget is None:
        return result

    starts = campaign.starts_at
    if starts.tzinfo is None:
        starts = starts.replace(tzinfo=timezone.utc)
    now = datetime.now(timezone.utc)
    ends = campaign.ends_at
    if ends:
        if ends.tzinfo is None:
            ends = ends.replace(tzinfo=timezone.utc)
        period_end = min(now, ends)
    else:
        period_end = now

    cfg = campaign.config or {}
    raw_ids = cfg.get("product_ids") or []
    product_ids = [str(pid) for pid in raw_ids if _UUID_RE.match(str(pid))]
    product_filter = "AND oi.product_id = ANY(CAST(:pids AS uuid[]))" if product_ids else ""

    params: dict[str, Any] = {
        "shop_id": str(campaign.shop_id),
        "starts": starts,
        "ends": period_end,
    }
    if product_ids:
        params["pids"] = "{" + ",".join(product_ids) + "}"

    try:
        rows = await db.execute(
            text(f"""
                SELECT
                    COALESCE(SUM(
                        oi.quantity * (oi.unit_price - COALESCE(oi.cost_price, oi.unit_price * 0.6))
                    ), 0)::numeric AS gross_profit,
                    BOOL_OR(oi.cost_price IS NOT NULL) AS has_real_cost,
                    COALESCE(SUM(oi.total), 0)::numeric AS revenue
                FROM order_items oi
                JOIN orders o ON o.id = oi.order_id
                WHERE o.shop_id = CAST(:shop_id AS uuid)
                  AND o.created_at >= :starts
                  AND o.created_at < :ends
                  AND o.status NOT IN ('cancelled', 'returned')
                  AND o.payment_status = 'paid'
                  {product_filter}
            """),
            params,
        )
        row = rows.mappings().one()
        gross_profit = float(row["gross_profit"])
        revenue = float(row["revenue"])
        has_cost_data = bool(row["has_real_cost"])
    except Exception as exc:
        logger.warning("Failed to compute financials for campaign %s: %s", campaign.id, exc)
        return result

    campaign_cost = float(campaign.budget)
    roas = round(revenue / campaign_cost, 2) if campaign_cost > 0 else None
    roi = round((gross_profit - campaign_cost) / campaign_cost, 2) if campaign_cost > 0 else None

    return {
        "gross_profit": round(gross_profit, 2),
        "campaign_cost": campaign_cost,
        "roas": roas,
        "roi": roi,
        "has_cost_data": has_cost_data,
    }


def _effective_status_col(now: datetime):
    """SQLAlchemy column expression that mirrors _derive_status() for use in WHERE/ORDER clauses."""
    return case(
        (MarketingCampaign.status.in_(["paused", "cancelled"]), MarketingCampaign.status),
        (
            (MarketingCampaign.ends_at.isnot(None)) & (MarketingCampaign.ends_at <= now),
            "completed",
        ),
        (
            (MarketingCampaign.starts_at.isnot(None)) & (MarketingCampaign.starts_at <= now),
            "active",
        ),
        (
            (MarketingCampaign.starts_at.isnot(None)) & (MarketingCampaign.starts_at > now),
            "scheduled",
        ),
        else_="draft",
    )


def _empty_performance() -> dict[str, Any]:
    return {
        "views": 0,
        "clicks": 0,
        "add_to_carts": 0,
        "checkouts": 0,
        "conversions": 0,
        "revenue": 0.0,
        "ctr": 0.0,
        "conversion_rate": 0.0,
    }


_UNDERPERFORMING_THRESHOLDS = {
    # (ctr_pct_min, conversion_rate_min) — anything below either triggers the tier
    "critical": (0.5, 0.3),
    "weak": (1.5, 1.0),
    "average": (3.0, 2.0),
}

_CORRECTIVE_ACTIONS: dict[str, str] = {
    "no_data": "No event data yet — add UTM tracking or launch the campaign to collect signals.",
    "critical_ctr": (
        "CTR is critically low: the ad creative or headline is not resonating. "
        "A/B test a new image and rewrite the key message to focus on a single benefit."
    ),
    "critical_conv": (
        "Clicks are coming in but nobody is buying. Check the landing page for friction: "
        "slow load time, unclear CTA, or a price mismatch with the ad copy."
    ),
    "weak_ctr": (
        "CTR is below average. Try carousel/video formats and tighten the target audience "
        "to reduce wasted impressions."
    ),
    "weak_conv": (
        "Conversion rate is below average. Consider adding social proof (reviews), "
        "a limited-time offer, or a free delivery threshold to improve checkout confidence."
    ),
    "healthy": "Campaign is performing at or above benchmark — maintain current settings.",
}


def _classify_campaign_performance(metrics: dict[str, Any]) -> dict[str, str]:
    """Return {performance_tier, corrective_action} for a campaign's metrics."""
    views = int(metrics.get("views") or 0)
    clicks = int(metrics.get("clicks") or 0)
    conversions = int(metrics.get("conversions") or 0)
    ctr = float(metrics.get("ctr") or 0.0)
    conv_rate = float(metrics.get("conversion_rate") or 0.0)

    if views == 0 and clicks == 0:
        return {"performance_tier": "no_data", "corrective_action": _CORRECTIVE_ACTIONS["no_data"]}

    crit_ctr, crit_conv = _UNDERPERFORMING_THRESHOLDS["critical"]
    weak_ctr, weak_conv = _UNDERPERFORMING_THRESHOLDS["weak"]

    if ctr < crit_ctr and views >= 20:
        return {"performance_tier": "critical", "corrective_action": _CORRECTIVE_ACTIONS["critical_ctr"]}
    if conv_rate < crit_conv and clicks >= 10:
        return {"performance_tier": "critical", "corrective_action": _CORRECTIVE_ACTIONS["critical_conv"]}
    if ctr < weak_ctr and views >= 10:
        return {"performance_tier": "weak", "corrective_action": _CORRECTIVE_ACTIONS["weak_ctr"]}
    if conv_rate < weak_conv and clicks >= 5:
        return {"performance_tier": "weak", "corrective_action": _CORRECTIVE_ACTIONS["weak_conv"]}
    return {"performance_tier": "healthy", "corrective_action": _CORRECTIVE_ACTIONS["healthy"]}


def classify_campaign_performance(metrics: dict[str, Any]) -> dict[str, str]:
    """Public wrapper around _classify_campaign_performance."""
    return _classify_campaign_performance(metrics)


def _calculate_conversion_rate(views: int, clicks: int, conversions: int) -> float:
    denominator = clicks or views
    if denominator <= 0:
        return 0.0
    return round((conversions / denominator) * 100, 2)


def campaign_to_response(
    c: MarketingCampaign,
    performance: dict[str, Any] | None = None,
    lift: dict[str, Any] | None = None,
) -> dict[str, Any]:
    calculated_performance = performance or _empty_performance()
    # Expose config without internal _baseline key to keep the response clean
    public_config = {k: v for k, v in (c.config or {}).items() if not k.startswith("_")}
    return {
        "id": str(c.id),
        "shop_id": str(c.shop_id),
        "name": c.name,
        "type": c.type,
        "status": _derive_status(c),
        "config": public_config,
        "starts_at": c.starts_at.isoformat() if c.starts_at else None,
        "ends_at": c.ends_at.isoformat() if c.ends_at else None,
        "budget": str(c.budget) if c.budget is not None else None,
        "results": c.results or {},
        "performance": calculated_performance,
        "lift": lift,
        "created_by": str(c.created_by) if c.created_by else None,
        "created_at": c.created_at.isoformat(),
        "updated_at": c.updated_at.isoformat(),
    }


async def list_campaigns(
    db: AsyncSession,
    shop_id: UUID,
    status_filter: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[dict], int]:
    now = datetime.now(timezone.utc)
    q = select(MarketingCampaign).where(MarketingCampaign.shop_id == shop_id)
    if status_filter:
        q = q.where(_effective_status_col(now) == status_filter)
    count_q = select(func.count()).select_from(q.subquery())
    total = (await db.execute(count_q)).scalar_one()
    q = q.order_by(MarketingCampaign.created_at.desc()).offset(offset).limit(limit)
    result = await db.execute(q)
    campaigns = result.scalars().all()
    performance = await get_campaign_performance(db, shop_id)
    lift_map: dict[str, dict[str, Any] | None] = {}
    for c in campaigns:
        if (c.config or {}).get("_baseline"):
            lift_map[str(c.id)] = await compute_campaign_lift(db, c)
    items = [campaign_to_response(c, performance.get(str(c.id)), lift_map.get(str(c.id))) for c in campaigns]
    return items, total


async def get_campaign_performance(db: AsyncSession, shop_id: UUID) -> dict[str, dict[str, Any]]:
    event_result = await db.execute(
        text("""
            WITH session_campaigns AS (
                SELECT DISTINCT ON (session_id)
                    session_id,
                    metadata->>'campaign_id' AS campaign_id
                FROM analytics_events
                WHERE shop_id = CAST(:shop_id AS uuid)
                  AND session_id IS NOT NULL
                  AND metadata ? 'campaign_id'
                ORDER BY session_id, created_at DESC
            ),
            attributed_events AS (
                SELECT
                    COALESCE(e.metadata->>'campaign_id', sc.campaign_id) AS campaign_id,
                    e.event_type
                FROM analytics_events e
                LEFT JOIN session_campaigns sc ON sc.session_id = e.session_id
                WHERE e.shop_id = CAST(:shop_id AS uuid)
            )
            SELECT
                campaign_id,
                COUNT(*) FILTER (
                    WHERE event_type IN ('page_view', 'campaign_view', 'product_view')
                )::int AS views,
                COUNT(*) FILTER (WHERE event_type = 'campaign_click')::int AS clicks,
                COUNT(*) FILTER (WHERE event_type = 'add_to_cart')::int AS add_to_carts,
                COUNT(*) FILTER (WHERE event_type IN ('checkout_start', 'checkout'))::int AS checkouts
            FROM attributed_events
            WHERE campaign_id IS NOT NULL
            GROUP BY campaign_id
        """),
        {"shop_id": str(shop_id)},
    )
    out: dict[str, dict[str, Any]] = {}
    for row in event_result.mappings().all():
        campaign_id = str(row["campaign_id"])
        out[campaign_id] = {
            **_empty_performance(),
            "views": int(row["views"] or 0),
            "clicks": int(row["clicks"] or 0),
            "add_to_carts": int(row["add_to_carts"] or 0),
            "checkouts": int(row["checkouts"] or 0),
        }

    conversion_result = await db.execute(
        text("""
            SELECT
                campaign_id,
                COUNT(*)::int AS conversions,
                COALESCE(SUM(total), 0)::numeric(12,2) AS revenue
            FROM (
                SELECT DISTINCT
                    COALESCE(e.metadata->>'campaign_id', sc.campaign_id) AS campaign_id,
                    o.id,
                    o.total
                FROM analytics_events e
                LEFT JOIN (
                    SELECT DISTINCT ON (session_id)
                        session_id,
                        metadata->>'campaign_id' AS campaign_id
                    FROM analytics_events
                    WHERE shop_id = CAST(:shop_id AS uuid)
                      AND session_id IS NOT NULL
                      AND metadata ? 'campaign_id'
                    ORDER BY session_id, created_at DESC
                ) sc ON sc.session_id = e.session_id
                JOIN orders o
                  ON o.shop_id = e.shop_id
                 AND o.id::text = e.metadata->>'order_id'
                WHERE e.shop_id = CAST(:shop_id AS uuid)
                  AND e.event_type = 'conversion'
                  AND e.metadata ? 'order_id'
                  AND COALESCE(e.metadata->>'campaign_id', sc.campaign_id) IS NOT NULL
                  AND o.status NOT IN ('cancelled', 'returned')
            ) attributed_orders
            GROUP BY campaign_id
        """),
        {"shop_id": str(shop_id)},
    )
    for row in conversion_result.mappings().all():
        campaign_id = str(row["campaign_id"])
        metrics = out.setdefault(campaign_id, _empty_performance())
        metrics["conversions"] = int(row["conversions"] or 0)
        metrics["revenue"] = float(row["revenue"] or 0)

    for metrics in out.values():
        views = int(metrics["views"])
        clicks = int(metrics["clicks"])
        metrics["ctr"] = round(clicks / views * 100, 2) if views > 0 else 0.0
        metrics["conversion_rate"] = _calculate_conversion_rate(
            views,
            clicks,
            int(metrics["conversions"]),
        )
        classification = _classify_campaign_performance(metrics)
        metrics["performance_tier"] = classification["performance_tier"]
        metrics["corrective_action"] = classification["corrective_action"]

    return out


async def get_campaign(db: AsyncSession, shop_id: UUID, campaign_id: UUID) -> MarketingCampaign:
    result = await db.execute(
        select(MarketingCampaign).where(
            MarketingCampaign.id == campaign_id,
            MarketingCampaign.shop_id == shop_id,
        )
    )
    campaign = result.scalar_one_or_none()
    if campaign is None:
        raise ValueError(f"Campaign {campaign_id} not found")
    return campaign


async def create_campaign(
    db: AsyncSession,
    shop_id: UUID,
    user_id: UUID,
    data: dict[str, Any],
) -> MarketingCampaign:
    campaign = MarketingCampaign(
        shop_id=shop_id,
        created_by=user_id,
        name=data["name"],
        type=data.get("type", "general"),
        status="draft",
        config=data.get("config") or {},
        starts_at=data.get("starts_at"),
        ends_at=data.get("ends_at"),
        budget=Decimal(str(data["budget"])) if data.get("budget") is not None else None,
    )
    campaign.status = _derive_status(campaign)
    if campaign.status == "active":
        await _capture_baseline(db, campaign)
    db.add(campaign)
    await db.flush()
    await db.refresh(campaign)
    return campaign


async def update_campaign(
    db: AsyncSession,
    shop_id: UUID,
    campaign_id: UUID,
    data: dict[str, Any],
) -> MarketingCampaign:
    campaign = await get_campaign(db, shop_id, campaign_id)
    old_status = campaign.status
    if "name" in data and data["name"] is not None:
        campaign.name = data["name"]
    if "type" in data and data["type"] is not None:
        campaign.type = data["type"]
    if "config" in data and data["config"] is not None:
        campaign.config = data["config"]
    if "starts_at" in data:
        campaign.starts_at = data["starts_at"]
    if "ends_at" in data:
        campaign.ends_at = data["ends_at"]
    if "budget" in data:
        campaign.budget = Decimal(str(data["budget"])) if data["budget"] is not None else None
    if "results" in data and data["results"] is not None:
        campaign.results = data["results"]
    campaign.status = _derive_status(campaign)
    if campaign.status == "active" and old_status != "active" and not (campaign.config or {}).get("_baseline"):
        await _capture_baseline(db, campaign)
    await db.flush()
    await db.refresh(campaign)
    return campaign


async def update_campaign_status(
    db: AsyncSession,
    shop_id: UUID,
    campaign_id: UUID,
    new_status: str,
) -> MarketingCampaign:
    if new_status not in VALID_STATUSES:
        raise ValueError(f"Invalid status: {new_status}")
    campaign = await get_campaign(db, shop_id, campaign_id)
    allowed = STATUS_TRANSITIONS.get(campaign.status, set())
    if new_status not in allowed:
        raise ValueError(f"Cannot transition from '{campaign.status}' to '{new_status}'")
    campaign.status = new_status
    if new_status == "active" and not (campaign.config or {}).get("_baseline"):
        await _capture_baseline(db, campaign)
    await db.flush()
    await db.refresh(campaign)
    return campaign


async def delete_campaign(db: AsyncSession, shop_id: UUID, campaign_id: UUID) -> None:
    campaign = await get_campaign(db, shop_id, campaign_id)
    if campaign.status != "draft":
        raise ValueError("Only draft campaigns can be deleted")
    await db.delete(campaign)
    await db.flush()


async def get_marketing_summary(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    result = await db.execute(
        text("""
            WITH effective AS (
                SELECT
                    CASE
                        WHEN status IN ('paused', 'cancelled') THEN status
                        WHEN ends_at IS NOT NULL AND ends_at <= NOW() THEN 'completed'
                        WHEN starts_at IS NOT NULL AND starts_at <= NOW() THEN 'active'
                        WHEN starts_at IS NOT NULL AND starts_at > NOW() THEN 'scheduled'
                        ELSE 'draft'
                    END AS eff_status,
                    budget
                FROM marketing_campaigns
                WHERE shop_id = CAST(:shop_id AS uuid)
            )
            SELECT
                COUNT(*)                                                          AS total,
                COUNT(*) FILTER (WHERE eff_status = 'draft')                     AS draft,
                COUNT(*) FILTER (WHERE eff_status = 'active')                    AS active,
                COUNT(*) FILTER (WHERE eff_status = 'scheduled')                 AS scheduled,
                COUNT(*) FILTER (WHERE eff_status = 'paused')                    AS paused,
                COUNT(*) FILTER (WHERE eff_status = 'completed')                 AS completed,
                COUNT(*) FILTER (WHERE eff_status = 'cancelled')                 AS cancelled,
                COALESCE(SUM(budget) FILTER (WHERE eff_status = 'active'), 0)    AS active_budget
            FROM effective
        """),
        {"shop_id": str(shop_id)},
    )
    row = dict(result.mappings().one())
    campaign_performance = await get_campaign_performance(db, shop_id)
    performance = _empty_performance()
    for metrics in campaign_performance.values():
        performance["views"] += int(metrics["views"])
        performance["clicks"] += int(metrics["clicks"])
        performance["conversions"] += int(metrics["conversions"])
        performance["revenue"] += float(metrics["revenue"])
    performance["conversion_rate"] = _calculate_conversion_rate(
        int(performance["views"]),
        int(performance["clicks"]),
        int(performance["conversions"]),
    )
    return {
        "total": int(row["total"]),
        "by_status": {
            "draft": int(row["draft"]),
            "active": int(row["active"]),
            "scheduled": int(row["scheduled"]),
            "paused": int(row["paused"]),
            "completed": int(row["completed"]),
            "cancelled": int(row["cancelled"]),
        },
        "active_budget": float(row["active_budget"]),
        "performance": performance,
    }


async def generate_suggestions(db: AsyncSession, shop_id: UUID, user_id: UUID) -> dict[str, Any]:
    """Generate AI campaign suggestions and push them to the approval queue."""
    catalog_rows = await db.execute(
        text("""
            SELECT id::text AS id, name, price::text AS price, sales_count, tags, category
            FROM products
            WHERE shop_id = CAST(:shop_id AS uuid) AND is_active = true
            ORDER BY sales_count DESC
            LIMIT 10
        """),
        {"shop_id": str(shop_id)},
    )
    products = [dict(r) for r in catalog_rows.mappings().all()]

    full_catalog_rows = await db.execute(
        text("""
            SELECT
                p.id::text AS id, p.name, p.sku, p.price::text AS price,
                p.sales_count, p.stock_qty, p.tags,
                COALESCE(c.name, p.category, 'Uncategorized') AS category_name
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            WHERE p.shop_id = CAST(:shop_id AS uuid) AND p.is_active = true
            ORDER BY COALESCE(c.name, p.category), p.sales_count DESC
        """),
        {"shop_id": str(shop_id)},
    )
    all_products_by_category: dict[str, list[dict]] = {}
    for row in full_catalog_rows.mappings().all():
        r = dict(row)
        cat = r.pop("category_name", "Uncategorized") or "Uncategorized"
        all_products_by_category.setdefault(cat, []).append(r)

    bd_context = _get_bangladesh_context()

    segment_rows = await db.execute(
        text("""
            SELECT segment, COUNT(*)::int AS count
            FROM customers
            WHERE shop_id = CAST(:shop_id AS uuid)
            GROUP BY segment
        """),
        {"shop_id": str(shop_id)},
    )
    segments = {r["segment"]: r["count"] for r in segment_rows.mappings().all()}

    order_rows = await db.execute(
        text("""
            SELECT
                COUNT(*)::int                           AS total_orders,
                COALESCE(SUM(total), 0)::numeric(12,2)  AS revenue
            FROM orders
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND created_at >= NOW() - INTERVAL '30 days'
        """),
        {"shop_id": str(shop_id)},
    )
    order_summary = dict(order_rows.mappings().one())

    # Build recent campaign history (last 60 days) from both approval queue and live campaigns
    recent_queue_rows = await db.execute(
        text("""
            SELECT
                summary AS name,
                details->>'type' AS type,
                status,
                created_at::date::text AS proposed_date
            FROM approval_queue
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND module = 'marketing'
              AND action_type = 'campaign_suggestion'
              AND created_at >= NOW() - INTERVAL '60 days'
            ORDER BY created_at DESC
        """),
        {"shop_id": str(shop_id)},
    )
    recent_live_rows = await db.execute(
        text("""
            SELECT
                name,
                type,
                status,
                created_at::date::text AS proposed_date
            FROM marketing_campaigns
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND created_at >= NOW() - INTERVAL '60 days'
            ORDER BY created_at DESC
            LIMIT 20
        """),
        {"shop_id": str(shop_id)},
    )
    recent_history: list[dict] = [
        dict(r) for r in recent_queue_rows.mappings().all()
    ] + [
        dict(r) for r in recent_live_rows.mappings().all()
    ]

    intelligence = await get_marketing_intelligence_context(db, shop_id)
    prompt = _build_suggestion_prompt(
        products, segments, order_summary, intelligence,
        all_products_by_category=all_products_by_category,
        bd_context=bd_context,
        recent_history=recent_history,
    )
    raw = await _call_groq(prompt)
    suggestions = _parse_suggestions(raw, products, intelligence, recent_history=recent_history)

    # Enrich affected_products: validate UUIDs and fill in missing ones by product name
    id_set: set[str] = set()
    name_to_id: dict[str, str] = {}
    for cat_products in all_products_by_category.values():
        for p in cat_products:
            id_set.add(p["id"])
            name_to_id[p["name"].lower()] = p["id"]
    for s in suggestions:
        enriched = []
        for ap in s.get("affected_products", []):
            pid = ap.get("product_id", "")
            name = ap.get("name", "")
            if pid and pid in id_set:
                enriched.append(ap)
            elif name:
                enriched.append({"product_id": name_to_id.get(name.lower(), ""), "name": name})
        s["affected_products"] = enriched

    # Deduplicate: skip anything whose name matches an existing pending suggestion
    existing_names = {r["name"] for r in recent_history if r.get("status") == "pending"}

    created = 0
    for s in suggestions:
        if s["name"] in existing_names:
            continue
        item = ApprovalQueue(
            shop_id=shop_id,
            module="marketing",
            action_type="campaign_suggestion",
            summary=s["name"],
            details=s,
            priority=s.get("priority", "normal"),
            status="pending",
        )
        db.add(item)
        created += 1

    if created:
        await db.flush()

    return {"created": created, "message": f"{created} campaign suggestion(s) added to approval queue. {len(suggestions) - created} duplicates ignored."}


async def clear_suggestions(db: AsyncSession, shop_id: UUID) -> None:
    """Clear all pending marketing campaign suggestions from the approval queue."""
    await db.execute(
        text("""
            DELETE FROM approval_queue 
            WHERE shop_id = CAST(:shop_id AS uuid) 
              AND module = 'marketing' 
              AND action_type = 'campaign_suggestion' 
              AND status = 'pending'
        """),
        {"shop_id": str(shop_id)},
    )
    await db.flush()


async def get_marketing_intelligence_context(db: AsyncSession, shop_id: UUID) -> dict[str, Any]:
    top_views = await db.execute(
        text("""
            SELECT
                p.id::text AS product_id,
                p.name,
                p.stock_qty,
                COUNT(ae.id)::int AS views
            FROM analytics_events ae
            JOIN products p ON p.id = ae.product_id
            WHERE ae.shop_id = CAST(:shop_id AS uuid)
              AND ae.event_type = 'product_view'
              AND ae.product_id IS NOT NULL
              AND ae.created_at >= NOW() - INTERVAL '30 days'
            GROUP BY p.id, p.name, p.stock_qty
            ORDER BY views DESC
            LIMIT 8
        """),
        {"shop_id": str(shop_id)},
    )

    search_terms = await db.execute(
        text("""
            SELECT
                LOWER(TRIM(metadata->>'query')) AS query,
                COUNT(*)::int AS count
            FROM analytics_events
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND event_type = 'search'
              AND metadata ? 'query'
              AND NULLIF(TRIM(metadata->>'query'), '') IS NOT NULL
              AND created_at >= NOW() - INTERVAL '30 days'
            GROUP BY LOWER(TRIM(metadata->>'query'))
            ORDER BY count DESC
            LIMIT 8
        """),
        {"shop_id": str(shop_id)},
    )

    low_conversion = await db.execute(
        text("""
            WITH views AS (
                SELECT product_id, COUNT(*)::int AS view_count
                FROM analytics_events
                WHERE shop_id = CAST(:shop_id AS uuid)
                  AND event_type = 'product_view'
                  AND product_id IS NOT NULL
                  AND created_at >= NOW() - INTERVAL '30 days'
                GROUP BY product_id
            ),
            sales AS (
                SELECT oi.product_id, COALESCE(SUM(oi.quantity), 0)::int AS units_sold
                FROM order_items oi
                JOIN orders o ON o.id = oi.order_id
                WHERE o.shop_id = CAST(:shop_id AS uuid)
                  AND o.created_at >= NOW() - INTERVAL '30 days'
                  AND o.status NOT IN ('cancelled', 'returned')
                GROUP BY oi.product_id
            )
            SELECT
                p.id::text AS product_id,
                p.name,
                p.stock_qty,
                v.view_count,
                COALESCE(s.units_sold, 0)::int AS units_sold
            FROM views v
            JOIN products p ON p.id = v.product_id
            LEFT JOIN sales s ON s.product_id = p.id
            WHERE p.shop_id = CAST(:shop_id AS uuid)
              AND p.is_active = true
              AND v.view_count >= 2
              AND COALESCE(s.units_sold, 0) = 0
            ORDER BY v.view_count DESC
            LIMIT 8
        """),
        {"shop_id": str(shop_id)},
    )

    low_stock = await db.execute(
        text("""
            SELECT id::text AS product_id, name, stock_qty, sales_count
            FROM products
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND is_active = true
              AND stock_qty <= 10
            ORDER BY stock_qty ASC, sales_count DESC
            LIMIT 8
        """),
        {"shop_id": str(shop_id)},
    )

    questions = await db.execute(
        text("""
            SELECT m.content
            FROM chat_messages m
            JOIN chat_conversations c ON c.id = m.conversation_id
            WHERE c.shop_id = CAST(:shop_id AS uuid)
              AND m.role = 'customer'
            ORDER BY m.created_at DESC
            LIMIT 8
        """),
        {"shop_id": str(shop_id)},
    )

    # Category breakdown from conversation intelligence
    cat_rows = await db.execute(
        text("""
            SELECT
                COALESCE(category, 'uncategorized') AS category,
                COUNT(*)::int AS count
            FROM chat_conversations
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND created_at >= NOW() - INTERVAL '30 days'
            GROUP BY category
            ORDER BY count DESC
        """),
        {"shop_id": str(shop_id)},
    )

    # Top keywords from conversation intelligence
    kw_rows = await db.execute(
        text("""
            SELECT kw, COUNT(*)::int AS cnt
            FROM chat_conversations,
                 jsonb_array_elements_text(COALESCE(keywords, '[]'::jsonb)) AS kw
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND created_at >= NOW() - INTERVAL '30 days'
            GROUP BY kw
            ORDER BY cnt DESC
            LIMIT 10
        """),
        {"shop_id": str(shop_id)},
    )

    _expiry_base = """
        SELECT p.id::text AS product_id, p.name, p.sku, p.expiry_date::text AS expiry_date,
               p.stock_qty, p.price::numeric AS price,
               (p.expiry_date - CURRENT_DATE)::int AS days_until_expiry
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.shop_id = CAST(:shop_id AS uuid)
          AND p.is_active = true
          AND p.expiry_date IS NOT NULL
          AND (c.expiry_relevant IS NULL OR c.expiry_relevant = true)
    """
    _critical_expiry_rows = [dict(r) for r in (await db.execute(
        text(_expiry_base + """
              AND p.expiry_date >= CURRENT_DATE
              AND p.expiry_date < CURRENT_DATE + INTERVAL '8 days'
              AND p.stock_qty > 0
            ORDER BY p.expiry_date ASC
            LIMIT 6
        """),
        {"shop_id": str(shop_id)},
    )).mappings().all()]
    _expiring_soon_rows = [dict(r) for r in (await db.execute(
        text(_expiry_base + """
              AND p.expiry_date >= CURRENT_DATE + INTERVAL '8 days'
              AND p.expiry_date < CURRENT_DATE + INTERVAL '31 days'
              AND p.stock_qty > 5
            ORDER BY p.expiry_date ASC
            LIMIT 6
        """),
        {"shop_id": str(shop_id)},
    )).mappings().all()]
    _watch_expiry_rows = [dict(r) for r in (await db.execute(
        text(_expiry_base + """
              AND p.expiry_date >= CURRENT_DATE + INTERVAL '31 days'
              AND p.expiry_date < CURRENT_DATE + INTERVAL '61 days'
              AND p.stock_qty > 10
            ORDER BY p.expiry_date ASC
            LIMIT 6
        """),
        {"shop_id": str(shop_id)},
    )).mappings().all()]
    near_expiry_rows = _critical_expiry_rows + _expiring_soon_rows

    high_rating_low_views = await db.execute(
        text("""
            WITH avg_views AS (
                SELECT COALESCE(AVG(cnt), 0)::float AS avg_cnt
                FROM (
                    SELECT COUNT(*)::int AS cnt
                    FROM analytics_events
                    WHERE shop_id = CAST(:shop_id AS uuid)
                      AND event_type = 'product_view'
                      AND created_at >= NOW() - INTERVAL '30 days'
                    GROUP BY product_id
                ) sub
            )
            SELECT p.id::text AS product_id, p.name, p.sku, p.rating::numeric AS rating,
                   p.stock_qty, COALESCE(vc.view_count, 0)::int AS view_count
            FROM products p
            CROSS JOIN avg_views av
            LEFT JOIN (
                SELECT product_id, COUNT(*)::int AS view_count
                FROM analytics_events
                WHERE shop_id = CAST(:shop_id AS uuid)
                  AND event_type = 'product_view'
                  AND created_at >= NOW() - INTERVAL '30 days'
                GROUP BY product_id
            ) vc ON vc.product_id = p.id
            WHERE p.shop_id = CAST(:shop_id AS uuid)
              AND p.is_active = true
              AND p.rating >= 3.5
              AND COALESCE(vc.view_count, 0) < GREATEST(av.avg_cnt * 0.5, 3)
            ORDER BY p.rating DESC
            LIMIT 8
        """),
        {"shop_id": str(shop_id)},
    )

    high_sales_low_stock = await db.execute(
        text("""
            SELECT id::text AS product_id, name, sku, stock_qty, sales_count
            FROM products
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND is_active = true
              AND stock_qty <= 15
              AND sales_count >= 5
            ORDER BY sales_count DESC
            LIMIT 8
        """),
        {"shop_id": str(shop_id)},
    )

    # Competitor price position: our products priced above verified competitor median
    competitor_cheaper = await db.execute(
        text("""
            WITH latest_snaps AS (
                SELECT DISTINCT ON (cp.id)
                    cp.product_id,
                    cp.match_confidence,
                    ps.price AS comp_price
                FROM competitor_products cp
                JOIN price_snapshots ps ON ps.competitor_product_id = cp.id
                WHERE cp.match_confidence >= 0.70
                  AND ps.in_stock = TRUE
                ORDER BY cp.id, ps.scraped_at DESC
            ),
            comp_median AS (
                SELECT
                    product_id,
                    COUNT(*)::int AS competitor_count,
                    PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY comp_price) AS median_price
                FROM latest_snaps
                GROUP BY product_id
                HAVING COUNT(*) >= 2
            )
            SELECT
                p.id::text AS product_id,
                p.name,
                p.sku,
                p.price::numeric AS our_price,
                cm.median_price::numeric AS competitor_median,
                cm.competitor_count,
                ROUND((((p.price - cm.median_price) / NULLIF(cm.median_price, 0)) * 100)::numeric, 1) AS gap_pct
            FROM comp_median cm
            JOIN products p ON p.id = cm.product_id
            WHERE p.shop_id = CAST(:shop_id AS uuid)
              AND p.is_active = TRUE
              AND p.price > cm.median_price * 1.05
            ORDER BY gap_pct DESC
            LIMIT 6
        """),
        {"shop_id": str(shop_id)},
    )

    # Top feature topics customers ask about (shop-wide, last 30 days)
    feature_topics = await get_chat_feature_topics_by_sku(db, shop_id, days=30, limit=8)

    return {
        "top_viewed_products": [dict(row) for row in top_views.mappings().all()],
        "recent_search_terms": [dict(row) for row in search_terms.mappings().all()],
        "low_conversion_products": [dict(row) for row in low_conversion.mappings().all()],
        "low_stock_products": [dict(row) for row in low_stock.mappings().all()],
        "recent_customer_questions": [
            {"question": str(row["content"])[:180]} for row in questions.mappings().all()
        ],
        "conversation_categories": {
            row["category"]: row["count"] for row in cat_rows.mappings().all()
        },
        "top_conversation_keywords": [
            {"keyword": row["kw"], "count": row["cnt"]} for row in kw_rows.mappings().all()
        ],
        "near_expiry_products": near_expiry_rows,
        "critical_expiry_products": _critical_expiry_rows,
        "expiring_soon_products": _expiring_soon_rows,
        "watch_expiry_products": _watch_expiry_rows,
        "high_rating_low_views": [dict(row) for row in high_rating_low_views.mappings().all()],
        "high_sales_low_stock": [dict(row) for row in high_sales_low_stock.mappings().all()],
        "competitor_cheaper_products": [dict(row) for row in competitor_cheaper.mappings().all()],
        "top_feature_topics": feature_topics,
    }


async def generate_copy(
    campaign_name: str,
    campaign_type: str,
    config: dict[str, Any],
) -> dict[str, Any]:
    """Generate marketing copy variants for a campaign."""
    target = config.get("target_audience", "general customers")
    product_focus = config.get("product_focus", "")
    prompt = (
        "You are a marketing copywriter for a Bangladeshi SME shop.\n"
        f"Write 3 short marketing copy variants for this campaign:\n"
        f"  Campaign: {campaign_name}\n"
        f"  Type: {campaign_type}\n"
        f"  Target audience: {target}\n"
        + (f"  Product focus: {product_focus}\n" if product_focus else "")
        + "Each variant must be under 80 words.\n"
        "Return ONLY a JSON object with this structure:\n"
        '{"variants": [{"headline": "...", "body": "...", "cta": "..."}, ...]}\n'
        "No markdown, no explanation."
    )
    raw = await _call_groq(prompt)
    return _parse_copy(raw, campaign_name, campaign_type)


def _get_bangladesh_context() -> dict[str, str]:
    """Return current season, time-of-day, and day context for Bangladesh (UTC+6)."""
    now_bd = datetime.now(timezone.utc) + timedelta(hours=6)
    month = now_bd.month
    hour = now_bd.hour

    if month in (3, 4, 5, 6):
        season = "summer (গ্রীষ্ম)"
        season_notes = "Hot and dry. High demand for cold drinks, suncare, baby care, lightweight clothing, cooling products."
    elif month in (7, 8, 9):
        season = "monsoon (বর্ষা)"
        season_notes = "Heavy rain. High demand for umbrellas, rain gear, indoor comfort food, and skin/hair care."
    elif month in (10, 11):
        season = "autumn (শরৎ)"
        season_notes = "Mild and pleasant. Festival season (Durga Puja, pre-Eid). Gift items, traditional wear, and household goods in high demand."
    elif month in (12, 1, 2):
        season = "winter (শীত)"
        season_notes = "Cool and dry. High demand for warm clothing, blankets, hot beverages, skin moisturizers, and heaters."
    else:
        season = "spring (বসন্ত)"
        season_notes = "Pleasant weather. Good for outdoor promotions, seasonal produce, and new product launches."

    if 6 <= hour < 12:
        time_of_day = "morning"
        tod_notes = "Good for grocery/breakfast promotions. Schedule campaigns to run during this peak browsing window."
    elif 12 <= hour < 17:
        time_of_day = "afternoon"
        tod_notes = "Moderate activity. Suitable for awareness campaigns and scheduling evening flash sales."
    elif 17 <= hour < 21:
        time_of_day = "evening"
        tod_notes = "PEAK shopping time in Bangladesh. Best window for flash sales, WhatsApp broadcasts, and social media ads."
    else:
        time_of_day = "night"
        tod_notes = "Lower activity. Good for scheduling campaigns to launch the next morning."

    return {
        "date": now_bd.strftime("%Y-%m-%d"),
        "day": now_bd.strftime("%A"),
        "time_of_day": time_of_day,
        "tod_notes": tod_notes,
        "season": season,
        "season_notes": season_notes,
    }


def _format_recent_history_lines(history: list[dict]) -> list[str]:
    if not history:
        return []
    lines = [
        "=== RECENTLY PROPOSED OR RUN CAMPAIGNS (last 60 days — DO NOT repeat these) ===",
        "Study this list carefully. Generate campaigns with DIFFERENT types, angles, and product focus.",
        "If all three default types (facebook_ads, whatsapp, bundle) were recently proposed, invent a different approach.",
    ]
    for h in history[:20]:
        name = h.get("name") or "Unnamed"
        ctype = h.get("type") or "unknown"
        status = h.get("status") or "?"
        date = h.get("proposed_date") or "?"
        lines.append(f"  - [{date}] {name} (type: {ctype}, status: {status})")
    lines.append("")
    return lines


def _build_suggestion_prompt(
    products: list[dict],
    segments: dict[str, int],
    order_summary: dict,
    intelligence: dict[str, Any],
    all_products_by_category: dict[str, list[dict]] | None = None,
    bd_context: dict[str, str] | None = None,
    recent_history: list[dict] | None = None,
) -> str:
    bd = bd_context or _get_bangladesh_context()
    lines = [
        "You are a digital marketing advisor for a Bangladeshi SME shop owner.",
        f"TODAY: {bd['date']} ({bd['day']}), {bd['time_of_day']} in Bangladesh.",
        f"SEASON: {bd['season']} — {bd['season_notes']}",
        f"TIME NOTE: {bd['tod_notes']}",
        "",
        "Suggest 3-5 specific, actionable marketing campaigns based on the data below.",
        "Some campaigns should target ALL products (e.g. loyalty, store-wide discount).",
        "Others should target a SPECIFIC CATEGORY or SET OF PRODUCTS — especially when the season or data signals a clear opportunity (e.g. baby care in summer, warm clothing in winter, clearance for expiring products).",
        "Each campaign must be practical for a small Bangladeshi business and use realistic local platforms.",
        "IMPORTANT: This shop is ONLINE-ONLY — there is no physical store. Do NOT suggest in-store displays, shelf cards, counter posters, or any physical point-of-sale materials.",
        "",
        *_format_recent_history_lines(recent_history or []),
        "",
        "BUDGET RULES (do not go below these floors — running an ad for less is wasted money):",
        "  - Facebook/Instagram paid ads: minimum BDT 5,000 for meaningful reach over 1 week (BDT 700/day minimum for any visible distribution).",
        "  - Google Ads: minimum BDT 8,000–12,000 for a week of keyword coverage.",
        "  - SMS broadcast: BDT 0.30–0.50 per SMS × list size; 500 contacts = ~BDT 200 for messages, but content creation adds BDT 1,000–2,000.",
        "  - WhatsApp Business broadcast: near-zero cost for existing contact list; budget goes to content creation and any API fees (BDT 500–1,500).",
        "  - Graphic design / creative content (product photos, ad creatives): BDT 1,500–4,000 per set.",
        "  - Influencer/content creation add-on: BDT 3,000–10,000 per post.",
        "  Never suggest a paid social or search campaign under BDT 4,000 — it will get zero meaningful reach.",
        "",
        "OUTCOME RULES (be honest and conservative — don't overpromise):",
        "  - Facebook ads for a small Bangladeshi shop with a modest budget typically reach 2,000–8,000 people and generate 5–30 incremental orders per week, not hundreds.",
        "  - WhatsApp broadcasts to an existing list see 20–40% open rates; expect 3–10% of recipients to act.",
        "  - Seasonal bundles rarely shift more than 10–20% sales volume in the first 2 weeks.",
        "  - Conversion rate improvements take 2–4 weeks to show, not days.",
        "  - Always express outcomes as ranges (e.g. '5–15 additional orders'), not single optimistic numbers.",
        "  - Never claim '50% increase in sales' or '100 new customers' for a BDT 5,000 campaign.",
        "",
        "Return ONLY a JSON array. Each item must have EXACTLY these keys:",
        '  name (string),',
        '  type (one of: "discount"|"bundle"|"seasonal"|"loyalty"|"flash_sale"|"facebook_ads"|"whatsapp"|"sms"|"google_ads"),',
        '  platform (string — e.g. "Facebook & Instagram", "WhatsApp Business", "Facebook & WhatsApp", "Google Ads", "SMS broadcast"),',
        '  target_audience (string — be specific, e.g. "repeat female customers aged 25-45"),',
        '  key_message (string — the core hook in one sentence),',
        '  execution_steps (array of 3-4 strings — concrete steps: what to post, when, how to run the ad, what offer to make),',
        '  suggested_budget_bdt (integer — must respect the budget floors above; never below 4000 for paid ads),',
        '  expected_outcome (string — conservative, honest range, e.g. "5–15 additional orders within 2 weeks"),',
        '  priority ("low"|"normal"|"high"),',
        '  affected_products (array of objects, each {"product_id": "<uuid>", "name": "<name>"} — RULES:',
        '    * CATEGORY-SPECIFIC campaigns (seasonal, bundle, clearance, product-type promotions like baby care, winter clothing, etc.): you MUST find the relevant category in the catalog below and include EVERY product listed under it. A "Summer Baby Care Bundle" must include all products in the Baby Care category.',
        '    * Use [] ONLY when the campaign genuinely applies to ALL products equally with no product or category bias (e.g. a store-wide loyalty broadcast).',
        '    * Copy product_id values EXACTLY as shown in the catalog — the UUID that appears after "id=" on each product line.)',
        "",
    ]
    if all_products_by_category:
        lines.append("=== FULL PRODUCT CATALOG (by category — use product_id and name in affected_products) ===")
        for cat_name, cat_products in all_products_by_category.items():
            lines.append(f"[{cat_name}]")
            for p in cat_products:
                tags = ", ".join(p.get("tags") or []) or ""
                tag_str = f" | tags: {tags}" if tags else ""
                lines.append(
                    f"  id={p['id']} | {p['name']} | {p['price']} BDT | stock: {p['stock_qty']}{tag_str}"
                )
    elif products:
        lines.append("=== TOP PRODUCTS (by sales) ===")
        for p in products[:8]:
            tags = ", ".join(p.get("tags") or []) or "none"
            lines.append(
                f"- {p['name']} | {p['price']} BDT | sold {p['sales_count']} units | tags: {tags}"
            )
    if segments:
        lines.append("\n=== CUSTOMER SEGMENTS ===")
        for seg, count in segments.items():
            lines.append(f"- {seg}: {count} customers")
    lines.append(
        f"\n=== LAST 30 DAYS ===\nOrders: {order_summary['total_orders']} | Revenue: {order_summary['revenue']} BDT"
    )
    top_viewed = intelligence.get("top_viewed_products") or []
    if top_viewed:
        lines.append("\n=== TOP VIEWED PRODUCTS (last 30 days) ===")
        for p in top_viewed[:6]:
            lines.append(f"- {p['name']} | views: {p['views']} | stock: {p['stock_qty']}")
    searches = intelligence.get("recent_search_terms") or []
    if searches:
        lines.append("\n=== RECENT SEARCH DEMAND ===")
        for item in searches[:6]:
            lines.append(f"- {item['query']} | searches: {item['count']}")
    questions = intelligence.get("recent_customer_questions") or []
    if questions:
        lines.append("\n=== RECENT CUSTOMER QUESTIONS ===")
        for item in questions[:6]:
            lines.append(f"- {item['question']}")
    # Conversation intelligence signals
    conv_categories = intelligence.get("conversation_categories") or {}
    if conv_categories:
        lines.append("\n=== CUSTOMER INQUIRY CATEGORIES (last 30 days) ===")
        for cat, cnt in list(conv_categories.items())[:6]:
            lines.append(f"- {cat.replace('_', ' ')}: {cnt} conversations")
    conv_keywords = intelligence.get("top_conversation_keywords") or []
    if conv_keywords:
        lines.append("\n=== TOP CUSTOMER KEYWORDS (from chat) ===")
        for kw_item in conv_keywords[:8]:
            lines.append(f"- {kw_item['keyword']} (mentioned {kw_item['count']}x)")
    low_conversion = intelligence.get("low_conversion_products") or []
    if low_conversion:
        lines.append("\n=== HIGH INTEREST, LOW CONVERSION PRODUCTS ===")
        for p in low_conversion[:6]:
            lines.append(
                f"- {p['name']} | views: {p['view_count']} | sold: {p['units_sold']} | stock: {p['stock_qty']}"
            )
    low_stock = intelligence.get("low_stock_products") or []
    if low_stock:
        lines.append("\n=== LOW STOCK PRODUCTS TO AVOID PROMOTING HEAVILY ===")
        for p in low_stock[:6]:
            lines.append(f"- {p['name']} | stock: {p['stock_qty']}")
    critical_expiry = intelligence.get("critical_expiry_products") or []
    if critical_expiry:
        lines.append("\n=== CRITICAL EXPIRY PRODUCTS (expire within 7 days — urgent) ===")
        for p in critical_expiry[:6]:
            lines.append(f"- {p['name']} | expiry: {p['expiry_date']} | days left: {p.get('days_until_expiry', '?')} | stock: {p['stock_qty']} | price: {p['price']} BDT")
        lines.append("  -> URGENT: 60-70% discount needed immediately to clear stock before expiry.")
    expiring_soon = intelligence.get("expiring_soon_products") or []
    if expiring_soon:
        lines.append("\n=== EXPIRING SOON PRODUCTS (expire in 8-30 days) ===")
        for p in expiring_soon[:6]:
            lines.append(f"- {p['name']} | expiry: {p['expiry_date']} | days left: {p.get('days_until_expiry', '?')} | stock: {p['stock_qty']} | price: {p['price']} BDT")
        lines.append("  -> Apply 25-35% clearance discount with a 5-day urgency window.")
    watch_expiry = intelligence.get("watch_expiry_products") or []
    if watch_expiry:
        lines.append("\n=== WATCH EXPIRY PRODUCTS (expire in 31-60 days) ===")
        for p in watch_expiry[:6]:
            lines.append(f"- {p['name']} | expiry: {p['expiry_date']} | days left: {p.get('days_until_expiry', '?')} | stock: {p['stock_qty']} | price: {p['price']} BDT")
        lines.append("  -> Early-bird 10-15% discount now to avoid emergency clearance later.")
    high_rating_lv = intelligence.get("high_rating_low_views") or []
    if high_rating_lv:
        lines.append("\n=== HIGH-RATED BUT LOW-VISIBILITY PRODUCTS (discovery opportunity) ===")
        for p in high_rating_lv[:6]:
            lines.append(f"- {p['name']} | rating: {p['rating']} | views (30d): {p['view_count']}")
        lines.append("  -> These products deserve more visibility — consider a discovery/boost campaign.")
    high_sales_ls = intelligence.get("high_sales_low_stock") or []
    if high_sales_ls:
        lines.append("\n=== HIGH-DEMAND LOW-STOCK PRODUCTS (do NOT discount — protect stock) ===")
        for p in high_sales_ls[:6]:
            lines.append(f"- {p['name']} | stock: {p['stock_qty']} | sold: {p['sales_count']}")
        lines.append("  -> Avoid promoting these products with discounts. Consider inventory urgency messaging instead.")
    competitor_cheaper = intelligence.get("competitor_cheaper_products") or []
    if competitor_cheaper:
        lines.append("\n=== PRODUCTS PRICED ABOVE COMPETITOR MEDIAN (price-sensitive opportunity) ===")
        for p in competitor_cheaper[:6]:
            lines.append(
                f"- {p['name']} | our price: {p['our_price']} BDT | competitor median: {p['competitor_median']} BDT"
                f" | gap: +{p['gap_pct']}% | {p['competitor_count']} competitors"
            )
        lines.append(
            "  -> For these products, avoid pure discount campaigns — instead highlight unique value, bundle with "
            "complementary items, or use 'quality guarantee' messaging to justify the premium."
        )
    feature_topics = intelligence.get("top_feature_topics") or []
    if feature_topics:
        lines.append("\n=== TOP PRODUCT FEATURES CUSTOMERS ASK ABOUT (use in ad copy) ===")
        for ft in feature_topics[:8]:
            sku_note = f" (SKU: {ft['sku']})" if ft.get("sku") else ""
            lines.append(f"- {ft['topic']}{sku_note}: mentioned {ft.get('count', 0)}x in customer chats")
        lines.append("  -> Incorporate these features prominently in campaign key messages and creatives.")
    lines.append(
        "\nIMPORTANT: Make campaigns diverse - suggest at least one social media campaign, "
        "one direct customer engagement campaign (WhatsApp or SMS), and one discount or bundle campaign."
    )
    lines.append("Avoid campaigns that would heavily promote products with low or zero stock.")
    lines.append("Return only valid JSON array, no markdown, no explanation.")
    return "\n".join(lines)


async def _call_groq(prompt: str) -> str:
    settings = get_settings()
    if not settings.groq_api_key:
        logger.warning("GROQ_API_KEY not set — using rule-based fallback")
        return ""
    try:
        from groq import AsyncGroq
        client = AsyncGroq(api_key=settings.groq_api_key)
        response = await client.chat.completions.create(
            model=settings.groq_model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=2048,
            temperature=0.4,
        )
        return response.choices[0].message.content or ""
    except Exception as e:
        logger.error("Groq call failed for marketing: %s", e)
        return ""


def _parse_suggestions(
    raw: str,
    products: list[dict],
    intelligence: dict[str, Any] | None = None,
    recent_history: list[dict] | None = None,
) -> list[dict[str, Any]]:
    if raw:
        try:
            start = raw.find("[")
            end = raw.rfind("]") + 1
            if start != -1 and end > start:
                items = json.loads(raw[start:end])
                result = []
                for item in items:
                    if not isinstance(item, dict) or not item.get("name"):
                        continue
                    steps = item.get("execution_steps", [])
                    if isinstance(steps, str):
                        steps = [steps]
                    raw_affected = item.get("affected_products") or []
                    affected_products = []
                    for ap in raw_affected:
                        if isinstance(ap, dict) and ap.get("name"):
                            affected_products.append({
                                "product_id": str(ap.get("product_id", "")),
                                "name": str(ap["name"]),
                            })
                        elif isinstance(ap, str) and ap.strip():
                            affected_products.append({"product_id": "", "name": ap.strip()})
                    result.append({
                        "name": item["name"],
                        "type": item.get("type", "general"),
                        "platform": item.get("platform", ""),
                        "target_audience": item.get("target_audience", "all customers"),
                        "key_message": item.get("key_message", ""),
                        "execution_steps": steps,
                        "suggested_budget_bdt": item.get("suggested_budget_bdt", 0),
                        "expected_outcome": item.get("expected_outcome", ""),
                        "priority": item.get("priority", "normal"),
                        "affected_products": affected_products,
                    })
                if result:
                    return result
        except (json.JSONDecodeError, KeyError, TypeError) as e:
            logger.warning("Could not parse AI campaign suggestions: %s", e)

    # Rule-based fallback
    intelligence = intelligence or {}
    # Build set of campaign types proposed/run in the last 30 days to avoid repeating them
    from datetime import date as _date
    cutoff = (_date.today() - timedelta(days=30)).isoformat()
    recently_used_types: set[str] = set()
    recently_used_names: set[str] = set()
    for h in (recent_history or []):
        if (h.get("proposed_date") or "") >= cutoff:
            if h.get("type"):
                recently_used_types.add(h["type"])
            if h.get("name"):
                recently_used_names.add(h["name"])

    top_viewed = intelligence.get("top_viewed_products") or []
    low_conversion = intelligence.get("low_conversion_products") or []
    searches = intelligence.get("recent_search_terms") or []
    questions = intelligence.get("recent_customer_questions") or []
    top_name = (
        (top_viewed[0].get("name") if top_viewed else None)
        or (products[0]["name"] if products else None)
        or "your top product"
    )
    demand_phrase = str(searches[0]["query"]) if searches else "popular customer searches"
    question_phrase = str(questions[0]["question"]) if questions else "recent customer questions"
    low_conversion_name = str(low_conversion[0]["name"]) if low_conversion else top_name
    _fb_item = {
        "name": f"Facebook Boost — {top_name}",
        "type": "facebook_ads",
        "platform": "Facebook & Instagram",
        "target_audience": "local area customers aged 20-50 with interest in grocery/home goods",
        "key_message": f"Limited-time deal on {top_name} — order now before it's gone!",
        "execution_steps": [
            f"Create a clear product photo post for {top_name} with the discounted price visible.",
            "Boost the post for 7 days targeting your city + 20km radius, age 20-50.",
            "Set a 15% off discount code 'FLASH15' valid for 72 hours.",
            "Reply to all comments and DMs within a few hours to convert interest into orders.",
        ],
        "suggested_budget_bdt": 5000,
        "expected_outcome": "Estimated 5–15 incremental orders over 7 days; reach of 3,000–6,000 people depending on targeting",
        "priority": "high",
        "affected_products": [],
    }
    _wa_item = {
        "name": "WhatsApp Loyalty Broadcast",
        "type": "whatsapp",
        "platform": "WhatsApp Business",
        "target_audience": "repeat customers who ordered more than once",
        "key_message": "We value your loyalty — here's an exclusive deal just for you.",
        "execution_steps": [
            "Export your repeat customer list and save numbers in WhatsApp Business.",
            "Send a broadcast message: 'Hi [Name], as a valued customer get 10% off your next order. Use code LOYAL10. Valid 3 days.'",
            "Include a product photo of your top 2 sellers in the message.",
            "Follow up after 2 days with a single reminder to customers who haven't ordered.",
        ],
        "suggested_budget_bdt": 1000,
        "expected_outcome": "Expect 5–15% of broadcast recipients to act within 3–5 days, depending on list size and relationship quality",
        "priority": "normal",
        "affected_products": [],
    }
    _bundle_item = {
        "name": "Bundle & Save Online Offer",
        "type": "bundle",
        "platform": "Facebook & WhatsApp",
        "target_audience": "existing online customers and Facebook page followers",
        "key_message": "Buy more, save more — bundle deals available now.",
        "execution_steps": [
            "Create 2-3 product bundles combining your top sellers with complementary items at 10-15% combined discount.",
            "Post a bundle graphic on your Facebook page with the total price and saving clearly shown.",
            "Send a WhatsApp broadcast to your customer list announcing the bundle.",
            "Pin the bundle post and add it to your website/storefront homepage.",
        ],
        "suggested_budget_bdt": 2000,
        "expected_outcome": "May lift average order value by 5–12% over 2–3 weeks; results are gradual, not immediate",
            "priority": "normal",
            "affected_products": [],
    }
    # Only include each default item if its type wasn't recently used
    result: list[dict[str, Any]] = []
    for candidate in [_fb_item, _wa_item, _bundle_item]:
        if candidate["type"] not in recently_used_types and candidate["name"] not in recently_used_names:
            result.append(candidate)

    # New signal-driven rules
    high_rating_lv = intelligence.get("high_rating_low_views") or []
    high_sales_ls = intelligence.get("high_sales_low_stock") or []
    critical_expiry_products = intelligence.get("critical_expiry_products") or []
    expiring_soon_products = intelligence.get("expiring_soon_products") or []
    watch_expiry_products = intelligence.get("watch_expiry_products") or []
    # IDs to avoid discounting
    avoid_ids = {p["product_id"] for p in high_sales_ls}

    if critical_expiry_products and "flash_sale" not in recently_used_types:
        exp = critical_expiry_products[0]
        exp_name = exp["name"]
        exp_date = exp.get("expiry_date", "very soon")
        days_left = exp.get("days_until_expiry", "?")
        result.append({
            "name": f"Urgent Clearance — {exp_name} (Last {days_left} Days)",
            "type": "flash_sale",
            "platform": "Facebook & WhatsApp",
            "target_audience": "all customers within same-day/next-day delivery range",
            "key_message": f"URGENT: {exp_name} expires in {days_left} days — 60% off, order now!",
            "execution_steps": [
                f"Post emergency flash sale content for {exp_name} with expiry date clearly visible.",
                "Apply 60-70% discount immediately and update the product page price.",
                "Broadcast to WhatsApp Business list with direct order link — priority message.",
                "Stop all promotion 24 hours before expiry to allow safe fulfilment.",
            ],
            "suggested_budget_bdt": 1500,
            "expected_outcome": "Goal: clear remaining stock before expiry date; don't expect profit — objective is minimising write-off loss",
            "priority": "high",
            "affected_products": [{"product_id": exp.get("product_id", ""), "name": exp_name}],
        })
    elif expiring_soon_products and "flash_sale" not in recently_used_types:
        exp = expiring_soon_products[0]
        exp_name = exp["name"]
        exp_date = exp.get("expiry_date", "soon")
        days_left = exp.get("days_until_expiry", "?")
        result.append({
            "name": f"Expiry Clearance — {exp_name}",
            "type": "flash_sale",
            "platform": "Facebook & WhatsApp",
            "target_audience": "all customers within delivery range",
            "key_message": f"Grab {exp_name} at 35% off — expires {exp_date}. Don't let it go to waste!",
            "execution_steps": [
                f"Post urgency-driven content on Facebook for {exp_name} with expiry date visible.",
                "Offer 25-35% discount for orders placed within the next 5 days.",
                "Broadcast to WhatsApp Business list with a direct order link.",
                "Stop promotion 24 hours before expiry to allow fulfilment time.",
            ],
            "suggested_budget_bdt": 2500,
            "expected_outcome": "Realistically clear 40–70% of near-expiry stock within 5–7 days; pace depends on existing customer base size",
            "priority": "high",
            "affected_products": [{"product_id": exp.get("product_id", ""), "name": exp_name}],
        })

    if watch_expiry_products and "discount" not in recently_used_types:
        watch = watch_expiry_products[0]
        watch_name = watch["name"]
        watch_date = watch.get("expiry_date", "within 2 months")
        result.append({
            "name": f"Early Bird Special — {watch_name}",
            "type": "discount",
            "platform": "Facebook & WhatsApp",
            "target_audience": "regular customers and local Facebook followers",
            "key_message": f"Early bird savings on {watch_name} — get it fresh at 15% off.",
            "execution_steps": [
                f"Create a 'freshness guarantee' post highlighting {watch_name} quality.",
                "Offer 10-15% early-bird discount valid for 2 weeks.",
                "Post a countdown graphic on Facebook and pin it to your page.",
                "Send a reminder WhatsApp broadcast after 1 week to customers who haven't purchased.",
            ],
            "suggested_budget_bdt": 2000,
            "expected_outcome": "Aim to move 20–40% of watch-tier stock over 2–3 weeks; prevents the need for a steeper emergency clearance later",
            "priority": "normal",
            "affected_products": [{"product_id": watch.get("product_id", ""), "name": watch_name}],
        })

    if high_rating_lv and "general" not in recently_used_types:
        disc_name = high_rating_lv[0]["name"]
        disc_rating = high_rating_lv[0].get("rating", "4+")
        # Only suggest if this product isn't already high-demand + low-stock
        if high_rating_lv[0].get("product_id") not in avoid_ids:
            result.append({
                "name": f"Discovery Boost — {disc_name}",
                "type": "general",
                "platform": "Facebook & Instagram",
                "target_audience": "new customers and people interested in similar products",
                "key_message": f"Rated {disc_rating}/5 by customers — but not many people know about {disc_name} yet.",
                "execution_steps": [
                    f"Create a 'customer favourite' post highlighting {disc_name}'s rating.",
                    "Boost the post to lookalike audiences of your existing buyers for 7 days (minimum BDT 5,000 for meaningful reach).",
                    "Share 1-2 authentic customer reviews in the post copy.",
                    "Link directly to the product page to reduce friction.",
                ],
                "suggested_budget_bdt": 5000,
                "expected_outcome": "Expect 500–2,000 additional post impressions; 3–8 new first-time inquiries or orders over 1–2 weeks",
                "priority": "normal",
                "affected_products": [{"product_id": high_rating_lv[0].get("product_id", ""), "name": disc_name}],
            })

    if high_sales_ls:
        protect_name = high_sales_ls[0]["name"]
        result.append({
            "name": f"Restock Alert — {protect_name}",
            "type": "general",
            "platform": "WhatsApp + Facebook",
            "target_audience": "customers who previously ordered or viewed this product",
            "key_message": f"{protect_name} is almost sold out — secure yours before stock runs out.",
            "execution_steps": [
                f"Post a low-stock urgency message for {protect_name} on Facebook (no budget needed — organic reach to followers).",
                "Send WhatsApp broadcast to previous buyers: 'Limited stock remaining — order now to avoid disappointment.'",
                "Do NOT offer a discount — demand is already high.",
                "After restocking, send a 'back in stock' broadcast to customers who inquired.",
            ],
            "suggested_budget_bdt": 1000,
            "expected_outcome": "Converts warm, existing interest — don't expect net-new customers; goal is to close pending demand before stock runs out",
            "priority": "normal",
            "affected_products": [{"product_id": high_sales_ls[0].get("product_id", ""), "name": protect_name}],
        })

    # TODO: re-enable competitor price suggestion rule after product matching completes

    for item in result:
        item["data_signals"] = {
            "top_search": demand_phrase,
            "recent_customer_question": question_phrase,
            "low_conversion_product": low_conversion_name,
        }
    return result


def _parse_copy(raw: str, campaign_name: str, campaign_type: str) -> dict[str, Any]:
    if raw:
        try:
            start = raw.find("{")
            end = raw.rfind("}") + 1
            if start != -1 and end > start:
                data = json.loads(raw[start:end])
                variants = data.get("variants", [])
                if variants and isinstance(variants, list):
                    return {"variants": variants}
        except (json.JSONDecodeError, KeyError, TypeError) as e:
            logger.warning("Could not parse AI copy: %s", e)

    # Rule-based fallback
    return {
        "variants": [
            {
                "headline": f"Introducing: {campaign_name}",
                "body": f"Don't miss our {campaign_type} campaign. "
                        "Shop now and discover great deals tailored just for you.",
                "cta": "Shop Now",
            },
            {
                "headline": f"Special Offer — {campaign_name}",
                "body": "For a limited time, enjoy exclusive savings. "
                        "Our best products at unbeatable prices.",
                "cta": "See Deals",
            },
            {
                "headline": f"Act Fast — {campaign_name}",
                "body": "This offer won't last long. "
                        "Grab your favourites before they're gone.",
                "cta": "Order Today",
            },
        ]
    }
