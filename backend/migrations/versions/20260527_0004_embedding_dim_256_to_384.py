"""embedding_dim_256_to_384

Revision ID: 20260527_0004
Revises: 20260527_0003
Create Date: 2026-05-27 00:00:00.000000

Switch market_embeddings.embedding from vector(256) to vector(384) to match
the all-MiniLM-L6-v2 sentence-transformers model output dimension.
Existing embeddings are deleted — they must be re-generated after this migration.
"""
from typing import Sequence, Union

from alembic import op


revision: str = "20260527_0004"
down_revision: Union[str, None] = "20260527_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Drop index before altering column type (required by pgvector)
    op.execute("DROP INDEX IF EXISTS market_embeddings_embedding_idx")

    # Existing embeddings are wrong dimension — clear them so products get re-embedded
    op.execute("DELETE FROM market_embeddings")

    # Change column dimension
    op.execute(
        "ALTER TABLE market_embeddings ALTER COLUMN embedding TYPE vector(384)"
    )

    # Recreate ivfflat index for the new dimension
    op.execute(
        "CREATE INDEX market_embeddings_embedding_idx "
        "ON market_embeddings USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS market_embeddings_embedding_idx")
    op.execute("DELETE FROM market_embeddings")
    op.execute(
        "ALTER TABLE market_embeddings ALTER COLUMN embedding TYPE vector(256)"
    )
    op.execute(
        "CREATE INDEX market_embeddings_embedding_idx "
        "ON market_embeddings USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)"
    )
