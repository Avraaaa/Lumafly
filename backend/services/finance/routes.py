from fastapi import APIRouter

router = APIRouter(prefix="/finance", tags=["finance"])


@router.get("/summary")
async def get_financial_summary():
    """Revenue, cost, and profit summary for the shop."""
    return {"message": "Not implemented"}


@router.get("/products")
async def get_product_profitability():
    """Per-product profitability breakdown."""
    return {"message": "Not implemented"}


@router.get("/monthly")
async def get_monthly_report():
    """Monthly income and expense report."""
    return {"message": "Not implemented"}


@router.post("/record")
async def record_expense():
    """Record a manual expense or cost entry."""
    return {"message": "Not implemented"}


@router.get("/tax-estimate")
async def get_tax_estimate():
    """Estimated tax liability under Bangladesh tax rules."""
    return {"message": "Not implemented"}
