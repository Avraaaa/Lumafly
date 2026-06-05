"""Week 18: add competitor_embeddings table and match_reason/matched_by to competitor_products."""

from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision: str = "20260605_0009"
down_revision: Union[str, None] = "20260605_0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # competitor_products: add matching metadata columns
    op.add_column("competitor_products", sa.Column("match_reason", JSONB(), nullable=True))
    op.add_column("competitor_products", sa.Column("matched_by", sa.String(20), nullable=True))

    # competitor_embeddings table
    op.create_table(
        "competitor_embeddings",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("uuid_generate_v4()")),
        sa.Column(
            "competitor_product_id",
            UUID(as_uuid=True),
            sa.ForeignKey("competitor_products.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("embedding", sa.Text(), nullable=True),  # stored as text, cast to vector at query time
        sa.Column("model_version", sa.String(50), nullable=True),
        sa.Column("computed_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )

    op.create_unique_constraint(
        "uq_competitor_embeddings_cp_id",
        "competitor_embeddings",
        ["competitor_product_id"],
    )

    # IVFFlat vector index — create after table so we can use raw SQL for the vector column type
    op.execute("""
        ALTER TABLE competitor_embeddings
        ALTER COLUMN embedding TYPE vector(384) USING embedding::vector(384)
    """)

    op.execute("""
        CREATE INDEX idx_competitor_embeddings_vector
        ON competitor_embeddings
        USING ivfflat (embedding vector_cosine_ops)
        WITH (lists = 50)
    """)


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_competitor_embeddings_vector")
    op.drop_table("competitor_embeddings")
    op.drop_column("competitor_products", "matched_by")
    op.drop_column("competitor_products", "match_reason")
