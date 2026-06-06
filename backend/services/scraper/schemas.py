"""Pydantic schemas for scraper API requests and responses."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class TriggerScrapeRequest(BaseModel):
    platform: str = Field(..., pattern="^(daraz|pickaboo)$")
    query: Optional[str] = Field(None, min_length=1, max_length=200)
    category: Optional[str] = Field(None, min_length=1, max_length=200)
    max_pages: int = Field(1, ge=1, le=5)

    @model_validator(mode="after")
    def require_query_or_category(self) -> "TriggerScrapeRequest":
        if not self.query and not self.category:
            raise ValueError("Either 'query' or 'category' must be provided.")
        if self.platform == "daraz" and self.max_pages > 5:
            raise ValueError("max_pages cannot exceed 5 for Daraz.")
        return self


class TriggerProductScrapeRequest(BaseModel):
    platform: str = Field(..., pattern="^(daraz|pickaboo)$")


class ScrapeJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    platform_id: Optional[int]
    shop_id: Optional[UUID]
    status: str
    query: Optional[str]
    category: Optional[str]
    products_scraped: int
    errors: Optional[dict[str, Any]]
    started_at: Optional[datetime]
    completed_at: Optional[datetime]
    created_at: datetime


class ScrapeJobListResponse(BaseModel):
    items: list[ScrapeJobResponse]
    total: int


class CompetitorProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    platform_id: Optional[int]
    product_id: Optional[UUID]
    external_url: str
    external_name: Optional[str]
    external_seller: Optional[str]
    brand: Optional[str]
    category: Optional[str]
    price: Optional[Decimal]
    original_price: Optional[Decimal]
    discount_percentage: Optional[Decimal]
    stock_status: Optional[str]
    rating: Optional[Decimal]
    review_count: int
    sold_count: Optional[int]
    image_url: Optional[str]
    scraped_at: Optional[datetime]
    match_confidence: Optional[Decimal]
    is_verified: bool
    created_at: datetime


class CompetitorProductListResponse(BaseModel):
    items: list[CompetitorProductResponse]
    total: int


class PlatformStatusResponse(BaseModel):
    platform: str
    cooldown_until: Optional[str]
    is_blocked: bool
