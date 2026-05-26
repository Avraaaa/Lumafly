from uuid import UUID

from fastapi import APIRouter

router = APIRouter(prefix="/customers", tags=["customers"])


@router.get("/")
async def list_customers():
    """List customers with pagination and filtering."""
    return {"message": "Not implemented"}


@router.get("/{customer_id}")
async def get_customer(customer_id: UUID):
    """Get a single customer's profile and summary stats."""
    return {"message": "Not implemented"}


@router.get("/segments")
async def get_customer_segments():
    """Return computed customer segments."""
    return {"message": "Not implemented"}


@router.get("/{customer_id}/orders")
async def get_customer_orders(customer_id: UUID):
    """Order history for a specific customer."""
    return {"message": "Not implemented"}
