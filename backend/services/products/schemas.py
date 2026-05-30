from datetime import date, datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CategoryBase(BaseModel):
    name: str = Field(..., max_length=100)
    name_bn: Optional[str] = Field(None, max_length=100)
    slug: str = Field(..., max_length=100)
    parent_id: Optional[UUID] = None
    sort_order: int = 0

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
    description: Optional[str] = None
    description_bn: Optional[str] = None
    category: Optional[str] = Field(None, max_length=200)
    price: Decimal = Field(..., ge=0)
    previous_price: Optional[Decimal] = Field(None, ge=0)
    cost_price: Optional[Decimal] = Field(None, ge=0)
    stock_qty: int = Field(0, ge=0)
    expiry_date: Optional[date] = None
    shelf_life_days: Optional[int] = Field(None, ge=0)
    weight: Optional[Decimal] = Field(None, ge=0)
    unit: Optional[str] = Field(None, max_length=20)
    comparison_data: Optional[dict] = None
    tags: Optional[list[str]] = None
    is_active: bool = True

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


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    category_id: Optional[UUID] = None
    sku: Optional[str] = Field(None, max_length=100)
    name: Optional[str] = Field(None, max_length=500)
    description: Optional[str] = None
    description_bn: Optional[str] = None
    category: Optional[str] = Field(None, max_length=200)
    price: Optional[Decimal] = Field(None, ge=0)
    previous_price: Optional[Decimal] = Field(None, ge=0)
    cost_price: Optional[Decimal] = Field(None, ge=0)
    stock_qty: Optional[int] = Field(None, ge=0)
    expiry_date: Optional[date] = None
    shelf_life_days: Optional[int] = Field(None, ge=0)
    weight: Optional[Decimal] = Field(None, ge=0)
    unit: Optional[str] = Field(None, max_length=20)
    comparison_data: Optional[dict] = None
    tags: Optional[list[str]] = None
    is_active: Optional[bool] = None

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
