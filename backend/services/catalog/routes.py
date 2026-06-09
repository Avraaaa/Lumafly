from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.deps import get_db
from backend.models.product import Category, Product
from backend.models.shop import Shop

router = APIRouter(tags=["catalog"])


class PublicProductImage(BaseModel):
    id: UUID
    storage_path: str
    alt_text: str | None = None
    sort_order: int
    is_primary: bool


class PublicCategorySummary(BaseModel):
    id: UUID
    name: str
    name_bn: str | None = None
    slug: str
    parent_id: UUID | None = None
    active_product_count: int = 0


class PublicProductSummary(BaseModel):
    id: UUID
    category_id: UUID | None = None
    category_name: str | None = None
    category_name_bn: str | None = None
    category_slug: str | None = None
    category_parent_id: UUID | None = None
    name: str
    name_bn: str | None = None
    description: str | None = None
    description_bn: str | None = None
    brand: str | None = None
    color: str | None = None
    materials: str | None = None
    sku: str | None = None
    category: str | None = None
    price: float
    previous_price: float | None = None
    discount_percentage: float | None = None
    stock_qty: int
    sold_count: int
    review_count: int
    rating: float | None = None
    expiry_date: str | None = None
    unit: str | None = None
    tags: list[str] | None = None
    images: list[PublicProductImage] = []


class PublicProductListResponse(BaseModel):
    items: list[PublicProductSummary]
    total: int
    limit: int
    offset: int


class PublicCategoryListResponse(BaseModel):
    items: list[PublicCategorySummary]


async def resolve_public_shop_id(db: AsyncSession, shop_id: UUID | None) -> UUID:
    if shop_id is not None:
        exists = await db.scalar(select(Shop.id).where(Shop.id == shop_id))
        if exists is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shop not found",
            )
        return exists

    first_shop = await db.scalar(select(Shop.id).order_by(Shop.created_at.asc()).limit(1))
    if first_shop is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No public shop is available",
        )
    return first_shop


def order_images(product: Product) -> list:
    return sorted(
        product.images,
        key=lambda image: (not image.is_primary, image.sort_order, image.created_at),
    )


def public_image_payload(image) -> PublicProductImage:
    return PublicProductImage(
        id=image.id,
        storage_path=image.storage_path,
        alt_text=image.alt_text,
        sort_order=image.sort_order,
        is_primary=image.is_primary,
    )


def public_product_payload(product: Product) -> PublicProductSummary:
    category = product.category_rel
    return PublicProductSummary(
        id=product.id,
        category_id=product.category_id,
        category_name=category.name if category else product.category,
        category_name_bn=category.name_bn if category else None,
        category_slug=category.slug if category else None,
        category_parent_id=category.parent_id if category else None,
        name=product.name,
        name_bn=product.name_bn,
        description=product.description,
        description_bn=product.description_bn,
        brand=product.brand,
        color=product.color,
        materials=product.materials,
        sku=product.sku,
        category=product.category,
        price=float(product.price),
        previous_price=float(product.previous_price) if product.previous_price is not None else None,
        discount_percentage=float(product.discount_percentage) if product.discount_percentage is not None else None,
        stock_qty=product.stock_qty,
        sold_count=product.sales_count,
        review_count=product.review_count,
        rating=float(product.rating) if product.rating is not None else None,
        expiry_date=product.expiry_date.isoformat() if product.expiry_date is not None else None,
        unit=product.unit,
        tags=product.tags,
        images=[public_image_payload(image) for image in order_images(product)],
    )


def apply_public_product_filters(stmt, search: str | None, category_id: UUID | None):
    if category_id is not None:
        stmt = stmt.where(Product.category_id == category_id)

    normalized_search = search.strip() if search else None
    if normalized_search:
        search_filter = f"%{normalized_search}%"
        stmt = stmt.where(
            or_(
                Product.name.ilike(search_filter),
                Product.description.ilike(search_filter),
                Product.sku.ilike(search_filter),
                Product.category.ilike(search_filter),
                cast(Product.tags, String).ilike(search_filter),
            )
        )

    return stmt


@router.get("/products", response_model=PublicProductListResponse)
async def list_public_products(
    shop_id: UUID | None = None,
    search: str | None = Query(None, max_length=200),
    category_id: UUID | None = None,
    limit: int = Query(24, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    """Public product listing with filtering and pagination."""
    public_shop_id = await resolve_public_shop_id(db, shop_id)

    today = date.today()
    stmt = (
        select(Product)
        .options(selectinload(Product.images), selectinload(Product.category_rel))
        .where(
            Product.shop_id == public_shop_id,
            Product.is_active.is_(True),
            or_(Product.expiry_date.is_(None), Product.expiry_date > today),
        )
    )
    stmt = apply_public_product_filters(stmt, search, category_id)

    total = await db.scalar(select(func.count()).select_from(stmt.subquery()))
    result = await db.execute(
        stmt.order_by(Product.created_at.desc()).offset(offset).limit(limit)
    )
    products = result.scalars().all()

    return PublicProductListResponse(
        items=[public_product_payload(product) for product in products],
        total=total or 0,
        limit=limit,
        offset=offset,
    )


@router.get("/products/{product_id}", response_model=PublicProductSummary)
async def get_public_product(
    product_id: UUID,
    shop_id: UUID | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Public product detail page data."""
    public_shop_id = await resolve_public_shop_id(db, shop_id)
    today = date.today()
    result = await db.execute(
        select(Product)
        .options(selectinload(Product.images), selectinload(Product.category_rel))
        .where(
            Product.id == product_id,
            Product.shop_id == public_shop_id,
            Product.is_active.is_(True),
            or_(Product.expiry_date.is_(None), Product.expiry_date > today),
        )
    )
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found",
        )
    return public_product_payload(product)


@router.get("/search", response_model=PublicProductListResponse)
async def search_products(
    shop_id: UUID | None = None,
    q: str | None = Query(None, max_length=200),
    category_id: UUID | None = None,
    limit: int = Query(24, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    """Search active public products with text filtering."""
    return await list_public_products(
        shop_id=shop_id,
        search=q,
        category_id=category_id,
        limit=limit,
        offset=offset,
        db=db,
    )


@router.get("/categories", response_model=PublicCategoryListResponse)
async def get_category_tree(
    shop_id: UUID | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Return the hierarchical category tree."""
    public_shop_id = await resolve_public_shop_id(db, shop_id)

    categories = (
        await db.execute(
            select(Category)
            .where(Category.shop_id == public_shop_id)
            .order_by(Category.sort_order.asc(), Category.name.asc())
        )
    ).scalars().all()

    counts = await db.execute(
        select(Product.category_id, func.count(Product.id))
        .where(
            Product.shop_id == public_shop_id,
            Product.is_active.is_(True),
            Product.category_id.is_not(None),
        )
        .group_by(Product.category_id)
    )
    active_counts = {category_id: count for category_id, count in counts.all()}

    return PublicCategoryListResponse(
        items=[
            PublicCategorySummary(
                id=category.id,
                name=category.name,
                name_bn=category.name_bn,
                slug=category.slug,
                parent_id=category.parent_id,
                active_product_count=active_counts.get(category.id, 0),
            )
            for category in categories
        ]
    )


@router.post("/compare")
async def compare_products():
    """Compare multiple products side-by-side."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")
