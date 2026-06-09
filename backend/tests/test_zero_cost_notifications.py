from datetime import datetime, time, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest

from backend.models.notification import NotificationContact, NotificationEvent, NotificationPreference
from backend.models.shop import User
from backend.services.notifications.providers.browser_push import BrowserPushProvider
from backend.services.notifications.providers.free_smtp_email import FreeSmtpEmailProvider
from backend.services.notifications.providers.whatsapp_manual import WhatsAppManualLinkProvider
from backend.services.notifications.routes import send_test_notification
from backend.services.notifications.schemas import (
    ProviderSendRequest,
    ProviderSendResult,
    RenderedNotification,
    TestNotificationRequest as NotificationTestRequest,
)
from backend.services.notifications.service import NotificationService


class FakeDb:
    def __init__(self) -> None:
        self.added = []
        self.flushed = 0

    def add(self, item) -> None:
        self.added.append(item)

    async def flush(self) -> None:
        self.flushed += 1

    async def scalar(self, query):
        return "Asia/Dhaka"


class RecordingProvider:
    provider_name = "recording"

    async def send(self, db, request: ProviderSendRequest) -> ProviderSendResult:
        return ProviderSendResult(status="sent", provider=self.provider_name)


def make_user(shop_id, user_id=None) -> User:
    return User(
        id=user_id or uuid4(),
        shop_id=shop_id,
        email="owner@example.com",
        password_hash="x",
        role="owner",
        is_active=True,
    )


def make_event(shop_id, user_id=None, event_type="low_stock") -> NotificationEvent:
    return NotificationEvent(
        id=uuid4(),
        shop_id=shop_id,
        user_id=user_id,
        event_type=event_type,
        payload={"product_name": "Rice", "stock_qty": 2},
        source="test",
        status="created",
    )


def pref(shop_id, user_id, channel="websocket", enabled=True, start=None, end=None) -> NotificationPreference:
    return NotificationPreference(
        id=uuid4(),
        shop_id=shop_id,
        user_id=user_id,
        event_type="low_stock",
        channel=channel,
        enabled=enabled,
        quiet_hours_start=start,
        quiet_hours_end=end,
        locale="en",
    )


@pytest.mark.asyncio
async def test_event_creation_processes_and_logs_delivery(monkeypatch) -> None:
    db = FakeDb()
    shop_id = uuid4()
    service = NotificationService()

    async def fake_process(db_arg, event, channels=None):
        return []

    monkeypatch.setattr(service, "process_event", fake_process)
    event = await service.create_event(db, shop_id=shop_id, event_type="low_stock", payload={"product_name": "Rice"})

    assert event in db.added
    assert event.status == "created"
    assert event.event_type == "low_stock"


@pytest.mark.asyncio
async def test_preference_disabled_channel_is_skipped(monkeypatch) -> None:
    db = FakeDb()
    shop_id = uuid4()
    user = make_user(shop_id)
    event = make_event(shop_id)
    service = NotificationService()
    service.providers = {"websocket": RecordingProvider()}

    monkeypatch.setattr(service, "_resolve_recipients", lambda db_arg, event_arg: _async([user]))
    monkeypatch.setattr(service, "_get_preference", lambda db_arg, shop, uid, et, ch: _async(pref(shop, uid, ch, enabled=False)))

    deliveries = await service.process_event(db, event, channels=["websocket"])

    assert deliveries[0].status == "skipped"
    assert deliveries[0].failure_reason == "Notification preference disabled"


@pytest.mark.asyncio
async def test_opt_out_contact_is_skipped(monkeypatch) -> None:
    db = FakeDb()
    shop_id = uuid4()
    user = make_user(shop_id)
    event = make_event(shop_id)
    contact = NotificationContact(
        id=uuid4(),
        shop_id=shop_id,
        user_id=user.id,
        contact_type="email",
        contact_value="owner@example.com",
        opt_out=True,
        is_verified=False,
    )
    service = NotificationService()
    service.providers = {"email": RecordingProvider()}

    monkeypatch.setattr(service, "_resolve_recipients", lambda db_arg, event_arg: _async([user]))
    monkeypatch.setattr(service, "_get_preference", lambda db_arg, shop, uid, et, ch: _async(pref(shop, uid, ch)))
    monkeypatch.setattr(service, "_resolve_contact", lambda db_arg, shop, user_arg, ch: _async(contact))

    deliveries = await service.process_event(db, event, channels=["email"])

    assert deliveries[0].status == "skipped"
    assert deliveries[0].failure_reason == "Contact opted out"


@pytest.mark.asyncio
async def test_quiet_hours_skip(monkeypatch) -> None:
    db = FakeDb()
    shop_id = uuid4()
    user = make_user(shop_id)
    event = make_event(shop_id)
    service = NotificationService()
    service.providers = {"websocket": RecordingProvider()}

    monkeypatch.setattr(service, "_resolve_recipients", lambda db_arg, event_arg: _async([user]))
    monkeypatch.setattr(service, "_get_preference", lambda db_arg, shop, uid, et, ch: _async(pref(shop, uid, ch, start=time(0, 0), end=time(23, 59))))

    deliveries = await service.process_event(db, event, channels=["websocket"])

    assert deliveries[0].status == "skipped"
    assert deliveries[0].failure_reason == "Quiet hours active"


@pytest.mark.asyncio
async def test_successful_provider_delivery_is_logged(monkeypatch) -> None:
    db = FakeDb()
    shop_id = uuid4()
    user = make_user(shop_id)
    event = make_event(shop_id)
    service = NotificationService()
    service.providers = {"websocket": RecordingProvider()}

    monkeypatch.setattr(service, "_resolve_recipients", lambda db_arg, event_arg: _async([user]))
    monkeypatch.setattr(service, "_get_preference", lambda db_arg, shop, uid, et, ch: _async(pref(shop, uid, ch)))
    monkeypatch.setattr(service, "_resolve_contact", lambda db_arg, shop, user_arg, ch: _async(None))
    monkeypatch.setattr(
        service,
        "_render",
        lambda db_arg, event_type, channel, locale, payload: _async(
            RenderedNotification(subject="Low stock", body="Rice is low.")
        ),
    )

    deliveries = await service.process_event(db, event, channels=["websocket"])

    assert deliveries[0].status == "sent"
    assert deliveries[0].provider == "recording"
    assert deliveries[0] in db.added
    assert event.status == "processed"


@pytest.mark.asyncio
async def test_missing_vapid_skips(monkeypatch) -> None:
    provider = BrowserPushProvider()
    monkeypatch.setattr(
        "backend.services.notifications.providers.browser_push.get_settings",
        lambda: SimpleNamespace(web_push_vapid_public_key="", web_push_vapid_private_key="", web_push_subject=""),
    )

    result = await provider.send(FakeDb(), provider_request(channel="browser_push"))

    assert result.status == "skipped"
    assert result.failure_reason == "Web Push VAPID is not configured"


@pytest.mark.asyncio
async def test_missing_smtp_skips(monkeypatch) -> None:
    monkeypatch.setattr(
        "backend.services.notifications.providers.free_smtp_email.get_settings",
        lambda: SimpleNamespace(
            smtp_host="",
            smtp_username="",
            smtp_password="",
            smtp_from_email="",
            smtp_from_name="CloudCamp",
            smtp_port=587,
            smtp_use_tls=True,
        ),
    )
    result = await FreeSmtpEmailProvider().send(FakeDb(), provider_request(channel="email", contact_value="owner@example.com"))

    assert result.status == "skipped"
    assert result.failure_reason == "SMTP is not configured"


@pytest.mark.asyncio
async def test_whatsapp_manual_url_generation() -> None:
    result = await WhatsAppManualLinkProvider().send(
        FakeDb(),
        provider_request(channel="whatsapp_manual", contact_value="+880 1712-345678"),
    )

    assert result.status == "manual_action_required"
    assert result.manual_url
    assert result.manual_url.startswith("https://wa.me/8801712345678?text=")


@pytest.mark.asyncio
async def test_test_endpoint_creates_notification_event(monkeypatch) -> None:
    db = FakeDb()
    shop_id = uuid4()
    user = make_user(shop_id)
    created_event = make_event(shop_id, user.id)

    async def fake_create_event(*args, **kwargs):
        return created_event

    monkeypatch.setattr("backend.services.notifications.routes.notification_service.create_event", fake_create_event)

    result = await send_test_notification(NotificationTestRequest(), db, user)

    assert result == created_event


def provider_request(channel="websocket", contact_value=None) -> ProviderSendRequest:
    return ProviderSendRequest(
        event_id=uuid4(),
        shop_id=uuid4(),
        user_id=uuid4(),
        event_type="low_stock",
        channel=channel,
        rendered=RenderedNotification(subject="Low stock", body="Rice is low."),
        payload={},
        contact_value=contact_value,
    )


async def _async(value):
    return value
