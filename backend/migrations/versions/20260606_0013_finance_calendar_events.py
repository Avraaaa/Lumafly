"""Add finance_calendar_events table for upcoming financial obligations and planning."""

from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260606_0013"
down_revision: Union[str, None] = "20260606_0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "finance_calendar_events",
        sa.Column("id", sa.UUID(), server_default=sa.text("uuid_generate_v4()"), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("event_type", sa.String(50), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("is_recurring", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("recurrence_period", sa.String(20), nullable=True),
        sa.Column("is_completed", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("reference_type", sa.String(50), nullable=True),
        sa.Column("reference_id", sa.UUID(), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=True),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.text("NOW()"), nullable=True),
        sa.ForeignKeyConstraint(["shop_id"], ["shops.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "event_type IN ('tax_vat','rent','payroll','supplier_payment','loan','campaign_budget','subscription','other')",
            name="ck_finance_calendar_event_type",
        ),
    )
    op.create_index("idx_finance_calendar_shop_date", "finance_calendar_events", ["shop_id", "due_date"])


def downgrade() -> None:
    op.drop_index("idx_finance_calendar_shop_date", table_name="finance_calendar_events")
    op.drop_table("finance_calendar_events")
