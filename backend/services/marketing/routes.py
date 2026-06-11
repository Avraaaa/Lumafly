from __future__ import annotations

from datetime import datetime
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, require_role
from backend.models.shop import User
from backend.services.notifications.service import NotificationService
from backend.services.marketing.service import (
    VALID_STATUSES,
    VALID_TYPES,
    campaign_to_response,
    classify_campaign_performance,
    compute_campaign_financials,
    compute_campaign_lift,
    create_campaign,
    delete_campaign,
    generate_campaign_link,
    generate_copy,
    generate_suggestions,
    clear_suggestions,
    get_campaign,
    get_campaign_performance,
    get_marketing_summary,
    list_campaigns,
    update_campaign,
    update_campaign_status,
)

router = APIRouter(tags=["marketing"])
notification_service = NotificationService()


# ── Schemas ──────────────────────────────────────────────────────────────────

class CampaignCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    type: str = Field(default="general")
    config: dict = Field(default_factory=dict)
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    budget: Optional[float] = Field(None, ge=0)


class CampaignUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    type: Optional[str] = None
    config: Optional[dict] = None
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    budget: Optional[float] = Field(None, ge=0)
    results: Optional[dict] = None


class StatusUpdate(BaseModel):
    status: str


class CopyRequest(BaseModel):
    product_focus: Optional[str] = None
    target_audience: Optional[str] = None


# ── Helpers ───────────────────────────────────────────────────────────────────

def _require_shop(user: User) -> UUID:
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    return user.shop_id


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/summary")
async def marketing_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """KPI counts for the marketing dashboard."""
    shop_id = _require_shop(user)
    return await get_marketing_summary(db, shop_id)


@router.get("/campaigns")
async def list_campaigns_route(
    status_filter: Optional[str] = Query(None, alias="status"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List all marketing campaigns for the caller's shop."""
    shop_id = _require_shop(user)
    if status_filter and status_filter not in VALID_STATUSES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid status filter: {status_filter}")
    items, total = await list_campaigns(db, shop_id, status_filter=status_filter, limit=limit, offset=offset)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.post("/campaigns", status_code=status.HTTP_201_CREATED)
async def create_campaign_route(
    body: CampaignCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Create a new marketing campaign (starts as draft)."""
    shop_id = _require_shop(user)
    if body.type not in VALID_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid type '{body.type}'. Valid types: {sorted(VALID_TYPES)}",
        )
    try:
        campaign = await create_campaign(db, shop_id, user.id, body.model_dump())
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    return campaign_to_response(campaign)


@router.get("/campaigns/{campaign_id}")
async def get_campaign_route(
    campaign_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Retrieve a single campaign with lift, financials, and performance."""
    shop_id = _require_shop(user)
    try:
        campaign = await get_campaign(db, shop_id, campaign_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    performance = await get_campaign_performance(db, shop_id)
    lift = await compute_campaign_lift(db, campaign)
    financials = await compute_campaign_financials(db, campaign)
    resp = campaign_to_response(campaign, performance.get(str(campaign.id)), lift)
    resp["financials"] = financials
    return resp


@router.get("/campaigns/{campaign_id}/link")
async def get_campaign_link(
    campaign_id: UUID,
    base_url: str = Query("https://yourshop.com"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Generate a UTM-tagged tracking link for the campaign."""
    shop_id = _require_shop(user)
    try:
        campaign = await get_campaign(db, shop_id, campaign_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    return generate_campaign_link(campaign, base_url)


@router.put("/campaigns/{campaign_id}")
async def update_campaign_route(
    campaign_id: UUID,
    body: CampaignUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Update campaign details."""
    shop_id = _require_shop(user)
    if body.type and body.type not in VALID_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid type '{body.type}'. Valid types: {sorted(VALID_TYPES)}",
        )
    try:
        campaign = await update_campaign(db, shop_id, campaign_id, body.model_dump(exclude_unset=True))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    return campaign_to_response(campaign)


@router.patch("/campaigns/{campaign_id}/status")
async def update_status_route(
    campaign_id: UUID,
    body: StatusUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Transition a campaign to a new status."""
    shop_id = _require_shop(user)
    try:
        campaign = await update_campaign_status(db, shop_id, campaign_id, body.status)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    lift = await compute_campaign_lift(db, campaign)
    financials = await compute_campaign_financials(db, campaign)
    resp = campaign_to_response(campaign, None, lift)
    resp["financials"] = financials
    return resp


@router.delete("/campaigns/{campaign_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_campaign_route(
    campaign_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Delete a campaign (only allowed in draft status)."""
    shop_id = _require_shop(user)
    try:
        await delete_campaign(db, shop_id, campaign_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/suggest", status_code=status.HTTP_201_CREATED)
async def suggest_campaigns(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Run AI analysis and push campaign suggestions to the approval queue."""
    shop_id = _require_shop(user)
    result = await generate_suggestions(db, shop_id, user.id)
    performance = await get_campaign_performance(db, shop_id)
    underperforming = [
        (cid, classify_campaign_performance(m).get("performance_tier", "healthy"))
        for cid, m in performance.items()
        if classify_campaign_performance(m).get("performance_tier") in ("critical", "weak")
    ]
    if underperforming:
        worst_id, worst_tier = underperforming[0]
        await notification_service.create_event(
            db,
            shop_id=shop_id,
            event_type="campaign_underperforming",
            payload={"campaign_id": worst_id, "performance_tier": worst_tier, "count": len(underperforming)},
            source="marketing.suggest",
        )
    return result


@router.delete("/suggest", status_code=status.HTTP_204_NO_CONTENT)
async def clear_all_suggestions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Clear all pending campaign suggestions from the approval queue."""
    shop_id = _require_shop(user)
    await clear_suggestions(db, shop_id)


@router.post("/campaigns/{campaign_id}/copy")
async def generate_copy_route(
    campaign_id: UUID,
    body: CopyRequest = CopyRequest(),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Generate marketing copy variants for a campaign using AI."""
    shop_id = _require_shop(user)
    try:
        campaign = await get_campaign(db, shop_id, campaign_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))

    config = dict(campaign.config or {})
    if body.target_audience:
        config["target_audience"] = body.target_audience
    if body.product_focus:
        config["product_focus"] = body.product_focus

    result = await generate_copy(campaign.name, campaign.type, config)
    return result
