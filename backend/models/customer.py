import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, Numeric, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from backend.models.base import Base, UUIDPrimaryKey, TimestampMixin


class Customer(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "customers"
    __table_args__ = (
        CheckConstraint(
            "segment IN ('new', 'repeat', 'high_value', 'at_risk', 'churned')",
            name="ck_customers_segment",
        ),
        UniqueConstraint("shop_id", "email", name="uq_customers_shop_email"),
        Index("idx_customers_shop", "shop_id"),
        Index("idx_customers_segment", "shop_id", "segment"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    auth_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    email: Mapped[Optional[str]] = mapped_column(String(255))
    name: Mapped[Optional[str]] = mapped_column(String(255))
    phone: Mapped[Optional[str]] = mapped_column(String(20))
    address_json: Mapped[Optional[dict]] = mapped_column(JSONB)
    segment: Mapped[str] = mapped_column(String(50), server_default="new", nullable=False)
    lifetime_value: Mapped[Decimal] = mapped_column(Numeric(12, 2), server_default="0", nullable=False)
    total_orders: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    first_purchase_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_purchase_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
