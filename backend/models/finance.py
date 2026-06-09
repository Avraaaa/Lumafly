import uuid
from datetime import date
from decimal import Decimal
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, Date, ForeignKey, Index, Numeric, String, Text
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


CALENDAR_EVENT_TYPES = [
    "tax_vat", "rent", "payroll", "supplier_payment",
    "loan", "campaign_budget", "subscription", "other",
]


class FinanceCalendarEvent(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "finance_calendar_events"
    __table_args__ = (
        CheckConstraint(
            "event_type IN ('tax_vat','rent','payroll','supplier_payment','loan','campaign_budget','subscription','other')",
            name="ck_finance_calendar_event_type",
        ),
        Index("idx_finance_calendar_shop_date", "shop_id", "due_date"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    event_type: Mapped[str] = mapped_column(String(50), nullable=False)
    amount: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2))
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    is_recurring: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    recurrence_period: Mapped[Optional[str]] = mapped_column(String(20))
    is_completed: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text)
    reference_type: Mapped[Optional[str]] = mapped_column(String(50))
    reference_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True))
