"""Central embedding service for Week 19.

Handles all embed operations:
  - Own products (rich text: sku, name, category, brand, color, materials, description, tags)
  - Competitor products (delegates to matching service)
  - Customer question summaries (grouped by product/shop)
  - Campaign summaries
  - Recommendation summaries

All functions that open their own DB sessions are background-safe (no request-scoped session).
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.deps import async_session
from backend.rag.engine import RAGEngine

logger = logging.getLogger(__name__)

MODEL_VERSION = "all-MiniLM-L6-v2"
BATCH_SIZE = 10


# ── Text builders ─────────────────────────────────────────────────────────────

def build_product_text(row: dict[str, Any]) -> str:
    """Build rich embedding text from a product row.

    Includes sku, name, category, brand, color, materials, description, and tags.
    Empty/null fields are skipped so they don't dilute the embedding.
    """
    tags_str = ""
    raw_tags = row.get("tags")
    if isinstance(raw_tags, list):
        tags_str = " ".join(t for t in raw_tags if t)
    elif isinstance(raw_tags, str) and raw_tags:
        tags_str = raw_tags

    parts = [
        row.get("sku"),
        row.get("name"),
        row.get("category"),
        row.get("brand"),
        row.get("color"),
        row.get("materials"),
        row.get("description"),
        tags_str or None,
    ]
    return " ".join(p for p in parts if p and str(p).strip())


def _build_campaign_text(row: dict[str, Any]) -> str:
    config = row.get("config") or {}
    target = config.get("target_audience") or config.get("target") or ""
    channel = config.get("channel") or config.get("channels") or ""
    results = row.get("results") or {}
    revenue = results.get("revenue") or ""

    parts = [
        f"Campaign: {row.get('name', '')}",
        f"type: {row.get('type', '')}",
        f"status: {row.get('status', '')}",
    ]
    if target:
        parts.append(f"target: {target}")
    if channel:
        parts.append(f"channel: {channel}")
    if revenue:
        parts.append(f"revenue: {revenue}")
    return " | ".join(p for p in parts if p)


def _build_recommendation_text(row: dict[str, Any]) -> str:
    parts = [
        f"Recommendation: {row.get('action', '')}",
        f"module: {row.get('module', '')}",
        f"reason: {(row.get('reason') or '')[:200]}",
        f"confidence: {row.get('confidence', '')}",
        f"impact: {(row.get('expected_impact') or row.get('impact') or '')[:200]}",
    ]
    return " | ".join(p for p in parts if p and "None" not in p and str(p).strip() != ":")


# ── Upsert helper ─────────────────────────────────────────────────────────────

async def _upsert_knowledge_embedding(
    db: AsyncSession,
    shop_id: uuid.UUID,
    content_type: str,
    ref_id: uuid.UUID | None,
    ref_type: str | None,
    content_summary: str,
    embedding: list[float],
    metadata: dict | None = None,
) -> None:
    vec_str = "[" + ",".join(str(v) for v in embedding) + "]"
    await db.execute(
        text("""
            INSERT INTO knowledge_embeddings
                (id, shop_id, content_type, ref_id, ref_type, content_summary,
                 embedding, model_version, computed_at, metadata)
            VALUES
                (uuid_generate_v4(), CAST(:shop_id AS uuid), :content_type,
                 CAST(:ref_id AS uuid), :ref_type, :content_summary,
                 CAST(:embedding AS vector), :model_version, NOW(), CAST(:metadata AS jsonb))
            ON CONFLICT ON CONSTRAINT uq_knowledge_embeddings_shop_type_ref
            DO UPDATE SET
                content_summary = EXCLUDED.content_summary,
                embedding = EXCLUDED.embedding,
                model_version = EXCLUDED.model_version,
                computed_at = EXCLUDED.computed_at,
                metadata = EXCLUDED.metadata
        """),
        {
            "shop_id": str(shop_id),
            "content_type": content_type,
            "ref_id": str(ref_id) if ref_id else None,
            "ref_type": ref_type,
            "content_summary": content_summary,
            "embedding": vec_str,
            "model_version": MODEL_VERSION,
            "metadata": __import__("json").dumps(metadata) if metadata else None,
        },
    )


# ── Product embedding ──────────────────────────────────────────────────────────

async def embed_single_product(product_id: str) -> None:
    """Embed (or re-embed) one product. Opens its own DB session — background-safe."""
    async with async_session() as db:
        result = await db.execute(
            text("""
                SELECT p.id::text AS id, p.name, p.description, p.sku,
                       p.brand, p.category, p.color, p.materials, p.tags
                FROM products p
                WHERE p.id = CAST(:product_id AS uuid)
                  AND p.is_active = true
            """),
            {"product_id": product_id},
        )
        row = result.mappings().one_or_none()

    if not row:
        logger.debug("embed_single_product: product %s not found or inactive", product_id)
        return

    row = dict(row)
    text_content = build_product_text(row)
    if not text_content.strip():
        logger.warning("embed_single_product: empty text for product %s", product_id)
        return

    async with async_session() as db:
        rag = RAGEngine(db)
        try:
            embedding = await rag.embed_text(text_content)
        except Exception as exc:
            logger.error("embed_single_product: failed to embed %s: %s", product_id, exc)
            return

        vec_str = "[" + ",".join(str(v) for v in embedding) + "]"
        await db.execute(
            text("""
                INSERT INTO market_embeddings
                    (id, product_id, embedding, model_version, computed_at)
                VALUES
                    (uuid_generate_v4(), CAST(:product_id AS uuid),
                     CAST(:embedding AS vector), :model_version, NOW())
                ON CONFLICT ON CONSTRAINT uq_market_embeddings_product_id
                DO UPDATE SET
                    embedding = EXCLUDED.embedding,
                    model_version = EXCLUDED.model_version,
                    computed_at = EXCLUDED.computed_at
            """),
            {
                "product_id": product_id,
                "embedding": vec_str,
                "model_version": MODEL_VERSION,
            },
        )
        await db.commit()
    logger.debug("embed_single_product: embedded product %s", product_id)


async def embed_all_shop_products(shop_id: uuid.UUID) -> int:
    """Batch-embed all active products for a shop. Returns count embedded."""
    async with async_session() as db:
        result = await db.execute(
            text("""
                SELECT p.id::text AS id, p.name, p.description, p.sku,
                       p.brand, p.category, p.color, p.materials, p.tags
                FROM products p
                LEFT JOIN market_embeddings me ON me.product_id = p.id
                WHERE p.shop_id = CAST(:shop_id AS uuid)
                  AND p.is_active = true
                  AND me.id IS NULL
                ORDER BY p.created_at
            """),
            {"shop_id": str(shop_id)},
        )
        rows = [dict(r) for r in result.mappings().all()]

    if not rows:
        return 0

    rag_instance_holder: list[RAGEngine] = []

    async def _get_rag(db: AsyncSession) -> RAGEngine:
        if not rag_instance_holder:
            rag_instance_holder.append(RAGEngine(db))
        return rag_instance_holder[0]

    count = 0
    for i in range(0, len(rows), BATCH_SIZE):
        batch = rows[i : i + BATCH_SIZE]
        async with async_session() as db:
            rag = RAGEngine(db)
            for row in batch:
                text_content = build_product_text(row)
                if not text_content.strip():
                    continue
                try:
                    embedding = await rag.embed_text(text_content)
                    vec_str = "[" + ",".join(str(v) for v in embedding) + "]"
                    await db.execute(
                        text("""
                            INSERT INTO market_embeddings
                                (id, product_id, embedding, model_version, computed_at)
                            VALUES
                                (uuid_generate_v4(), CAST(:product_id AS uuid),
                                 CAST(:embedding AS vector), :model_version, NOW())
                            ON CONFLICT ON CONSTRAINT uq_market_embeddings_product_id
                            DO UPDATE SET
                                embedding = EXCLUDED.embedding,
                                model_version = EXCLUDED.model_version,
                                computed_at = EXCLUDED.computed_at
                        """),
                        {
                            "product_id": row["id"],
                            "embedding": vec_str,
                            "model_version": MODEL_VERSION,
                        },
                    )
                    count += 1
                except Exception as exc:
                    logger.error("embed_all_shop_products: failed for %s: %s", row["id"], exc)
            await db.commit()
        await asyncio.sleep(0)

    logger.info("embed_all_shop_products: embedded %d products for shop %s", count, shop_id)
    return count


# ── Competitor embedding trigger ──────────────────────────────────────────────

async def embed_new_competitors() -> int:
    """Embed all un-embedded competitor products. Returns count embedded."""
    from backend.services.matching.service import embed_unembedded_competitors

    async with async_session() as db:
        rag = RAGEngine(db)
        try:
            count = await embed_unembedded_competitors(db, rag)
            logger.info("embed_new_competitors: embedded %d competitor products", count)
            return count
        except Exception as exc:
            logger.error("embed_new_competitors: failed: %s", exc)
            return 0


# ── Customer question summaries ────────────────────────────────────────────────

async def embed_customer_question_summaries(shop_id: uuid.UUID) -> int:
    """Embed customer question summaries grouped by product.

    For each product that has customer questions (chat messages mentioning it),
    builds a summary like:
      "Customers ask about [product name]: price_inquiry (5), complaint (2) | keywords: battery, warranty"
    and embeds it into knowledge_embeddings.
    """
    async with async_session() as db:
        # Questions grouped by product: join chat_conversations with products via analytics events
        result = await db.execute(
            text("""
                SELECT
                    p.id::text AS product_id,
                    p.name AS product_name,
                    p.sku,
                    COUNT(DISTINCT cc.id)::int AS question_count,
                    array_agg(DISTINCT cc.category) FILTER (WHERE cc.category IS NOT NULL) AS categories,
                    array_agg(DISTINCT kw) FILTER (WHERE kw IS NOT NULL) AS keywords
                FROM analytics_events ae
                JOIN products p ON p.id = ae.product_id
                JOIN chat_conversations cc ON cc.shop_id = ae.shop_id
                    AND cc.session_id = ae.session_id
                LEFT JOIN LATERAL (
                    SELECT jsonb_array_elements_text(COALESCE(cc.keywords, '[]'::jsonb)) AS kw
                ) kws ON true
                WHERE ae.shop_id = CAST(:shop_id AS uuid)
                  AND ae.event_type IN ('product_view', 'chat_message')
                  AND ae.product_id IS NOT NULL
                  AND ae.created_at >= NOW() - INTERVAL '90 days'
                GROUP BY p.id, p.name, p.sku
                HAVING COUNT(DISTINCT cc.id) > 0
                ORDER BY question_count DESC
                LIMIT 100
            """),
            {"shop_id": str(shop_id)},
        )
        rows = [dict(r) for r in result.mappings().all()]

    if not rows:
        return 0

    count = 0
    async with async_session() as db:
        rag = RAGEngine(db)
        for row in rows:
            categories = row.get("categories") or []
            keywords = (row.get("keywords") or [])[:8]
            cat_str = ", ".join(str(c).replace("_", " ") for c in categories if c) if categories else "general"
            kw_str = ", ".join(str(k) for k in keywords if k)

            summary = (
                f"Customers ask about {row['product_name']}"
                f" (SKU: {row['sku'] or 'N/A'}): {cat_str}"
                f" ({row['question_count']} conversations)"
            )
            if kw_str:
                summary += f" | keywords: {kw_str}"

            try:
                embedding = await rag.embed_text(summary)
                await _upsert_knowledge_embedding(
                    db,
                    shop_id,
                    "customer_questions",
                    uuid.UUID(row["product_id"]),
                    "product",
                    summary,
                    embedding,
                    {"product_name": row["product_name"], "question_count": row["question_count"]},
                )
                count += 1
            except Exception as exc:
                logger.error("embed_customer_question_summaries: product %s: %s", row["product_id"], exc)
        await db.commit()

    logger.info("embed_customer_question_summaries: embedded %d summaries for shop %s", count, shop_id)
    return count


# ── Campaign summaries ─────────────────────────────────────────────────────────

async def embed_campaigns(shop_id: uuid.UUID) -> int:
    """Embed campaign summaries into knowledge_embeddings."""
    async with async_session() as db:
        result = await db.execute(
            text("""
                SELECT id::text, name, type, status, budget::text AS budget,
                       config, results, starts_at::date::text AS starts_at
                FROM marketing_campaigns
                WHERE shop_id = CAST(:shop_id AS uuid)
                  AND status NOT IN ('cancelled')
                ORDER BY updated_at DESC
                LIMIT 50
            """),
            {"shop_id": str(shop_id)},
        )
        rows = [dict(r) for r in result.mappings().all()]

    if not rows:
        return 0

    count = 0
    async with async_session() as db:
        rag = RAGEngine(db)
        for row in rows:
            summary = _build_campaign_text(row)
            if not summary.strip():
                continue
            try:
                embedding = await rag.embed_text(summary)
                await _upsert_knowledge_embedding(
                    db,
                    shop_id,
                    "campaign",
                    uuid.UUID(row["id"]),
                    "campaign",
                    summary,
                    embedding,
                    {"name": row["name"], "status": row["status"]},
                )
                count += 1
            except Exception as exc:
                logger.error("embed_campaigns: campaign %s: %s", row["id"], exc)
        await db.commit()

    logger.info("embed_campaigns: embedded %d campaigns for shop %s", count, shop_id)
    return count


# ── Recommendation summaries ──────────────────────────────────────────────────

async def embed_recommendations(shop_id: uuid.UUID) -> int:
    """Embed AI recommendation summaries into knowledge_embeddings."""
    async with async_session() as db:
        result = await db.execute(
            text("""
                SELECT id::text, module, action, reason, confidence::text,
                       expected_impact, status
                FROM recommendations
                WHERE shop_id = CAST(:shop_id AS uuid)
                  AND status NOT IN ('rejected', 'expired')
                  AND created_at >= NOW() - INTERVAL '30 days'
                ORDER BY created_at DESC
                LIMIT 50
            """),
            {"shop_id": str(shop_id)},
        )
        rows = [dict(r) for r in result.mappings().all()]

    if not rows:
        return 0

    count = 0
    async with async_session() as db:
        rag = RAGEngine(db)
        for row in rows:
            summary = _build_recommendation_text(row)
            if not summary.strip():
                continue
            try:
                embedding = await rag.embed_text(summary)
                await _upsert_knowledge_embedding(
                    db,
                    shop_id,
                    "recommendation",
                    uuid.UUID(row["id"]),
                    "recommendation",
                    summary,
                    embedding,
                    {"module": row.get("module"), "status": row.get("status")},
                )
                count += 1
            except Exception as exc:
                logger.error("embed_recommendations: recommendation %s: %s", row["id"], exc)
        await db.commit()

    logger.info("embed_recommendations: embedded %d recommendations for shop %s", count, shop_id)
    return count


# ── Full knowledge refresh ─────────────────────────────────────────────────────

async def embed_all_knowledge(shop_id: uuid.UUID) -> dict[str, int]:
    """Run all knowledge embedding pipelines for a shop. Returns per-type counts."""
    q_count = await embed_customer_question_summaries(shop_id)
    c_count = await embed_campaigns(shop_id)
    r_count = await embed_recommendations(shop_id)
    return {
        "customer_questions": q_count,
        "campaigns": c_count,
        "recommendations": r_count,
    }
