"""Database operations for scraper jobs and competitor products."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Optional

from sqlalchemy import select, update, func
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.competitor import CompetitorProduct, Platform, PriceSnapshot, ScrapeJob
from backend.services.scraper.normalizer import ScrapedProduct, normalize_products_json_item

_PLATFORM_BASE_URLS = {
    "daraz": "https://www.daraz.com.bd",
    "pickaboo": "https://www.pickaboo.com",
    "chaldal": "https://chaldal.com",
}


async def get_or_create_platform(
    db: AsyncSession,
    name: str,
    base_url: str,
) -> Platform:
    result = await db.execute(select(Platform).where(Platform.name == name))
    platform = result.scalar_one_or_none()
    if platform is None:
        platform = Platform(name=name, base_url=base_url, is_active=True)
        db.add(platform)
        await db.flush()
    return platform


async def get_active_job_for_platform(
    db: AsyncSession,
    shop_id: uuid.UUID,
    platform_id: int,
) -> Optional[ScrapeJob]:
    """Return a pending/running job for this shop+platform, or None."""
    result = await db.execute(
        select(ScrapeJob).where(
            ScrapeJob.shop_id == shop_id,
            ScrapeJob.platform_id == platform_id,
            ScrapeJob.status.in_(["pending", "running"]),
        ).limit(1)
    )
    return result.scalar_one_or_none()


async def create_scrape_job(
    db: AsyncSession,
    platform_id: int,
    shop_id: uuid.UUID,
    triggered_by: Optional[uuid.UUID],
    query: Optional[str],
    category: Optional[str],
) -> ScrapeJob:
    job = ScrapeJob(
        platform_id=platform_id,
        shop_id=shop_id,
        triggered_by=triggered_by,
        query=query,
        category=category,
        status="pending",
    )
    db.add(job)
    await db.flush()
    return job


async def mark_job_running(db: AsyncSession, job_id: uuid.UUID) -> None:
    await db.execute(
        update(ScrapeJob)
        .where(ScrapeJob.id == job_id)
        .values(status="running", started_at=datetime.now(timezone.utc))
    )
    await db.commit()


async def mark_job_completed(
    db: AsyncSession,
    job_id: uuid.UUID,
    products_scraped: int,
) -> None:
    await db.execute(
        update(ScrapeJob)
        .where(ScrapeJob.id == job_id)
        .values(
            status="completed",
            products_scraped=products_scraped,
            completed_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()


async def mark_job_failed(
    db: AsyncSession,
    job_id: uuid.UUID,
    errors: dict,
    products_scraped: int = 0,
) -> None:
    await db.execute(
        update(ScrapeJob)
        .where(ScrapeJob.id == job_id)
        .values(
            status="failed",
            products_scraped=products_scraped,
            errors=errors,
            completed_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()


async def mark_job_blocked(
    db: AsyncSession,
    job_id: uuid.UUID,
    errors: dict,
    products_scraped: int = 0,
) -> None:
    await db.execute(
        update(ScrapeJob)
        .where(ScrapeJob.id == job_id)
        .values(
            status="blocked",
            products_scraped=products_scraped,
            errors=errors,
            completed_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()


async def upsert_competitor_product(
    db: AsyncSession,
    platform_id: int,
    product: ScrapedProduct,
) -> CompetitorProduct:
    """Upsert by (platform_id, external_url). product_id stays NULL until Week 18 matching."""
    result = await db.execute(
        select(CompetitorProduct).where(
            CompetitorProduct.platform_id == platform_id,
            CompetitorProduct.external_url == product.product_url,
        )
    )
    cp = result.scalar_one_or_none()
    if cp is None:
        cp = CompetitorProduct(
            platform_id=platform_id,
            external_url=product.product_url,
        )
        db.add(cp)

    cp.external_name = product.title or cp.external_name
    cp.external_seller = product.seller
    cp.brand = product.brand
    cp.category = product.category
    cp.price = product.price
    cp.original_price = product.original_price
    cp.discount_percentage = product.discount_percentage
    cp.stock_status = product.stock_status
    cp.rating = product.rating
    cp.review_count = product.review_count or 0
    cp.sold_count = product.sold_count
    cp.image_url = product.image_url
    cp.scraped_at = product.scraped_at
    cp.raw_payload = product.raw_payload

    await db.flush()
    return cp


async def create_price_snapshot(
    db: AsyncSession,
    competitor_product_id: uuid.UUID,
    price: Decimal,
    original_price: Optional[Decimal],
    in_stock: bool,
) -> PriceSnapshot:
    snapshot = PriceSnapshot(
        competitor_product_id=competitor_product_id,
        price=price,
        original_price=original_price,
        in_stock=in_stock,
    )
    db.add(snapshot)
    await db.flush()
    return snapshot


async def list_jobs(
    db: AsyncSession,
    shop_id: uuid.UUID,
    limit: int = 20,
    offset: int = 0,
) -> list[ScrapeJob]:
    result = await db.execute(
        select(ScrapeJob)
        .where(ScrapeJob.shop_id == shop_id)
        .order_by(ScrapeJob.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(result.scalars().all())


async def count_jobs(db: AsyncSession, shop_id: uuid.UUID) -> int:
    result = await db.execute(
        select(func.count()).select_from(ScrapeJob).where(ScrapeJob.shop_id == shop_id)
    )
    return result.scalar_one()


async def count_competitor_products(
    db: AsyncSession,
    platform_id: Optional[int] = None,
) -> int:
    q = select(func.count()).select_from(CompetitorProduct)
    if platform_id is not None:
        q = q.where(CompetitorProduct.platform_id == platform_id)
    result = await db.execute(q)
    return result.scalar_one()


async def get_job(
    db: AsyncSession,
    job_id: uuid.UUID,
) -> Optional[ScrapeJob]:
    return await db.get(ScrapeJob, job_id)


async def list_competitor_products(
    db: AsyncSession,
    limit: int = 50,
    offset: int = 0,
    platform_id: Optional[int] = None,
) -> list[CompetitorProduct]:
    q = select(CompetitorProduct).order_by(CompetitorProduct.scraped_at.desc().nullslast())
    if platform_id is not None:
        q = q.where(CompetitorProduct.platform_id == platform_id)
    result = await db.execute(q.limit(limit).offset(offset))
    return list(result.scalars().all())


_IMPORT_BATCH = 200  # rows per INSERT — keeps statements small enough for PgBouncer


async def import_competitor_json_file(db: AsyncSession, json_path: Path) -> dict[str, Any]:
    """Bulk-import products_data.json into competitor_products + price_snapshots.

    Batches every INSERT into _IMPORT_BATCH rows to keep SQL statements small
    enough for Supabase's PgBouncer. Upserts by external_url — safe to re-run.
    """
    with json_path.open("r", encoding="utf-8") as f:
        items: list[dict] = json.load(f)

    # ── 1. Normalize upfront (pure Python) ──────────────────────────────────
    products_by_url: dict[str, ScrapedProduct] = {}
    platform_names: set[str] = set()
    skipped = 0
    for item in items:
        p = normalize_products_json_item(item)
        if p is None:
            skipped += 1
            continue
        products_by_url[p.product_url] = p
        platform_names.add(p.platform)

    if not products_by_url:
        return {"imported": 0, "new": 0, "updated": 0, "skipped": skipped, "snapshots": 0}

    # ── 2. Get/create platforms in this session (same as regular scraper) ────
    platform_by_name: dict[str, Platform] = {}
    for name in platform_names:
        platform_by_name[name] = await get_or_create_platform(
            db, name, _PLATFORM_BASE_URLS.get(name, f"https://{name}.com")
        )

    # ── 3. One bulk SELECT for all existing URLs ─────────────────────────────
    all_urls = list(products_by_url.keys())
    existing_result = await db.execute(
        select(CompetitorProduct).where(CompetitorProduct.external_url.in_(all_urls))
    )
    existing_by_url: dict[str, CompetitorProduct] = {
        cp.external_url: cp for cp in existing_result.scalars().all()
    }

    # ── 4. Split new vs existing; update existing fields in Python ───────────
    new_cps: list[CompetitorProduct] = []
    updated = 0
    for url, p in products_by_url.items():
        platform = platform_by_name[p.platform]
        if url in existing_by_url:
            cp = existing_by_url[url]
            cp.external_name = p.title or cp.external_name
            cp.external_seller = p.seller
            cp.brand = p.brand
            cp.category = p.category
            cp.price = p.price
            cp.original_price = p.original_price
            cp.discount_percentage = p.discount_percentage
            cp.stock_status = p.stock_status
            cp.rating = p.rating
            cp.review_count = p.review_count or 0
            cp.sold_count = p.sold_count
            cp.image_url = p.image_url
            cp.scraped_at = p.scraped_at
            cp.raw_payload = p.raw_payload
            updated += 1
        else:
            cp = CompetitorProduct(
                platform_id=platform.id,
                external_url=url,
                external_name=p.title,
                external_seller=p.seller,
                brand=p.brand,
                category=p.category,
                price=p.price,
                original_price=p.original_price,
                discount_percentage=p.discount_percentage,
                stock_status=p.stock_status,
                rating=p.rating,
                review_count=p.review_count or 0,
                sold_count=p.sold_count,
                image_url=p.image_url,
                scraped_at=p.scraped_at,
                raw_payload=p.raw_payload,
            )
            existing_by_url[url] = cp
            new_cps.append(cp)

    # ── 5. Batch-INSERT new CPs (assigns UUIDs after each flush) ─────────────
    for i in range(0, len(new_cps), _IMPORT_BATCH):
        db.add_all(new_cps[i : i + _IMPORT_BATCH])
        await db.flush()

    # Flush any dirty updates to existing CPs (no-op if already flushed above)
    await db.flush()

    # ── 6. Batch-INSERT price snapshots ──────────────────────────────────────
    snapshots: list[PriceSnapshot] = []
    for url, p in products_by_url.items():
        if p.price is None:
            continue
        cp = existing_by_url[url]
        snapshots.append(
            PriceSnapshot(
                competitor_product_id=cp.id,
                price=p.price,
                original_price=p.original_price,
                in_stock=p.stock_status != "out_of_stock",
                scraped_at=p.scraped_at,
            )
        )
    for i in range(0, len(snapshots), _IMPORT_BATCH):
        db.add_all(snapshots[i : i + _IMPORT_BATCH])
        await db.flush()

    return {
        "imported": len(new_cps) + updated,
        "new": len(new_cps),
        "updated": updated,
        "skipped": skipped,
        "snapshots": len(snapshots),
    }


async def run_import_json_job(json_path: Path) -> None:
    """Background coroutine — opens its own session. Mirrors run_scrape_job pattern."""
    import logging
    logger = logging.getLogger(__name__)
    from backend.deps import async_session
    async with async_session() as db:
        try:
            result = await import_competitor_json_file(db, json_path)
            await db.commit()
            logger.info("JSON import complete: %s", result)
        except Exception:
            logger.exception("JSON import failed")
