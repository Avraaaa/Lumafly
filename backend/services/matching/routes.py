import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import get_db, require_role
from backend.models.shop import User
from backend.rag.engine import EmbeddingUnavailableError, RAGEngine
from backend.services.matching.schemas import (
    CompetitorMatchResponse,
    ManualLinkRequest,
    MatchCandidateResponse,
    MatchListResponse,
    MatchTierCounts,
    RunMatchingResponse,
)
from backend.services.matching.service import (
    count_matches_by_tier,
    find_product_matches,
    list_matches,
    manually_link,
    reject_match,
    run_batch_matching,
    run_match_for_competitor,
    verify_match,
)
from backend.models.competitor import CompetitorProduct
from sqlalchemy import select

router = APIRouter(tags=["matching"])


def _require_shop(user: User) -> uuid.UUID:
    if user.shop_id is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not linked to a shop")
    return user.shop_id


def _get_rag_engine(db: AsyncSession = Depends(get_db)) -> RAGEngine:
    return RAGEngine(db)


@router.post("/run", response_model=RunMatchingResponse)
async def run_batch_match(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
    rag_engine: RAGEngine = Depends(_get_rag_engine),
):
    """
    Embed all un-embedded competitor products and match them to own products.
    Runs synchronously — fast enough for demo datasets.
    """
    shop_id = _require_shop(user)
    try:
        summary = await run_batch_matching(db, rag_engine, shop_id)
    except EmbeddingUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Embedding service unavailable: {exc}",
        ) from exc
    return summary


@router.post("/competitors/{competitor_id}/match", response_model=Optional[MatchCandidateResponse])
async def match_one_competitor(
    competitor_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
    rag_engine: RAGEngine = Depends(_get_rag_engine),
):
    """Match a single competitor product to own products."""
    shop_id = _require_shop(user)
    result = await db.execute(select(CompetitorProduct).where(CompetitorProduct.id == competitor_id))
    cp = result.scalar_one_or_none()
    if cp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competitor product not found")

    try:
        candidate = await run_match_for_competitor(db, rag_engine, cp, shop_id)
    except EmbeddingUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Embedding service unavailable: {exc}",
        ) from exc
    if candidate is None:
        return None
    return MatchCandidateResponse(
        product_id=candidate.product_id,
        product_name=candidate.product_name,
        sku=candidate.sku,
        embedding_score=round(candidate.embedding_score, 4),
        brand_match=candidate.brand_match,
        category_match=candidate.category_match,
        price_ok=candidate.price_ok,
        confidence=round(candidate.confidence, 4),
        tier=candidate.tier,
    )


@router.get("/competitors", response_model=MatchListResponse)
async def list_competitor_matches(
    tier: str = Query("all", pattern="^(all|high_confidence|needs_review|unmatched|rejected)$"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff", "viewer")),
):
    """
    List competitor products by match tier.
    Tier options: all | high_confidence | needs_review | unmatched | rejected
    """
    _require_shop(user)
    matches, name_map = await list_matches(db, tier=tier, limit=limit, offset=offset)
    items = []
    for m in matches:
        resp = CompetitorMatchResponse.model_validate(m).model_dump()
        resp["product_name"] = name_map.get(str(m.product_id)) if m.product_id else None
        items.append(resp)
    tier_counts = await count_matches_by_tier(db)
    return MatchListResponse(
        items=items,
        tier_counts=MatchTierCounts(**tier_counts),
    )


@router.put("/competitors/{competitor_id}/verify", response_model=CompetitorMatchResponse)
async def verify_competitor_match(
    competitor_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Accept/confirm a system-matched competitor product."""
    _require_shop(user)
    cp = await verify_match(db, competitor_id)
    if cp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competitor product not found")
    return cp


@router.put("/competitors/{competitor_id}/reject", response_model=CompetitorMatchResponse)
async def reject_competitor_match(
    competitor_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Reject a match. Clears the link and marks as rejected so pricing ignores it."""
    _require_shop(user)
    cp = await reject_match(db, competitor_id)
    if cp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competitor product not found")
    return cp


@router.put("/competitors/{competitor_id}/link", response_model=CompetitorMatchResponse)
async def manually_link_competitor(
    competitor_id: uuid.UUID,
    body: ManualLinkRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_role("owner", "staff")),
):
    """Manually link a competitor product to a specific own product."""
    shop_id = _require_shop(user)
    cp = await manually_link(db, competitor_id, body.product_id, shop_id, user.id)
    if cp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Competitor product not found or product does not belong to your shop",
        )
    return cp
