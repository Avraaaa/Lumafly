"""Add behavior analytics indexes: product funnel, session funnel, GIN on analytics.metadata and chat_messages.metadata_json."""

from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260605_0007"
down_revision: Union[str, None] = "20260605_0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Composite index for per-product funnel queries (add_to_cart, checkout_started, etc.)
    op.create_index(
        "idx_analytics_product_event",
        "analytics_events",
        ["shop_id", "product_id", "event_type", "created_at"],
        postgresql_where=sa.text("product_id IS NOT NULL"),
    )

    # Composite index for session-level funnel analysis
    op.create_index(
        "idx_analytics_session_event",
        "analytics_events",
        ["shop_id", "session_id", "event_type", "created_at"],
        postgresql_where=sa.text("session_id IS NOT NULL"),
    )

    # GIN index on analytics_events.metadata (the SQL column name)
    op.execute(
        "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_analytics_metadata_gin "
        "ON analytics_events USING gin(metadata)"
    )

    # GIN index on chat_messages.metadata_json
    op.execute(
        "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_chat_message_metadata_gin "
        "ON chat_messages USING gin(metadata_json)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_chat_message_metadata_gin")
    op.execute("DROP INDEX CONCURRENTLY IF EXISTS idx_analytics_metadata_gin")
    op.drop_index("idx_analytics_session_event", table_name="analytics_events")
    op.drop_index("idx_analytics_product_event", table_name="analytics_events")
