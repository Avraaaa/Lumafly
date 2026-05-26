import uuid
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, String, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.models.base import Base, UUIDPrimaryKey, FullTimestampMixin, TimestampMixin


class Shop(Base, UUIDPrimaryKey, FullTimestampMixin):
    __tablename__ = "shops"

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    owner_email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    category: Mapped[Optional[str]] = mapped_column(String(100))
    currency: Mapped[str] = mapped_column(String(3), server_default="BDT", nullable=False)
    timezone: Mapped[str] = mapped_column(String(50), server_default="Asia/Dhaka", nullable=False)
    settings: Mapped[dict] = mapped_column(
        JSONB, default=dict, server_default=text("'{}'::jsonb"), nullable=False
    )

    users: Mapped[list["User"]] = relationship(back_populates="shop", cascade="all, delete-orphan")
    products: Mapped[list] = relationship("Product", back_populates="shop", cascade="all, delete-orphan")


class User(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('owner', 'staff', 'viewer')", name="ck_users_role"),
    )

    shop_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"))
    auth_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), unique=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    name: Mapped[Optional[str]] = mapped_column(String(255))
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), server_default="owner", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)

    shop: Mapped[Optional["Shop"]] = relationship(back_populates="users")
