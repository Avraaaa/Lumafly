from uuid import UUID

from fastapi import APIRouter, HTTPException, status

router = APIRouter(tags=["scraper"])


@router.post("/jobs")
async def trigger_scrape_job():
    """Trigger a new scrape job for a platform and category."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/jobs")
async def list_scrape_jobs():
    """List all scrape jobs with status and progress."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/jobs/{job_id}")
async def get_scrape_job_status(job_id: UUID):
    """Get the current status and results of a scrape job."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")
