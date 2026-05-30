from fastapi import APIRouter, HTTPException, status

router = APIRouter(tags=["inventory"])


@router.get("/status")
async def get_stock_status():
    """Overview of current stock levels across all products."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/low-stock")
async def get_low_stock_alerts():
    """Products below their reorder threshold."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/expiring")
async def get_expiring_products():
    """Products approaching their expiry date."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/suggestions")
async def get_reorder_suggestions():
    """AI-generated reorder suggestions based on sales velocity."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.post("/adjust")
async def adjust_stock():
    """Manual stock adjustment with reason tracking."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")
