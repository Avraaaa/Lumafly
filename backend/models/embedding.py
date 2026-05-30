import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Index, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from backend.models.base import Base, UUIDPrimaryKey, Vector


class MarketEmbedding(Base, UUIDPrimaryKey):
    __tablename__ = "market_embeddings"
    __table_args__ = (
        UniqueConstraint("product_id", name="uq_market_embeddings_product_id"),
        Index(
            "idx_market_embeddings_vector",
            "embedding",
            postgresql_using="ivfflat",
            postgresql_ops={"embedding": "vector_cosine_ops"},
            postgresql_with={"lists": 100},
        ),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    embedding: Mapped[Optional[list[float]]] = mapped_column(Vector(384))
    model_version: Mapped[Optional[str]] = mapped_column(String(50))
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("NOW()"), nullable=False)
