"""
Daraz.com.bd async scraper adapter.

Hits Daraz listing JSON endpoints directly (no browser needed).
Ported from scraper demo/scraperactual/scraper.py — uses httpx instead of requests.

COMPLIANCE NOTE:
  This adapter accesses publicly accessible product listing data via the same
  JSON API that Daraz's own frontend calls (ajax=true parameter). No authentication
  bypass or personal data extraction is performed. Rate is throttled to 5 requests
  per minute. Users must comply with Daraz Terms of Service. robots.txt for
  daraz.com.bd does not disallow /catalog/ or category paths as of last check —
  verify before heavy use.
"""

from __future__ import annotations

import asyncio
import logging
import re
from collections import deque
from pathlib import Path
from typing import Any, Optional
from urllib.parse import parse_qsl, urlencode, urlunsplit, urlsplit

import httpx

from backend.services.scraper.normalizer import ScrapedProduct, normalize_daraz_item
from backend.services.scraper.platforms.base import BaseScraper

logger = logging.getLogger(__name__)

_NON_JSON = object()

_BOT_KEYWORDS = frozenset([
    "captcha", "robot", "access denied", "verify", "unusual traffic",
    "security check", "login", "are you a human", "blocked",
])

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
    "Referer": "https://www.daraz.com.bd/",
    "Origin": "https://www.daraz.com.bd",
    "X-Requested-With": "XMLHttpRequest",
}

HTML_HEADERS = {
    **HEADERS,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
}


class ScrapeBlockedError(Exception):
    """Raised when Daraz returns a 403, bot-check page, or repeated 502/503."""
    def __init__(self, reason: str, status_code: Optional[int] = None, url: str = ""):
        super().__init__(reason)
        self.reason = reason
        self.status_code = status_code
        self.url = url


class ScraperRateLimitedError(Exception):
    """Raised on HTTP 429. Caller should back off before retrying."""
    def __init__(self, retry_after: Optional[float] = None, url: str = ""):
        super().__init__("Rate limited")
        self.retry_after = retry_after
        self.url = url


class AsyncRateLimiter:
    """Rolling-window rate limiter safe for async use."""

    def __init__(self, max_requests: int = 5, period_seconds: float = 60.0):
        self._max = max_requests
        self._period = period_seconds
        self._times: deque[float] = deque()
        self._lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self._lock:
            while True:
                now = asyncio.get_event_loop().time()
                while self._times and now - self._times[0] >= self._period:
                    self._times.popleft()
                if len(self._times) < self._max:
                    self._times.append(now)
                    return
                sleep_for = self._period - (now - self._times[0]) + 0.05
            await asyncio.sleep(sleep_for)


def _build_api_url(base_url: str, page: int) -> str:
    parts = urlsplit(base_url)
    existing = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
                if k not in {"ajax", "isFirstRequest", "page"}]
    ordered = [("ajax", "true"), ("isFirstRequest", "true"), ("page", str(page))] + existing
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(ordered), parts.fragment))


def _extract_category_name(url: str) -> str:
    path = urlsplit(url).path.strip("/")
    return path.split("/")[-1] if path else "unknown"


def _is_bot_check_html(text: str) -> bool:
    lower = text.lower()
    return any(kw in lower for kw in _BOT_KEYWORDS)


def _save_debug_html(url: str, content: str, page: int) -> None:
    try:
        debug_dir = Path("debug_responses")
        debug_dir.mkdir(exist_ok=True)
        slug = re.sub(r"[^a-zA-Z0-9_-]", "_", urlsplit(url).path.strip("/"))[:60] or "daraz"
        path = debug_dir / f"daraz_{slug}_page{page}.html"
        path.write_text(content[:100_000], encoding="utf-8", errors="ignore")
        logger.debug("Saved non-JSON response to %s", path)
    except Exception:
        pass


class DarazScraper(BaseScraper):
    platform = "daraz"
    BASE = "https://www.daraz.com.bd"

    def __init__(self, rate_limit: int = 5, period: float = 60.0):
        self._limiter = AsyncRateLimiter(rate_limit, period)

    # ── Public interface ──────────────────────────────────────────────────────

    async def search_products(
        self,
        query: str,
        *,
        category: Optional[str] = None,
        max_pages: int = 1,
    ) -> list[ScrapedProduct]:
        """Search Daraz catalog for products matching query."""
        encoded = query.replace(" ", "+")
        base_url = f"{self.BASE}/catalog/?q={encoded}"
        return await self._scrape_listing(base_url, category or query, max_pages)

    async def scrape_category(
        self,
        category_url: str,
        *,
        max_pages: int = 1,
    ) -> list[ScrapedProduct]:
        """Scrape products from a Daraz category URL."""
        cat_name = _extract_category_name(category_url)
        return await self._scrape_listing(category_url, cat_name, max_pages)

    async def scrape_product(self, url: str) -> ScrapedProduct:
        """Single-product scrape is not supported via the listing JSON API."""
        raise NotImplementedError(
            "Daraz single-product detail scrape is not available via the listing API. "
            "Use search_products() or scrape_category() instead."
        )

    # ── Internal ──────────────────────────────────────────────────────────────

    async def _scrape_listing(
        self,
        base_url: str,
        category: str,
        max_pages: int,
    ) -> list[ScrapedProduct]:
        products: list[ScrapedProduct] = []
        async with httpx.AsyncClient(
            timeout=45,
            follow_redirects=True,
            headers=HEADERS,
        ) as client:
            if "/catalog/" in base_url:
                await self._warm_up(client, base_url)

            for page in range(1, max_pages + 1):
                await self._limiter.wait()
                data = await self._fetch_page(client, base_url, page)
                if data is None:
                    logger.warning("Daraz page %d returned no data, stopping", page)
                    break
                items = data.get("mods", {}).get("listItems", [])
                new_items = [
                    normalize_daraz_item(item, category)
                    for item in items
                    if not item.get("tItemType") or item.get("tItemType") == "nt_product"
                ]
                if not new_items:
                    logger.debug("Daraz page %d: 0 products, stopping pagination", page)
                    break
                products.extend(new_items)
                logger.info("Daraz page %d: %d products", page, len(new_items))

        return products

    async def _warm_up(self, client: httpx.AsyncClient, base_url: str) -> None:
        """Visit catalog HTML page first to get cookies (required for some catalog searches)."""
        try:
            await self._limiter.wait()
            await client.get(base_url, headers={**HTML_HEADERS, "Referer": self.BASE + "/"}, timeout=45)
        except Exception:
            pass

    async def _fetch_page(
        self,
        client: httpx.AsyncClient,
        base_url: str,
        page: int,
    ) -> Optional[dict[str, Any]]:
        """Fetch one page with retry/backoff. Raises ScrapeBlockedError on unrecoverable block."""
        api_url = _build_api_url(base_url, page)
        consecutive_server_errors = 0

        for attempt in range(3):
            try:
                resp = await client.get(
                    api_url,
                    headers={**HEADERS, "Referer": base_url},
                    timeout=45,
                )
            except httpx.TimeoutException:
                logger.warning("Daraz timeout on %s", api_url)
                if attempt < 2:
                    await asyncio.sleep(15 * (attempt + 1))
                    continue
                return None
            except httpx.RequestError as exc:
                logger.warning("Daraz request error: %s", exc)
                if attempt < 2:
                    await asyncio.sleep(15 * (attempt + 1))
                    continue
                return None

            if resp.status_code == 429:
                retry_after = _parse_retry_after(resp.headers.get("Retry-After"))
                raise ScraperRateLimitedError(retry_after=retry_after, url=api_url)

            if resp.status_code == 403:
                raise ScrapeBlockedError("HTTP 403 Forbidden", status_code=403, url=api_url)

            if resp.status_code in (502, 503):
                consecutive_server_errors += 1
                if consecutive_server_errors >= 3:
                    raise ScrapeBlockedError(
                        f"HTTP {resp.status_code} repeated server error",
                        status_code=resp.status_code,
                        url=api_url,
                    )
                await asyncio.sleep(20 * attempt + 15)
                continue

            if resp.status_code >= 400:
                logger.warning("Daraz HTTP %d on %s", resp.status_code, api_url)
                return None

            # Check content type
            content_type = resp.headers.get("content-type", "").lower()
            try:
                return resp.json()
            except Exception:
                pass

            # Non-JSON response — check if it's a bot block
            text = resp.text
            _save_debug_html(base_url, text, page)
            if _is_bot_check_html(text):
                raise ScrapeBlockedError(
                    "Bot check or CAPTCHA page detected",
                    status_code=resp.status_code,
                    url=api_url,
                )
            logger.warning("Daraz non-JSON response (content-type: %s) on %s", content_type, api_url)
            return None

        return None


def _parse_retry_after(header: Optional[str]) -> Optional[float]:
    if header is None:
        return None
    try:
        return float(header)
    except (ValueError, TypeError):
        return None
