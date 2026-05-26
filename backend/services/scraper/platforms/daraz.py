"""Daraz.com.bd scraper for competitor product and price data."""

from __future__ import annotations

from typing import Any


class DarazScraper:
    """Scrape product listings and prices from Daraz Bangladesh."""

    platform: str = "daraz"

    async def search(self, query: str, *, max_pages: int = 1) -> list[dict[str, Any]]:
        """Search for products matching a query string."""
        raise NotImplementedError

    async def get_product(self, product_url: str) -> dict[str, Any]:
        """Scrape full details for a single product page."""
        raise NotImplementedError

    async def get_category(self, category_url: str, *, max_pages: int = 1) -> list[dict[str, Any]]:
        """Scrape all products in a category listing."""
        raise NotImplementedError
