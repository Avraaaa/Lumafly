import uuid
from datetime import date
from decimal import Decimal
from typing import Optional

from sqlalchemy import CheckConstraint, Date, ForeignKey, Index, Numeric, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from backend.models.base import Base, UUIDPrimaryKey, TimestampMixin


class FinancialRecord(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "financial_records"
    __table_args__ = (
        CheckConstraint("type IN ('revenue', 'cost', 'expense', 'tax')", name="ck_financial_records_type"),
        Index("idx_financial_shop_date", "shop_id", "recorded_date"),
        Index("idx_financial_type", "shop_id", "type", "recorded_date"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    category: Mapped[Optional[str]] = mapped_column(String(100))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), server_default="BDT", nullable=False)
    reference_type: Mapped[Optional[str]] = mapped_column(String(50))
    reference_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
    description: Mapped[Optional[str]] = mapped_column(Text)
    recorded_date: Mapped[date] = mapped_column(Date, nullable=False)
