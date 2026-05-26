import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Numeric, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from backend.models.base import Base, UUIDPrimaryKey, TimestampMixin


class VarianceScore(Base, UUIDPrimaryKey):
    __tablename__ = "variance_scores"
    __table_args__ = (
        CheckConstraint("tier IN ('safe', 'opportunity', 'critical')", name="ck_variance_scores_tier"),
        Index("idx_variance_scores_product", "product_id"),
        Index("idx_variance_scores_tier", "tier"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    score: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    tier: Mapped[str] = mapped_column(String(20), nullable=False)
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("NOW()"), nullable=False)


class Recommendation(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "recommendations"
    __table_args__ = (
        CheckConstraint("type IN ('pricing', 'campaign', 'inventory', 'finance', 'general')", name="ck_recommendations_type"),
        CheckConstraint("priority IN ('low', 'normal', 'high', 'critical')", name="ck_recommendations_priority"),
        CheckConstraint("status IN ('pending', 'viewed', 'accepted', 'rejected', 'launched')", name="ck_recommendations_status"),
        Index("idx_recommendations_shop", "shop_id", "status"),
        Index("idx_recommendations_module", "shop_id", "module"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    product_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id"))
    variance_score_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("variance_scores.id"))
    module: Mapped[str] = mapped_column(String(50), nullable=False)
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    content: Mapped[dict] = mapped_column(JSONB, nullable=False)
    source_citations: Mapped[Optional[dict]] = mapped_column(JSONB)
    priority: Mapped[str] = mapped_column(String(20), server_default="normal", nullable=False)
    status: Mapped[str] = mapped_column(String(20), server_default="pending", nullable=False)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class ApprovalQueue(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "approval_queue"
    __table_args__ = (
        CheckConstraint("priority IN ('low', 'normal', 'high', 'critical')", name="ck_approval_queue_priority"),
        CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'edited', 'scheduled', 'expired')",
            name="ck_approval_queue_status",
        ),
        Index("idx_approval_shop_status", "shop_id", "status", "created_at"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    recommendation_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("recommendations.id", ondelete="CASCADE"))
    module: Mapped[str] = mapped_column(String(50), nullable=False)
    action_type: Mapped[str] = mapped_column(String(100), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    details: Mapped[dict] = mapped_column(JSONB, nullable=False)
    priority: Mapped[str] = mapped_column(String(20), server_default="normal", nullable=False)
    status: Mapped[str] = mapped_column(String(20), server_default="pending", nullable=False)
    decided_by: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"))
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    decision_notes: Mapped[Optional[str]] = mapped_column(Text)
    edited_payload: Mapped[Optional[dict]] = mapped_column(JSONB)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class Notification(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "notifications"
    __table_args__ = (
        CheckConstraint("channel IN ('websocket', 'email', 'both')", name="ck_notifications_channel"),
        Index("idx_notifications_user", "user_id"),
        Index("idx_notifications_unread", "user_id", postgresql_where=text("is_read = FALSE")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    recommendation_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("recommendations.id"))
    channel: Mapped[str] = mapped_column(String(20), nullable=False)
    title: Mapped[Optional[str]] = mapped_column(String(500))
    body: Mapped[Optional[str]] = mapped_column(Text)
    is_read: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    read_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
