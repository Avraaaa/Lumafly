from uuid import UUID

from fastapi import APIRouter

router = APIRouter(prefix="/scraper", tags=["scraper"])


@router.post("/jobs")
async def trigger_scrape_job():
    """Trigger a new scrape job for a platform and category."""
    return {"message": "Not implemented"}


@router.get("/jobs")
async def list_scrape_jobs():
    """List all scrape jobs with status and progress."""
    return {"message": "Not implemented"}


@router.get("/jobs/{job_id}")
async def get_scrape_job_status(job_id: UUID):
    """Get the current status and results of a scrape job."""
    return {"message": "Not implemented"}
