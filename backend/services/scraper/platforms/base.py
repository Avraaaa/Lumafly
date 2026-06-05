"""Abstract base class for all platform scraper adapters."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Optional

from backend.services.scraper.normalizer import ScrapedProduct


class BaseScraper(ABC):
    platform: str

    @abstractmethod
    async def search_products(
        self,
        query: str,
        *,
        category: Optional[str] = None,
        max_pages: int = 1,
    ) -> list[ScrapedProduct]:
        """Search for products matching a query string."""

    @abstractmethod
    async def scrape_category(
        self,
        category_url: str,
        *,
        max_pages: int = 1,
    ) -> list[ScrapedProduct]:
        """Scrape all products from a category listing URL."""

    @abstractmethod
    async def scrape_product(self, url: str) -> ScrapedProduct:
        """Scrape full details for a single product page."""
