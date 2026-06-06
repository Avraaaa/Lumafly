"""Pydantic schemas for matching API requests and responses."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class RunMatchingResponse(BaseModel):
    embedded: int
    matched: int
    needs_review: int
    no_match: int


class MatchCandidateResponse(BaseModel):
    product_id: UUID
    product_name: str
    sku: Optional[str]
    embedding_score: float
    brand_match: bool
    category_match: bool
    price_ok: bool
    confidence: float
    tier: str


class ManualLinkRequest(BaseModel):
    product_id: UUID


class CompetitorMatchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    external_url: str
    external_name: Optional[str]
    external_seller: Optional[str]
    brand: Optional[str]
    category: Optional[str]
    price: Optional[Decimal]
    stock_status: Optional[str]
    image_url: Optional[str]
    platform_id: Optional[int]
    product_id: Optional[UUID]
    product_name: Optional[str] = None
    match_confidence: Optional[Decimal]
    match_reason: Optional[dict[str, Any]]
    matched_by: Optional[str]
    is_verified: bool
    created_at: datetime


class MatchTierCounts(BaseModel):
    high_confidence: int
    needs_review: int
    unmatched: int
    rejected: int


class MatchListResponse(BaseModel):
    items: list[CompetitorMatchResponse]
    tier_counts: MatchTierCounts
