"""
Recommendations API routes.

POST /api/v1/recommendations/generate
  - Accepts optional list of product_ids (empty = all shop products)
  - Scores each product, routes to decision engine
  - Returns summary of generated recommendations

GET /api/v1/recommendations
  - Returns all stored recommendations for the authenticated shop
  - Includes source citations and content
"""
import logging
import uuid
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from database.connection import get_db
from api_gateway.auth import get_current_user
from services.ingest.models import User, Product
from services.scoring.elasticity import score_product
from services.decision.engine import route
from services.rag.models import Recommendation

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/recommendations", tags=["Recommendations"])


class GenerateRequest(BaseModel):
    product_ids: Optional[List[str]] = None  # empty = all shop products


@router.post("/generate")
async def generate_recommendations(
    body: GenerateRequest = GenerateRequest(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Score products and generate AI recommendations for non-safe tiers.
    Cycles through Gemini Flash models with 20 req/min throttle.
    """
    # Fetch products
    if body.product_ids:
        try:
            pids = [uuid.UUID(p) for p in body.product_ids]
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid product_id in list.")
        stmt = select(Product).where(
            Product.id.in_(pids),
            Product.shop_id == current_user.shop_id,
            Product.is_active == True,
        )
    else:
        stmt = select(Product).where(
            Product.shop_id == current_user.shop_id,
            Product.is_active == True,
        )

    result = await db.execute(stmt)
    products = result.scalars().all()

    if not products:
        return {"generated": 0, "skipped": 0, "errors": [], "recommendations": []}

    generated = []
    skipped = []
    errors = []

    for product in products:
        try:
            score_result = score_product(
                product_name=product.name,
                sme_price=float(product.price),
                category=product.category,
            )
            # Inject fields needed by decision engine
            score_result["product_name"] = product.name
            score_result["sme_price"] = float(product.price)
            score_result["category"] = product.category

            rec = await route(
                score_result=score_result,
                product_id=str(product.id),
                shop_id=str(current_user.shop_id),
                db=db,
            )

            if rec:
                generated.append(rec)
            else:
                skipped.append({
                    "product_id": str(product.id),
                    "product_name": product.name,
                    "tier": score_result.get("tier"),
                    "reason": "safe tier — no action required",
                })

        except Exception as e:
            logger.error(f"[Recommendations] Failed for {product.name}: {e}")
            errors.append({"product_id": str(product.id), "error": str(e)})

    return {
        "generated": len(generated),
        "skipped": len(skipped),
        "errors": errors,
        "recommendations": generated,
    }


@router.get("")
async def list_recommendations(
    limit: int = 50,
    rec_type: Optional[str] = None,  # 'pricing' | 'campaign'
    status: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    List stored AI recommendations for the authenticated shop.
    Joins with products to include product names.
    """
    stmt = (
        select(Recommendation, Product.name.label("product_name"), Product.category)
        .join(Product, Recommendation.product_id == Product.id)
        .where(Product.shop_id == current_user.shop_id)
    )

    if rec_type:
        stmt = stmt.where(Recommendation.type == rec_type)
    if status:
        stmt = stmt.where(Recommendation.status == status)

    stmt = stmt.order_by(Recommendation.created_at.desc()).limit(limit)
    result = await db.execute(stmt)
    rows = result.all()

    recommendations = [
        {
            "id": str(rec.id),
            "product_id": str(rec.product_id),
            "product_name": product_name,
            "category": category,
            "type": rec.type,
            "status": rec.status,
            "content": rec.content,
            "source_citations": rec.source_citations,
            "created_at": rec.created_at.isoformat() if rec.created_at else None,
        }
        for rec, product_name, category in rows
    ]

    return {
        "total": len(recommendations),
        "recommendations": recommendations,
    }
