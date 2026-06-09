from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.recommendation import Notification
from backend.services.notifications.manager import notify_user
from backend.services.notifications.providers.base import NotificationProvider
from backend.services.notifications.schemas import ProviderSendRequest, ProviderSendResult


class WebSocketProvider(NotificationProvider):
    channel = "websocket"
    provider_name = "dashboard_websocket"

    async def send(self, db: AsyncSession, request: ProviderSendRequest) -> ProviderSendResult:
        notification = Notification(
            user_id=request.user_id,
            channel="websocket",
            title=request.rendered.subject,
            body=request.rendered.body,
        )
        db.add(notification)
        await db.flush()
        unread_count = await db.scalar(
            select(func.count()).where(
                Notification.user_id == request.user_id,
                Notification.is_read == False,  # noqa: E712
            )
        ) or 0
        await notify_user(
            request.user_id,
            {
                "type": "new",
                "notification": {
                    "id": str(notification.id),
                    "title": notification.title,
                    "body": notification.body,
                    "is_read": notification.is_read,
                    "read_at": notification.read_at.isoformat() if notification.read_at else None,
                    "created_at": (
                        notification.created_at or datetime.now(timezone.utc)
                    ).isoformat(),
                },
                "unread_count": unread_count,
            },
        )
        return ProviderSendResult(status="sent", provider=self.provider_name)
