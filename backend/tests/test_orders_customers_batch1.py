from decimal import Decimal
from pathlib import Path
import sys
from uuid import uuid4

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.services.orders.schemas import CheckoutRequest, OrderStatusUpdate
from backend.services.orders.service import DEFAULT_CHECKOUT_PAYMENT_STATUS, compute_segment


def test_checkout_request_normalizes_optional_customer_email() -> None:
    payload = CheckoutRequest(
        shop_id=uuid4(),
        customer={"email": " Shopper@Example.COM ", "name": " Shopper "},
        items=[{"product_id": uuid4(), "quantity": 2}],
    )

    assert payload.customer is not None
    assert payload.customer.email == "shopper@example.com"
    assert payload.customer.name == "Shopper"


def test_checkout_request_rejects_invalid_quantity() -> None:
    with pytest.raises(ValidationError):
        CheckoutRequest(
            shop_id=uuid4(),
            items=[{"product_id": uuid4(), "quantity": 0}],
        )


def test_order_status_update_rejects_unknown_status() -> None:
    with pytest.raises(ValidationError):
        OrderStatusUpdate(status="processing")


def test_checkout_orders_default_to_paid_for_simulated_payment() -> None:
    assert DEFAULT_CHECKOUT_PAYMENT_STATUS == "paid"


@pytest.mark.parametrize(
    ("total_orders", "lifetime_value", "expected"),
    [
        (1, Decimal("9999.99"), "new"),
        (2, Decimal("9999.99"), "repeat"),
        (1, Decimal("10000.00"), "high_value"),
    ],
)
def test_compute_segment_defaults(
    total_orders: int,
    lifetime_value: Decimal,
    expected: str,
) -> None:
    assert compute_segment(total_orders, lifetime_value) == expected
