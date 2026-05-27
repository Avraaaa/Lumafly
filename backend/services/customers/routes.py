from uuid import UUID

from fastapi import APIRouter, HTTPException, status

router = APIRouter(tags=["customers"])


@router.get("/")
async def list_customers():
    """List customers with pagination and filtering."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/{customer_id}")
async def get_customer(customer_id: UUID):
    """Get a single customer's profile and summary stats."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/segments")
async def get_customer_segments():
    """Return computed customer segments."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/{customer_id}/orders")
async def get_customer_orders(customer_id: UUID):
    """Order history for a specific customer."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")
