"""RAG engine for business intelligence question-answering.

Uses Gemini models (with Ollama fallback) for generation and embeddings,
backed by pgvector for similarity search over market data.
"""

from __future__ import annotations

import logging
from typing import Any, TYPE_CHECKING
from uuid import UUID

import asyncio
import httpx

# import google.generativeai as genai  # Gemini — re-enable when switching back
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.rag.model_pool import ModelPool

if TYPE_CHECKING:
    from groq import AsyncGroq

logger = logging.getLogger(__name__)


class EmbeddingUnavailableError(RuntimeError):
    """Raised when embedding cannot be produced (rate-limited or API failure)."""


_pool: ModelPool | None = None
_st_model: Any | None = None  # fastembed TextEmbedding instance
_groq_client: "AsyncGroq | None" = None

ST_MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"  # ONNX backend via fastembed, 384-dim
OLLAMA_FALLBACK_MODEL = "llama3.2:3b"
LOCAL_RETRIEVAL_MODEL = "local-retrieval-fallback"


def _get_st_model() -> Any:
    global _st_model
    if _st_model is None:
        try:
            from fastembed import TextEmbedding
        except ModuleNotFoundError as exc:
            raise EmbeddingUnavailableError("The fastembed package is not installed") from exc
        _st_model = TextEmbedding(model_name=ST_MODEL_NAME)
    return _st_model


def _get_groq_client(api_key: str) -> "AsyncGroq":
    global _groq_client
    if not api_key:
        raise RuntimeError("GROQ_API_KEY is not configured")
    if _groq_client is None:
        try:
            from groq import AsyncGroq
        except ModuleNotFoundError as exc:
            raise RuntimeError("The groq package is not installed") from exc
        _groq_client = AsyncGroq(api_key=api_key)
    return _groq_client


def get_model_pool() -> ModelPool:
    global _pool
    if _pool is None:
        # genai.configure(api_key=get_settings().gemini_api_key)  # Gemini — re-enable when switching back
        _pool = ModelPool()
    return _pool


async def get_embedding_status(db: AsyncSession) -> dict:
    """Read-only diagnostic: verify stored embedding dimensions and row counts.

    Does not write, index, or modify any data.
    """
    result: dict = {
        "provider": "fastembed",
        "model": ST_MODEL_NAME,
        "expected_dimension": 384,
        "stored_dimension": None,
        "market_embeddings_count": 0,
        "knowledge_embeddings_count": 0,
        "dimension_compatible": False,
        "fastembed_available": False,
    }
    try:
        from fastembed import TextEmbedding  # noqa: F401
        result["fastembed_available"] = True
    except ModuleNotFoundError:
        pass

    try:
        row = (await db.execute(text(
            "SELECT vector_dims(embedding) AS dim "
            "FROM market_embeddings WHERE embedding IS NOT NULL LIMIT 1"
        ))).mappings().one_or_none()
        if row:
            result["stored_dimension"] = row["dim"]
            result["dimension_compatible"] = (row["dim"] == 384)
        count_row = (await db.execute(text(
            "SELECT COUNT(*) AS cnt FROM market_embeddings"
        ))).one()
        result["market_embeddings_count"] = count_row[0]
        try:
            kcount_row = (await db.execute(text(
                "SELECT COUNT(*) AS cnt FROM knowledge_embeddings"
            ))).one()
            result["knowledge_embeddings_count"] = kcount_row[0]
        except Exception:
            pass
    except Exception as exc:
        logger.warning("Embedding status check failed: %s", exc)
    return result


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
        """Generate a 384-dimensional embedding using sentence-transformers (local).

        Runs the CPU-bound encode in a thread pool so it doesn't block the event loop.
        """
        # --- Gemini embedding (re-enable when switching back) ---
        # model_name = self._pool.next_embedding_model()
        # if model_name == FALLBACK_MODEL:
        #     raise EmbeddingUnavailableError("Embedding models are rate-limited")
        # try:
        #     api_model = model_name if model_name.startswith("models/") else f"models/{model_name}"
        #     result = genai.embed_content(
        #         model=api_model,
        #         content=text_content,
        #         task_type="retrieval_document",
        #         output_dimensionality=self._settings.embedding_dimension,
        #     )
        #     return result["embedding"]
        # except Exception as e:
        #     logger.error("Embedding failed with %s: %s", model_name, e)
        #     raise EmbeddingUnavailableError(f"Embedding API error: {e}") from e
        # --------------------------------------------------------
        try:
            model = _get_st_model()
            loop = asyncio.get_running_loop()
            embedding: list[float] = await loop.run_in_executor(
                None, lambda: next(model.embed([text_content])).tolist()
            )
            return embedding
        except Exception as e:
            logger.error("sentence-transformers embedding failed: %s", e)
            raise EmbeddingUnavailableError(f"Local embedding error: {e}") from e

    async def retrieve(
        self,
        query_embedding: list[float],
        *,
        top_k: int | None = None,
        shop_id: UUID | None = None,
        include_knowledge: bool = False,
    ) -> list[dict[str, Any]]:
        """Retrieve the top-k most similar products from the vector store.

        When include_knowledge=True (admin mode), also retrieves up to 3 knowledge
        chunks (customer question summaries, campaigns, recommendations) and appends
        them to the result with a 'content_type' key for the generate() step.
        """
        k = top_k or self._settings.rag_top_k
        vec_str = "[" + ",".join(str(v) for v in query_embedding) + "]"

        if shop_id:
            sql = text("""
                SELECT
                    p.id::text AS id,
                    p.name,
                    p.description,
                    p.description_bn,
                    p.price::text AS price,
                    p.previous_price::text AS previous_price,
                    p.sku,
                    p.unit,
                    p.tags,
                    me.embedding <=> CAST(:query_vec AS vector) AS distance
                FROM market_embeddings me
                JOIN products p ON p.id = me.product_id
                WHERE p.is_active = true
                  AND p.shop_id = CAST(:shop_id_val AS uuid)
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
                    p.description_bn,
                    p.price::text AS price,
                    p.previous_price::text AS previous_price,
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
        items = [dict(row) for row in result.mappings().all()]

        if include_knowledge and shop_id:
            try:
                know_result = await self._db.execute(
                    text("""
                        SELECT
                            id::text AS id,
                            content_type,
                            content_summary AS name,
                            content_summary AS description,
                            ref_type AS sku,
                            NULL AS description_bn,
                            NULL AS price,
                            NULL AS previous_price,
                            NULL AS unit,
                            NULL AS tags,
                            embedding <=> CAST(:query_vec AS vector) AS distance
                        FROM knowledge_embeddings
                        WHERE shop_id = CAST(:shop_id_val AS uuid)
                          AND embedding IS NOT NULL
                        ORDER BY distance
                        LIMIT 3
                    """),
                    {"query_vec": vec_str, "shop_id_val": str(shop_id)},
                )
                items.extend(dict(row) for row in know_result.mappings().all())
            except Exception as exc:
                logger.warning("knowledge_embeddings retrieval failed (table may not exist yet): %s", exc)

        return items

    async def _get_sales_context(self, shop_id: UUID) -> str:
        """Return a plain-text summary of the last 30 days of orders for the shop."""
        try:
            summary_result = await self._db.execute(
                text("""
                    SELECT
                        COUNT(*)::int                                               AS total_orders,
                        COALESCE(SUM(total), 0)::numeric(12,2)                     AS total_revenue,
                        COUNT(CASE WHEN status = 'delivered'  THEN 1 END)::int     AS delivered,
                        COUNT(CASE WHEN status = 'pending'    THEN 1 END)::int     AS pending,
                        COUNT(CASE WHEN status = 'confirmed'  THEN 1 END)::int     AS confirmed,
                        COUNT(CASE WHEN status = 'shipped'    THEN 1 END)::int     AS shipped,
                        COUNT(CASE WHEN status = 'cancelled'  THEN 1 END)::int     AS cancelled,
                        COUNT(CASE WHEN payment_status = 'paid' THEN 1 END)::int   AS paid_orders,
                        MAX(created_at)                                             AS last_order_at
                    FROM orders
                    WHERE shop_id = CAST(:shop_id AS uuid)
                      AND created_at >= NOW() - INTERVAL '30 days'
                """),
                {"shop_id": str(shop_id)},
            )
            summary = dict(summary_result.mappings().one())

            recent_result = await self._db.execute(
                text("""
                    SELECT
                        o.order_number,
                        o.status,
                        o.payment_status,
                        o.total::numeric(12,2) AS total,
                        o.created_at::date     AS order_date,
                        c.name                 AS customer_name
                    FROM orders o
                    LEFT JOIN customers c ON c.id = o.customer_id
                    WHERE o.shop_id = CAST(:shop_id AS uuid)
                    ORDER BY o.created_at DESC
                    LIMIT 10
                """),
                {"shop_id": str(shop_id)},
            )
            recent = [dict(r) for r in recent_result.mappings().all()]

            lines = [
                "=== Sales Data (last 30 days) ===",
                f"Total orders: {summary['total_orders']}",
                f"Total revenue: {summary['total_revenue']} BDT",
                f"Paid orders: {summary['paid_orders']}",
                f"Status breakdown — delivered: {summary['delivered']}, confirmed: {summary['confirmed']}, "
                f"shipped: {summary['shipped']}, pending: {summary['pending']}, cancelled: {summary['cancelled']}",
            ]
            if summary["last_order_at"]:
                lines.append(f"Most recent order: {summary['last_order_at']}")

            if recent:
                lines.append("\nRecent orders (newest first):")
                for order in recent:
                    customer = order["customer_name"] or "Guest"
                    lines.append(
                        f"  {order['order_number']} | {order['order_date']} | {customer} | "
                        f"{order['total']} BDT | {order['status']} / {order['payment_status']}"
                    )
            return "\n".join(lines)
        except Exception as e:
            logger.warning("Failed to fetch sales context: %s", e)
            return ""

    async def _get_intelligence_context(self, shop_id: UUID) -> str:
        """Return admin-only demand signals from analytics and customer conversations."""
        try:
            top_views = await self._db.execute(
                text("""
                    SELECT p.name, COUNT(ae.id)::int AS views
                    FROM analytics_events ae
                    JOIN products p ON p.id = ae.product_id
                    WHERE ae.shop_id = CAST(:shop_id AS uuid)
                      AND ae.event_type = 'product_view'
                      AND ae.product_id IS NOT NULL
                      AND ae.created_at >= NOW() - INTERVAL '30 days'
                    GROUP BY p.name
                    ORDER BY views DESC
                    LIMIT 5
                """),
                {"shop_id": str(shop_id)},
            )
            searches = await self._db.execute(
                text("""
                    SELECT LOWER(TRIM(metadata->>'query')) AS query, COUNT(*)::int AS count
                    FROM analytics_events
                    WHERE shop_id = CAST(:shop_id AS uuid)
                      AND event_type = 'search'
                      AND metadata ? 'query'
                      AND NULLIF(TRIM(metadata->>'query'), '') IS NOT NULL
                      AND created_at >= NOW() - INTERVAL '30 days'
                    GROUP BY LOWER(TRIM(metadata->>'query'))
                    ORDER BY count DESC
                    LIMIT 5
                """),
                {"shop_id": str(shop_id)},
            )
            questions = await self._db.execute(
                text("""
                    SELECT m.content
                    FROM chat_messages m
                    JOIN chat_conversations c ON c.id = m.conversation_id
                    WHERE c.shop_id = CAST(:shop_id AS uuid)
                      AND m.role = 'customer'
                    ORDER BY m.created_at DESC
                    LIMIT 5
                """),
                {"shop_id": str(shop_id)},
            )
            lines = ["=== Customer Demand Signals (last 30 days) ==="]
            viewed_rows = top_views.mappings().all()
            if viewed_rows:
                lines.append("Top viewed products:")
                for row in viewed_rows:
                    lines.append(f"  {row['name']} | views: {row['views']}")
            search_rows = searches.mappings().all()
            if search_rows:
                lines.append("Top searches:")
                for row in search_rows:
                    lines.append(f"  {row['query']} | searches: {row['count']}")
            question_rows = questions.mappings().all()
            if question_rows:
                lines.append("Recent customer questions:")
                for row in question_rows:
                    lines.append(f"  {(row['content'] or '')[:180]}")

            # Conversation category breakdown
            cat_rows = await self._db.execute(
                text("""
                    SELECT
                        COALESCE(category, 'uncategorized') AS category,
                        COUNT(*)::int AS count
                    FROM chat_conversations
                    WHERE shop_id = CAST(:shop_id AS uuid)
                      AND created_at >= NOW() - INTERVAL '30 days'
                      AND category IS NOT NULL
                    GROUP BY category
                    ORDER BY count DESC
                """),
                {"shop_id": str(shop_id)},
            )
            cat_data = cat_rows.mappings().all()
            if cat_data:
                lines.append("Customer inquiry categories (last 30 days):")
                for row in cat_data:
                    lines.append(f"  {row['category'].replace('_', ' ')}: {row['count']} conversations")

            # Top conversation keywords
            kw_rows = await self._db.execute(
                text("""
                    SELECT kw, COUNT(*)::int AS cnt
                    FROM chat_conversations,
                         jsonb_array_elements_text(COALESCE(keywords, '[]'::jsonb)) AS kw
                    WHERE shop_id = CAST(:shop_id AS uuid)
                      AND created_at >= NOW() - INTERVAL '30 days'
                    GROUP BY kw
                    ORDER BY cnt DESC
                    LIMIT 8
                """),
                {"shop_id": str(shop_id)},
            )
            kw_data = kw_rows.mappings().all()
            if kw_data:
                lines.append("Top customer keywords (from chat):")
                for row in kw_data:
                    lines.append(f"  {row['kw']} ({row['cnt']}x)")

            return "\n".join(lines) if len(lines) > 1 else ""
        except Exception as e:
            logger.warning("Failed to fetch intelligence context: %s", e)
            return ""

    async def generate(self, prompt: str, context: list[dict[str, Any]], *, customer_mode: bool = False, sales_context: str = "", history: list[dict[str, str]] | None = None, language: str = "en") -> tuple[str, str]:
        """Generate an answer given a question and retrieved context.

        Returns:
            Tuple of (answer_text, model_used).
        """
        if not context:
            context_block = "No matching products found in catalog."
        else:
            product_lines = []
            knowledge_lines = []
            for i, item in enumerate(context, 1):
                if item.get("content_type"):
                    # Knowledge chunk (customer questions, campaign, recommendation)
                    knowledge_lines.append(f"- [{item['content_type'].replace('_', ' ').title()}] {item.get('name', '')}")
                    continue
                tags = ", ".join(item["tags"]) if item.get("tags") else ""
                desc_key = "description_bn" if language == "bn" else "description"
                desc = (item.get(desc_key) or item.get("description") or "")[:120]
                prev = item.get("previous_price")
                price_str = f"{item.get('price', 'N/A')} BDT"
                if prev and prev != item.get("price"):
                    price_str += f" (was {prev} BDT — ON SALE)"
                line = (
                    f"{len(product_lines) + 1}. {item['name']}"
                    f" | SKU: {item.get('sku') or 'N/A'}"
                    f" | Price: {price_str}"
                )
                if desc:
                    line += f" | {desc}"
                if tags:
                    line += f" | Tags: {tags}"
                product_lines.append(line)

            context_block = "\n".join(product_lines) if product_lines else "No matching products found in catalog."
            if knowledge_lines:
                context_block += "\n\n=== Additional Intelligence Context ===\n" + "\n".join(knowledge_lines)

        if customer_mode:
            lang_instruction = (
                "গ্রাহক বাংলায় কথা বলছেন। আপনাকে অবশ্যই সম্পূর্ণ বাংলায় (বাংলা লিপিতে) উত্তর দিতে হবে। "
                "স্বাভাবিক, সহজ বাংলা ব্যবহার করুন।\n\n"
            ) if language == "bn" else ""
            full_prompt = (
                f"{lang_instruction}"
                "You are a helpful customer service assistant for a shop.\n"
                "Use the product catalog below to answer the customer's question.\n"
                "Be friendly and concise.\n"
                "RULES:\n"
                "- Only answer questions about products, prices, availability, or discounts.\n"
                "- If a customer asks about 'sales' or 'deals', interpret this as discount promotions. "
                "Check whether any products are marked ON SALE in the catalog and mention those specifically.\n"
                "- Never discuss shop revenue, order counts, or internal business metrics — those are not available to you.\n"
                "- If a product is not in the catalog, say it is not available.\n\n"
                f"Available Products:\n{context_block}\n\n"
                f"Customer Question: {prompt}\n\n"
                "Answer:"
            )
        else:
            sales_section = f"\n\n{sales_context}" if sales_context else ""
            full_prompt = (
                "You are a business advisor for a Bangladeshi SME shop owner.\n"
                "Use the product catalog and sales data below to answer the question.\n"
                "If the data does not contain enough information, say so clearly.\n\n"
                f"Product Catalog:\n{context_block}"
                f"{sales_section}\n\n"
                f"Question: {prompt}\n\n"
                "Answer in clear, actionable language:"
            )

        # Gemini generation disabled — re-enable by restoring GENERATION_MODELS and
        # uncommenting the genai block below, then changing fallback back to _generate_ollama.
        # model_name = self._pool.next_generation_model()
        # if model_name != FALLBACK_MODEL:
        #     try:
        #         model = genai.GenerativeModel(model_name)
        #         response = model.generate_content(full_prompt)
        #         return response.text, model_name
        #     except Exception as e:
        #         logger.error("Generation failed with %s: %s", model_name, e)

        groq_answer = await self._generate_groq(full_prompt, history=history or [])
        if groq_answer:
            return groq_answer, self._settings.groq_model

        ollama_answer = await self._generate_ollama(full_prompt)
        if ollama_answer:
            return ollama_answer, OLLAMA_FALLBACK_MODEL

        return self._generate_local_fallback(context, customer_mode=customer_mode), LOCAL_RETRIEVAL_MODEL

    async def _generate_groq(self, prompt: str, history: list[dict[str, str]] | None = None) -> str | None:
        try:
            client = _get_groq_client(self._settings.groq_api_key)
            # Include up to last 6 turns of history so the model doesn't repeat itself.
            prior = [{"role": m["role"], "content": m["content"]} for m in (history or [])[-6:]]
            messages = prior + [{"role": "user", "content": prompt}]
            response = await client.chat.completions.create(
                model=self._settings.groq_model,
                messages=messages,
                max_tokens=1024,
            )
            return response.choices[0].message.content or "No answer generated."
        except Exception as e:
            logger.error("Groq generation failed: %s", e)
            return None

    # Ollama fallback — kept for reference if Ollama is available locally
    # async def _generate_ollama(self, prompt: str) -> str:
    #     try:
    #         async with httpx.AsyncClient(timeout=30) as client:
    #             resp = await client.post(
    #                 f"{self._settings.ollama_base_url}/api/generate",
    #                 json={"model": "llama3", "prompt": prompt, "stream": False},
    #             )
    #             return resp.json().get("response", "Unable to generate answer.")
    #     except Exception as e:
    #         logger.error("Ollama fallback failed: %s", e)
    #         return "AI generation temporarily unavailable."

    async def _generate_ollama(self, prompt: str) -> str | None:
        try:
            async with httpx.AsyncClient(timeout=45) as client:
                resp = await client.post(
                    f"{self._settings.ollama_base_url}/api/generate",
                    json={"model": OLLAMA_FALLBACK_MODEL, "prompt": prompt, "stream": False},
                )
                resp.raise_for_status()
                data = resp.json()
                answer = data.get("response")
                return answer if isinstance(answer, str) and answer.strip() else None
        except Exception as e:
            logger.error("Ollama fallback failed: %s", e)
            return None

    def _generate_local_fallback(self, context: list[dict[str, Any]], *, customer_mode: bool) -> str:
        if not context:
            if customer_mode:
                return (
                    "I could not find a matching product in the current catalog. "
                    "Please try a different product name or ask about another item."
                )
            return (
                "I could not find matching catalog data for that question. "
                "Try asking about a specific product, category, stock level, or price range."
            )

        if customer_mode:
            lines = ["I found these matching products in the catalog:"]
        else:
            lines = ["Here are the most relevant catalog matches I found:"]

        for item in context[:5]:
            name = item.get("name") or "Unnamed product"
            price = item.get("price") or "N/A"
            sku = item.get("sku") or "N/A"
            desc = (item.get("description") or "").strip()
            line = f"- {name} - {price} BDT, SKU {sku}"
            if desc:
                line += f". {desc[:140]}"
            lines.append(line)

        if customer_mode:
            lines.append("Prices and stock are confirmed during checkout.")
        else:
            lines.append("Groq and Ollama were unavailable, so this answer is based directly on retrieved catalog matches.")

        return "\n".join(lines)

    @staticmethod
    def _detect_bangla(text: str) -> bool:
        """Return True if the text contains Bengali Unicode characters."""
        return any("ঀ" <= ch <= "৿" for ch in text)

    async def query(
        self,
        question: str,
        *,
        top_k: int | None = None,
        shop_id: UUID | None = None,
        customer_mode: bool = False,
        history: list[dict[str, str]] | None = None,
        language: str = "en",
    ) -> dict[str, Any]:
        """End-to-end RAG query: embed -> retrieve -> generate."""
        # Auto-upgrade to Bangla if the user's question contains Bengali script,
        # regardless of the locale preference sent by the frontend.
        if language != "bn" and self._detect_bangla(question):
            language = "bn"
        embedding = await self.embed_text(question)
        context = await self.retrieve(
            embedding,
            top_k=top_k,
            shop_id=shop_id,
            include_knowledge=(shop_id is not None and not customer_mode),
        )
        sales_context = ""
        if shop_id and not customer_mode:
            sales_context = await self._get_sales_context(shop_id)
            intelligence_context = await self._get_intelligence_context(shop_id)
            if intelligence_context:
                sales_context = f"{sales_context}\n\n{intelligence_context}" if sales_context else intelligence_context
        answer, model_used = await self.generate(
            question, context,
            customer_mode=customer_mode,
            sales_context=sales_context,
            history=history or [],
            language=language,
        )
        return {
            "answer": answer,
            "sources": [row["id"] for row in context],
            "sources_skus": [
                row["sku"] for row in context
                if row.get("sku") and not row.get("content_type")
            ],
            "model_used": model_used,
        }
