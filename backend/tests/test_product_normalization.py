from decimal import Decimal

import pytest

from backend.services.products.normalization import (
    compute_discount_percentage,
    normalize_product_values,
)


def test_compute_discount_percentage_from_original_and_current_price() -> None:
    assert compute_discount_percentage(Decimal("835"), Decimal("1968")) == Decimal("57.57")


def test_normalize_product_values_accepts_week14_aliases() -> None:
    values = normalize_product_values(
        {
            "sku_number": " sku-1 ",
            "name": "Test Product",
            "current_price": "80",
            "original_price": "100",
            "sold_count": "7",
            "expire_date": "",
            "brand": " test brand ",
            "color": " Blue ",
            "materials": " cotton ",
            "rating": "4.5",
            "review_count": "12",
        },
        stamp_changes=False,
    )

    assert values["sku"] == "SKU-1"
    assert values["price"] == Decimal("80.00")
    assert values["previous_price"] == Decimal("100.00")
    assert values["discount_percentage"] == Decimal("20.00")
    assert values["sales_count"] == 7
    assert values["expiry_date"] is None
    assert values["brand"] == "test brand"
    assert values["color"] == "Blue"
    assert values["materials"] == "cotton"
    assert values["rating"] == Decimal("4.50")
    assert values["review_count"] == 12


def test_normalize_product_values_rejects_invalid_original_price() -> None:
    with pytest.raises(ValueError, match="original_price"):
        normalize_product_values(
            {"name": "Bad Price", "current_price": "120", "original_price": "100"},
            stamp_changes=False,
        )


def test_normalize_product_values_rejects_invalid_rating() -> None:
    with pytest.raises(ValueError, match="rating"):
        normalize_product_values(
            {"name": "Bad Rating", "price": "100", "rating": "5.5"},
            stamp_changes=False,
        )
