"""Add matched_at timestamp to competitor_products for tracking when matching occurred."""

from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260606_0011"
down_revision: Union[str, None] = "20260606_0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "competitor_products",
        sa.Column("matched_at", sa.TIMESTAMP(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("competitor_products", "matched_at")
