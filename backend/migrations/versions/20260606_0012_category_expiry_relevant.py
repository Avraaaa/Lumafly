"""Add expiry_relevant flag to categories for category-aware expiry alerting."""

from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260606_0012"
down_revision: Union[str, None] = "20260606_0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "categories",
        sa.Column("expiry_relevant", sa.Boolean(), server_default="true", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("categories", "expiry_relevant")
