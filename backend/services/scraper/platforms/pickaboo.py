"""
Pickaboo.com async scraper adapter.

Pickaboo is a Bangladeshi electronics/tech e-commerce site. This adapter scrapes
HTML search results using BeautifulSoup since Pickaboo does not expose a public
JSON listing API like Daraz.

COMPLIANCE NOTE:
  This adapter accesses publicly accessible product search pages. No authentication
  bypass or personal data extraction is performed. Rate is throttled to 3 requests
  per minute. Users must comply with Pickaboo Terms of Service. Review robots.txt
  before heavy use.
"""

from __future__ import annotations

import asyncio
import logging
import re
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Optional
from urllib.parse import quote_plus, urlsplit

import httpx
from bs4 import BeautifulSoup

from backend.services.scraper.normalizer import ScrapedProduct
from backend.services.scraper.platforms.base import BaseScraper
from backend.services.scraper.platforms.daraz import (
    AsyncRateLimiter,
    ScrapeBlockedError,
    ScraperRateLimitedError,
    _BOT_KEYWORDS,
    _parse_retry_after,
)

logger = logging.getLogger(__name__)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
}

BASE = "https://www.pickaboo.com"

# Pickaboo product card selectors — ordered by specificity; first match wins
_CARD_SELECTORS = [
    "div.product-item",
    ".product-card",
    "li.item.product",
    "div[class*='product']",
]

_TITLE_SELECTORS = ["h3.product-name", ".product-name", "h3", ".product-title", "a[title]"]
_PRICE_SELECTORS = [".final-price", ".price", "span[class*='price']", ".product-price"]
_LINK_SELECTORS = ["a.product-item-link", "a[href*='/product']", "h3 a", "a"]
_IMAGE_SELECTORS = ["img.product-image-photo", "img[class*='product']", "img"]


def _save_debug_html(slug: str, content: str) -> None:
    try:
        debug_dir = Path("debug_responses")
        debug_dir.mkdir(exist_ok=True)
        path = debug_dir / f"pickaboo_{slug}.html"
        path.write_text(content[:100_000], encoding="utf-8", errors="ignore")
        logger.debug("Saved Pickaboo non-result page to %s", path)
    except Exception:
        pass


def _parse_price(text: str) -> Optional[Decimal]:
    if not text:
        return None
    cleaned = re.sub(r"[^\d.]", "", text.replace(",", ""))
    if not cleaned:
        return None
    try:
        return Decimal(cleaned)
    except Exception:
        return None


def _find_first(soup: BeautifulSoup, selectors: list[str]) -> Optional[str]:
    for sel in selectors:
        el = soup.select_one(sel)
        if el:
            return el.get_text(strip=True) or el.get("title") or el.get("alt") or ""
    return None


def _find_attr(soup: BeautifulSoup, selectors: list[str], attr: str) -> Optional[str]:
    for sel in selectors:
        el = soup.select_one(sel)
        if el and el.get(attr):
            return str(el[attr])
    return None


class PickabooScraper(BaseScraper):
    platform = "pickaboo"

    def __init__(self, rate_limit: int = 3, period: float = 60.0):
        self._limiter = AsyncRateLimiter(rate_limit, period)

    async def search_products(
        self,
        query: str,
        *,
        category: Optional[str] = None,
        max_pages: int = 1,
    ) -> list[ScrapedProduct]:
        """Search Pickaboo for products matching query."""
        products: list[ScrapedProduct] = []
        async with httpx.AsyncClient(timeout=30, follow_redirects=True, headers=HEADERS) as client:
            for page in range(1, max_pages + 1):
                await self._limiter.wait()
                url = f"{BASE}/search?q={quote_plus(query)}&p={page}"
                page_products = await self._fetch_search_page(client, url, category or query)
                if not page_products:
                    break
                products.extend(page_products)
                logger.info("Pickaboo search page %d: %d products", page, len(page_products))
        return products

    async def scrape_category(
        self,
        category_url: str,
        *,
        max_pages: int = 1,
    ) -> list[ScrapedProduct]:
        """Scrape products from a Pickaboo category URL."""
        cat_name = urlsplit(category_url).path.strip("/").split("/")[-1]
        products: list[ScrapedProduct] = []
        async with httpx.AsyncClient(timeout=30, follow_redirects=True, headers=HEADERS) as client:
            for page in range(1, max_pages + 1):
                await self._limiter.wait()
                sep = "&" if "?" in category_url else "?"
                url = f"{category_url}{sep}p={page}"
                page_products = await self._fetch_search_page(client, url, cat_name)
                if not page_products:
                    break
                products.extend(page_products)
        return products

    async def scrape_product(self, url: str) -> ScrapedProduct:
        raise NotImplementedError(
            "Pickaboo single-product detail scrape is not implemented. "
            "Use search_products() instead."
        )

    async def _fetch_search_page(
        self,
        client: httpx.AsyncClient,
        url: str,
        category: str,
    ) -> list[ScrapedProduct]:
        try:
            resp = await client.get(url, timeout=30)
        except httpx.TimeoutException:
            logger.warning("Pickaboo timeout on %s", url)
            return []
        except httpx.RequestError as exc:
            logger.warning("Pickaboo request error: %s", exc)
            return []

        if resp.status_code == 429:
            retry_after = _parse_retry_after(resp.headers.get("Retry-After"))
            raise ScraperRateLimitedError(retry_after=retry_after, url=url)
        if resp.status_code == 403:
            raise ScrapeBlockedError("HTTP 403 Forbidden", status_code=403, url=url)
        if resp.status_code != 200:
            logger.warning("Pickaboo HTTP %d on %s", resp.status_code, url)
            return []

        text = resp.text
        lower = text.lower()
        if any(kw in lower for kw in _BOT_KEYWORDS):
            slug = re.sub(r"[^a-z0-9]", "_", url)[-40:]
            _save_debug_html(slug, text)
            raise ScrapeBlockedError("Bot check detected on Pickaboo", status_code=resp.status_code, url=url)

        soup = BeautifulSoup(text, "html.parser")
        products = self._parse_cards(soup, category, url)

        if not products:
            slug = re.sub(r"[^a-z0-9]", "_", url)[-40:]
            _save_debug_html(slug, text)
            logger.debug("Pickaboo: no product cards found on %s — debug HTML saved", url)

        return products

    def _parse_cards(
        self,
        soup: BeautifulSoup,
        category: str,
        page_url: str,
    ) -> list[ScrapedProduct]:
        cards: list = []
        for sel in _CARD_SELECTORS:
            cards = soup.select(sel)
            if cards:
                break

        if not cards:
            return []

        products = []
        now = datetime.now(timezone.utc)

        for card in cards:
            title = _find_first(card, _TITLE_SELECTORS) or ""
            if not title:
                continue

            href = _find_attr(card, _LINK_SELECTORS, "href") or ""
            if href and not href.startswith("http"):
                href = BASE + href if href.startswith("/") else BASE + "/" + href

            price_text = _find_first(card, _PRICE_SELECTORS) or ""
            price = _parse_price(price_text)

            img = _find_attr(card, _IMAGE_SELECTORS, "src") or _find_attr(card, _IMAGE_SELECTORS, "data-src")

            products.append(ScrapedProduct(
                platform="pickaboo",
                title=title,
                product_url=href or page_url,
                price=price,
                original_price=None,
                discount_percentage=None,
                stock_status="unknown",
                brand=None,
                seller=None,
                category=category or None,
                rating=None,
                review_count=None,
                sold_count=None,
                image_url=img,
                scraped_at=now,
                raw_payload={"html_title": title, "href": href, "price_text": price_text},
            ))

        return products
