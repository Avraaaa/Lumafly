"""Shared dataclass and parsing helpers for scraped competitor product data."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Optional


@dataclass
class ScrapedProduct:
    platform: str
    title: str
    product_url: str
    price: Optional[Decimal]
    original_price: Optional[Decimal]
    discount_percentage: Optional[Decimal]
    stock_status: str  # "in_stock" | "out_of_stock" | "unknown"
    brand: Optional[str]
    seller: Optional[str]
    category: Optional[str]
    rating: Optional[Decimal]
    review_count: Optional[int]
    sold_count: Optional[int]
    image_url: Optional[str]
    scraped_at: datetime
    raw_payload: dict = field(default_factory=dict)


# ── Parsing helpers (ported from scraper demo/scraperactual/scraper.py) ─────────

def _parse_float(value: Any) -> Optional[Decimal]:
    if value is None:
        return None
    text = str(value).strip().replace(",", "")
    if not text:
        return None
    try:
        return Decimal(text)
    except Exception:
        try:
            return Decimal(str(float(text)))
        except (ValueError, ArithmeticError):
            return None


def _parse_number(value: Any) -> Optional[int]:
    """Handles '73', '1,234', '1.2K'."""
    if value is None:
        return None
    text = str(value).strip().replace(",", "")
    if not text:
        return None
    multiplier = 1
    if text.lower().endswith("k"):
        multiplier = 1000
        text = text[:-1]
    try:
        return int(float(text) * multiplier)
    except ValueError:
        return None


def _parse_discount(discount_str: Any) -> Optional[Decimal]:
    if discount_str is None:
        return None
    text = str(discount_str).strip()
    if not text:
        return None
    m = re.search(r"(\d+(?:\.\d+)?)", text)
    if not m:
        return None
    value = float(m.group(1))
    result = int(value) if float(value).is_integer() else value
    return Decimal(str(result))


def _extract_product_id(url: str) -> Optional[str]:
    m = re.search(r"-i(\d+)\.html", url or "")
    return m.group(1) if m else None


# ── Daraz ────────────────────────────────────────────────────────────────────────

def normalize_products_json_item(item: dict) -> Optional["ScrapedProduct"]:
    """Convert a pre-normalized products_data.json item to ScrapedProduct.

    Returns None for items missing a URL or price (unpersistable).
    """
    url = item.get("product_url", "")
    if not url:
        return None
    price = _parse_float(item.get("current_price") or item.get("price"))
    if price is None:
        return None

    scraped_at_str = item.get("scraped_at")
    try:
        scraped_at = (
            datetime.fromisoformat(scraped_at_str.replace("Z", "+00:00"))
            if scraped_at_str
            else datetime.now(timezone.utc)
        )
    except Exception:
        scraped_at = datetime.now(timezone.utc)

    return ScrapedProduct(
        platform=item.get("platform", "daraz"),
        title=item.get("title") or item.get("name") or item.get("product_name") or "",
        product_url=url,
        price=price,
        original_price=_parse_float(item.get("original_price")),
        discount_percentage=_parse_float(
            item.get("discount_percentage") or item.get("discount_pct")
        ),
        stock_status=item.get("stock_status") or ("in_stock" if item.get("in_stock") else "unknown"),
        brand=item.get("brand") or None,
        seller=item.get("seller") or None,
        category=item.get("category") or None,
        rating=_parse_float(item.get("rating")),
        review_count=_parse_number(item.get("review_count")),
        sold_count=_parse_number(item.get("sold_count") or item.get("recent_sales_30d")),
        image_url=item.get("image_url") or None,
        scraped_at=scraped_at,
        raw_payload=item.get("raw_payload") or {},
    )


def normalize_daraz_item(item: dict, category: str) -> ScrapedProduct:
    """Convert a raw Daraz JSON listing item to ScrapedProduct."""
    url = item.get("itemUrl", "")
    if url.startswith("//"):
        url = "https:" + url

    current_price = _parse_float(item.get("price"))
    original_price = _parse_float(item.get("originalPrice"))

    discount_pct = _parse_discount(item.get("discount", ""))
    if discount_pct is None and original_price and current_price and original_price > 0:
        discount_pct = Decimal(str(round((float(original_price) - float(current_price)) / float(original_price) * 100, 1)))

    in_stock = item.get("inStock", True)
    stock_status = "in_stock" if in_stock else "out_of_stock"

    sold_count = _parse_number(
        item.get("itemSoldCntShow")
        or item.get("soldCount")
        or item.get("tradeCount")
        or item.get("orders")
    )

    title = item.get("name") or ""

    return ScrapedProduct(
        platform="daraz",
        title=title,
        product_url=url or "",
        price=current_price,
        original_price=original_price,
        discount_percentage=discount_pct,
        stock_status=stock_status,
        brand=item.get("brandName") or None,
        seller=item.get("sellerName") or None,
        category=category or None,
        rating=_parse_float(item.get("ratingScore")),
        review_count=_parse_number(item.get("review")),
        sold_count=sold_count,
        image_url=item.get("image") or None,
        scraped_at=datetime.now(timezone.utc),
        raw_payload=item,
    )
