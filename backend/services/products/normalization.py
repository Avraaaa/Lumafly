from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Protocol


class ExistingProduct(Protocol):
    price: Decimal
    previous_price: Decimal | None
    stock_qty: int
    rating: Decimal | None


ALIAS_FIELDS = {
    "current_price": "price",
    "original_price": "previous_price",
    "sold_count": "sales_count",
    "expire_date": "expiry_date",
    "product_description": "description",
    "sku_number": "sku",
    "view": "view_count",
}

TEXT_FIELDS = ("sku", "name_bn", "brand", "color", "materials", "category", "unit")
INTEGER_FIELDS = (
    "stock_qty",
    "sales_count",
    "recent_sales_7d",
    "recent_sales_30d",
    "view_count",
    "review_count",
)
DECIMAL_FIELDS = ("price", "previous_price", "cost_price", "weight", "discount_percentage", "rating")


def empty_to_none(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, str) and not value.strip():
        return None
    if isinstance(value, float) and value != value:
        return None
    return value


def normalize_text(value: Any) -> str | None:
    value = empty_to_none(value)
    if value is None:
        return None
    normalized = str(value).strip()
    return normalized or None


def normalize_sku(value: Any) -> str | None:
    normalized = normalize_text(value)
    return normalized.upper() if normalized else None


def normalize_decimal(value: Any) -> Decimal | None:
    value = empty_to_none(value)
    if value is None:
        return None
    try:
        return Decimal(str(value).replace(",", "").strip()).quantize(Decimal("0.01"))
    except (InvalidOperation, AttributeError):
        raise ValueError("must be a valid number")


def normalize_integer(value: Any) -> int | None:
    value = empty_to_none(value)
    if value is None:
        return None
    try:
        return int(Decimal(str(value).replace(",", "").strip()))
    except (InvalidOperation, ValueError):
        raise ValueError("must be a whole number")


def normalize_date(value: Any) -> date | None:
    value = empty_to_none(value)
    if value is None or isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value).strip())
    except ValueError:
        raise ValueError("must be a valid ISO date")


def compute_discount_percentage(current_price: Decimal, original_price: Decimal | None) -> Decimal | None:
    if original_price is None or original_price <= 0 or original_price <= current_price:
        return None
    discount = ((original_price - current_price) / original_price * Decimal("100")).quantize(
        Decimal("0.01"),
        rounding=ROUND_HALF_UP,
    )
    return discount


def apply_aliases(payload: dict[str, Any]) -> dict[str, Any]:
    normalized = dict(payload)
    for source, target in ALIAS_FIELDS.items():
        if source in normalized and target not in normalized:
            normalized[target] = normalized[source]
    return normalized


def normalize_product_values(
    payload: dict[str, Any],
    *,
    existing: ExistingProduct | None = None,
    stamp_changes: bool = True,
) -> dict[str, Any]:
    values = apply_aliases(payload)
    normalized: dict[str, Any] = {}

    for key, value in values.items():
        if key in TEXT_FIELDS:
            normalized[key] = normalize_sku(value) if key == "sku" else normalize_text(value)
        elif key in DECIMAL_FIELDS:
            normalized[key] = normalize_decimal(value)
        elif key in INTEGER_FIELDS:
            parsed_int = normalize_integer(value)
            normalized[key] = 0 if parsed_int is None and key in INTEGER_FIELDS else parsed_int
        elif key == "expiry_date":
            normalized[key] = normalize_date(value)
        elif key == "tags":
            if isinstance(value, str):
                normalized[key] = [tag.strip() for tag in value.split(",") if tag.strip()]
            else:
                normalized[key] = value
        else:
            normalized[key] = empty_to_none(value)

    price = normalized.get("price", existing.price if existing is not None else None)
    previous_price = normalized.get(
        "previous_price",
        existing.previous_price if existing is not None else None,
    )
    stock_qty = normalized.get("stock_qty", existing.stock_qty if existing is not None else 0)
    rating = normalized.get("rating", existing.rating if existing is not None else None)

    if price is None:
        raise ValueError("price is required")
    if price < 0:
        raise ValueError("current_price must be >= 0")
    if previous_price is not None and previous_price < price:
        raise ValueError("original_price must be >= current_price")
    if stock_qty is not None and stock_qty < 0:
        raise ValueError("stock_qty must be >= 0")
    if rating is not None and (rating < 0 or rating > 5):
        raise ValueError("rating must be between 0 and 5")

    normalized["discount_percentage"] = compute_discount_percentage(price, previous_price)

    if stamp_changes:
        now = datetime.now(timezone.utc)
        if existing is None:
            normalized.setdefault("last_price_changed_at", now)
            normalized.setdefault("last_stock_updated_at", now)
        else:
            price_changed = "price" in normalized and normalized["price"] != existing.price
            original_changed = "previous_price" in normalized and normalized["previous_price"] != existing.previous_price
            if price_changed or original_changed:
                normalized["last_price_changed_at"] = now
            if "stock_qty" in normalized and normalized["stock_qty"] != existing.stock_qty:
                normalized["last_stock_updated_at"] = now

    return normalized
