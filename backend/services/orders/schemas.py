from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


ORDER_STATUSES = {"pending", "confirmed", "shipped", "delivered", "cancelled", "returned"}
PAYMENT_STATUSES = {"unpaid", "paid", "refunded", "partial"}


class CheckoutItem(BaseModel):
    product_id: UUID
    quantity: int = Field(..., ge=1, le=10_000)


class CheckoutCustomer(BaseModel):
    email: str | None = Field(None, max_length=255)
    name: str | None = Field(None, max_length=255)
    phone: str | None = Field(None, max_length=20)

    @field_validator("name", "phone", mode="before")
    @classmethod
    def empty_string_to_none(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            value = value.strip().lower()
            if not value:
                return None
            if "@" not in value:
                raise ValueError("Email must be valid")
        return value


class CheckoutRequest(BaseModel):
    shop_id: UUID
    customer: CheckoutCustomer | None = None
    items: list[CheckoutItem] = Field(..., min_length=1)
    shipping_address: dict[str, Any] | None = None
    notes: str | None = None
    payment_method: str | None = Field(None, max_length=50)
    session_id: str | None = Field(None, max_length=100)
    campaign_id: UUID | None = None

    @field_validator("notes", "payment_method", "session_id", mode="before")
    @classmethod
    def optional_text_to_none(cls, value: str | None) -> str | None:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value


class OrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_id: UUID | None = None
    product_name: str
    quantity: int
    unit_price: Decimal
    cost_price: Decimal | None = None
    discount_amount: Decimal
    total: Decimal


class OrderCustomerSummary(BaseModel):
    id: UUID
    email: str | None = None
    name: str | None = None
    phone: str | None = None
    segment: str
    lifetime_value: Decimal
    total_orders: int


class OrderResponse(BaseModel):
    id: UUID
    shop_id: UUID
    customer_id: UUID | None = None
    customer: OrderCustomerSummary | None = None
    order_number: str
    status: str
    subtotal: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    shipping_amount: Decimal = Decimal("0.00")
    total: Decimal
    currency: str
    payment_method: str | None = None
    payment_status: str
    shipping_address: dict[str, Any] | None = None
    notes: str | None = None
    items: list[OrderItemResponse]
    created_at: datetime
    updated_at: datetime | None = None


class OrderListResponse(BaseModel):
    items: list[OrderResponse]
    total: int
    limit: int
    offset: int


class OrderStatusUpdate(BaseModel):
    status: str

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in ORDER_STATUSES:
            allowed = ", ".join(sorted(ORDER_STATUSES))
            raise ValueError(f"Status must be one of: {allowed}")
        return normalized


class PaymentStatusUpdate(BaseModel):
    payment_status: str

    @field_validator("payment_status")
    @classmethod
    def validate_payment_status(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in PAYMENT_STATUSES:
            allowed = ", ".join(sorted(PAYMENT_STATUSES))
            raise ValueError(f"Payment status must be one of: {allowed}")
        return normalized
