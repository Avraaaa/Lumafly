from __future__ import annotations

import asyncio
import smtplib
from email.message import EmailMessage

from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.services.notifications.providers.base import NotificationProvider
from backend.services.notifications.schemas import ProviderSendRequest, ProviderSendResult


class FreeSmtpEmailProvider(NotificationProvider):
    channel = "email"
    provider_name = "free_smtp_email"

    async def send(self, db: AsyncSession, request: ProviderSendRequest) -> ProviderSendResult:
        settings = get_settings()
        if not (
            settings.smtp_host
            and settings.smtp_username
            and settings.smtp_password
            and settings.smtp_from_email
            and request.contact_value
        ):
            return ProviderSendResult(
                status="skipped",
                provider=self.provider_name,
                failure_reason="SMTP is not configured",
            )

        message = EmailMessage()
        from_name = settings.smtp_from_name or "CloudCamp"
        message["From"] = f"{from_name} <{settings.smtp_from_email}>"
        message["To"] = request.contact_value
        message["Subject"] = request.rendered.subject
        message.set_content(request.rendered.body)

        try:
            await asyncio.to_thread(self._send, settings, message)
        except Exception as exc:
            return ProviderSendResult(
                status="failed",
                provider=self.provider_name,
                failure_reason=str(exc),
            )
        return ProviderSendResult(status="sent", provider=self.provider_name)

    def _send(self, settings, message: EmailMessage) -> None:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            if settings.smtp_use_tls:
                smtp.starttls()
            smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(message)
