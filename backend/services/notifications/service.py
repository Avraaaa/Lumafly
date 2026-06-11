from __future__ import annotations

import logging
from datetime import datetime, time, timezone
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.notification import (
    NOTIFICATION_CHANNELS,
    NotificationContact,
    NotificationDelivery,
    NotificationEvent,
    NotificationPreference,
    NotificationTemplate,
)
from backend.models.shop import Shop, User
from backend.services.notifications.providers.resend_email import ResendEmailProvider
# FreeSmtpEmailProvider is no longer the active provider; kept on disk for reference.
from backend.services.notifications.providers.whatsapp_manual import WhatsAppManualLinkProvider
from backend.services.notifications.providers.websocket import WebSocketProvider
from backend.services.notifications.schemas import (
    NotificationChannel,
    NotificationEventType,
    ProviderSendRequest,
    ProviderSendResult,
    RenderedNotification,
)
from backend.services.notifications.templates import render_default_template


DEFAULT_CHANNELS: tuple[str, ...] = NOTIFICATION_CHANNELS

# Events where email is off by default — dashboard-only until owner opts in
_EMAIL_DEFAULT_DISABLED: frozenset[str] = frozenset({
    "low_stock",
    "pricing_suggestion_ready",
    "inventory_suggestion_ready",
    "campaign_underperforming",
    "order_paid",
})

logger = logging.getLogger(__name__)


class NotificationService:
    def __init__(self) -> None:
        self.providers = {
            "websocket": WebSocketProvider(),
            "email": ResendEmailProvider(),
            "whatsapp_manual": WhatsAppManualLinkProvider(),
        }

    async def create_event(
        self,
        db: AsyncSession,
        *,
        shop_id: UUID,
        event_type: NotificationEventType,
        payload: dict | None = None,
        source: str | None = None,
        user_id: UUID | None = None,
        channels: list[NotificationChannel] | None = None,
    ) -> NotificationEvent:
        event = NotificationEvent(
            shop_id=shop_id,
            user_id=user_id,
            event_type=event_type,
            payload=payload or {},
            source=source,
            status="created",
        )
        db.add(event)
        await db.flush()
        await self.process_event(db, event, channels=channels)
        return event

    async def process_event(
        self,
        db: AsyncSession,
        event: NotificationEvent,
        channels: list[NotificationChannel] | None = None,
    ) -> list[NotificationDelivery]:
        recipients = await self._resolve_recipients(db, event)
        deliveries: list[NotificationDelivery] = []
        requested_channels = tuple(channels or DEFAULT_CHANNELS)
        shop_timezone = await self._get_shop_timezone(db, event.shop_id)

        for recipient in recipients:
            for channel in requested_channels:
                preference = await self._get_preference(db, event.shop_id, recipient.id, event.event_type, channel)
                if not preference.enabled:
                    deliveries.append(
                        self._log_delivery(
                            event=event,
                            user_id=recipient.id,
                            channel=channel,
                            provider="notification_service",
                            status="skipped",
                            failure_reason="Notification preference disabled",
                        )
                    )
                    continue
                if self._in_quiet_hours(preference.quiet_hours_start, preference.quiet_hours_end, shop_timezone):
                    deliveries.append(
                        self._log_delivery(
                            event=event,
                            user_id=recipient.id,
                            channel=channel,
                            provider="notification_service",
                            status="skipped",
                            failure_reason="Quiet hours active",
                        )
                    )
                    continue

                contacts = await self._resolve_contacts(db, event.shop_id, recipient, channel)
                rendered = await self._render(db, event.event_type, channel, preference.locale, event.payload)
                provider = self.providers[channel]

                for contact in contacts:
                    if contact is not None and contact.opt_out:
                        deliveries.append(
                            self._log_delivery(
                                event=event,
                                user_id=recipient.id,
                                channel=channel,
                                contact_id=contact.id,
                                contact_value=contact.contact_value,
                                provider="notification_service",
                                status="skipped",
                                failure_reason="Contact opted out",
                            )
                        )
                        continue

                    provider_request = ProviderSendRequest(
                        event_id=event.id,
                        shop_id=event.shop_id,
                        user_id=recipient.id,
                        event_type=event.event_type,
                        channel=channel,
                        rendered=rendered,
                        payload=event.payload,
                        contact_id=contact.id if contact else None,
                        contact_value=self._contact_value(recipient, contact, channel),
                    )
                    result = await provider.send(db, provider_request)
                    if result.provider_message_id:
                        logger.info(
                            "Notification delivered: event=%s channel=%s provider=%s message_id=%s",
                            event.event_type,
                            channel,
                            result.provider,
                            result.provider_message_id,
                        )
                    deliveries.append(
                        self._log_delivery(
                            event=event,
                            user_id=recipient.id,
                            channel=channel,
                            contact_id=contact.id if contact else None,
                            contact_value=provider_request.contact_value,
                            provider=result.provider,
                            status=result.status,
                            failure_reason=result.failure_reason,
                            manual_url=result.manual_url,
                        )
                    )

        for delivery in deliveries:
            db.add(delivery)
        event.status = "processed"
        await db.flush()
        return deliveries

    async def _resolve_recipients(self, db: AsyncSession, event: NotificationEvent) -> list[User]:
        query = select(User).where(User.shop_id == event.shop_id, User.is_active.is_(True))
        if event.user_id:
            query = query.where(User.id == event.user_id)
        else:
            query = query.where(User.role.in_(["owner", "staff"]))
        result = await db.execute(query)
        return list(result.scalars().all())

    async def _get_shop_timezone(self, db: AsyncSession, shop_id: UUID) -> str:
        timezone_name = await db.scalar(select(Shop.timezone).where(Shop.id == shop_id))
        return timezone_name or "Asia/Dhaka"

    async def _get_preference(
        self,
        db: AsyncSession,
        shop_id: UUID,
        user_id: UUID,
        event_type: str,
        channel: str,
    ) -> NotificationPreference:
        preference = await db.scalar(
            select(NotificationPreference).where(
                NotificationPreference.shop_id == shop_id,
                NotificationPreference.user_id == user_id,
                NotificationPreference.event_type == event_type,
                NotificationPreference.channel == channel,
            )
        )
        if preference is None:
            default_enabled = not (channel == "email" and event_type in _EMAIL_DEFAULT_DISABLED)
            preference = NotificationPreference(
                shop_id=shop_id,
                user_id=user_id,
                event_type=event_type,
                channel=channel,
                enabled=default_enabled,
                locale="en",
            )
            db.add(preference)
            await db.flush()
        return preference

    async def _resolve_contact(
        self,
        db: AsyncSession,
        shop_id: UUID,
        user: User,
        channel: str,
    ) -> NotificationContact | None:
        contact_type = "email" if channel == "email" else "phone" if channel == "whatsapp_manual" else None
        if contact_type is None:
            return None
        return await db.scalar(
            select(NotificationContact).where(
                NotificationContact.shop_id == shop_id,
                NotificationContact.user_id == user.id,
                NotificationContact.contact_type == contact_type,
            ).order_by(NotificationContact.created_at.desc())
        )

    async def _resolve_contacts(
        self,
        db: AsyncSession,
        shop_id: UUID,
        user: User,
        channel: str,
    ) -> list[NotificationContact | None]:
        contact_type = "email" if channel == "email" else "phone" if channel == "whatsapp_manual" else None
        if contact_type is None:
            return [None]
        if channel != "email":
            return [await self._resolve_contact(db, shop_id, user, channel)]

        result = await db.execute(
            select(NotificationContact).where(
                NotificationContact.shop_id == shop_id,
                NotificationContact.user_id == user.id,
                NotificationContact.contact_type == "email",
            ).order_by(NotificationContact.created_at.desc())
        )
        contacts = list(result.scalars().all())
        return contacts if contacts else [None]

    async def _render(
        self,
        db: AsyncSession,
        event_type: str,
        channel: str,
        locale: str,
        payload: dict,
    ) -> RenderedNotification:
        template = await db.scalar(
            select(NotificationTemplate).where(
                NotificationTemplate.event_type == event_type,
                NotificationTemplate.channel == channel,
                NotificationTemplate.locale == locale,
            )
        )
        if template:
            values = {k: str(v) for k, v in payload.items()}
            return RenderedNotification(
                subject=template.subject_template.format_map(_Default(values)),
                body=template.body_template.format_map(_Default(values)),
            )
        return render_default_template(event_type, channel, payload)

    def _contact_value(self, user: User, contact: NotificationContact | None, channel: str) -> str | None:
        if contact is not None:
            return contact.contact_value
        if channel == "email":
            return user.email
        return None

    def _log_delivery(
        self,
        *,
        event: NotificationEvent,
        user_id: UUID,
        channel: str,
        provider: str,
        status: str,
        contact_id: UUID | None = None,
        contact_value: str | None = None,
        failure_reason: str | None = None,
        manual_url: str | None = None,
    ) -> NotificationDelivery:
        return NotificationDelivery(
            event_id=event.id,
            shop_id=event.shop_id,
            user_id=user_id,
            contact_id=contact_id,
            channel=channel,
            contact_value=contact_value,
            provider=provider,
            status=status,
            failure_reason=failure_reason,
            manual_url=manual_url,
            sent_at=datetime.now(timezone.utc) if status == "sent" else None,
        )

    def _in_quiet_hours(self, start: time | None, end: time | None, timezone_name: str) -> bool:
        if start is None or end is None:
            return False
        try:
            tz = ZoneInfo(timezone_name)
        except ZoneInfoNotFoundError:
            try:
                tz = ZoneInfo("Asia/Dhaka")
            except ZoneInfoNotFoundError:
                tz = timezone.utc
        now = datetime.now(tz).time()
        if start <= end:
            return start <= now < end
        return now >= start or now < end


class _Default(dict):
    def __missing__(self, key: str) -> str:
        return "{" + key + "}"
