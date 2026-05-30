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
        "product_view",
        "search",
        "category_view",
        "chat_start",
        "page_view",
        "campaign_view",
        "campaign_click",
        "conversion",
    }
    if body.event_type not in allowed_types:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unknown event_type: {body.event_type}")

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
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    shop_id = user.shop_id
    since_7d = datetime.now(timezone.utc) - timedelta(days=7)
    since_30d = datetime.now(timezone.utc) - timedelta(days=30)

    # Total active products
    total_products_row = await db.execute(
        select(func.count()).where(Product.shop_id == shop_id, Product.is_active.is_(True))
    )
    total_products = total_products_row.scalar_one()

    # Escalated conversations (need human attention)
    escalated_row = await db.execute(
        select(func.count()).where(
            ChatConversation.shop_id == shop_id,
            ChatConversation.status == "escalated",
        )
    )
    escalated_conversations = escalated_row.scalar_one()

    # Pending approval queue items
    pending_approvals_row = await db.execute(
        select(func.count()).where(
            ApprovalQueue.shop_id == shop_id,
            ApprovalQueue.status == "pending",
        )
    )
    pending_approvals = pending_approvals_row.scalar_one()

    # Product views in last 7 days
    views_7d_row = await db.execute(
        select(func.count()).where(
            AnalyticsEvent.shop_id == shop_id,
            AnalyticsEvent.event_type == "product_view",
            AnalyticsEvent.created_at >= since_7d,
        )
    )
    product_views_7d = views_7d_row.scalar_one()

    # Searches in last 7 days
    searches_7d_row = await db.execute(
        select(func.count()).where(
            AnalyticsEvent.shop_id == shop_id,
            AnalyticsEvent.event_type == "search",
            AnalyticsEvent.created_at >= since_7d,
        )
    )
    searches_7d = searches_7d_row.scalar_one()

    # Product views in last 30 days for trend
    views_30d_row = await db.execute(
        select(func.count()).where(
            AnalyticsEvent.shop_id == shop_id,
            AnalyticsEvent.event_type == "product_view",
            AnalyticsEvent.created_at >= since_30d,
        )
    )
    product_views_30d = views_30d_row.scalar_one()

    return {
        "total_products": total_products,
        "escalated_conversations": escalated_conversations,
        "pending_approvals": pending_approvals,
        "product_views_7d": product_views_7d,
        "product_views_30d": product_views_30d,
        "searches_7d": searches_7d,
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
