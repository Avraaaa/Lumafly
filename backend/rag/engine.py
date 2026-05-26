"""RAG engine for business intelligence question-answering.

Uses Gemini models (with Ollama fallback) for generation and embeddings,
backed by pgvector for similarity search over market data.
"""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

import google.generativeai as genai
import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.rag.model_pool import ModelPool, FALLBACK_MODEL

logger = logging.getLogger(__name__)


class EmbeddingUnavailableError(RuntimeError):
    """Raised when embedding cannot be produced (rate-limited or API failure)."""


_pool: ModelPool | None = None


def get_model_pool() -> ModelPool:
    global _pool
    if _pool is None:
        settings = get_settings()
        genai.configure(api_key=settings.gemini_api_key)
        _pool = ModelPool()
    return _pool


class RAGEngine:
    """Retrieval-Augmented Generation engine.

    Orchestrates the embed -> retrieve -> generate pipeline for
    answering free-form business questions against market intelligence data.
    """

    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._pool = get_model_pool()
        self._settings = get_settings()

    async def embed_text(self, text_content: str) -> list[float]:
        """Generate a 256-dimensional embedding vector for the given text.

        Raises EmbeddingUnavailableError if the embedding cannot be produced,
        so callers can surface a clear error rather than proceeding with a zero vector.
        """
        model_name = self._pool.next_embedding_model()
        if model_name == FALLBACK_MODEL:
            raise EmbeddingUnavailableError("Embedding models are rate-limited")

        try:
            api_model = model_name if model_name.startswith("models/") else f"models/{model_name}"
            result = genai.embed_content(
                model=api_model,
                content=text_content,
                task_type="retrieval_document",
                output_dimensionality=self._settings.embedding_dimension,
            )
            return result["embedding"]
        except Exception as e:
            logger.error("Embedding failed with %s: %s", model_name, e)
            raise EmbeddingUnavailableError(f"Embedding API error: {e}") from e

    async def retrieve(
        self,
        query_embedding: list[float],
        *,
        top_k: int | None = None,
        shop_id: UUID | None = None,
    ) -> list[dict[str, Any]]:
        """Retrieve the top-k most similar products from the vector store."""
        k = top_k or self._settings.rag_top_k
        vec_str = "[" + ",".join(str(v) for v in query_embedding) + "]"

        if shop_id:
            sql = text("""
                SELECT
                    p.id::text AS id,
                    p.name,
                    p.description,
                    p.price::text AS price,
                    p.sku,
                    p.unit,
                    p.tags,
                    me.embedding <=> CAST(:query_vec AS vector) AS distance
                FROM market_embeddings me
                JOIN products p ON p.id = me.product_id
                WHERE p.is_active = true
                  AND p.shop_id = :shop_id_val::uuid
                ORDER BY distance
                LIMIT :top_k
            """)
            params: dict = {"query_vec": vec_str, "shop_id_val": str(shop_id), "top_k": k}
        else:
            sql = text("""
                SELECT
                    p.id::text AS id,
                    p.name,
                    p.description,
                    p.price::text AS price,
                    p.sku,
                    p.unit,
                    p.tags,
                    me.embedding <=> CAST(:query_vec AS vector) AS distance
                FROM market_embeddings me
                JOIN products p ON p.id = me.product_id
                WHERE p.is_active = true
                ORDER BY distance
                LIMIT :top_k
            """)
            params = {"query_vec": vec_str, "top_k": k}

        result = await self._db.execute(sql, params)
        return [dict(row) for row in result.mappings().all()]

    async def generate(self, prompt: str, context: list[dict[str, Any]], *, customer_mode: bool = False) -> tuple[str, str]:
        """Generate an answer given a question and retrieved context.

        Returns:
            Tuple of (answer_text, model_used).
        """
        if not context:
            context_block = "No matching products found in catalog."
        else:
            lines = []
            for i, item in enumerate(context, 1):
                tags = ", ".join(item["tags"]) if item.get("tags") else ""
                desc = (item.get("description") or "")[:120]
                line = (
                    f"{i}. {item['name']}"
                    f" | SKU: {item.get('sku') or 'N/A'}"
                    f" | Price: {item.get('price', 'N/A')} BDT"
                )
                if desc:
                    line += f" | {desc}"
                if tags:
                    line += f" | Tags: {tags}"
                lines.append(line)
            context_block = "\n".join(lines)

        if customer_mode:
            full_prompt = (
                "You are a helpful customer service assistant for a shop.\n"
                "Use the product catalog below to answer the customer's question.\n"
                "Be friendly and concise. If a product is not in the catalog, say it's not available.\n\n"
                f"Available Products:\n{context_block}\n\n"
                f"Customer Question: {prompt}\n\n"
                "Answer:"
            )
        else:
            full_prompt = (
                "You are a business advisor for a Bangladeshi SME shop owner.\n"
                "Use the following product catalog context to answer the question.\n"
                "If the context does not contain enough information, say so clearly.\n\n"
                f"Product Catalog:\n{context_block}\n\n"
                f"Question: {prompt}\n\n"
                "Answer in clear, actionable language:"
            )

        model_name = self._pool.next_generation_model()
        if model_name == FALLBACK_MODEL:
            return await self._generate_ollama(full_prompt), FALLBACK_MODEL

        try:
            model = genai.GenerativeModel(model_name)
            response = model.generate_content(full_prompt)
            return response.text, model_name
        except Exception as e:
            logger.error("Generation failed with %s: %s", model_name, e)
            return await self._generate_ollama(full_prompt), FALLBACK_MODEL

    async def _generate_ollama(self, prompt: str) -> str:
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                resp = await client.post(
                    f"{self._settings.ollama_base_url}/api/generate",
                    json={"model": "llama3", "prompt": prompt, "stream": False},
                )
                return resp.json().get("response", "Unable to generate answer.")
        except Exception as e:
            logger.error("Ollama fallback failed: %s", e)
            return "AI generation temporarily unavailable."

    async def query(
        self,
        question: str,
        *,
        top_k: int | None = None,
        shop_id: UUID | None = None,
        customer_mode: bool = False,
    ) -> dict[str, Any]:
        """End-to-end RAG query: embed -> retrieve -> generate."""
        embedding = await self.embed_text(question)
        context = await self.retrieve(embedding, top_k=top_k, shop_id=shop_id)
        answer, model_used = await self.generate(question, context, customer_mode=customer_mode)
        return {
            "answer": answer,
            "sources": [row["id"] for row in context],
            "model_used": model_used,
        }
