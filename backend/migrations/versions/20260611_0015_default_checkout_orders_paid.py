"""Default new order payment status to paid."""

from typing import Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260611_0015"
down_revision: Union[str, None] = "20260609_0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "orders",
        "payment_status",
        existing_type=sa.String(length=20),
        server_default="paid",
        existing_nullable=False,
    )


def downgrade() -> None:
    op.alter_column(
        "orders",
        "payment_status",
        existing_type=sa.String(length=20),
        server_default="unpaid",
        existing_nullable=False,
    )
