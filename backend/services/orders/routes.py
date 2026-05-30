from uuid import UUID

from fastapi import APIRouter, HTTPException, status

router = APIRouter(tags=["orders"])


@router.get("/")
async def list_orders():
    """List orders with pagination and status filtering."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.post("/")
async def create_order():
    """Create a new order."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/{order_id}")
async def get_order(order_id: UUID):
    """Get full order details including line items."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.put("/{order_id}/status")
async def update_order_status(order_id: UUID):
    """Update order fulfillment status."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")
