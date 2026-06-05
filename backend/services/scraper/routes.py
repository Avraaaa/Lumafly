import asyncio
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, require_role
from backend.models.product import Product
from backend.models.shop import User
from backend.services.scraper.runner import (
    block_platform,
    get_all_cooldowns,
    is_platform_blocked,
    platform_base_url,
    run_scrape_job,
)
from backend.services.scraper.schemas import (
    CompetitorProductResponse,
    PlatformStatusResponse,
    ScrapeJobListResponse,
    ScrapeJobResponse,
    TriggerProductScrapeRequest,
    TriggerScrapeRequest,
)
from backend.services.scraper.service import (
    count_jobs,
    create_scrape_job,
    get_active_job_for_platform,
    get_job,
    get_or_create_platform,
    list_competitor_products,
    list_jobs,
)

router = APIRouter(tags=["scraper"])


def _require_shop(user: User) -> uuid.UUID:
    if user.shop_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    return user.shop_id


@router.post("/jobs", response_model=ScrapeJobResponse, status_code=status.HTTP_202_ACCEPTED)
async def trigger_scrape_job(
    body: TriggerScrapeRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """
    Trigger a new search/category scrape job.
    Returns immediately with job id — scraping runs in the background.
    """
    shop_id = _require_shop(user)

    if is_platform_blocked(body.platform):
        cooldowns = get_all_cooldowns()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "message": f"{body.platform.capitalize()} scraping is temporarily paused (rate-limited). Try again later.",
                "cooldown_until": cooldowns.get(body.platform),
            },
        )

    platform = await get_or_create_platform(db, body.platform, platform_base_url(body.platform))

    existing = await get_active_job_for_platform(db, shop_id, platform.id)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A {body.platform} scrape is already running. Wait for it to complete.",
        )

    job = await create_scrape_job(
        db,
        platform.id,
        shop_id,
        user.id,
        query=body.query,
        category=body.category,
    )
    await db.commit()

    asyncio.create_task(
        run_scrape_job(job.id, body.platform, body.query, body.category, body.max_pages)
    )

    return job


@router.post(
    "/jobs/product/{product_id}",
    response_model=ScrapeJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def trigger_product_scrape(
    product_id: uuid.UUID,
    body: TriggerProductScrapeRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """
    Trigger competitor scraping for a specific product using its name as the search query.
    """
    shop_id = _require_shop(user)

    product = await db.get(Product, product_id)
    if product is None or product.shop_id != shop_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    if is_platform_blocked(body.platform):
        cooldowns = get_all_cooldowns()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "message": f"{body.platform.capitalize()} scraping is temporarily paused.",
                "cooldown_until": cooldowns.get(body.platform),
            },
        )

    platform = await get_or_create_platform(db, body.platform, platform_base_url(body.platform))

    existing = await get_active_job_for_platform(db, shop_id, platform.id)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A {body.platform} scrape is already running.",
        )

    job = await create_scrape_job(
        db,
        platform.id,
        shop_id,
        user.id,
        query=product.name,
        category=None,
    )
    await db.commit()

    asyncio.create_task(
        run_scrape_job(job.id, body.platform, product.name, None, max_pages=2)
    )

    return job


@router.get("/jobs", response_model=ScrapeJobListResponse)
async def list_scrape_jobs(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List scrape jobs for the current shop, most recent first."""
    shop_id = _require_shop(user)
    items = await list_jobs(db, shop_id, limit, offset)
    total = await count_jobs(db, shop_id)
    return {"items": items, "total": total}


@router.get("/jobs/{job_id}", response_model=ScrapeJobResponse)
async def get_scrape_job_status(
    job_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Get current status and details of a scrape job."""
    shop_id = _require_shop(user)
    job = await get_job(db, job_id)
    if job is None or job.shop_id != shop_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    return job


@router.get("/competitors", response_model=list[CompetitorProductResponse])
async def list_scraped_competitors(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    platform: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """
    List scraped competitor products (all unmatched to own products until Week 18).
    """
    _require_shop(user)

    platform_id: Optional[int] = None
    if platform:
        from backend.models.competitor import Platform as PlatformModel
        from sqlalchemy import select
        result = await db.execute(
            select(PlatformModel).where(PlatformModel.name == platform)
        )
        p = result.scalar_one_or_none()
        if p:
            platform_id = p.id

    items = await list_competitor_products(db, limit=limit, offset=offset, platform_id=platform_id)
    return items


@router.get("/status", response_model=list[PlatformStatusResponse])
async def get_scraper_status(
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Circuit breaker state for all platforms. Shows cooldown_until when a platform is blocked."""
    cooldowns = get_all_cooldowns()
    return [
        PlatformStatusResponse(
            platform=platform,
            cooldown_until=cooldowns.get(platform),
            is_blocked=is_platform_blocked(platform),
        )
        for platform in ("daraz", "pickaboo", "chaldal")
    ]
