from uuid import UUID

from fastapi import APIRouter

router = APIRouter(prefix="/catalog", tags=["catalog"])


@router.get("/products")
async def list_public_products():
    """Public product listing with filtering and pagination."""
    return {"message": "Not implemented"}


@router.get("/products/{product_id}")
async def get_public_product(product_id: UUID):
    """Public product detail page data."""
    return {"message": "Not implemented"}


@router.get("/search")
async def search_products():
    """Full-text / vector search across the product catalog."""
    return {"message": "Not implemented"}


@router.get("/categories")
async def get_category_tree():
    """Return the hierarchical category tree."""
    return {"message": "Not implemented"}


@router.post("/compare")
async def compare_products():
    """Compare multiple products side-by-side."""
    return {"message": "Not implemented"}
