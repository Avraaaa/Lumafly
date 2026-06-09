from __future__ import annotations

from urllib.parse import quote

from sqlalchemy.ext.asyncio import AsyncSession

from backend.services.notifications.providers.base import NotificationProvider
from backend.services.notifications.schemas import ProviderSendRequest, ProviderSendResult


class WhatsAppManualLinkProvider(NotificationProvider):
    channel = "whatsapp_manual"
    provider_name = "whatsapp_manual_link"

    async def send(self, db: AsyncSession, request: ProviderSendRequest) -> ProviderSendResult:
        if not request.contact_value:
            return ProviderSendResult(
                status="skipped",
                provider=self.provider_name,
                failure_reason="No WhatsApp phone contact configured",
            )
        number = "".join(ch for ch in request.contact_value if ch.isdigit())
        if not number:
            return ProviderSendResult(
                status="skipped",
                provider=self.provider_name,
                failure_reason="WhatsApp phone contact is invalid",
            )
        message = f"{request.rendered.subject}\n\n{request.rendered.body}"
        return ProviderSendResult(
            status="manual_action_required",
            provider=self.provider_name,
            manual_url=f"https://wa.me/{number}?text={quote(message)}",
        )
