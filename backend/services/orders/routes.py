from uuid import UUID

from fastapi import APIRouter

router = APIRouter(prefix="/orders", tags=["orders"])


@router.get("/")
async def list_orders():
    """List orders with pagination and status filtering."""
    return {"message": "Not implemented"}


@router.post("/")
async def create_order():
    """Create a new order."""
    return {"message": "Not implemented"}


@router.get("/{order_id}")
async def get_order(order_id: UUID):
    """Get full order details including line items."""
    return {"message": "Not implemented"}


@router.put("/{order_id}/status")
async def update_order_status(order_id: UUID):
    """Update order fulfillment status."""
    return {"message": "Not implemented"}
