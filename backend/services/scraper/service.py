"""Database operations for scraper jobs and competitor products."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import select, update, func
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.competitor import CompetitorProduct, Platform, PriceSnapshot, ScrapeJob
from backend.services.scraper.normalizer import ScrapedProduct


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
    triggered_by: uuid.UUID,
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
