"""Resend email provider for CloudCamp notifications.

Setup
-----
1. Create a Resend account at https://resend.com
2. Obtain an API key from the Resend dashboard.
3. In your backend .env file, set:

       RESEND_API_KEY=re_xxxxxxxxx          <-- replace with your real key
       RESEND_FROM_EMAIL=onboarding@resend.dev
       RESEND_FROM_NAME=CloudCamp

   Never commit the real RESEND_API_KEY to version control.
   Use onboarding@resend.dev for testing, or a verified custom domain for production.
"""
from __future__ import annotations

import logging

import resend
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.services.notifications.providers.base import NotificationProvider
from backend.services.notifications.schemas import ProviderSendRequest, ProviderSendResult

logger = logging.getLogger(__name__)


class ResendEmailProvider(NotificationProvider):
    """Send email notifications via the Resend API.

    Channel name is kept as "email" so that existing notification_preferences
    and admin UI controls remain fully compatible without any data migration.
    """

    channel = "email"
    provider_name = "resend_email"

    async def send(self, db: AsyncSession, request: ProviderSendRequest) -> ProviderSendResult:
        settings = get_settings()

        if not settings.resend_api_key:
            logger.warning(
                "ResendEmailProvider: skipping delivery — RESEND_API_KEY is not configured. "
                "Set it in backend/.env to enable email notifications."
            )
            return ProviderSendResult(
                status="skipped",
                provider=self.provider_name,
                failure_reason="Resend API key is not configured",
            )

        if not request.contact_value:
            logger.warning(
                "ResendEmailProvider: skipping delivery for event=%s user=%s — "
                "no recipient email contact found. Add one in Notification Contacts.",
                request.event_type,
                request.user_id,
            )
            return ProviderSendResult(
                status="skipped",
                provider=self.provider_name,
                failure_reason="Recipient email contact is not set",
            )

        resend.api_key = settings.resend_api_key
        from_address = f"{settings.resend_from_name} <{settings.resend_from_email}>"

        # Build a minimal HTML body from the plain-text body so Resend renders
        # it correctly. Templates with HTML markup will pass through unchanged.
        rendered_body = request.rendered.body
        html_body = (
            rendered_body
            if rendered_body.lstrip().startswith("<")
            else f"<p>{rendered_body.replace(chr(10), '<br>')}</p>"
        )

        params: resend.Emails.SendParams = {
            "from": from_address,
            "to": [request.contact_value],
            "subject": request.rendered.subject,
            "html": html_body,
        }

        try:
            response = resend.Emails.send(params)
            message_id: str | None = response.get("id") if isinstance(response, dict) else getattr(response, "id", None)
            logger.info(
                "ResendEmailProvider: sent email event=%s to=%s resend_id=%s",
                request.event_type,
                request.contact_value,
                message_id,
            )
            return ProviderSendResult(
                status="sent",
                provider=self.provider_name,
                provider_message_id=message_id,
            )
        except Exception as exc:
            logger.error(
                "ResendEmailProvider: failed to send email event=%s to=%s error=%s",
                request.event_type,
                request.contact_value,
                exc,
            )
            return ProviderSendResult(
                status="failed",
                provider=self.provider_name,
                failure_reason=str(exc),
            )
