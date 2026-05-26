from uuid import UUID

from fastapi import APIRouter

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("/")
async def list_notifications():
    """List notifications for the current user."""
    return {"message": "Not implemented"}


@router.put("/{notification_id}/read")
async def mark_notification_read(notification_id: UUID):
    """Mark a single notification as read."""
    return {"message": "Not implemented"}


@router.put("/read-all")
async def mark_all_notifications_read():
    """Mark all notifications as read for the current user."""
    return {"message": "Not implemented"}
