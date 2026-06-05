import io
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

import pandas as pd
from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import ValidationError
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError

from backend.deps import get_db, require_role
from backend.models.product import Category, Product, ProductImage
from backend.models.shop import User
from backend.models.upload import UploadLog
from backend.services.products.schemas import (
    CategoryCreate,
    CategoryResponse,
    CategoryUpdate,
    ImportResult,
    ProductCreate,
    ProductListResponse,
    ProductResponse,
    ProductUpdate,
    ProductImageCreate,
    ProductImageUpdate,
    ProductImageResponse,
)
from backend.services.products.normalization import (
    normalize_product_values,
    normalize_text,
)
from backend.services.ai.embedding_service import embed_single_product

router = APIRouter(tags=["products"])


def product_validation_error(error: ValueError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error))


# -----------------------------------------------------------------------------
# CATEGORY ENDPOINTS (Must be before /{id} routes to avoid path conflicts)
# -----------------------------------------------------------------------------

@router.get("/categories", response_model=list[CategoryResponse])
async def list_categories(
    search: Optional[str] = None,
    parent_id: Optional[UUID] = None,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List categories for the current user's shop."""
    stmt = select(Category).where(Category.shop_id == current_user.shop_id)

    if search:
        stmt = stmt.where(Category.name.ilike(f"%{search}%"))
    if parent_id is not None:
        stmt = stmt.where(Category.parent_id == parent_id)

    stmt = stmt.order_by(Category.sort_order.asc(), Category.name.asc())
    stmt = stmt.offset(offset).limit(limit)

    result = await db.execute(stmt)
    return result.scalars().all()


@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
async def create_category(
    data: CategoryCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Create a new category."""
    if data.parent_id:
        # Verify parent belongs to shop
        parent_stmt = select(Category).where(
            Category.id == data.parent_id,
            Category.shop_id == current_user.shop_id
        )
        parent = (await db.execute(parent_stmt)).scalar_one_or_none()
        if not parent:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid parent category")

    new_cat = Category(
        shop_id=current_user.shop_id,
        name=data.name,
        name_bn=data.name_bn,
        slug=data.slug,
        parent_id=data.parent_id,
        sort_order=data.sort_order,
    )
    db.add(new_cat)
    try:
        await db.commit()
        await db.refresh(new_cat)
        return new_cat
    except IntegrityError as e:
        await db.rollback()
        if "uq_categories_shop_slug" in str(e) or "categories_shop_id_slug_key" in str(e):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Slug already exists for this shop")
        raise


@router.put("/categories/{category_id}", response_model=CategoryResponse)
async def update_category(
    category_id: UUID,
    data: CategoryUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Update a category."""
    stmt = select(Category).where(Category.id == category_id, Category.shop_id == current_user.shop_id)
    cat = (await db.execute(stmt)).scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")

    if data.parent_id is not None:
        if data.parent_id == category_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Category cannot be its own parent")
        parent_stmt = select(Category).where(Category.id == data.parent_id, Category.shop_id == current_user.shop_id)
        if not (await db.execute(parent_stmt)).scalar_one_or_none():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid parent category")

    update_data = data.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(cat, key, value)

    try:
        await db.commit()
        await db.refresh(cat)
        return cat
    except IntegrityError as e:
        await db.rollback()
        if "uq_categories_shop_slug" in str(e) or "categories_shop_id_slug_key" in str(e):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Slug already exists for this shop")
        raise


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(
    category_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Hard delete a category."""
    stmt = select(Category).where(Category.id == category_id, Category.shop_id == current_user.shop_id)
    cat = (await db.execute(stmt)).scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")

    # Check for assigned products
    prod_stmt = select(Product).where(Product.category_id == category_id, Product.is_active.is_(True))
    if (await db.execute(prod_stmt.limit(1))).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot delete category because products are assigned to it")
        
    # Check for child categories
    child_stmt = select(Category).where(Category.parent_id == category_id)
    if (await db.execute(child_stmt.limit(1))).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot delete category because it has subcategories")

    await db.delete(cat)
    await db.commit()
    return None


# -----------------------------------------------------------------------------
# PRODUCT ENDPOINTS
# -----------------------------------------------------------------------------

@router.post("/import", response_model=ImportResult)
async def import_products(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Bulk import products from a CSV or Excel file."""
    filename = file.filename or ""
    if not (filename.endswith(".csv") or filename.endswith(".xlsx") or filename.endswith(".xls")):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File must be .csv, .xlsx, or .xls")

    _MAX_BYTES = 10 * 1024 * 1024  # 10 MB
    _MAX_ROWS = 2000

    content = await file.read(_MAX_BYTES + 1)
    if len(content) > _MAX_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File exceeds 10 MB limit")

    try:
        if filename.endswith(".csv"):
            df = pd.read_csv(io.BytesIO(content))
        else:
            df = pd.read_excel(io.BytesIO(content))
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Failed to parse file — ensure it is a valid CSV or Excel document")

    df.columns = df.columns.str.strip().str.lower()

    missing = {"name"} - set(df.columns)
    if missing or ("price" not in df.columns and "current_price" not in df.columns):
        missing_fields = sorted(missing | ({"price"} if "price" not in df.columns and "current_price" not in df.columns else set()))
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Missing required columns: {', '.join(missing_fields)}")

    if len(df) > _MAX_ROWS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"File exceeds {_MAX_ROWS} row limit ({len(df)} rows found)")

    rows_total = len(df)
    rows_inserted = 0
    rows_rejected = 0
    errors: dict[str, list[str]] = {}

    allowed_import_columns = {
        "category_id",
        "sku",
        "sku_number",
        "name",
        "name_bn",
        "description",
        "description_bn",
        "product_description",
        "brand",
        "color",
        "materials",
        "category",
        "price",
        "current_price",
        "previous_price",
        "original_price",
        "cost_price",
        "stock_qty",
        "sales_count",
        "sold_count",
        "recent_sales_7d",
        "recent_sales_30d",
        "view_count",
        "view",
        "review_count",
        "rating",
        "expiry_date",
        "expire_date",
        "shelf_life_days",
        "weight",
        "unit",
        "tags",
        "is_active",
        "discount_percentage",
    }
    validated: list[tuple[int, ProductCreate, str | None]] = []
    for i, (_, row) in enumerate(df.iterrows()):
        row_num = i + 2  # 1-based + header row
        try:
            if pd.isna(row.get("name")):
                raise ValueError("name is required")
            raw_data = {
                col: row[col]
                for col in allowed_import_columns
                if col in df.columns and pd.notna(row.get(col))
            }
            image_url = normalize_text(row.get("image_url")) if "image_url" in df.columns and pd.notna(row.get("image_url")) else None
            normalized_data = normalize_product_values(raw_data, stamp_changes=True)
            validated.append((row_num, ProductCreate(**normalized_data), image_url))
        except ValidationError as e:
            rows_rejected += 1
            errors[str(row_num)] = [f"{'.'.join(str(loc_part) for loc_part in err['loc'])}: {err['msg']}" for err in e.errors()]
        except ValueError as e:
            rows_rejected += 1
            errors[str(row_num)] = [str(e)]
        except Exception:
            rows_rejected += 1
            errors[str(row_num)] = ["Could not parse row — check value types"]

    for row_num, product_data, image_url in validated:
        try:
            async with db.begin_nested():
                new_prod = Product(shop_id=current_user.shop_id, **product_data.model_dump())
                db.add(new_prod)
                await db.flush()
                if image_url:
                    db.add(
                        ProductImage(
                            product_id=new_prod.id,
                            storage_path=image_url,
                            alt_text=new_prod.name,
                            sort_order=0,
                            is_primary=True,
                        )
                    )
            rows_inserted += 1
        except IntegrityError as e:
            rows_rejected += 1
            if "uq_products_shop_sku" in str(e) or "products_shop_id_sku_key" in str(e):
                errors[str(row_num)] = ["SKU already exists for this shop"]
            else:
                errors[str(row_num)] = ["Database constraint error"]
        except Exception:
            rows_rejected += 1
            errors[str(row_num)] = ["Unexpected error inserting row"]

    await db.commit()

    log = UploadLog(
        shop_id=current_user.shop_id,
        user_id=current_user.id,
        filename=filename,
        rows_total=rows_total,
        rows_inserted=rows_inserted,
        rows_rejected=rows_rejected,
        errors=errors if errors else None,
    )
    db.add(log)
    await db.commit()

    return ImportResult(
        rows_total=rows_total,
        rows_inserted=rows_inserted,
        rows_rejected=rows_rejected,
        errors=errors,
    )


@router.get("/", response_model=ProductListResponse)
async def list_products(
    search: Optional[str] = None,
    category_id: Optional[UUID] = None,
    is_active: bool = True,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List products with pagination."""
    stmt = select(Product).options(selectinload(Product.images)).where(Product.shop_id == current_user.shop_id, Product.is_active == is_active)

    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if search:
        search_filter = f"%{search}%"
        stmt = stmt.where(
            or_(
                Product.name.ilike(search_filter),
                Product.sku.ilike(search_filter),
                Product.description.ilike(search_filter),
                Product.category.ilike(search_filter),
            )
        )

    # Count total
    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = (await db.execute(count_stmt)).scalar() or 0

    stmt = stmt.order_by(Product.created_at.desc())
    stmt = stmt.offset(offset).limit(limit)
    items = (await db.execute(stmt)).scalars().all()

    return ProductListResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
async def create_product(
    data: ProductCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Create a new product."""
    if data.category_id:
        cat_stmt = select(Category).where(Category.id == data.category_id, Category.shop_id == current_user.shop_id)
        if not (await db.execute(cat_stmt)).scalar_one_or_none():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid category")

    try:
        product_values = normalize_product_values(data.model_dump())
    except ValueError as e:
        raise product_validation_error(e)

    new_prod = Product(shop_id=current_user.shop_id, **product_values)
    db.add(new_prod)
    try:
        await db.commit()
        await db.refresh(new_prod)
        new_prod = (await db.execute(
            select(Product).options(selectinload(Product.images)).where(Product.id == new_prod.id)
        )).scalar_one()
        background_tasks.add_task(embed_single_product, str(new_prod.id))
        return new_prod
    except IntegrityError as e:
        await db.rollback()
        if "uq_products_shop_sku" in str(e) or "products_shop_id_sku_key" in str(e):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="SKU already exists for this shop")
        raise


@router.get("/{product_id}", response_model=ProductResponse)
async def get_product(
    product_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """Get detailed information for a single product."""
    stmt = select(Product).options(selectinload(Product.images)).where(Product.id == product_id, Product.shop_id == current_user.shop_id)
    prod = (await db.execute(stmt)).scalar_one_or_none()
    if not prod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    return prod


@router.put("/{product_id}", response_model=ProductResponse)
async def update_product(
    product_id: UUID,
    data: ProductUpdate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Update an existing product."""
    stmt = select(Product).options(selectinload(Product.images)).where(Product.id == product_id, Product.shop_id == current_user.shop_id)
    prod = (await db.execute(stmt)).scalar_one_or_none()
    if not prod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    if data.category_id is not None:
        cat_stmt = select(Category).where(Category.id == data.category_id, Category.shop_id == current_user.shop_id)
        if not (await db.execute(cat_stmt)).scalar_one_or_none():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid category")

    try:
        update_data = normalize_product_values(data.model_dump(exclude_unset=True), existing=prod)
    except ValueError as e:
        raise product_validation_error(e)

    # Guard: shop_id can never be changed via the update endpoint
    update_data.pop("shop_id", None)

    # Guard: deactivation must go through the archive endpoint (DELETE /{product_id})
    if update_data.get("is_active") is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use the archive endpoint to deactivate a product",
        )

    for key, value in update_data.items():
        setattr(prod, key, value)
        
    prod.updated_at = datetime.now(timezone.utc)

    try:
        await db.commit()
        prod = (await db.execute(
            select(Product).options(selectinload(Product.images)).where(Product.id == product_id)
        )).scalar_one()
        background_tasks.add_task(embed_single_product, str(prod.id))
        return prod
    except IntegrityError as e:
        await db.rollback()
        if "uq_products_shop_sku" in str(e) or "products_shop_id_sku_key" in str(e):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="SKU already exists for this shop")
        raise


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def archive_product(
    product_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Soft-delete / archive a product."""
    stmt = select(Product).where(Product.id == product_id, Product.shop_id == current_user.shop_id)
    prod = (await db.execute(stmt)).scalar_one_or_none()
    if not prod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    prod.is_active = False
    prod.archived_at = datetime.now(timezone.utc)
    prod.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return None

@router.get("/{product_id}/images", response_model=list[ProductImageResponse])
async def list_product_images(
    product_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """List all images for a product."""
    # Verify product ownership
    prod_stmt = select(Product).where(Product.id == product_id, Product.shop_id == current_user.shop_id)
    if not (await db.execute(prod_stmt)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    stmt = select(ProductImage).where(ProductImage.product_id == product_id).order_by(ProductImage.sort_order.asc(), ProductImage.created_at.asc())
    result = await db.execute(stmt)
    return result.scalars().all()


@router.post("/{product_id}/images", response_model=ProductImageResponse, status_code=status.HTTP_201_CREATED)
async def upload_product_image(
    product_id: UUID,
    data: ProductImageCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Add a product image record."""
    # Verify product ownership
    prod_stmt = select(Product).where(Product.id == product_id, Product.shop_id == current_user.shop_id)
    if not (await db.execute(prod_stmt)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    # Reject users not linked to a shop — prevents "None/..." prefix bypass.
    if current_user.shop_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User account is not linked to a shop")

    # Validate storage path matches convention {shop_id}/{product_id}/...
    expected_prefix = f"{current_user.shop_id}/{product_id}/"
    if not data.storage_path.startswith(expected_prefix):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid storage path convention")

    # Unset other primaries BEFORE staging the new row so autoflush cannot clobber it.
    if data.is_primary:
        await db.execute(
            update(ProductImage)
            .where(ProductImage.product_id == product_id)
            .values(is_primary=False)
        )

    new_img = ProductImage(
        product_id=product_id,
        storage_path=data.storage_path,
        alt_text=data.alt_text,
        sort_order=data.sort_order,
        is_primary=data.is_primary,
    )
    db.add(new_img)
    await db.commit()
    await db.refresh(new_img)
    return new_img


@router.put("/{product_id}/images/{image_id}", response_model=ProductImageResponse)
async def update_product_image(
    product_id: UUID,
    image_id: UUID,
    data: ProductImageUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Update a product image record."""
    # Verify product ownership
    prod_stmt = select(Product).where(Product.id == product_id, Product.shop_id == current_user.shop_id)
    if not (await db.execute(prod_stmt)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    # Get image
    img_stmt = select(ProductImage).where(ProductImage.id == image_id, ProductImage.product_id == product_id)
    img = (await db.execute(img_stmt)).scalar_one_or_none()
    if not img:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product image not found")

    update_data = data.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(img, key, value)

    if update_data.get("is_primary") is True:
        update_stmt = (
            update(ProductImage)
            .where(ProductImage.product_id == product_id, ProductImage.id != image_id)
            .values(is_primary=False)
        )
        await db.execute(update_stmt)

    await db.commit()
    await db.refresh(img)
    return img


@router.delete("/{product_id}/images/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_product_image(
    product_id: UUID,
    image_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_role("owner", "staff")),
):
    """Delete a product image record (metadata only). Storage cleanup is manual/client-side."""
    # Verify product ownership
    prod_stmt = select(Product).where(Product.id == product_id, Product.shop_id == current_user.shop_id)
    if not (await db.execute(prod_stmt)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    img_stmt = select(ProductImage).where(ProductImage.id == image_id, ProductImage.product_id == product_id)
    img = (await db.execute(img_stmt)).scalar_one_or_none()
    if not img:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product image not found")

    await db.delete(img)
    await db.commit()
    return None
