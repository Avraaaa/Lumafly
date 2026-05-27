from fastapi import APIRouter, HTTPException, status

router = APIRouter(tags=["finance"])


@router.get("/summary")
async def get_financial_summary():
    """Revenue, cost, and profit summary for the shop."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/products")
async def get_product_profitability():
    """Per-product profitability breakdown."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/monthly")
async def get_monthly_report():
    """Monthly income and expense report."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.post("/record")
async def record_expense():
    """Record a manual expense or cost entry."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")


@router.get("/tax-estimate")
async def get_tax_estimate():
    """Estimated tax liability under Bangladesh tax rules."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")
