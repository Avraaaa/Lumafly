from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class CategoryBase(BaseModel):
    name: str = Field(..., max_length=100)
    name_bn: Optional[str] = Field(None, max_length=100)
    slug: str = Field(..., max_length=100)
    parent_id: Optional[UUID] = None
    sort_order: int = 0
    expiry_relevant: bool = True

    @field_validator("slug")
    def normalize_slug(cls, v: str) -> str:
        v = v.strip().lower().replace(" ", "-")
        if not v:
            raise ValueError("Slug cannot be empty")
        return v


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=100)
    name_bn: Optional[str] = Field(None, max_length=100)
    slug: Optional[str] = Field(None, max_length=100)
    parent_id: Optional[UUID] = None
    sort_order: Optional[int] = None

    @field_validator("slug")
    def normalize_slug(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip().lower().replace(" ", "-")
            if not v:
                raise ValueError("Slug cannot be empty")
        return v


class CategoryResponse(CategoryBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    shop_id: UUID
    created_at: datetime


class ProductBase(BaseModel):
    category_id: Optional[UUID] = None
    sku: Optional[str] = Field(None, max_length=100)
    name: str = Field(..., max_length=500)
    name_bn: Optional[str] = Field(None, max_length=500)
    description: Optional[str] = None
    description_bn: Optional[str] = None
    brand: Optional[str] = Field(None, max_length=200)
    color: Optional[str] = Field(None, max_length=100)
    materials: Optional[str] = None
    category: Optional[str] = Field(None, max_length=200)
    price: Decimal = Field(..., ge=0)
    previous_price: Optional[Decimal] = Field(None, ge=0)
    cost_price: Optional[Decimal] = Field(None, ge=0)
    discount_percentage: Optional[Decimal] = Field(None, ge=0, le=100)
    stock_qty: int = Field(0, ge=0)
    sales_count: int = Field(0, ge=0)
    recent_sales_7d: int = Field(0, ge=0)
    recent_sales_30d: int = Field(0, ge=0)
    review_count: int = Field(0, ge=0)
    rating: Optional[Decimal] = Field(None, ge=0, le=5)
    expiry_date: Optional[date] = None
    shelf_life_days: Optional[int] = Field(None, ge=0)
    weight: Optional[Decimal] = Field(None, ge=0)
    unit: Optional[str] = Field(None, max_length=20)
    comparison_data: Optional[dict] = None
    tags: Optional[list[str]] = None
    is_active: bool = True

    @model_validator(mode="before")
    @classmethod
    def accept_week14_aliases(cls, data: object) -> object:
        if isinstance(data, dict):
            data = dict(data)
            aliases = {
                "current_price": "price",
                "original_price": "previous_price",
                "sold_count": "sales_count",
                "expire_date": "expiry_date",
                "product_description": "description",
                "sku_number": "sku",
            }
            for source, target in aliases.items():
                if source in data and target not in data:
                    data[target] = data[source]
        return data

    @field_validator("sku")
    def normalize_sku(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
        return v

    @field_validator("expiry_date", mode="before")
    @classmethod
    def coerce_empty_expiry(cls, v: object) -> object:
        """Accept empty string from HTML date inputs and treat as no date."""
        if v == "":
            return None

        return v

    @model_validator(mode="after")
    def validate_price_relationship(self) -> "ProductBase":
        if self.previous_price is not None and self.previous_price < self.price:
            raise ValueError("original_price must be >= current_price")
        return self


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    category_id: Optional[UUID] = None
    sku: Optional[str] = Field(None, max_length=100)
    name: Optional[str] = Field(None, max_length=500)
    name_bn: Optional[str] = Field(None, max_length=500)
    description: Optional[str] = None
    description_bn: Optional[str] = None
    brand: Optional[str] = Field(None, max_length=200)
    color: Optional[str] = Field(None, max_length=100)
    materials: Optional[str] = None
    category: Optional[str] = Field(None, max_length=200)
    price: Optional[Decimal] = Field(None, ge=0)
    previous_price: Optional[Decimal] = Field(None, ge=0)
    cost_price: Optional[Decimal] = Field(None, ge=0)
    discount_percentage: Optional[Decimal] = Field(None, ge=0, le=100)
    stock_qty: Optional[int] = Field(None, ge=0)
    sales_count: Optional[int] = Field(None, ge=0)
    recent_sales_7d: Optional[int] = Field(None, ge=0)
    recent_sales_30d: Optional[int] = Field(None, ge=0)
    review_count: Optional[int] = Field(None, ge=0)
    rating: Optional[Decimal] = Field(None, ge=0, le=5)
    expiry_date: Optional[date] = None
    shelf_life_days: Optional[int] = Field(None, ge=0)
    weight: Optional[Decimal] = Field(None, ge=0)
    unit: Optional[str] = Field(None, max_length=20)
    comparison_data: Optional[dict] = None
    tags: Optional[list[str]] = None
    is_active: Optional[bool] = None

    @model_validator(mode="before")
    @classmethod
    def accept_week14_aliases(cls, data: object) -> object:
        if isinstance(data, dict):
            data = dict(data)
            aliases = {
                "current_price": "price",
                "original_price": "previous_price",
                "sold_count": "sales_count",
                "expire_date": "expiry_date",
                "product_description": "description",
                "sku_number": "sku",
            }
            for source, target in aliases.items():
                if source in data and target not in data:
                    data[target] = data[source]
        return data

    @field_validator("sku")
    def normalize_sku(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            v = v.strip()
            if not v:
                return None
        return v

    @field_validator("expiry_date", mode="before")
    @classmethod
    def coerce_empty_expiry(cls, v: object) -> object:
        if v == "":
            return None
        return v


class ProductImageBase(BaseModel):
    storage_path: str
    alt_text: Optional[str] = None
    sort_order: int = 0
    is_primary: bool = False


class ProductImageCreate(ProductImageBase):
    pass


class ProductImageUpdate(BaseModel):
    alt_text: Optional[str] = None
    sort_order: Optional[int] = None
    is_primary: Optional[bool] = None


class ProductImageResponse(ProductImageBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_id: UUID
    created_at: datetime


class ProductResponse(ProductBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    shop_id: UUID
    view_count: int
    sales_count: int
    recent_sales_7d: int
    recent_sales_30d: int
    review_count: int
    rating: Optional[Decimal] = None
    archived_at: Optional[datetime] = None
    last_price_changed_at: Optional[datetime] = None
    last_stock_updated_at: Optional[datetime] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    images: list[ProductImageResponse] = []


class ProductListResponse(BaseModel):
    items: list[ProductResponse]
    total: int
    limit: int
    offset: int


class ImportResult(BaseModel):
    rows_total: int
    rows_inserted: int
    rows_rejected: int
    errors: dict[str, list[str]] = {}
