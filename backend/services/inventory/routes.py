from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, require_role
from backend.models.recommendation import ApprovalQueue
from backend.models.shop import User
from backend.services.inventory.service import (
    LOW_STOCK_THRESHOLD,
    EXPIRY_WARNING_DAYS,
    ExpiryStatus,
    adjust_stock,
    clear_inventory_suggestions,
    generate_reorder_suggestions,
    get_expiring_products,
    get_low_stock_products,
    get_stock_status,
)
from backend.services.notifications.service import NotificationService

router = APIRouter(tags=["inventory"])
notification_service = NotificationService()


class StockAdjustRequest(BaseModel):
    product_id: UUID
    adjustment: int = Field(..., description="Positive to add stock, negative to remove")
    reason: str = Field(..., min_length=1, max_length=500)


@router.get("/status")
async def get_stock_status_route(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Stock level overview for the caller's shop."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    return await get_stock_status(db, user.shop_id)


@router.get("/low-stock")
async def get_low_stock_route(
    threshold: int = Query(LOW_STOCK_THRESHOLD, ge=0, le=1000),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Products at or below the stock threshold."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    items = await get_low_stock_products(db, user.shop_id, threshold=threshold)
    return {"items": items, "threshold": threshold}


@router.get("/expiring")
async def get_expiring_route(
    days_ahead: int = Query(EXPIRY_WARNING_DAYS, ge=1, le=365),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Products expiring within the specified number of days."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    items = await get_expiring_products(db, user.shop_id, days_ahead=days_ahead)
    return {"items": items, "days_ahead": days_ahead}


@router.get("/suggestions")
async def list_inventory_suggestions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List pending inventory suggestions from the approval queue."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    result = await db.execute(
        select(ApprovalQueue)
        .where(
            ApprovalQueue.shop_id == user.shop_id,
            ApprovalQueue.module == "inventory",
            ApprovalQueue.status == "pending",
        )
        .order_by(ApprovalQueue.created_at.desc())
    )
    items = result.scalars().all()
    return {
        "items": [
            {
                "id": str(i.id),
                "action_type": i.action_type,
                "summary": i.summary,
                "details": i.details,
                "priority": i.priority,
                "created_at": i.created_at.isoformat(),
            }
            for i in items
        ]
    }


@router.post("/generate-suggestions", status_code=status.HTTP_201_CREATED)
async def trigger_generate_suggestions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Run the AI inventory analysis and push suggestions to the approval queue."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    result = await generate_reorder_suggestions(db, user.shop_id, user.id)
    if result.get("created", 0) > 0:
        await notification_service.create_event(
            db,
            shop_id=user.shop_id,
            event_type="inventory_suggestion_ready",
            payload={"summary": result["message"], "created": result["created"]},
            source="inventory.generate_suggestions",
        )
    low_stock_items = await get_low_stock_products(db, user.shop_id)
    if low_stock_items:
        first = low_stock_items[0]
        event_type = "out_of_stock" if first.get("is_out_of_stock") else "low_stock"
        await notification_service.create_event(
            db,
            shop_id=user.shop_id,
            event_type=event_type,
            payload={
                "product_id": first["id"],
                "product_name": first["name"],
                "stock_qty": first["stock_qty"],
                "low_stock_count": len(low_stock_items),
            },
            source="inventory.low_stock",
        )
    expiring_items = await get_expiring_products(db, user.shop_id)
    urgent = [
        p for p in expiring_items
        if p.get("expiry_status") in (ExpiryStatus.CRITICAL_EXPIRY.value, ExpiryStatus.EXPIRED.value)
    ]
    if urgent:
        await notification_service.create_event(
            db,
            shop_id=user.shop_id,
            event_type="expiry_alert",
            payload={
                "count": len(urgent),
                "products": [p["name"] for p in urgent[:5]],
            },
            source="inventory.generate_suggestions",
        )
    return result


@router.delete("/suggestions", status_code=status.HTTP_204_NO_CONTENT)
async def clear_suggestions_route(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Clear all pending inventory suggestions from the approval queue."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    await clear_inventory_suggestions(db, user.shop_id)


@router.post("/adjust")
async def adjust_stock_route(
    body: StockAdjustRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Manually adjust stock quantity for a product."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    try:
        result = await adjust_stock(db, user.shop_id, body.product_id, body.adjustment, body.reason)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    new_qty = result["new_qty"]
    if new_qty == 0:
        await notification_service.create_event(
            db,
            shop_id=user.shop_id,
            event_type="out_of_stock",
            payload={
                "product_id": result["product_id"],
                "product_name": result["product_name"],
                "stock_qty": 0,
            },
            source="inventory.adjust_stock",
        )
    elif new_qty <= LOW_STOCK_THRESHOLD:
        await notification_service.create_event(
            db,
            shop_id=user.shop_id,
            event_type="low_stock",
            payload={
                "product_id": result["product_id"],
                "product_name": result["product_name"],
                "stock_qty": new_qty,
            },
            source="inventory.adjust_stock",
        )
    return result
