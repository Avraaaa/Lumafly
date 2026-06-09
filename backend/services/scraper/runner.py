"""
Background scrape job runner.

run_scrape_job() is launched via asyncio.create_task() from route handlers.
It opens its own database sessions — never uses the request-scoped session.

Circuit breaker state is stored in-process (module-level dict).
Pickaboo jobs can still run during a Daraz cooldown and vice versa.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Optional

from backend.deps import async_session
from backend.services.scraper.normalizer import ScrapedProduct
from backend.services.scraper.platforms.base import BaseScraper
from backend.services.scraper.platforms.daraz import (
    DarazScraper,
    ScrapeBlockedError,
    ScraperRateLimitedError,
)
from backend.services.scraper.platforms.pickaboo import PickabooScraper
from backend.services.scraper.service import (
    create_price_snapshot,
    get_or_create_platform,
    mark_job_blocked,
    mark_job_completed,
    mark_job_failed,
    mark_job_running,
    upsert_competitor_product,
)

logger = logging.getLogger(__name__)

# ── Circuit breaker ───────────────────────────────────────────────────────────

COOLDOWN_SECONDS = 1800  # 30 minutes

_platform_blocked_until: dict[str, float] = {}


def is_platform_blocked(platform: str) -> bool:
    until = _platform_blocked_until.get(platform)
    return until is not None and time.monotonic() < until


def block_platform(platform: str) -> None:
    _platform_blocked_until[platform] = time.monotonic() + COOLDOWN_SECONDS
    logger.warning(
        "Platform '%s' circuit breaker tripped — blocked for %d minutes",
        platform,
        COOLDOWN_SECONDS // 60,
    )


def get_cooldown_until_utc(platform: str) -> Optional[datetime]:
    until = _platform_blocked_until.get(platform)
    if until is None or time.monotonic() >= until:
        return None
    remaining = until - time.monotonic()
    return datetime.fromtimestamp(time.time() + remaining, tz=timezone.utc)


def get_all_cooldowns() -> dict[str, Optional[str]]:
    result: dict[str, Optional[str]] = {}
    for platform in ("daraz", "pickaboo", "chaldal"):
        dt = get_cooldown_until_utc(platform)
        result[platform] = dt.isoformat() if dt else None
    return result


# ── Scraper factory ───────────────────────────────────────────────────────────

_PLATFORM_BASE_URLS = {
    "daraz": "https://www.daraz.com.bd",
    "pickaboo": "https://www.pickaboo.com",
    "chaldal": "https://chaldal.com",
}


def _get_scraper(platform: str) -> BaseScraper:
    if platform == "daraz":
        return DarazScraper()
    if platform == "pickaboo":
        return PickabooScraper()
    raise ValueError(f"Unsupported platform: {platform}")


def platform_base_url(platform: str) -> str:
    return _PLATFORM_BASE_URLS.get(platform, f"https://{platform}.com")


# ── 429 backoff ───────────────────────────────────────────────────────────────

_BACKOFF_DELAYS = [60, 120, 300]  # seconds


async def _run_with_rate_limit_retry(
    scraper: BaseScraper,
    query: Optional[str],
    category_url: Optional[str],
    max_pages: int,
) -> list[ScrapedProduct]:
    """Call scraper, handling 429 with exponential backoff. Raises ScrapeBlockedError after exhaustion."""
    last_error: Optional[ScraperRateLimitedError] = None

    for delay in [None] + _BACKOFF_DELAYS:
        if delay is not None:
            logger.info("Rate limited — backing off %ds before retry", delay)
            await asyncio.sleep(delay)
        try:
            if query:
                return await scraper.search_products(query, max_pages=max_pages)
            elif category_url:
                return await scraper.scrape_category(category_url, max_pages=max_pages)
            return []
        except ScraperRateLimitedError as exc:
            last_error = exc
            wait = exc.retry_after or delay or _BACKOFF_DELAYS[0]
            logger.warning("Rate limited (Retry-After=%s), waiting %ds", exc.retry_after, wait)
            await asyncio.sleep(min(wait, 300))
            continue

    raise ScrapeBlockedError(
        f"Rate limited after {len(_BACKOFF_DELAYS)} retries",
        status_code=429,
        url=last_error.url if last_error else "",
    )


# ── Post-scrape embedding trigger ─────────────────────────────────────────────

async def _trigger_competitor_matching(job_id: uuid.UUID) -> None:
    """Embed and match competitor products after a scrape job completes."""
    from backend.models.competitor import ScrapeJob
    from backend.rag.engine import RAGEngine
    from backend.services.ai.embedding_service import embed_new_competitors
    from backend.services.matching.service import run_batch_matching

    try:
        count = await embed_new_competitors()
        logger.info("Post-scrape embedding (job %s): embedded %d competitor products", job_id, count)
    except Exception as exc:
        logger.error("Post-scrape embedding (job %s) failed: %s", job_id, exc)
        return

    try:
        async with async_session() as db:
            job = await db.get(ScrapeJob, job_id)
            if job is None or job.shop_id is None:
                logger.info("Post-scrape matching skipped for job %s: no shop context", job_id)
                return
            summary = await run_batch_matching(db, RAGEngine(db), job.shop_id)
            logger.info("Post-scrape matching (job %s): %s", job_id, summary)
    except Exception as exc:
        logger.error("Post-scrape matching (job %s) failed: %s", job_id, exc)


# ── Main runner ───────────────────────────────────────────────────────────────

async def run_scrape_job(
    job_id: uuid.UUID,
    platform: str,
    query: Optional[str],
    category: Optional[str],
    max_pages: int,
) -> None:
    """
    Background coroutine. Opens its own DB sessions — never touches request-scoped session.
    Launched via asyncio.create_task().
    """
    logger.info("Starting scrape job %s (platform=%s, query=%s)", job_id, platform, query)

    async with async_session() as db:
        await mark_job_running(db, job_id)

    scraper = _get_scraper(platform)
    errors: list[dict] = []
    count = 0

    # Build category URL from category name if provided
    category_url: Optional[str] = None
    if category and not query:
        base = platform_base_url(platform)
        if platform == "daraz":
            category_url = f"{base}/{category}/"
        elif platform == "pickaboo":
            category_url = f"{base}/{category}"

    try:
        products = await _run_with_rate_limit_retry(scraper, query, category_url, max_pages)
    except ScrapeBlockedError as exc:
        block_platform(platform)
        async with async_session() as db:
            await mark_job_blocked(db, job_id, {
                "reason": "rate_blocked_or_bot_check",
                "platform": platform,
                "status_code": exc.status_code,
                "url": exc.url,
                "suggestion": "Retry later with fewer pages.",
            })
        logger.warning("Scrape job %s blocked: %s", job_id, exc)
        return
    except Exception as exc:
        async with async_session() as db:
            await mark_job_failed(db, job_id, {
                "reason": "unexpected_error",
                "error": str(exc),
                "type": type(exc).__name__,
            })
        logger.exception("Scrape job %s unexpected error", job_id)
        return

    # Persist scraped products
    async with async_session() as db:
        platform_record = await get_or_create_platform(
            db, platform, platform_base_url(platform)
        )

        for p in products:
            if not p.product_url:
                continue
            try:
                cp = await upsert_competitor_product(db, platform_record.id, p)
                if p.price is not None:
                    await create_price_snapshot(
                        db,
                        cp.id,
                        p.price,
                        p.original_price,
                        p.stock_status != "out_of_stock",
                    )
                count += 1
            except Exception as exc:
                errors.append({"url": p.product_url, "error": str(exc)})
                logger.warning("Failed to persist competitor product %s: %s", p.product_url, exc)

        await db.commit()

    async with async_session() as db:
        if errors and count == 0:
            await mark_job_failed(db, job_id, {"errors": errors}, products_scraped=0)
        elif errors:
            await mark_job_completed(db, job_id, count)
            # Update with partial error info — reuse completed status, store errors
            from sqlalchemy import update as sa_update
            from backend.models.competitor import ScrapeJob
            await db.execute(
                sa_update(ScrapeJob)
                .where(ScrapeJob.id == job_id)
                .values(errors={"partial_errors": errors, "count": len(errors)})
            )
            await db.commit()
        else:
            await mark_job_completed(db, job_id, count)

    logger.info("Scrape job %s done: %d products, %d errors", job_id, count, len(errors))

    if count > 0:
        asyncio.create_task(_trigger_competitor_matching(job_id))
