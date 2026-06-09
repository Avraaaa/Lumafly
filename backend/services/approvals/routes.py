from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, require_role
from backend.models.recommendation import ApprovalQueue
from backend.models.shop import User
from backend.services.notifications.service import NotificationService

router = APIRouter(tags=["approvals"])
notification_service = NotificationService()


class CreateApprovalRequest(BaseModel):
    module: str
    action_type: str
    summary: str
    details: dict
    priority: str = "normal"


class DecisionRequest(BaseModel):
    notes: Optional[str] = None


class EditApprovalRequest(BaseModel):
    details: dict
    notes: Optional[str] = Field(None, max_length=2000)


def _serialize(item: ApprovalQueue) -> dict:
    return {
        "id": str(item.id),
        "shop_id": str(item.shop_id),
        "module": item.module,
        "action_type": item.action_type,
        "summary": item.summary,
        "details": item.details,
        "priority": item.priority,
        "status": item.status,
        "decided_by": str(item.decided_by) if item.decided_by else None,
        "decided_at": item.decided_at.isoformat() if item.decided_at else None,
        "decision_notes": item.decision_notes,
        "created_at": item.created_at.isoformat(),
    }


@router.get("/")
async def list_approvals(
    status_filter: Optional[str] = Query(None, alias="status"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """List approval queue items for the caller's shop."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    q = select(ApprovalQueue).where(ApprovalQueue.shop_id == user.shop_id)
    if status_filter:
        q = q.where(ApprovalQueue.status == status_filter)
    else:
        q = q.where(ApprovalQueue.status == "pending")

    q = q.order_by(
        ApprovalQueue.priority.desc(),
        ApprovalQueue.created_at.desc(),
    )

    result = await db.execute(q)
    items = result.scalars().all()
    return {"items": [_serialize(i) for i in items]}


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_approval(
    body: CreateApprovalRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Manually create an approval queue item (for testing or admin-initiated actions)."""
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")

    allowed_priorities = {"low", "normal", "high", "critical"}
    if body.priority not in allowed_priorities:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid priority: {body.priority}")

    item = ApprovalQueue(
        shop_id=user.shop_id,
        module=body.module,
        action_type=body.action_type,
        summary=body.summary,
        details=body.details,
        priority=body.priority,
        status="pending",
    )
    db.add(item)
    await db.flush()
    await notification_service.create_event(
        db,
        shop_id=user.shop_id,
        event_type="approval_pending",
        payload={
            "module": item.module,
            "summary": item.summary,
            "approval_id": str(item.id),
            "priority": item.priority,
        },
        source="approval_queue",
    )
    return _serialize(item)


@router.get("/{approval_id}")
async def get_approval_detail(
    approval_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Get details for a single approval item."""
    item = await _get_item(db, approval_id, user)
    return _serialize(item)


@router.post("/{approval_id}/approve")
async def approve(
    approval_id: UUID,
    body: DecisionRequest = DecisionRequest(),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Approve a pending item."""
    item = await _get_item(db, approval_id, user)
    if item.status != "pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Item is not pending")

    item.status = "approved"
    item.decided_by = user.id
    item.decided_at = datetime.now(timezone.utc)
    item.decision_notes = body.notes
    return _serialize(item)


@router.post("/{approval_id}/reject")
async def reject(
    approval_id: UUID,
    body: DecisionRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Reject a pending item."""
    item = await _get_item(db, approval_id, user)
    if item.status != "pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Item is not pending")

    item.status = "rejected"
    item.decided_by = user.id
    item.decided_at = datetime.now(timezone.utc)
    item.decision_notes = body.notes
    return _serialize(item)


@router.post("/{approval_id}/edit")
async def edit_and_approve(
    approval_id: UUID,
    body: EditApprovalRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Edit the item payload and approve in one step."""
    item = await _get_item(db, approval_id, user)
    if item.status != "pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Item is not pending")

    item.status = "edited"
    item.decided_by = user.id
    item.decided_at = datetime.now(timezone.utc)
    item.edited_payload = body.details
    item.decision_notes = body.notes
    return _serialize(item)


async def _get_item(db: AsyncSession, approval_id: UUID, user: User) -> ApprovalQueue:
    result = await db.execute(select(ApprovalQueue).where(ApprovalQueue.id == approval_id))
    item = result.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Approval item not found")
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    if item.shop_id != user.shop_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return item
