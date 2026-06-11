"""remove_browser_push

Revision ID: 20260611_0005
Revises: 20260527_0004
Create Date: 2026-06-11 00:00:00.000000

Remove browser_push channel entirely. Drop the push subscriptions table and
update check constraints on notification_* tables to reflect the two-channel
model (websocket + email, with whatsapp_manual retained).
"""
from typing import Sequence, Union

from alembic import op


revision: str = "20260611_0005"
down_revision: Union[str, None] = "20260611_0015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Remove any existing browser_push data
    op.execute("DELETE FROM notification_preferences WHERE channel = 'browser_push'")
    op.execute("DELETE FROM notification_deliveries WHERE channel = 'browser_push'")
    op.execute("DELETE FROM notification_templates WHERE channel = 'browser_push'")

    # Drop push subscriptions table
    op.execute("DROP TABLE IF EXISTS browser_push_subscriptions")

    # Rebuild check constraints without browser_push
    op.execute("ALTER TABLE notification_preferences DROP CONSTRAINT IF EXISTS ck_notification_preferences_channel")
    op.execute(
        "ALTER TABLE notification_preferences ADD CONSTRAINT ck_notification_preferences_channel "
        "CHECK (channel IN ('websocket', 'email', 'whatsapp_manual'))"
    )

    op.execute("ALTER TABLE notification_deliveries DROP CONSTRAINT IF EXISTS ck_notification_deliveries_channel")
    op.execute(
        "ALTER TABLE notification_deliveries ADD CONSTRAINT ck_notification_deliveries_channel "
        "CHECK (channel IN ('websocket', 'email', 'whatsapp_manual'))"
    )

    op.execute("ALTER TABLE notification_templates DROP CONSTRAINT IF EXISTS ck_notification_templates_channel")
    op.execute(
        "ALTER TABLE notification_templates ADD CONSTRAINT ck_notification_templates_channel "
        "CHECK (channel IN ('websocket', 'email', 'whatsapp_manual'))"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE notification_preferences DROP CONSTRAINT IF EXISTS ck_notification_preferences_channel")
    op.execute(
        "ALTER TABLE notification_preferences ADD CONSTRAINT ck_notification_preferences_channel "
        "CHECK (channel IN ('websocket', 'browser_push', 'email', 'whatsapp_manual'))"
    )

    op.execute("ALTER TABLE notification_deliveries DROP CONSTRAINT IF EXISTS ck_notification_deliveries_channel")
    op.execute(
        "ALTER TABLE notification_deliveries ADD CONSTRAINT ck_notification_deliveries_channel "
        "CHECK (channel IN ('websocket', 'browser_push', 'email', 'whatsapp_manual'))"
    )

    op.execute("ALTER TABLE notification_templates DROP CONSTRAINT IF EXISTS ck_notification_templates_channel")
    op.execute(
        "ALTER TABLE notification_templates ADD CONSTRAINT ck_notification_templates_channel "
        "CHECK (channel IN ('websocket', 'browser_push', 'email', 'whatsapp_manual'))"
    )
