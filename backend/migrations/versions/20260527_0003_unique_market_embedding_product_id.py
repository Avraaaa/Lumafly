"""unique_market_embedding_product_id

Revision ID: 20260527_0003
Revises: 20260526_0002
Create Date: 2026-05-27 00:00:00.000000

Add a UNIQUE constraint on market_embeddings.product_id so that each product
has at most one embedding row, and ON CONFLICT logic can reliably upsert.
Deduplicates any existing rows first, keeping the most recently computed one.
"""
from typing import Sequence, Union

from alembic import op


revision: str = "20260527_0003"
down_revision: Union[str, None] = "20260526_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Remove duplicate rows, keeping the most recently computed embedding per product.
    op.execute("""
        DELETE FROM market_embeddings
        WHERE id NOT IN (
            SELECT DISTINCT ON (product_id) id
            FROM market_embeddings
            ORDER BY product_id, computed_at DESC
        )
    """)

    op.create_unique_constraint(
        "uq_market_embeddings_product_id",
        "market_embeddings",
        ["product_id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "uq_market_embeddings_product_id",
        "market_embeddings",
        type_="unique",
    )
