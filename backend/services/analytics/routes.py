from datetime import datetime, timezone, timedelta
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, get_current_user
from backend.models.analytics import AnalyticsEvent
from backend.models.chat import ChatConversation
from backend.models.product import Product
from backend.models.recommendation import ApprovalQueue
from backend.models.shop import User

router = APIRouter(tags=["analytics"])


class TrackEventRequest(BaseModel):
    shop_id: UUID
    event_type: str
    product_id: Optional[UUID] = None
    session_id: Optional[str] = None
    metadata: Optional[dict] = None


@router.post("/event", status_code=status.HTTP_204_NO_CONTENT)
async def track_event(
    body: TrackEventRequest,
    db: AsyncSession = Depends(get_db),
):
    """Track an analytics event (no auth required — called from public site)."""
    allowed_types = {
        # existing
        "product_view",
        "search",
        "category_view",
        "chat_start",
        "page_view",
        "campaign_view",
        "campaign_click",
        "conversion",
        # new (Week 16)
        "add_to_cart",
        "remove_from_cart",
        "checkout_started",
        "order_completed",
        "campaign_impression",
        "campaign_conversion",
        "chat_message",
        "chat_escalated",
    }
    if body.event_type not in allowed_types:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unknown event_type: {body.event_type}")

    # Deduplicate order_completed events for the same order_id
    if body.event_type == "order_completed" and isinstance(body.metadata, dict):
        order_id = body.metadata.get("order_id")
        if order_id and body.session_id:
            from sqlalchemy import and_
            existing = await db.scalar(
                select(func.count()).where(
                    AnalyticsEvent.shop_id == body.shop_id,
                    AnalyticsEvent.event_type == "order_completed",
                    AnalyticsEvent.session_id == body.session_id,
                    AnalyticsEvent.metadata_json["order_id"].as_string() == str(order_id),
                )
            )
            if existing:
                return  # silently skip duplicate

    metadata = dict(body.metadata or {})
    if body.session_id and "campaign_id" not in metadata:
        attributed_campaign_id = await get_session_campaign_id(db, body.shop_id, body.session_id)
        if attributed_campaign_id:
            metadata["campaign_id"] = attributed_campaign_id

    event = AnalyticsEvent(
        shop_id=body.shop_id,
        event_type=body.event_type,
        product_id=body.product_id,
        session_id=body.session_id,
        metadata_json=metadata or None,
    )
    db.add(event)

    if body.event_type == "product_view" and body.product_id is not None:
        product = await db.scalar(
            select(Product).where(
                Product.id == body.product_id,
                Product.shop_id == body.shop_id,
            )
        )
        if product is not None:
            product.view_count += 1


async def get_session_campaign_id(db: AsyncSession, shop_id: UUID, session_id: str) -> str | None:
    result = await db.execute(
        select(AnalyticsEvent.metadata_json)
        .where(
            AnalyticsEvent.shop_id == shop_id,
            AnalyticsEvent.session_id == session_id,
            AnalyticsEvent.metadata_json["campaign_id"].as_string().isnot(None),
        )
        .order_by(AnalyticsEvent.created_at.desc())
        .limit(1)
    )
    metadata = result.scalar_one_or_none()
    if isinstance(metadata, dict):
        campaign_id = metadata.get("campaign_id")
        return str(campaign_id) if campaign_id else None
    return None


@router.get("/dashboard")
async def get_dashboard_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Return aggregated KPI metrics for the authenticated user's shop."""
    from backend.models.order import Order
    from backend.models.customer import Customer
    from backend.models.marketing import MarketingCampaign

    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    shop_id = user.shop_id
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = today_start.replace(day=1)
    since_7d = datetime.now(timezone.utc) - timedelta(days=7)
    since_30d = datetime.now(timezone.utc) - timedelta(days=30)

    # Safe execute helper to return default on failure
    async def safe_fetch(query, scalar=True, default=0):
        try:
            res = await db.execute(query)
            return res.scalar_one() if scalar else res.scalars().all()
        except Exception:
            return default

    # Basic stats
    total_products = await safe_fetch(select(func.count()).where(Product.shop_id == shop_id, Product.is_active.is_(True)))
    escalated_conversations = await safe_fetch(select(func.count()).where(ChatConversation.shop_id == shop_id, ChatConversation.status == "escalated"))
    pending_approvals = await safe_fetch(select(func.count()).where(ApprovalQueue.shop_id == shop_id, ApprovalQueue.status == "pending"))
    product_views_7d = await safe_fetch(select(func.count()).where(AnalyticsEvent.shop_id == shop_id, AnalyticsEvent.event_type == "product_view", AnalyticsEvent.created_at >= since_7d))
    product_views_30d = await safe_fetch(select(func.count()).where(AnalyticsEvent.shop_id == shop_id, AnalyticsEvent.event_type == "product_view", AnalyticsEvent.created_at >= since_30d))
    searches_7d = await safe_fetch(select(func.count()).where(AnalyticsEvent.shop_id == shop_id, AnalyticsEvent.event_type == "search", AnalyticsEvent.created_at >= since_7d))

    # New advanced stats
    orders_today = await safe_fetch(select(func.count()).where(Order.shop_id == shop_id, Order.created_at >= today_start))
    orders_month = await safe_fetch(select(func.count()).where(Order.shop_id == shop_id, Order.created_at >= month_start))
    # Revenue KPI mirrors Finance overview's default 30-day revenue card.
    try:
        from backend.services.finance.service import get_financial_summary

        finance_summary = await get_financial_summary(db, shop_id, period_days=30)
        revenue_month = finance_summary["revenue"]
    except Exception:
        revenue_month = 0.0
    total_customers = await safe_fetch(select(func.count()).where(Customer.shop_id == shop_id))

    # Active Campaigns
    active_campaigns = await safe_fetch(select(func.count()).where(MarketingCampaign.shop_id == shop_id, MarketingCampaign.status == "active"))

    # Pricing Signals — count pending pricing items in the approval queue
    # (VarianceScore may be empty if the scoring pipeline hasn't run; the queue is the source of truth)
    pricing_signals = await safe_fetch(
        select(func.count()).where(
            ApprovalQueue.shop_id == shop_id,
            ApprovalQueue.module == "pricing",
            ApprovalQueue.status == "pending",
        )
    )

    # Inventory Alerts — use safe_fetch for each component so partial failures degrade gracefully
    _inv_out_of_stock = await safe_fetch(
        select(func.count()).where(
            Product.shop_id == shop_id,
            Product.is_active.is_(True),
            Product.stock_qty == 0,
        )
    )
    _inv_low_stock = await safe_fetch(
        select(func.count()).where(
            Product.shop_id == shop_id,
            Product.is_active.is_(True),
            Product.stock_qty > 0,
            Product.stock_qty <= 10,
        )
    )
    _inv_queue = await safe_fetch(
        select(func.count()).where(
            ApprovalQueue.shop_id == shop_id,
            ApprovalQueue.module == "inventory",
            ApprovalQueue.status == "pending",
        )
    )
    inventory_alerts = max(int(_inv_out_of_stock) + int(_inv_low_stock), int(_inv_queue))

    # Action Items (Top 5 Pending Approvals)
    try:
        top_actions_result = await db.execute(
            select(ApprovalQueue)
            .where(ApprovalQueue.shop_id == shop_id, ApprovalQueue.status == "pending")
            .order_by(ApprovalQueue.created_at.desc())
            .limit(5)
        )
        top_actions = top_actions_result.scalars().all()
        action_items = [{
            "id": str(a.id),
            "module": a.module,
            "action_type": a.action_type,
            "summary": a.summary,
            "priority": a.priority,
            "created_at": a.created_at.isoformat()
        } for a in top_actions]
    except Exception:
        action_items = None

    # Conversations summary (Basic category breakdown)
    try:
        categories_result = await db.execute(
            select(ChatConversation.category, func.count())
            .where(ChatConversation.shop_id == shop_id, ChatConversation.category.isnot(None), ChatConversation.created_at >= since_30d)
            .group_by(ChatConversation.category)
            .order_by(func.count().desc())
            .limit(3)
        )
        conversations_summary = [{"category": row[0], "count": row[1]} for row in categories_result.all()]
    except Exception:
        conversations_summary = None

    return {
        "total_products": total_products,
        "escalated_conversations": escalated_conversations,
        "pending_approvals": pending_approvals,
        "product_views_7d": product_views_7d,
        "product_views_30d": product_views_30d,
        "searches_7d": searches_7d,
        "orders_today": orders_today,
        "orders_month": orders_month,
        "revenue_month": float(revenue_month) if revenue_month is not None else 0.0,
        "total_customers": total_customers,
        "active_campaigns": active_campaigns,
        "pricing_signals": pricing_signals,
        "inventory_alerts": inventory_alerts,
        "action_items": action_items,
        "conversations_summary": conversations_summary,
    }


@router.get("/products")
async def get_product_performance(
    limit: int = Query(10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Top products by view count (last 30 days)."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    since_30d = datetime.now(timezone.utc) - timedelta(days=30)

    result = await db.execute(
        select(
            AnalyticsEvent.product_id,
            func.count().label("views"),
        )
        .where(
            AnalyticsEvent.shop_id == user.shop_id,
            AnalyticsEvent.event_type == "product_view",
            AnalyticsEvent.product_id.isnot(None),
            AnalyticsEvent.created_at >= since_30d,
        )
        .group_by(AnalyticsEvent.product_id)
        .order_by(func.count().desc())
        .limit(limit)
    )
    rows = result.all()

    return {
        "items": [{"product_id": str(r.product_id), "views_30d": r.views} for r in rows]
    }


@router.get("/behavior")
async def get_behavior_signals(
    days: int = Query(30, ge=1, le=90),
    limit: int = Query(20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Product behavior signals: high-view/low-sale, low-view/high-rating, add-to-cart conversion."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    from backend.services.analytics.service import (
        get_add_to_cart_conversion,
        get_frequently_bought_products,
        get_high_view_low_sale_products,
        get_low_view_high_rating_products,
    )

    high_view_low_sale, low_view_high_rating, cart_conversion, frequently_bought = await _gather(
        get_high_view_low_sale_products(db, user.shop_id, days=days, limit=limit),
        get_low_view_high_rating_products(db, user.shop_id, days=days, limit=limit),
        get_add_to_cart_conversion(db, user.shop_id, days=days, limit=limit),
        get_frequently_bought_products(db, user.shop_id, days=days, limit=limit),
    )

    return {
        "days": days,
        "high_view_low_sale": high_view_low_sale,
        "low_view_high_rating": low_view_high_rating,
        "cart_conversion": cart_conversion,
        "frequently_bought": frequently_bought,
    }


@router.get("/search-terms")
async def get_search_terms(
    days: int = Query(30, ge=1, le=90),
    limit: int = Query(20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Most-searched queries in the storefront."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    from backend.services.analytics.service import get_top_search_terms
    items = await get_top_search_terms(db, user.shop_id, days=days, limit=limit)
    return {"days": days, "items": items}


@router.get("/chat-features")
async def get_chat_feature_signals(
    sku: Optional[str] = Query(None, max_length=100),
    days: int = Query(30, ge=1, le=90),
    limit: int = Query(20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Most-asked product feature topics from chat messages, optionally filtered by SKU."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    from backend.services.analytics.service import get_chat_feature_topics_by_sku
    items = await get_chat_feature_topics_by_sku(db, user.shop_id, sku=sku, days=days, limit=limit)
    return {"days": days, "sku_filter": sku, "items": items}


@router.get("/sales")
async def get_sales_signals(
    limit: int = Query(50, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Recent sales (7d and 30d) per product, computed from paid orders.

    Revenue source of truth is the orders table, not analytics events.
    """
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    from backend.services.analytics.service import get_recent_sales_by_product
    items = await get_recent_sales_by_product(db, user.shop_id, limit=limit)
    return {"items": items}


@router.get("/segments")
async def get_segment_behavior(
    days: int = Query(30, ge=1, le=90),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Event counts broken down by customer segment."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    from backend.services.analytics.service import get_customer_segment_behavior
    items = await get_customer_segment_behavior(db, user.shop_id, days=days)
    return {"days": days, "items": items}


async def _gather(*coros):
    """Run coroutines concurrently, returning defaults on individual failures."""
    import asyncio

    async def _safe(coro):
        try:
            return await coro
        except Exception:
            return []

    return await asyncio.gather(*[_safe(c) for c in coros])
