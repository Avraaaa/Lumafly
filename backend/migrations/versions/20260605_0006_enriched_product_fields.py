"""add enriched product fields

Revision ID: 20260605_0006
Revises: 20260529_0005
Create Date: 2026-06-05 00:06:00 UTC
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20260605_0006"
down_revision: Union[str, None] = "20260529_0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("products", sa.Column("name_bn", sa.String(length=500), nullable=True))
    op.add_column("products", sa.Column("brand", sa.String(length=200), nullable=True))
    op.add_column("products", sa.Column("color", sa.String(length=100), nullable=True))
    op.add_column("products", sa.Column("materials", sa.Text(), nullable=True))
    op.add_column("products", sa.Column("discount_percentage", sa.Numeric(5, 2), nullable=True))
    op.add_column("products", sa.Column("recent_sales_7d", sa.Integer(), server_default="0", nullable=False))
    op.add_column("products", sa.Column("recent_sales_30d", sa.Integer(), server_default="0", nullable=False))
    op.add_column("products", sa.Column("review_count", sa.Integer(), server_default="0", nullable=False))
    op.add_column("products", sa.Column("rating", sa.Numeric(3, 2), nullable=True))
    op.add_column("products", sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("products", sa.Column("last_price_changed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("products", sa.Column("last_stock_updated_at", sa.DateTime(timezone=True), nullable=True))
    op.execute(
        """
        UPDATE products
        SET discount_percentage = ROUND(((previous_price - price) / previous_price * 100)::numeric, 2)
        WHERE previous_price IS NOT NULL AND previous_price > 0 AND previous_price >= price
        """
    )


def downgrade() -> None:
    op.drop_column("products", "last_stock_updated_at")
    op.drop_column("products", "last_price_changed_at")
    op.drop_column("products", "archived_at")
    op.drop_column("products", "rating")
    op.drop_column("products", "review_count")
    op.drop_column("products", "recent_sales_30d")
    op.drop_column("products", "recent_sales_7d")
    op.drop_column("products", "discount_percentage")
    op.drop_column("products", "materials")
    op.drop_column("products", "color")
    op.drop_column("products", "brand")
    op.drop_column("products", "name_bn")
