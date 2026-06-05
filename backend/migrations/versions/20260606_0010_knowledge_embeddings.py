"""Week 19: add knowledge_embeddings table for customer questions, campaigns, and recommendation summaries."""

from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision: str = "20260606_0010"
down_revision: Union[str, None] = "20260605_0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "knowledge_embeddings",
        sa.Column(
            "id",
            UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("uuid_generate_v4()"),
        ),
        sa.Column(
            "shop_id",
            UUID(as_uuid=True),
            sa.ForeignKey("shops.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("content_type", sa.String(50), nullable=False),
        sa.Column("ref_id", UUID(as_uuid=True), nullable=True),
        sa.Column("ref_type", sa.String(50), nullable=True),
        sa.Column("content_summary", sa.Text(), nullable=False),
        sa.Column("embedding", sa.Text(), nullable=True),  # cast to vector(384) below
        sa.Column("model_version", sa.String(50), nullable=True),
        sa.Column(
            "computed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("NOW()"),
            nullable=False,
        ),
        sa.Column("metadata", JSONB(), nullable=True),
    )

    op.create_unique_constraint(
        "uq_knowledge_embeddings_shop_type_ref",
        "knowledge_embeddings",
        ["shop_id", "content_type", "ref_id"],
    )

    op.create_index("idx_knowledge_embeddings_shop_type", "knowledge_embeddings", ["shop_id", "content_type"])

    op.execute("""
        ALTER TABLE knowledge_embeddings
        ALTER COLUMN embedding TYPE vector(384) USING embedding::vector(384)
    """)

    op.execute("""
        CREATE INDEX idx_knowledge_embeddings_vector
        ON knowledge_embeddings
        USING ivfflat (embedding vector_cosine_ops)
        WITH (lists = 50)
    """)


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_knowledge_embeddings_vector")
    op.execute("DROP INDEX IF EXISTS idx_knowledge_embeddings_shop_type")
    op.drop_table("knowledge_embeddings")
