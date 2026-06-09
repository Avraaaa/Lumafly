from datetime import datetime, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


NotificationEventType = Literal[
    "low_stock",
    "out_of_stock",
    "expiry_alert",
    "campaign_underperforming",
    "pricing_suggestion_ready",
    "inventory_suggestion_ready",
    "approval_pending",
    "order_paid",
    "customer_escalation",
    "daily_business_summary",
]

NotificationChannel = Literal["websocket", "browser_push", "email", "whatsapp_manual"]


class RenderedNotification(BaseModel):
    subject: str
    body: str


class ProviderSendRequest(BaseModel):
    event_id: UUID
    shop_id: UUID
    user_id: UUID
    event_type: NotificationEventType
    channel: NotificationChannel
    rendered: RenderedNotification
    payload: dict = Field(default_factory=dict)
    contact_id: UUID | None = None
    contact_value: str | None = None


class ProviderSendResult(BaseModel):
    status: Literal["sent", "skipped", "failed", "manual_action_required"]
    provider: str
    failure_reason: str | None = None
    manual_url: str | None = None
    # Populated by ResendEmailProvider with the message id returned by Resend.
    # Logged at INFO level by NotificationService; not persisted to the DB.
    provider_message_id: str | None = None


class NotificationContactIn(BaseModel):
    contact_type: Literal["email", "phone"]
    contact_value: str = Field(..., min_length=3, max_length=500)
    label: str | None = Field(None, max_length=100)
    opt_out: bool = False


class NotificationContactOut(NotificationContactIn):
    id: UUID
    is_verified: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class NotificationPreferenceIn(BaseModel):
    event_type: NotificationEventType
    channel: NotificationChannel
    enabled: bool = True
    quiet_hours_start: time | None = None
    quiet_hours_end: time | None = None
    locale: str = Field("en", max_length=10)


class NotificationPreferenceOut(NotificationPreferenceIn):
    id: UUID
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class BrowserPushKeys(BaseModel):
    p256dh: str
    auth: str


class BrowserPushSubscribeRequest(BaseModel):
    endpoint: str
    keys: BrowserPushKeys
    user_agent: str | None = None


class BrowserPushUnsubscribeRequest(BaseModel):
    endpoint: str


class NotificationEventCreate(BaseModel):
    event_type: NotificationEventType
    payload: dict = Field(default_factory=dict)
    source: str | None = None


class TestNotificationRequest(BaseModel):
    event_type: NotificationEventType = "low_stock"
    channels: list[NotificationChannel] | None = None
    payload: dict = Field(default_factory=dict)


class NotificationEventOut(BaseModel):
    id: UUID
    event_type: str
    payload: dict
    source: str | None
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class NotificationDeliveryOut(BaseModel):
    id: UUID
    event_id: UUID
    user_id: UUID
    contact_id: UUID | None
    channel: str
    contact_value: str | None
    provider: str
    status: str
    failure_reason: str | None
    manual_url: str | None
    sent_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}
