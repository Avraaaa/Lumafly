import uuid
from datetime import datetime
from typing import Optional, List

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.models.base import Base, UUIDPrimaryKey, TimestampMixin


class ChatConversation(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "chat_conversations"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'resolved', 'escalated', 'stale')", name="ck_chat_conversations_status"),
        CheckConstraint("satisfaction_rating BETWEEN 1 AND 5", name="ck_chat_conversations_satisfaction_rating"),
        Index("idx_chat_conversations_shop", "shop_id", "status"),
        Index("idx_chat_conversations_category", "shop_id", "category"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    customer_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL"))
    session_id: Mapped[Optional[str]] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(20), server_default="active", nullable=False)
    escalated_to: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"))
    escalation_reason: Mapped[Optional[str]] = mapped_column(Text)
    satisfaction_rating: Mapped[Optional[int]] = mapped_column(Integer)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    category: Mapped[Optional[str]] = mapped_column(String(50))
    keywords: Mapped[Optional[list]] = mapped_column(JSONB)
    message_count: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)

    messages: Mapped[list["ChatMessage"]] = relationship(back_populates="conversation", cascade="all, delete-orphan")


class ChatMessage(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "chat_messages"
    __table_args__ = (
        CheckConstraint("role IN ('customer', 'ai', 'admin')", name="ck_chat_messages_role"),
        Index("idx_chat_messages_conversation", "conversation_id", "created_at"),
    )

    conversation_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("chat_conversations.id", ondelete="CASCADE"), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    metadata_json: Mapped[Optional[dict]] = mapped_column("metadata", JSONB)

    conversation: Mapped["ChatConversation"] = relationship(back_populates="messages")
