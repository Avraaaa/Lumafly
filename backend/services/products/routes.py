from uuid import UUID

from fastapi import APIRouter

router = APIRouter(prefix="/products", tags=["products"])


@router.get("/")
async def list_products():
    """List products with pagination."""
    return {"message": "Not implemented"}


@router.post("/")
async def create_product():
    """Create a new product."""
    return {"message": "Not implemented"}


@router.get("/{product_id}")
async def get_product(product_id: UUID):
    """Get detailed information for a single product."""
    return {"message": "Not implemented"}


@router.put("/{product_id}")
async def update_product(product_id: UUID):
    """Update an existing product."""
    return {"message": "Not implemented"}


@router.delete("/{product_id}")
async def archive_product(product_id: UUID):
    """Soft-delete / archive a product."""
    return {"message": "Not implemented"}


@router.post("/import")
async def import_products():
    """Bulk import products from CSV or Excel file."""
    return {"message": "Not implemented"}


@router.post("/{product_id}/images")
async def upload_product_image(product_id: UUID):
    """Upload an image for a product."""
    return {"message": "Not implemented"}


@router.delete("/{product_id}/images/{image_id}")
async def delete_product_image(product_id: UUID, image_id: UUID):
    """Delete a product image."""
    return {"message": "Not implemented"}
