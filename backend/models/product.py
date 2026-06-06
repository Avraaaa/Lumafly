import uuid
from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING, Optional

if TYPE_CHECKING:
    from backend.models.shop import Shop

from datetime import datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.models.base import Base, UUIDPrimaryKey, FullTimestampMixin, TimestampMixin


class Category(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "categories"
    __table_args__ = (
        UniqueConstraint("shop_id", "slug", name="uq_categories_shop_slug"),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    name_bn: Mapped[Optional[str]] = mapped_column(String(100))
    slug: Mapped[str] = mapped_column(String(100), nullable=False)
    parent_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("categories.id", ondelete="SET NULL"))
    sort_order: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    expiry_relevant: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)

    products: Mapped[list["Product"]] = relationship(back_populates="category_rel")
    children: Mapped[list["Category"]] = relationship(back_populates="parent")
    parent: Mapped[Optional["Category"]] = relationship(back_populates="children", remote_side="Category.id")


class Product(Base, UUIDPrimaryKey, FullTimestampMixin):
    __tablename__ = "products"
    __table_args__ = (
        UniqueConstraint("shop_id", "sku", name="uq_products_shop_sku"),
        Index("idx_products_shop", "shop_id"),
        Index("idx_products_category", "category"),
        Index("idx_products_category_id", "category_id"),
        Index("idx_products_active", "shop_id", postgresql_where=text("is_active = TRUE")),
    )

    shop_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False)
    category_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("categories.id", ondelete="SET NULL"))
    sku: Mapped[Optional[str]] = mapped_column(String(100))
    name: Mapped[str] = mapped_column(String(500), nullable=False)
    name_bn: Mapped[Optional[str]] = mapped_column(String(500))
    description: Mapped[Optional[str]] = mapped_column(Text)
    description_bn: Mapped[Optional[str]] = mapped_column(Text)
    brand: Mapped[Optional[str]] = mapped_column(String(200))
    color: Mapped[Optional[str]] = mapped_column(String(100))
    materials: Mapped[Optional[str]] = mapped_column(Text)
    category: Mapped[Optional[str]] = mapped_column(String(200))
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    previous_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2))
    cost_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2))
    discount_percentage: Mapped[Optional[Decimal]] = mapped_column(Numeric(5, 2))
    stock_qty: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    expiry_date: Mapped[Optional[date]] = mapped_column(Date)
    shelf_life_days: Mapped[Optional[int]] = mapped_column(Integer)
    weight: Mapped[Optional[Decimal]] = mapped_column(Numeric(8, 2))
    unit: Mapped[Optional[str]] = mapped_column(String(20))
    comparison_data: Mapped[Optional[dict]] = mapped_column(JSONB)
    tags: Mapped[Optional[list[str]]] = mapped_column(ARRAY(String))
    view_count: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    sales_count: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    recent_sales_7d: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    recent_sales_30d: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    review_count: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    rating: Mapped[Optional[Decimal]] = mapped_column(Numeric(3, 2))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default="true", nullable=False)
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_price_changed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_stock_updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))

    shop: Mapped["Shop"] = relationship(back_populates="products")
    category_rel: Mapped[Optional["Category"]] = relationship(back_populates="products")
    images: Mapped[list["ProductImage"]] = relationship(back_populates="product", cascade="all, delete-orphan")


class ProductImage(Base, UUIDPrimaryKey, TimestampMixin):
    __tablename__ = "product_images"

    product_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    storage_path: Mapped[str] = mapped_column(Text, nullable=False)
    alt_text: Mapped[Optional[str]] = mapped_column(String(255))
    sort_order: Mapped[int] = mapped_column(Integer, server_default="0", nullable=False)
    is_primary: Mapped[bool] = mapped_column(Boolean, server_default="false", nullable=False)

    product: Mapped["Product"] = relationship(back_populates="images")
