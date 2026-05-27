from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel

from backend.services.orders.schemas import OrderResponse


CUSTOMER_SEGMENTS = {"new", "repeat", "high_value", "at_risk", "churned"}


class CustomerResponse(BaseModel):
    id: UUID
    shop_id: UUID
    auth_user_id: UUID | None = None
    email: str | None = None
    name: str | None = None
    phone: str | None = None
    address_json: dict[str, Any] | None = None
    segment: str
    lifetime_value: Decimal
    total_orders: int
    first_purchase_at: datetime | None = None
    last_purchase_at: datetime | None = None
    created_at: datetime


class CustomerListResponse(BaseModel):
    items: list[CustomerResponse]
    total: int
    limit: int
    offset: int


class SegmentSummary(BaseModel):
    segment: str
    customer_count: int
    lifetime_value: Decimal
    total_orders: int


class SegmentSummaryResponse(BaseModel):
    items: list[SegmentSummary]


class CustomerOrderHistoryResponse(BaseModel):
    customer: CustomerResponse
    orders: list[OrderResponse]
    total: int
    limit: int
    offset: int
