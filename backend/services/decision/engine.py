"""
Decision Engine — routes variance scores to the correct RAG chain.

Tier → Action:
  safe (<15%)       → log only, return None
  opportunity (15-40%) → pricing_rag → store Recommendation
  critical (>40%)   → marketing_rag → store Recommendation
"""
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import insert

from services.rag.pricing_rag import run_pricing_rag
from services.rag.marketing_rag import run_marketing_rag
from services.rag.models import Recommendation

logger = logging.getLogger(__name__)

# Match Supabase schema: type CHECK ('pricing' | 'campaign')
_TIER_TO_TYPE = {
    "opportunity": "pricing",
    "critical": "campaign",
}


async def route(
    score_result: Dict[str, Any],
    product_id: str,
    shop_id: str,
    db: AsyncSession,
    force: bool = False,
) -> Optional[Dict[str, Any]]:
    """
    Route a scored product to the correct RAG chain.

    Args:
        score_result: output dict from elasticity.score_product()
        product_id:   UUID string
        shop_id:      UUID string (for source tracking)
        db:           async DB session for storing recommendation
        force:        if True, run RAG even for safe-tier products

    Returns:
        Stored recommendation dict or None (safe zone / no action)
    """
    tier = score_result.get("tier", "safe")
    variance_pct = score_result.get("variance_pct", 0.0)
    score = score_result.get("score", 100.0)
    product_name = score_result.get("product_name", "Unknown")
    sme_price = score_result.get("sme_price", 0.0)
    market_avg = score_result.get("market_avg") or 0.0
    market_min = score_result.get("market_min") or 0.0
    market_max = score_result.get("market_max") or 0.0
    category = score_result.get("category")
    competitors = score_result.get("matched_competitors", [])

    if tier == "safe" and not force:
        logger.info(f"[DecisionEngine] {product_name} → safe tier, skipping RAG")
        return None

    logger.info(f"[DecisionEngine] {product_name} → {tier} tier, running RAG")

    rec_type = _TIER_TO_TYPE.get(tier, "pricing")
    rag_output: Dict[str, Any] = {}

    try:
        if tier == "opportunity" or (force and tier == "safe"):
            rag_output = await run_pricing_rag(
                product_name=product_name,
                sme_price=sme_price,
                variance_pct=variance_pct,
                market_avg=market_avg,
                market_min=market_min,
                market_max=market_max,
                category=category,
                competitors=competitors,
            )
        elif tier == "critical":
            rag_output = await run_marketing_rag(
                product_name=product_name,
                sme_price=sme_price,
                variance_pct=variance_pct,
                market_avg=market_avg,
                category=category,
                competitors=competitors,
            )
    except Exception as e:
        logger.error(f"[DecisionEngine] RAG failed for {product_name}: {e}")
        raise

    # Build content + citations
    model_used = rag_output.pop("model_used", "unknown")
    context_chunks = rag_output.pop("context_chunks", [])

    content = {
        **rag_output,
        "variance_pct": variance_pct,
        "score": score,
        "sme_price": sme_price,
        "market_avg": market_avg,
        "model_used": model_used,
    }

    source_citations = [
        {
            "name": c.get("name"),
            "price": c.get("price"),
            "seller": c.get("seller"),
            "platform": c.get("platform"),
            "url": c.get("url"),
            "confidence": c.get("confidence_score"),
        }
        for c in competitors[:5]
    ]
    if context_chunks:
        source_citations.append({"type": "chroma_context", "chunks": context_chunks})

    # Insert into recommendations table (matches Supabase schema)
    rec_id = uuid.uuid4()
    stmt = insert(Recommendation).values(
        id=rec_id,
        product_id=uuid.UUID(product_id),
        type=rec_type,
        content=content,
        source_citations=source_citations,
        status="pending",
        created_at=datetime.now(timezone.utc),
    )
    await db.execute(stmt)
    await db.commit()

    logger.info(f"[DecisionEngine] Stored recommendation {rec_id} for {product_name}")

    return {
        "recommendation_id": str(rec_id),
        "product_id": product_id,
        "product_name": product_name,
        "tier": tier,
        "type": rec_type,
        "content": content,
        "source_citations": source_citations,
    }
