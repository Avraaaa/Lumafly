from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.models.notification import BrowserPushSubscription
from backend.services.notifications.providers.base import NotificationProvider
from backend.services.notifications.schemas import ProviderSendRequest, ProviderSendResult


class BrowserPushProvider(NotificationProvider):
    channel = "browser_push"
    provider_name = "browser_push"

    async def send(self, db: AsyncSession, request: ProviderSendRequest) -> ProviderSendResult:
        settings = get_settings()
        if not (
            settings.web_push_vapid_public_key
            and settings.web_push_vapid_private_key
            and settings.web_push_subject
        ):
            return ProviderSendResult(
                status="skipped",
                provider=self.provider_name,
                failure_reason="Web Push VAPID is not configured",
            )

        try:
            from pywebpush import webpush  # type: ignore
        except ImportError:
            return ProviderSendResult(
                status="skipped",
                provider=self.provider_name,
                failure_reason="pywebpush is not installed",
            )

        result = await db.execute(
            select(BrowserPushSubscription).where(
                BrowserPushSubscription.shop_id == request.shop_id,
                BrowserPushSubscription.user_id == request.user_id,
                BrowserPushSubscription.is_active.is_(True),
            )
        )
        subscriptions = result.scalars().all()
        if not subscriptions:
            return ProviderSendResult(
                status="skipped",
                provider=self.provider_name,
                failure_reason="No active browser push subscription",
            )

        payload = json.dumps(
            {
                "title": request.rendered.subject,
                "body": request.rendered.body,
                "event_type": request.event_type,
            }
        )
        failures: list[str] = []
        for sub in subscriptions:
            try:
                await asyncio.to_thread(
                    webpush,
                    subscription_info={
                        "endpoint": sub.endpoint,
                        "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                    },
                    data=payload,
                    vapid_private_key=settings.web_push_vapid_private_key,
                    vapid_claims={"sub": settings.web_push_subject},
                )
                sub.last_used_at = datetime.now(timezone.utc)
            except Exception as exc:
                failures.append(str(exc))

        if failures and len(failures) == len(subscriptions):
            return ProviderSendResult(
                status="failed",
                provider=self.provider_name,
                failure_reason="; ".join(failures)[:1000],
            )
        if failures:
            return ProviderSendResult(
                status="sent",
                provider=self.provider_name,
                failure_reason="Partial browser push failures: " + "; ".join(failures)[:900],
            )
        return ProviderSendResult(status="sent", provider=self.provider_name)
