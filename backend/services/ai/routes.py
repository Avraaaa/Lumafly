from __future__ import annotations

import asyncio
import logging
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, get_current_user, require_role
from backend.models.shop import User
from backend.rag.engine import EmbeddingUnavailableError, RAGEngine, get_model_pool
from backend.rag.model_pool import FALLBACK_MODEL

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ai", tags=["ai"])


class AskRequest(BaseModel):
    question: str
    shop_id: UUID | None = None


class AskResponse(BaseModel):
    answer: str
    sources: list[str]
    model_used: str


@router.post("/ask", response_model=AskResponse)
async def ask_business_question(
    body: AskRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Ask a free-form business question answered via RAG pipeline."""
    shop_id = body.shop_id or user.shop_id
    if not shop_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No shop context available — provide shop_id or ensure your account is linked to a shop",
        )
    engine = RAGEngine(db)
    try:
        result = await engine.query(body.question, shop_id=shop_id)
    except EmbeddingUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Embedding service temporarily unavailable: {exc}",
        ) from exc
    return AskResponse(**result)


@router.post("/embed-products")
async def trigger_embedding_pipeline(
    background_tasks: BackgroundTasks,
    shop_id: UUID | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Embed all un-embedded active products for the caller's shop into market_embeddings."""
    target_shop = user.shop_id
    if not target_shop:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User account is not linked to a shop")
    # Reject if an explicit shop_id was supplied but doesn't match the caller's shop.
    if shop_id and shop_id != target_shop:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot trigger embedding for another shop")
    background_tasks.add_task(_run_embedding_pipeline, target_shop)
    return {"status": "started", "shop_id": str(target_shop)}


async def _run_embedding_pipeline(shop_id: UUID) -> None:
    import google.generativeai as genai

    from backend.config import get_settings
    from backend.deps import async_session

    settings = get_settings()
    genai.configure(api_key=settings.gemini_api_key)
    pool = get_model_pool()

    async with async_session() as session:
        result = await session.execute(
            text("""
                SELECT p.id::text AS id, p.name, p.description, p.sku
                FROM products p
                LEFT JOIN market_embeddings me ON me.product_id = p.id
                WHERE p.shop_id = :shop_id::uuid
                  AND p.is_active = true
                  AND me.id IS NULL
                ORDER BY p.created_at
            """),
            {"shop_id": str(shop_id)},
        )
        products = result.mappings().all()

    if not products:
        logger.info("No un-embedded products for shop %s", shop_id)
        return

    logger.info("Embedding %d products for shop %s", len(products), shop_id)

    BATCH_SIZE = 10
    for i in range(0, len(products), BATCH_SIZE):
        batch = list(products[i : i + BATCH_SIZE])
        async with async_session() as session:
            for product in batch:
                text_parts = filter(None, [product["name"], product["description"], product["sku"]])
                text_content = " ".join(text_parts)

                model_name = pool.next_embedding_model()
                if model_name == FALLBACK_MODEL:
                    logger.warning("Rate limited; skipping product %s", product["id"])
                    continue

                try:
                    api_model = model_name if model_name.startswith("models/") else f"models/{model_name}"
                    emb_result = genai.embed_content(
                        model=api_model,
                        content=text_content,
                        task_type="retrieval_document",
                        output_dimensionality=settings.embedding_dimension,
                    )
                    embedding = emb_result["embedding"]
                    vec_str = "[" + ",".join(str(v) for v in embedding) + "]"
                    await session.execute(
                        text("""
                            INSERT INTO market_embeddings
                                (id, product_id, embedding, model_version, computed_at)
                            VALUES
                                (uuid_generate_v4(), :product_id::uuid, CAST(:embedding AS vector), :model_version, NOW())
                            ON CONFLICT ON CONSTRAINT uq_market_embeddings_product_id
                            DO UPDATE SET
                                embedding = EXCLUDED.embedding,
                                model_version = EXCLUDED.model_version,
                                computed_at = EXCLUDED.computed_at
                        """),
                        {
                            "product_id": product["id"],
                            "embedding": vec_str,
                            "model_version": model_name,
                        },
                    )
                    await session.commit()
                except Exception as e:
                    logger.error("Failed to embed product %s: %s", product["id"], e)
                    await session.rollback()
        await asyncio.sleep(0)

    logger.info("Embedding pipeline complete for shop %s", shop_id)


@router.get("/history")
async def get_ai_history(user: User = Depends(get_current_user)):
    """Retrieve previous AI conversation history."""
    return {"message": "Not implemented"}
