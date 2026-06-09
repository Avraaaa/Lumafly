import uuid
from datetime import datetime, time
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from backend.models.base import Base, FullTimestampMixin, TimestampMixin, UUIDPrimaryKey


NOTIFICATION_EVENT_TYPES = (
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
)

NOTIFICATION_CHANNELS = ("websocket", "browser_push", "email", "whatsapp_manual")


class NotificationContact(Base, UUIDPrimaryKey, FullTimestampMixin):
    __tablename__ = "notification_contacts"
    __table_args__ = (
        CheckConstraint("contact_type IN ('email', 'phone')", name="ck_notification_contacts_type"),
        Index("idx_notification_contacts_shop_user", "shop_id", "user_id"),
        UniqueConstraint("shop_id", "user_id", "contact_type", "contact_value", name="uq_notification_contact_value"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    contact_type: Mapped[str] = mapped_column(String(20), nullable=False)
    contact_value: Mapped[str] = mapped_column(String(500), nullable=False)
    label: Mapped[Optional[str]] = mapped_column(String(100))
    is_verified: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    opt_out: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)


class NotificationPreference(Base, UUIDPrimaryKey, FullTimestampMixin):
    __tablename__ = "notification_preferences"
    __table_args__ = (
        CheckConstraint(
            f"event_type IN {NOTIFICATION_EVENT_TYPES}",
            name="ck_notification_preferences_event_type",
        ),
        CheckConstraint(f"channel IN {NOTIFICATION_CHANNELS}", name="ck_notification_preferences_channel"),
        Index("idx_notification_preferences_user", "shop_id", "user_id", "event_type"),
        UniqueConstraint("shop_id", "user_id", "event_type", "channel", name="uq_notification_preference"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    event_type: Mapped[str] = mapped_column(String(50), nullable=False)
    channel: Mapped[str] = mapped_column(String(30), nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)
    quiet_hours_start: Mapped[Optional[time]] = mapped_column()
    quiet_hours_end: Mapped[Optional[time]] = mapped_column()
    locale: Mapped[str] = mapped_column(String(10), server_default="en", nullable=False)


class NotificationTemplate(Base, UUIDPrimaryKey, FullTimestampMixin):
    __tablename__ = "notification_templates"
    __table_args__ = (
        CheckConstraint(f"event_type IN {NOTIFICATION_EVENT_TYPES}", name="ck_notification_templates_event_type"),
        CheckConstraint(f"channel IN {NOTIFICATION_CHANNELS}", name="ck_notification_templates_channel"),
        UniqueConstraint("event_type", "channel", "locale", name="uq_notification_template"),
    )

    event_type: Mapped[str] = mapped_column(String(50), nullable=False)
    channel: Mapped[str] = mapped_column(String(30), nullable=False)
    locale: Mapped[str] = mapped_column(String(10), server_default="en", nullable=False)
    subject_template: Mapped[str] = mapped_column(String(500), nullable=False)
    body_template: Mapped[str] = mapped_column(Text, nullable=False)


class NotificationEvent(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "notification_events"
    __table_args__ = (
        CheckConstraint(f"event_type IN {NOTIFICATION_EVENT_TYPES}", name="ck_notification_events_event_type"),
        CheckConstraint("status IN ('created', 'processed')", name="ck_notification_events_status"),
        Index("idx_notification_events_shop_type", "shop_id", "event_type", "created_at"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    event_type: Mapped[str] = mapped_column(String(50), nullable=False)
    payload: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    source: Mapped[Optional[str]] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(20), server_default="created", nullable=False)


class NotificationDelivery(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "notification_deliveries"
    __table_args__ = (
        CheckConstraint(f"channel IN {NOTIFICATION_CHANNELS}", name="ck_notification_deliveries_channel"),
        CheckConstraint(
            "status IN ('sent', 'skipped', 'failed', 'manual_action_required')",
            name="ck_notification_deliveries_status",
        ),
        Index("idx_notification_deliveries_shop_created", "shop_id", "created_at"),
        Index("idx_notification_deliveries_event", "event_id"),
    )

    event_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("notification_events.id", ondelete="CASCADE"), nullable=False)
    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    contact_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("notification_contacts.id", ondelete="SET NULL"))
    channel: Mapped[str] = mapped_column(String(30), nullable=False)
    contact_value: Mapped[Optional[str]] = mapped_column(String(500))
    provider: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    failure_reason: Mapped[Optional[str]] = mapped_column(Text)
    manual_url: Mapped[Optional[str]] = mapped_column(Text)
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class BrowserPushSubscription(Base, UUIDPrimaryKey, FullTimestampMixin):
    __tablename__ = "browser_push_subscriptions"
    __table_args__ = (
        Index("idx_browser_push_subscriptions_user", "shop_id", "user_id", "is_active"),
        UniqueConstraint("user_id", "endpoint", name="uq_browser_push_subscription_endpoint"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    endpoint: Mapped[str] = mapped_column(Text, nullable=False)
    p256dh: Mapped[str] = mapped_column(Text, nullable=False)
    auth: Mapped[str] = mapped_column(Text, nullable=False)
    user_agent: Mapped[Optional[str]] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)
    last_used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
