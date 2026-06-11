from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, require_role
from backend.models.shop import User
from backend.services.notifications.service import NotificationService
from backend.services.pricing.service import (
    clear_pricing_suggestions,
    generate_pricing_suggestions,
    get_competitor_comparisons,
    get_pricing_analysis,
    list_pricing_suggestions,
    load_seeded_competitor_data,
    simulate_product_price_change,
)

router = APIRouter(tags=["pricing"])
notification_service = NotificationService()


class PriceSimulationRequest(BaseModel):
    product_id: UUID
    proposed_price: Decimal = Field(..., gt=0)


def require_shop_context(user: User) -> UUID:
    if user.shop_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User not linked to a shop",
        )
    return user.shop_id


@router.post("/load-demo-data", status_code=status.HTTP_201_CREATED)
async def load_demo_competitor_data_route(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Load seeded competitor scrape CSVs into competitor price tables."""
    try:
        result = await load_seeded_competitor_data(db, require_shop_context(user))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    return result


@router.get("/analysis")
async def get_price_analysis(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Overview of pricing position relative to the market."""
    return await get_pricing_analysis(db, require_shop_context(user))


@router.get("/competitors")
async def get_competitor_prices(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Side-by-side competitor price comparison for tracked products."""
    return await get_competitor_comparisons(db, require_shop_context(user))


@router.get("/suggestions")
async def get_price_suggestions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Pending price adjustment suggestions routed through approval queue."""
    return await list_pricing_suggestions(db, require_shop_context(user))


@router.post("/generate-suggestions", status_code=status.HTTP_201_CREATED)
async def generate_price_suggestions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Generate rule-based pricing suggestions from competitor variance."""
    shop_id = require_shop_context(user)
    result = await generate_pricing_suggestions(db, shop_id)
    created = result.get("created", 0) if isinstance(result, dict) else 0
    if created > 0:
        await notification_service.create_event(
            db,
            shop_id=shop_id,
            event_type="pricing_suggestion_ready",
            payload={"created": created},
            source="pricing.generate_suggestions",
        )
    return result


@router.delete("/suggestions", status_code=status.HTTP_204_NO_CONTENT)
async def clear_price_suggestions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Clear all pending pricing suggestions from the approval queue."""
    await clear_pricing_suggestions(db, require_shop_context(user))


@router.post("/simulate")
async def simulate_price_change(
    body: PriceSimulationRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Simulate the revenue/margin impact of a proposed price change."""
    try:
        return await simulate_product_price_change(
            db,
            require_shop_context(user),
            body.product_id,
            body.proposed_price,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
