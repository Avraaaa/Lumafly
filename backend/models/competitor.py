import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, Numeric, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from backend.models.base import Base, UUIDPrimaryKey, TimestampMixin, Vector


class Platform(Base):
    __tablename__ = "platforms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    base_url: Mapped[Optional[str]] = mapped_column(String(500))
    scrape_config: Mapped[Optional[dict]] = mapped_column(JSONB)
    is_active: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)


class CompetitorProduct(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "competitor_products"
    __table_args__ = (
        Index("idx_competitor_products_product", "product_id"),
        Index("idx_competitor_products_platform_url", "platform_id", "external_url"),
    )

    product_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"))
    platform_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("platforms.id"))
    external_url: Mapped[str] = mapped_column(String(1000), nullable=False)
    external_name: Mapped[Optional[str]] = mapped_column(String(500))
    external_seller: Mapped[Optional[str]] = mapped_column(String(255))
    match_confidence: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 4))
    is_verified: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)

    # Scraped structured fields (populated from scraper, not from product matching)
    brand: Mapped[Optional[str]] = mapped_column(String(200))
    category: Mapped[Optional[str]] = mapped_column(String(200))
    price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2))
    original_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2))
    discount_percentage: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 2))
    stock_status: Mapped[Optional[str]] = mapped_column(String(30))
    rating: Mapped[Optional[Decimal]] = mapped_column(Numeric(3, 2))
    review_count: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    sold_count: Mapped[Optional[int]] = mapped_column(Integer)
    image_url: Mapped[Optional[str]] = mapped_column(String(1000))
    scraped_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    raw_payload: Mapped[Optional[dict]] = mapped_column(JSONB)

    # Matching fields (populated by matching service in Week 18)
    match_reason: Mapped[Optional[dict]] = mapped_column(JSONB)
    matched_by: Mapped[Optional[str]] = mapped_column(String(20))  # auto|verified|rejected|manual
    matched_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class CompetitorEmbedding(Base, UUIDPrimaryKey):
    __tablename__ = "competitor_embeddings"
    __table_args__ = (
        UniqueConstraint("competitor_product_id", name="uq_competitor_embeddings_cp_id"),
        Index(
            "idx_competitor_embeddings_vector",
            "embedding",
            postgresql_using="ivfflat",
            postgresql_ops={"embedding": "vector_cosine_ops"},
            postgresql_with={"lists": 50},
        ),
    )

    competitor_product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("competitor_products.id", ondelete="CASCADE"), nullable=False
    )
    embedding: Mapped[Optional[list[float]]] = mapped_column(Vector(384))
    model_version: Mapped[Optional[str]] = mapped_column(String(50))
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("NOW()"), nullable=False)


class PriceSnapshot(Base, UUIDPrimaryKey):
    __tablename__ = "price_snapshots"
    __table_args__ = (
        Index("idx_price_snapshots_competitor", "competitor_product_id"),
        Index("idx_price_snapshots_time", text("scraped_at DESC")),
    )

    competitor_product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("competitor_products.id", ondelete="CASCADE"), nullable=False)
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    original_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2))
    in_stock: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)
    scraped_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("NOW()"), nullable=False)


class ScrapeJob(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "scrape_jobs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'running', 'completed', 'failed', 'blocked')",
            name="ck_scrape_jobs_status",
        ),
    )

    platform_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("platforms.id"))
    shop_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="SET NULL"))
    triggered_by: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(20), server_default="pending", nullable=False)
    query: Mapped[Optional[str]] = mapped_column(String(500))
    category: Mapped[Optional[str]] = mapped_column(String(200))
    products_scraped: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    errors: Mapped[Optional[dict]] = mapped_column(JSONB)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
