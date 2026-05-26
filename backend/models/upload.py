import uuid
from typing import Optional

from sqlalchemy import ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from backend.models.base import Base, UUIDPrimaryKey, TimestampMixin


class UploadLog(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "upload_logs"

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    filename: Mapped[Optional[str]] = mapped_column(String(500))
    rows_total: Mapped[Optional[int]] = mapped_column(Integer)
    rows_inserted: Mapped[Optional[int]] = mapped_column(Integer)
    rows_rejected: Mapped[Optional[int]] = mapped_column(Integer)
    errors: Mapped[Optional[dict]] = mapped_column(JSONB)
