"""Add zero-cost notification event, preference, delivery, and push tables."""

from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20260609_0014"
down_revision: Union[str, None] = "20260606_0013"
branch_labels = None
depends_on = None

EVENT_TYPES = (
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
CHANNELS = ("websocket", "browser_push", "email", "whatsapp_manual")


def _in(values: tuple[str, ...]) -> str:
    return "(" + ", ".join(f"'{value}'" for value in values) + ")"


def upgrade() -> None:
    op.create_table(
        "notification_contacts",
        sa.Column("id", sa.UUID(), server_default=sa.text("uuid_generate_v4()"), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("contact_type", sa.String(20), nullable=False),
        sa.Column("contact_value", sa.String(500), nullable=False),
        sa.Column("label", sa.String(100), nullable=True),
        sa.Column("is_verified", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("opt_out", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.CheckConstraint("contact_type IN ('email', 'phone')", name="ck_notification_contacts_type"),
        sa.ForeignKeyConstraint(["shop_id"], ["shops.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("shop_id", "user_id", "contact_type", "contact_value", name="uq_notification_contact_value"),
    )
    op.create_index("idx_notification_contacts_shop_user", "notification_contacts", ["shop_id", "user_id"])

    op.create_table(
        "notification_preferences",
        sa.Column("id", sa.UUID(), server_default=sa.text("uuid_generate_v4()"), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("event_type", sa.String(50), nullable=False),
        sa.Column("channel", sa.String(30), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("quiet_hours_start", sa.Time(), nullable=True),
        sa.Column("quiet_hours_end", sa.Time(), nullable=True),
        sa.Column("locale", sa.String(10), server_default="en", nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.CheckConstraint(f"event_type IN {_in(EVENT_TYPES)}", name="ck_notification_preferences_event_type"),
        sa.CheckConstraint(f"channel IN {_in(CHANNELS)}", name="ck_notification_preferences_channel"),
        sa.ForeignKeyConstraint(["shop_id"], ["shops.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("shop_id", "user_id", "event_type", "channel", name="uq_notification_preference"),
    )
    op.create_index("idx_notification_preferences_user", "notification_preferences", ["shop_id", "user_id", "event_type"])

    op.create_table(
        "notification_templates",
        sa.Column("id", sa.UUID(), server_default=sa.text("uuid_generate_v4()"), nullable=False),
        sa.Column("event_type", sa.String(50), nullable=False),
        sa.Column("channel", sa.String(30), nullable=False),
        sa.Column("locale", sa.String(10), server_default="en", nullable=False),
        sa.Column("subject_template", sa.String(500), nullable=False),
        sa.Column("body_template", sa.Text(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.CheckConstraint(f"event_type IN {_in(EVENT_TYPES)}", name="ck_notification_templates_event_type"),
        sa.CheckConstraint(f"channel IN {_in(CHANNELS)}", name="ck_notification_templates_channel"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("event_type", "channel", "locale", name="uq_notification_template"),
    )

    op.create_table(
        "notification_events",
        sa.Column("id", sa.UUID(), server_default=sa.text("uuid_generate_v4()"), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("event_type", sa.String(50), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("source", sa.String(100), nullable=True),
        sa.Column("status", sa.String(20), server_default="created", nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.CheckConstraint(f"event_type IN {_in(EVENT_TYPES)}", name="ck_notification_events_event_type"),
        sa.CheckConstraint("status IN ('created', 'processed')", name="ck_notification_events_status"),
        sa.ForeignKeyConstraint(["shop_id"], ["shops.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_notification_events_shop_type", "notification_events", ["shop_id", "event_type", "created_at"])

    op.create_table(
        "notification_deliveries",
        sa.Column("id", sa.UUID(), server_default=sa.text("uuid_generate_v4()"), nullable=False),
        sa.Column("event_id", sa.UUID(), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("contact_id", sa.UUID(), nullable=True),
        sa.Column("channel", sa.String(30), nullable=False),
        sa.Column("contact_value", sa.String(500), nullable=True),
        sa.Column("provider", sa.String(100), nullable=False),
        sa.Column("status", sa.String(30), nullable=False),
        sa.Column("failure_reason", sa.Text(), nullable=True),
        sa.Column("manual_url", sa.Text(), nullable=True),
        sa.Column("sent_at", sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.CheckConstraint(f"channel IN {_in(CHANNELS)}", name="ck_notification_deliveries_channel"),
        sa.CheckConstraint("status IN ('sent', 'skipped', 'failed', 'manual_action_required')", name="ck_notification_deliveries_status"),
        sa.ForeignKeyConstraint(["event_id"], ["notification_events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["shop_id"], ["shops.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["contact_id"], ["notification_contacts.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_notification_deliveries_event", "notification_deliveries", ["event_id"])
    op.create_index("idx_notification_deliveries_shop_created", "notification_deliveries", ["shop_id", "created_at"])

    op.create_table(
        "browser_push_subscriptions",
        sa.Column("id", sa.UUID(), server_default=sa.text("uuid_generate_v4()"), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh", sa.Text(), nullable=False),
        sa.Column("auth", sa.Text(), nullable=False),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("last_used_at", sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.ForeignKeyConstraint(["shop_id"], ["shops.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "endpoint", name="uq_browser_push_subscription_endpoint"),
    )
    op.create_index("idx_browser_push_subscriptions_user", "browser_push_subscriptions", ["shop_id", "user_id", "is_active"])


def downgrade() -> None:
    op.drop_index("idx_browser_push_subscriptions_user", table_name="browser_push_subscriptions")
    op.drop_table("browser_push_subscriptions")
    op.drop_index("idx_notification_deliveries_shop_created", table_name="notification_deliveries")
    op.drop_index("idx_notification_deliveries_event", table_name="notification_deliveries")
    op.drop_table("notification_deliveries")
    op.drop_index("idx_notification_events_shop_type", table_name="notification_events")
    op.drop_table("notification_events")
    op.drop_table("notification_templates")
    op.drop_index("idx_notification_preferences_user", table_name="notification_preferences")
    op.drop_table("notification_preferences")
    op.drop_index("idx_notification_contacts_shop_user", table_name="notification_contacts")
    op.drop_table("notification_contacts")
