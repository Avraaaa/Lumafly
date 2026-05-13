"""
SQLAlchemy models for competitor products and variance scores.
Used by scoring engine and dashboard routes.
"""
import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Numeric, DateTime, ForeignKey, Float, Integer, Text
from sqlalchemy.dialects.postgresql import UUID
from database.connection import Base


class CompetitorProduct(Base):
    """Daraz (or other platform) product matched against SME inventory."""
    __tablename__ = "competitor_products"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    platform = Column(String(50), default="daraz", nullable=False)
    competitor_name = Column(String(500))
    competitor_price = Column(Numeric(12, 2), nullable=False)
    competitor_original_price = Column(Numeric(12, 2))
    seller = Column(String(255))
    url = Column(Text)
    category = Column(String(100))
    confidence_score = Column(Float, default=1.0)   # fuzzy match confidence 0-1
    scraped_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class VarianceScore(Base):
    """Computed price variance score and tier classification per product."""
    __tablename__ = "variance_scores"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    sme_price = Column(Numeric(12, 2), nullable=False)
    market_avg_price = Column(Numeric(12, 2), nullable=False)
    market_min_price = Column(Numeric(12, 2))
    market_max_price = Column(Numeric(12, 2))
    competitor_count = Column(Integer, default=0)
    variance_pct = Column(Float, nullable=False)   # (sme - market_avg) / market_avg * 100
    score = Column(Float, nullable=False)           # 0-100 normalised score
    tier = Column(String(20), nullable=False)       # safe | opportunity | critical
    computed_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
