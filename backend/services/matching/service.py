"""
Product similarity and competitor matching service.

Matches scraped competitor products to own products using:
  - Embedding cosine similarity (weight: ~0.50–0.70 of final score)
  - Brand name match bonus (+0.10)
  - Category match bonus (+0.08)
  - Price sanity check penalty (-0.15 if ratio > 3x)

Confidence tiers:
  >= 0.72 → high_confidence  (pricing engine uses directly)
  0.60–0.71 → needs_review   (stored, requires human verify before pricing)
  < 0.60 → no match

matched_by lifecycle:
  'auto'      → system matched, above threshold
  'verified'  → user confirmed a system match
  'rejected'  → user rejected; product_id=NULL, match_confidence=0
  'manual'    → user explicitly linked; confidence=1.0
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from backend.models.competitor import CompetitorProduct
from backend.models.product import Product
from backend.rag.engine import RAGEngine

MODEL_VERSION = "all-MiniLM-L6-v2"

HIGH_CONFIDENCE_THRESHOLD = Decimal("0.72")   # aligns with script --min-auto-score default
NEEDS_REVIEW_THRESHOLD    = Decimal("0.60")   # aligns with script --candidate-score default
BRAND_BONUS = 0.10
CATEGORY_BONUS = 0.08
PRICE_PENALTY = 0.15
PRICE_RATIO_LIMIT = 3.0  # >3x difference → apply penalty


# ── Text helpers ──────────────────────────────────────────────────────────────

def _normalize(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"[-_/\\]+", " ", text.lower()).strip()


def build_competitor_text(cp: CompetitorProduct) -> str:
    """Build the embedding input text for a competitor product."""
    parts = [cp.external_name, cp.brand, cp.category, cp.external_seller]
    return " ".join(p for p in parts if p).strip()


# ── Dataclass ─────────────────────────────────────────────────────────────────

@dataclass
class MatchCandidate:
    product_id: UUID
    product_name: str
    sku: Optional[str]
    our_price: Optional[Decimal]
    embedding_score: float
    brand_match: bool
    category_match: bool
    price_ok: bool
    confidence: float
    tier: str  # "high_confidence" | "needs_review"
    match_reason: dict


def _compute_confidence(
    embedding_score: float,
    brand_match: bool,
    category_match: bool,
    price_ok: bool,
) -> tuple[float, dict]:
    raw = embedding_score
    if brand_match:
        raw += BRAND_BONUS
    if category_match:
        raw += CATEGORY_BONUS
    if not price_ok:
        raw -= PRICE_PENALTY

    confidence = max(0.0, min(1.0, raw))

    if confidence >= float(HIGH_CONFIDENCE_THRESHOLD):
        tier = "high_confidence"
    elif confidence >= float(NEEDS_REVIEW_THRESHOLD):
        tier = "needs_review"
    else:
        tier = "no_match"

    reason = {
        "embedding_score": round(embedding_score, 4),
        "brand_match": brand_match,
        "category_match": category_match,
        "price_ok": price_ok,
        "confidence": round(confidence, 4),
        "tier": tier,
    }
    return confidence, reason


# ── Embedding operations ──────────────────────────────────────────────────────

async def _upsert_competitor_embedding(
    db: AsyncSession,
    cp_id: uuid.UUID,
    embedding: list[float],
) -> None:
    vec_str = "[" + ",".join(str(v) for v in embedding) + "]"
    await db.execute(
        text("""
            INSERT INTO competitor_embeddings
                (id, competitor_product_id, embedding, model_version, computed_at)
            VALUES
                (uuid_generate_v4(), CAST(:cp_id AS uuid), CAST(:emb AS vector), :model_ver, NOW())
            ON CONFLICT ON CONSTRAINT uq_competitor_embeddings_cp_id
            DO UPDATE SET
                embedding = EXCLUDED.embedding,
                model_version = EXCLUDED.model_version,
                computed_at = EXCLUDED.computed_at
        """),
        {"cp_id": str(cp_id), "emb": vec_str, "model_ver": MODEL_VERSION},
    )


async def embed_competitor_product(
    db: AsyncSession,
    rag_engine: RAGEngine,
    cp: CompetitorProduct,
) -> list[float]:
    """Generate and persist embedding for one competitor product."""
    text_content = build_competitor_text(cp)
    if not text_content:
        text_content = cp.external_url  # fallback to URL if no text
    embedding = await rag_engine.embed_text(text_content)
    await _upsert_competitor_embedding(db, cp.id, embedding)
    return embedding


async def embed_unembedded_competitors(
    db: AsyncSession,
    rag_engine: RAGEngine,
) -> int:
    """Embed all competitor products that don't yet have an embedding. Returns count."""
    result = await db.execute(
        text("""
            SELECT cp.id::text, cp.external_name, cp.brand, cp.category,
                   cp.external_seller, cp.external_url
            FROM competitor_products cp
            LEFT JOIN competitor_embeddings ce ON ce.competitor_product_id = cp.id
            WHERE ce.id IS NULL
            ORDER BY cp.created_at
        """)
    )
    rows = result.mappings().all()

    embedded = 0
    for row in rows:
        parts = [row["external_name"], row["brand"], row["category"], row["external_seller"]]
        text_content = " ".join(p for p in parts if p).strip() or row["external_url"]
        embedding = await rag_engine.embed_text(text_content)
        await _upsert_competitor_embedding(db, uuid.UUID(row["id"]), embedding)
        embedded += 1

    await db.commit()
    return embedded


# ── Candidate search ──────────────────────────────────────────────────────────

async def find_product_matches(
    db: AsyncSession,
    cp: CompetitorProduct,
    shop_id: uuid.UUID,
    top_k: int = 5,
) -> list[MatchCandidate]:
    """
    Find top_k own products most similar to a competitor product using pgvector.
    Returns candidates sorted by combined confidence (best first).
    """
    # Get the competitor embedding
    emb_result = await db.execute(
        text("SELECT embedding::text FROM competitor_embeddings WHERE competitor_product_id = CAST(:cp_id AS uuid)"),
        {"cp_id": str(cp.id)},
    )
    row = emb_result.fetchone()
    if row is None:
        return []

    vec_str = row[0]

    # Find closest own products
    result = await db.execute(
        text("""
            SELECT
                p.id::text AS product_id,
                p.name AS product_name,
                p.sku,
                p.price AS current_price,
                p.brand AS product_brand,
                p.category AS product_category_name,
                1 - (me.embedding <=> CAST(:query_vec AS vector)) AS embedding_score
            FROM market_embeddings me
            JOIN products p ON p.id = me.product_id
            WHERE p.is_active = true
              AND p.shop_id = CAST(:shop_id AS uuid)
            ORDER BY me.embedding <=> CAST(:query_vec AS vector)
            LIMIT :top_k
        """),
        {"query_vec": vec_str, "shop_id": str(shop_id), "top_k": top_k},
    )
    rows = result.mappings().all()

    candidates: list[MatchCandidate] = []
    for row in rows:
        embedding_score = float(row["embedding_score"] or 0.0)

        brand_match = bool(
            cp.brand
            and row["product_brand"]
            and _normalize(cp.brand) == _normalize(row["product_brand"])
        )

        category_match = bool(
            cp.category
            and row["product_category_name"]
            and _normalize(cp.category) == _normalize(row["product_category_name"])
        )

        price_ok = True
        if cp.price and row["current_price"]:
            try:
                ratio = float(cp.price) / float(row["current_price"])
                if ratio > PRICE_RATIO_LIMIT or ratio < (1.0 / PRICE_RATIO_LIMIT):
                    price_ok = False
            except (ZeroDivisionError, TypeError):
                pass

        confidence, reason = _compute_confidence(embedding_score, brand_match, category_match, price_ok)

        if confidence >= float(NEEDS_REVIEW_THRESHOLD):
            candidates.append(MatchCandidate(
                product_id=uuid.UUID(row["product_id"]),
                product_name=row["product_name"],
                sku=row["sku"],
                our_price=row["current_price"],
                embedding_score=embedding_score,
                brand_match=brand_match,
                category_match=category_match,
                price_ok=price_ok,
                confidence=confidence,
                tier=reason["tier"],
                match_reason=reason,
            ))

    candidates.sort(key=lambda c: c.confidence, reverse=True)
    return candidates


# ── Match execution ───────────────────────────────────────────────────────────

async def run_match_for_competitor(
    db: AsyncSession,
    rag_engine: RAGEngine,
    cp: CompetitorProduct,
    shop_id: uuid.UUID,
) -> Optional[MatchCandidate]:
    """
    Embed (if needed) then find best match for one competitor product.
    If confidence >= NEEDS_REVIEW_THRESHOLD: updates CompetitorProduct with match data.
    Returns best candidate or None.
    """
    # Ensure embedding exists
    emb_check = await db.execute(
        text("SELECT 1 FROM competitor_embeddings WHERE competitor_product_id = CAST(:id AS uuid)"),
        {"id": str(cp.id)},
    )
    if emb_check.fetchone() is None:
        await embed_competitor_product(db, rag_engine, cp)
        await db.commit()

    candidates = await find_product_matches(db, cp, shop_id)
    if not candidates:
        return None

    best = candidates[0]

    # Persist the match
    await db.execute(
        update(CompetitorProduct)
        .where(CompetitorProduct.id == cp.id)
        .values(
            product_id=best.product_id,
            match_confidence=Decimal(str(round(best.confidence, 4))),
            match_reason=best.match_reason,
            matched_by="auto",
            is_verified=(best.confidence >= float(HIGH_CONFIDENCE_THRESHOLD)),
        )
    )
    await db.commit()
    return best


async def run_batch_matching(
    db: AsyncSession,
    rag_engine: RAGEngine,
    shop_id: uuid.UUID,
) -> dict[str, int]:
    """
    Embed all un-embedded competitors, then match all unmatched ones.
    Returns summary counts.
    """
    embedded = await embed_unembedded_competitors(db, rag_engine)

    # Fetch all unmatched competitor products (regardless of shop — competitors are global)
    result = await db.execute(
        select(CompetitorProduct).where(
            CompetitorProduct.product_id.is_(None),
            CompetitorProduct.matched_by.is_distinct_from("rejected"),
        )
    )
    unmatched = list(result.scalars().all())

    matched = 0
    needs_review = 0
    no_match = 0

    for cp in unmatched:
        candidate = await run_match_for_competitor(db, rag_engine, cp, shop_id)
        if candidate is None:
            no_match += 1
        elif candidate.tier == "high_confidence":
            matched += 1
        else:
            needs_review += 1

    return {
        "embedded": embedded,
        "matched": matched,
        "needs_review": needs_review,
        "no_match": no_match,
    }


# ── Human review actions ──────────────────────────────────────────────────────

async def verify_match(
    db: AsyncSession,
    cp_id: uuid.UUID,
) -> Optional[CompetitorProduct]:
    """Mark a system-matched competitor product as human-verified."""
    result = await db.execute(select(CompetitorProduct).where(CompetitorProduct.id == cp_id))
    cp = result.scalar_one_or_none()
    if cp is None:
        return None
    cp.is_verified = True
    cp.matched_by = "verified"
    await db.commit()
    return cp


async def reject_match(
    db: AsyncSession,
    cp_id: uuid.UUID,
) -> Optional[CompetitorProduct]:
    """Reject a match. Clears product_id and sets match_confidence=0 so pricing ignores it."""
    result = await db.execute(select(CompetitorProduct).where(CompetitorProduct.id == cp_id))
    cp = result.scalar_one_or_none()
    if cp is None:
        return None
    cp.product_id = None
    cp.match_confidence = Decimal("0")
    cp.is_verified = False
    cp.matched_by = "rejected"
    if cp.match_reason:
        cp.match_reason = {**cp.match_reason, "rejected": True}
    await db.commit()
    return cp


async def manually_link(
    db: AsyncSession,
    cp_id: uuid.UUID,
    product_id: uuid.UUID,
    shop_id: uuid.UUID,
    user_id: uuid.UUID,
) -> Optional[CompetitorProduct]:
    """Manually link a competitor product to a specific own product."""
    # Validate product belongs to this shop
    product = await db.get(Product, product_id)
    if product is None or product.shop_id != shop_id:
        return None

    result = await db.execute(select(CompetitorProduct).where(CompetitorProduct.id == cp_id))
    cp = result.scalar_one_or_none()
    if cp is None:
        return None

    cp.product_id = product_id
    cp.match_confidence = Decimal("1.0")
    cp.is_verified = True
    cp.matched_by = "manual"
    cp.match_reason = {"source": "manual", "linked_by": str(user_id), "product_name": product.name}
    await db.commit()
    return cp


# ── List helpers ──────────────────────────────────────────────────────────────

async def list_matches(
    db: AsyncSession,
    tier: str = "all",
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[CompetitorProduct], dict[str, str]]:
    """
    List competitor products filtered by match tier.
    Returns (items, product_name_map) — the map keys are product_id strings.
    Tiers: all | high_confidence | needs_review | unmatched | rejected
    """
    q = select(CompetitorProduct)

    if tier == "high_confidence":
        q = q.where(
            CompetitorProduct.product_id.isnot(None),
            CompetitorProduct.match_confidence >= HIGH_CONFIDENCE_THRESHOLD,
        )
    elif tier == "needs_review":
        q = q.where(
            CompetitorProduct.product_id.isnot(None),
            CompetitorProduct.match_confidence >= NEEDS_REVIEW_THRESHOLD,
            CompetitorProduct.match_confidence < HIGH_CONFIDENCE_THRESHOLD,
            CompetitorProduct.matched_by != "rejected",
        )
    elif tier == "unmatched":
        q = q.where(
            CompetitorProduct.product_id.is_(None),
            CompetitorProduct.matched_by.is_distinct_from("rejected"),
        )
    elif tier == "rejected":
        q = q.where(CompetitorProduct.matched_by == "rejected")
    # else "all" — no filter

    q = q.order_by(CompetitorProduct.match_confidence.desc().nullslast()).limit(limit).offset(offset)
    result = await db.execute(q)
    matches = list(result.scalars().all())

    product_ids = [m.product_id for m in matches if m.product_id is not None]
    name_map: dict[str, str] = {}
    if product_ids:
        name_rows = await db.execute(
            select(Product.id, Product.name).where(Product.id.in_(product_ids))
        )
        name_map = {str(r.id): r.name for r in name_rows}

    return matches, name_map


async def count_matches_by_tier(db: AsyncSession) -> dict[str, int]:
    """Return counts per tier for the summary header."""
    rows = await db.execute(
        text("""
            SELECT
                SUM(CASE WHEN product_id IS NOT NULL AND match_confidence >= 0.72 THEN 1 ELSE 0 END) AS high_confidence,
                SUM(CASE WHEN product_id IS NOT NULL AND match_confidence >= 0.60 AND match_confidence < 0.72 AND matched_by != 'rejected' THEN 1 ELSE 0 END) AS needs_review,
                SUM(CASE WHEN product_id IS NULL AND (matched_by IS NULL OR matched_by != 'rejected') THEN 1 ELSE 0 END) AS unmatched,
                SUM(CASE WHEN matched_by = 'rejected' THEN 1 ELSE 0 END) AS rejected
            FROM competitor_products
        """)
    )
    row = rows.fetchone()
    if row is None:
        return {"high_confidence": 0, "needs_review": 0, "unmatched": 0, "rejected": 0}
    return {
        "high_confidence": int(row[0] or 0),
        "needs_review": int(row[1] or 0),
        "unmatched": int(row[2] or 0),
        "rejected": int(row[3] or 0),
    }
