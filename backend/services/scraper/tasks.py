"""Celery tasks for scraper automation."""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy import select

from backend.deps import async_session
from backend.models.competitor import Platform, ScrapeJob
from backend.services.scraper.runner import is_platform_blocked, platform_base_url, run_scrape_job
from backend.services.scraper.service import (
    create_scrape_job,
    get_active_job_for_platform,
    get_or_create_platform,
)
from backend.tasks.celery_app import celery_app

logger = logging.getLogger(__name__)


@celery_app.task(name="backend.services.scraper.tasks.run_scheduled_scrapes")
def run_scheduled_scrapes() -> dict[str, int]:
    """Replay recent successful scrape configurations every 72 hours."""
    return asyncio.run(_run_scheduled_scrapes())


async def _run_scheduled_scrapes() -> dict[str, int]:
    async with async_session() as db:
        result = await db.execute(
            select(ScrapeJob, Platform.name)
            .join(Platform, ScrapeJob.platform_id == Platform.id)
            .where(
                ScrapeJob.status == "completed",
                ScrapeJob.shop_id.is_not(None),
            )
            .order_by(ScrapeJob.completed_at.desc().nullslast(), ScrapeJob.created_at.desc())
            .limit(100)
        )
        recent_jobs = result.all()

    seen: set[tuple[str, str, str | None, str | None]] = set()
    scheduled = 0
    skipped = 0
    failed = 0

    for job, platform_name in recent_jobs:
        if job.shop_id is None or (not job.query and not job.category):
            skipped += 1
            continue
        key = (str(job.shop_id), platform_name, job.query, job.category)
        if key in seen:
            continue
        seen.add(key)

        if is_platform_blocked(platform_name):
            skipped += 1
            continue

        try:
            async with async_session() as db:
                platform = await get_or_create_platform(
                    db,
                    platform_name,
                    platform_base_url(platform_name),
                )
                existing = await get_active_job_for_platform(db, job.shop_id, platform.id)
                if existing:
                    skipped += 1
                    continue
                new_job = await create_scrape_job(
                    db,
                    platform.id,
                    job.shop_id,
                    None,
                    query=job.query,
                    category=job.category,
                )
                await db.commit()

            await run_scrape_job(new_job.id, platform_name, job.query, job.category, max_pages=1)
            scheduled += 1
        except Exception:
            failed += 1
            logger.exception("Scheduled scrape failed for platform=%s shop=%s", platform_name, job.shop_id)

    return {"scheduled": scheduled, "skipped": skipped, "failed": failed}
