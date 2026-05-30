from datetime import datetime, timezone
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import async_session, get_db, get_current_user, get_supabase_auth_config
from backend.models.recommendation import Notification
from backend.models.shop import User
from backend.services.notifications.manager import manager

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _serialize(n: Notification) -> dict:
    return {
        "id": str(n.id),
        "title": n.title,
        "body": n.body,
        "is_read": n.is_read,
        "read_at": n.read_at.isoformat() if n.read_at else None,
        "created_at": n.created_at.isoformat(),
    }


@router.get("/")
async def list_notifications(
    unread_only: bool = Query(False),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List notifications for the current user."""
    q = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        q = q.where(Notification.is_read == False)  # noqa: E712
    q = q.order_by(Notification.created_at.desc()).limit(limit)
    result = await db.execute(q)
    notifications = result.scalars().all()
    unread_count_result = await db.execute(
        select(Notification)
        .where(Notification.user_id == user.id, Notification.is_read == False)  # noqa: E712
    )
    unread_count = len(unread_count_result.scalars().all())
    return {
        "items": [_serialize(n) for n in notifications],
        "unread_count": unread_count,
    }


@router.put("/{notification_id}/read")
async def mark_notification_read(
    notification_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Mark a single notification as read."""
    result = await db.execute(
        select(Notification).where(Notification.id == notification_id, Notification.user_id == user.id)
    )
    notification = result.scalar_one_or_none()
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    notification.is_read = True
    notification.read_at = datetime.now(timezone.utc)
    return _serialize(notification)


@router.put("/read-all", status_code=status.HTTP_204_NO_CONTENT)
async def mark_all_notifications_read(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Mark all notifications as read for the current user."""
    result = await db.execute(
        select(Notification).where(Notification.user_id == user.id, Notification.is_read == False)  # noqa: E712
    )
    now = datetime.now(timezone.utc)
    for n in result.scalars().all():
        n.is_read = True
        n.read_at = now


@router.websocket("/ws")
async def notifications_ws(ws: WebSocket, token: str = Query(...)):
    """WebSocket endpoint for real-time notification push.

    Authentication: pass the Supabase JWT as `?token=<jwt>` query parameter.
    """
    # Verify the token against Supabase Auth
    try:
        supabase_url, supabase_anon_key = get_supabase_auth_config()
    except HTTPException:
        await ws.close(code=1008)
        return

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(
                f"{supabase_url}/auth/v1/user",
                headers={"apikey": supabase_anon_key, "Authorization": f"Bearer {token}"},
            )
    except httpx.HTTPError:
        await ws.close(code=1008)
        return

    if resp.status_code != 200:
        await ws.close(code=1008)
        return

    auth_user_id = resp.json().get("id")
    if not auth_user_id:
        await ws.close(code=1008)
        return

    # Look up the local user to get their ID
    async with async_session() as db:
        from sqlalchemy import select as sa_select
        result = await db.execute(
            sa_select(User).where(User.auth_user_id == UUID(auth_user_id))
        )
        user = result.scalar_one_or_none()

    if not user:
        await ws.close(code=1008)
        return

    user_id_str = str(user.id)
    await manager.connect(user_id_str, ws)

    # Send any unread notifications immediately on connect
    async with async_session() as db:
        result = await db.execute(
            select(Notification)
            .where(Notification.user_id == user.id, Notification.is_read == False)  # noqa: E712
            .order_by(Notification.created_at.desc())
            .limit(20)
        )
        unread = result.scalars().all()
        if unread:
            await ws.send_json({
                "type": "initial",
                "notifications": [_serialize(n) for n in unread],
                "unread_count": len(unread),
            })

    try:
        while True:
            # Keep connection alive; server pushes are handled via manager.send_to_user()
            await ws.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(user_id_str, ws)
