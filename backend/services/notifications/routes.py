from datetime import datetime, timezone
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, WebSocket, WebSocketDisconnect, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.deps import async_session, get_db, get_current_user, get_supabase_auth_config
from backend.models.notification import (
    BrowserPushSubscription,
    NotificationContact,
    NotificationDelivery,
    NotificationEvent,
    NotificationPreference,
)
from backend.models.recommendation import Notification
from backend.models.shop import User
from backend.services.notifications.manager import manager
from backend.services.notifications.schemas import (
    BrowserPushSubscribeRequest,
    BrowserPushUnsubscribeRequest,
    NotificationContactIn,
    NotificationContactOut,
    NotificationDeliveryOut,
    NotificationEventCreate,
    NotificationEventOut,
    NotificationPreferenceIn,
    NotificationPreferenceOut,
    TestNotificationRequest,
)
from backend.services.notifications.service import NotificationService

router = APIRouter(tags=["notifications"])
notification_service = NotificationService()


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
    unread_count = await db.scalar(
        select(func.count()).where(
            Notification.user_id == user.id, Notification.is_read == False  # noqa: E712
        )
    ) or 0
    return {
        "items": [_serialize(n) for n in notifications],
        "unread_count": unread_count,
    }


@router.get("/vapid-public-key")
async def get_vapid_public_key(user: User = Depends(get_current_user)):
    """Return the public browser-push VAPID key, if free Web Push is configured."""
    settings = get_settings()
    return {"public_key": settings.web_push_vapid_public_key or None}


@router.get("/email-status")
async def get_email_status(user: User = Depends(get_current_user)):
    """Return whether the Resend email provider is configured."""
    settings = get_settings()
    configured = bool(
        settings.resend_api_key
        and settings.resend_api_key != "re_xxxxxxxxx"
    )
    return {
        "configured": configured,
        "from_email": settings.resend_from_email if configured else None,
    }


@router.get("/contacts", response_model=dict[str, list[NotificationContactOut]])
async def list_contacts(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    result = await db.execute(
        select(NotificationContact)
        .where(NotificationContact.shop_id == user.shop_id, NotificationContact.user_id == user.id)
        .order_by(NotificationContact.created_at.desc())
    )
    return {"items": list(result.scalars().all())}


@router.post("/contacts", response_model=NotificationContactOut, status_code=status.HTTP_201_CREATED)
async def create_contact(
    body: NotificationContactIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    contact = NotificationContact(
        shop_id=user.shop_id,
        user_id=user.id,
        contact_type=body.contact_type,
        contact_value=body.contact_value.strip(),
        label=body.label,
        opt_out=body.opt_out,
    )
    db.add(contact)
    await db.flush()
    return contact


@router.put("/contacts/{contact_id}", response_model=NotificationContactOut)
async def update_contact(
    contact_id: UUID,
    body: NotificationContactIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    contact = await _get_contact(db, contact_id, user)
    contact.contact_type = body.contact_type
    contact.contact_value = body.contact_value.strip()
    contact.label = body.label
    contact.opt_out = body.opt_out
    await db.flush()
    return contact


@router.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_contact(
    contact_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    contact = await _get_contact(db, contact_id, user)
    await db.delete(contact)
    await db.flush()


@router.get("/preferences", response_model=dict[str, list[NotificationPreferenceOut]])
async def list_preferences(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    result = await db.execute(
        select(NotificationPreference)
        .where(NotificationPreference.shop_id == user.shop_id, NotificationPreference.user_id == user.id)
        .order_by(NotificationPreference.event_type, NotificationPreference.channel)
    )
    return {"items": list(result.scalars().all())}


@router.put("/preferences", response_model=NotificationPreferenceOut)
async def upsert_preference(
    body: NotificationPreferenceIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    preference = await db.scalar(
        select(NotificationPreference).where(
            NotificationPreference.shop_id == user.shop_id,
            NotificationPreference.user_id == user.id,
            NotificationPreference.event_type == body.event_type,
            NotificationPreference.channel == body.channel,
        )
    )
    if preference is None:
        preference = NotificationPreference(
            shop_id=user.shop_id,
            user_id=user.id,
            event_type=body.event_type,
            channel=body.channel,
        )
        db.add(preference)
    preference.enabled = body.enabled
    preference.quiet_hours_start = body.quiet_hours_start
    preference.quiet_hours_end = body.quiet_hours_end
    preference.locale = body.locale
    await db.flush()
    await db.refresh(preference)
    return preference


@router.get("/events", response_model=dict[str, list[NotificationEventOut]])
async def list_events(
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    result = await db.execute(
        select(NotificationEvent)
        .where(NotificationEvent.shop_id == user.shop_id)
        .order_by(NotificationEvent.created_at.desc())
        .limit(limit)
    )
    return {"items": list(result.scalars().all())}


@router.post("/events", response_model=NotificationEventOut, status_code=status.HTTP_201_CREATED)
async def create_event(
    body: NotificationEventCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    event = await notification_service.create_event(
        db,
        shop_id=user.shop_id,
        user_id=user.id,
        event_type=body.event_type,
        payload=body.payload,
        source=body.source or "api",
    )
    return event


@router.get("/deliveries", response_model=dict[str, list[NotificationDeliveryOut]])
async def list_deliveries(
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    result = await db.execute(
        select(NotificationDelivery)
        .where(NotificationDelivery.shop_id == user.shop_id, NotificationDelivery.user_id == user.id)
        .order_by(NotificationDelivery.created_at.desc())
        .limit(limit)
    )
    return {"items": list(result.scalars().all())}


@router.post("/push/subscribe", status_code=status.HTTP_204_NO_CONTENT)
async def subscribe_push(
    body: BrowserPushSubscribeRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    subscription = await db.scalar(
        select(BrowserPushSubscription).where(
            BrowserPushSubscription.user_id == user.id,
            BrowserPushSubscription.endpoint == body.endpoint,
        )
    )
    if subscription is None:
        subscription = BrowserPushSubscription(
            shop_id=user.shop_id,
            user_id=user.id,
            endpoint=body.endpoint,
            p256dh=body.keys.p256dh,
            auth=body.keys.auth,
            user_agent=body.user_agent or request.headers.get("user-agent"),
        )
        db.add(subscription)
    else:
        subscription.p256dh = body.keys.p256dh
        subscription.auth = body.keys.auth
        subscription.user_agent = body.user_agent or request.headers.get("user-agent")
        subscription.is_active = True


@router.post("/push/unsubscribe", status_code=status.HTTP_204_NO_CONTENT)
async def unsubscribe_push(
    body: BrowserPushUnsubscribeRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    subscription = await db.scalar(
        select(BrowserPushSubscription).where(
            BrowserPushSubscription.user_id == user.id,
            BrowserPushSubscription.endpoint == body.endpoint,
        )
    )
    if subscription is not None:
        subscription.is_active = False


@router.post("/test", response_model=NotificationEventOut, status_code=status.HTTP_201_CREATED)
async def send_test_notification(
    body: TestNotificationRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    payload = {
        "product_name": "Demo product",
        "stock_qty": 2,
        "summary": "Test notification from CloudCamp",
        "module": "notifications",
        "conversation_id": "demo",
        "category": "support",
        "orders_today": 0,
        "orders_month": 0,
        "revenue_month": 0,
        "pending_approvals": 0,
        "inventory_alerts": 0,
        **body.payload,
    }
    event = await notification_service.create_event(
        db,
        shop_id=user.shop_id,
        user_id=user.id,
        event_type=body.event_type,
        payload=payload,
        source="test_endpoint",
        channels=body.channels,
    )
    return event


@router.post("/daily-summary", response_model=NotificationEventOut, status_code=status.HTTP_201_CREATED)
async def send_daily_business_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not user.shop_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    from datetime import timedelta

    from backend.models.order import Order
    from backend.models.recommendation import ApprovalQueue
    from backend.services.inventory.service import get_stock_status

    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = today_start.replace(day=1)
    orders_today = await db.scalar(
        select(func.count()).where(Order.shop_id == user.shop_id, Order.created_at >= today_start)
    ) or 0
    orders_month = await db.scalar(
        select(func.count()).where(Order.shop_id == user.shop_id, Order.created_at >= month_start)
    ) or 0
    revenue_month = await db.scalar(
        select(func.sum(Order.total)).where(
            Order.shop_id == user.shop_id,
            Order.created_at >= month_start,
            Order.payment_status == "paid",
            Order.status.notin_(["cancelled", "returned"]),
        )
    ) or 0
    pending_approvals = await db.scalar(
        select(func.count()).where(
            ApprovalQueue.shop_id == user.shop_id,
            ApprovalQueue.status == "pending",
        )
    ) or 0
    try:
        stock_status = await get_stock_status(db, user.shop_id)
        inventory_alerts = (
            stock_status["out_of_stock"]
            + stock_status["low_stock"]
            + stock_status["critical_expiry"]
            + stock_status["expiring_soon"]
        )
    except Exception:
        inventory_alerts = 0

    event = await notification_service.create_event(
        db,
        shop_id=user.shop_id,
        event_type="daily_business_summary",
        payload={
            "orders_today": orders_today,
            "orders_month": orders_month,
            "revenue_month": float(revenue_month),
            "pending_approvals": pending_approvals,
            "inventory_alerts": inventory_alerts,
            "period": (now - timedelta(days=1)).date().isoformat(),
        },
        source="notifications.daily_summary",
    )
    return event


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


async def _get_contact(db: AsyncSession, contact_id: UUID, user: User) -> NotificationContact:
    contact = await db.scalar(select(NotificationContact).where(NotificationContact.id == contact_id))
    if contact is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found")
    if contact.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return contact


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
