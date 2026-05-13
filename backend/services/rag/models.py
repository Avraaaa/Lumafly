"""
SQLAlchemy ORM model for the recommendations table.
Mirrors the existing Supabase schema exactly.
"""
import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB
from database.connection import Base


class Recommendation(Base):
    __tablename__ = "recommendations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    variance_score_id = Column(UUID(as_uuid=True), ForeignKey("variance_scores.id"), nullable=True)
    type = Column(String(20), nullable=False)           # 'pricing' | 'campaign'
    content = Column(JSONB, nullable=False)
    source_citations = Column(JSONB, nullable=True)
    status = Column(String(20), default="pending")      # pending|viewed|accepted|rejected|launched
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
