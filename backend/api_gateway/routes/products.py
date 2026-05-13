"""
Products route — GET /api/v1/products/{id}/score
Returns live variance score for a specific product from mock Daraz data.
Also includes GET /api/v1/products/batch-score to score all products in shop.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List
import uuid

from database.connection import get_db
from api_gateway.auth import get_current_user
from services.ingest.models import User, Product
from services.scoring.elasticity import score_product, score_product_list

router = APIRouter(prefix="/api/v1/products", tags=["Products"])


@router.get("/{product_id}/score")
async def get_product_score(
    product_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Score a single product against mock Daraz market data.
    Returns variance%, score (0-100), tier, and matched competitors.
    """
    try:
        pid = uuid.UUID(product_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid product_id format.")

    stmt = select(Product).where(Product.id == pid, Product.shop_id == current_user.shop_id)
    result = await db.execute(stmt)
    product = result.scalars().first()

    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")

    score_result = score_product(
        product_name=product.name,
        sme_price=float(product.price),
        category=product.category,
    )

    return {
        "product_id": str(product.id),
        "product_name": product.name,
        "sme_price": float(product.price),
        "category": product.category,
        **score_result,
    }


@router.get("/batch-score")
async def batch_score_products(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Score all active products in the authenticated user's shop.
    Returns list of scored products with tier classifications.
    """
    stmt = select(Product).where(
        Product.shop_id == current_user.shop_id,
        Product.is_active == True,
    )
    result = await db.execute(stmt)
    products = result.scalars().all()

    if not products:
        return {"products": [], "summary": {"total": 0, "safe": 0, "opportunity": 0, "critical": 0}}

    product_dicts = [
        {"id": str(p.id), "name": p.name, "price": float(p.price), "category": p.category}
        for p in products
    ]

    scored = score_product_list(product_dicts)

    summary = {"total": len(scored), "safe": 0, "opportunity": 0, "critical": 0}
    for s in scored:
        tier = s.get("tier", "safe")
        summary[tier] = summary.get(tier, 0) + 1

    return {"products": scored, "summary": summary}
