from __future__ import annotations

import logging
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, get_current_user, require_role
from backend.models.shop import User
from backend.rag.engine import EmbeddingUnavailableError, RAGEngine, get_embedding_status
from backend.services.ai.embedding_service import (
    embed_all_shop_products,
    embed_all_knowledge,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["ai"])


class ChatMessage(BaseModel):
    role: str  # "user" or "assistant"
    content: str


class AskRequest(BaseModel):
    question: str
    shop_id: UUID | None = None
    history: list[ChatMessage] = []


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
    history = [{"role": m.role, "content": m.content} for m in body.history]
    try:
        result = await engine.query(body.question, shop_id=shop_id, history=history)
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
    if shop_id and shop_id != target_shop:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot trigger embedding for another shop")
    background_tasks.add_task(embed_all_shop_products, target_shop)
    return {"status": "started", "shop_id": str(target_shop)}


@router.post("/embed-knowledge")
async def trigger_knowledge_embedding_pipeline(
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Embed customer question summaries, campaigns, and recommendations for the caller's shop."""
    target_shop = user.shop_id
    if not target_shop:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User account is not linked to a shop")
    background_tasks.add_task(embed_all_knowledge, target_shop)
    return {"status": "started", "shop_id": str(target_shop)}


@router.get("/embedding-status")
async def embedding_status(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_role("owner", "staff")),
):
    """Read-only diagnostic: reports embedding provider, model, dimension, and row counts.

    Does not write, index, or modify any data.
    Use to verify fastembed compatibility before running embed-products.
    If dimension_compatible is false, do not run embed-products.
    """
    info = await get_embedding_status(db)
    if not info["dimension_compatible"] and info["stored_dimension"] is not None:
        logger.warning(
            "Embedding dimension mismatch: stored=%s expected=384",
            info.get("stored_dimension"),
        )
    return info


@router.get("/history")
async def get_ai_history(user: User = Depends(get_current_user)):
    """Retrieve previous AI conversation history."""
    raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")
