"""
ChromaDB local vector store — seeded from mockdarazdataset.json.

Two collections:
  pricing_context  — competitor prices, market stats (for Opportunity zone)
  marketing_context — ad templates, trend snippets (for Critical zone)
"""
import json
import os
import logging
from typing import List, Dict, Any

import chromadb
from chromadb.utils import embedding_functions

logger = logging.getLogger(__name__)

_DATASET_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "mockdarazdataset.json")
)
_CHROMA_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "chroma_data")
)

# ---------------------------------------------------------------------------
# Ad copy templates seeded into marketing_context
# ---------------------------------------------------------------------------
_AD_TEMPLATES = [
    {
        "id": "tmpl-001",
        "text": (
            "FLASH SALE ALERT! [Product] now at [Price] BDT — "
            "50% off for 24 hours only. Order now and get FREE delivery. "
            "CTA: Shop Now → [URL]"
        ),
        "tags": "flash sale discount urgency",
    },
    {
        "id": "tmpl-002",
        "text": (
            "Why pay more? Get [Product] at the BEST price in Bangladesh. "
            "Competitors charge [CompetitorPrice] — we charge [OurPrice]. "
            "CTA: Claim Your Deal"
        ),
        "tags": "price comparison value",
    },
    {
        "id": "tmpl-003",
        "text": (
            "LIMITED STOCK: [Product] selling fast! "
            "Join 500+ happy customers. Rated ⭐⭐⭐⭐⭐ "
            "CTA: Buy Before It's Gone"
        ),
        "tags": "scarcity social proof",
    },
    {
        "id": "tmpl-004",
        "text": (
            "🛒 [Category] Deal of the Week! [Product] at [Price] BDT. "
            "Perfect for [Audience]. Free delivery across Bangladesh. "
            "CTA: Order Today"
        ),
        "tags": "weekly deal category audience",
    },
    {
        "id": "tmpl-005",
        "text": (
            "Don't miss out — [Product] is trending in [Category]! "
            "Get yours before stock runs out. "
            "CTA: Shop the Trend"
        ),
        "tags": "trending FOMO category",
    },
]

_TREND_SNIPPETS = [
    {"id": "trend-001", "text": "Electronics demand in BD up 23% this Eid season. Mobile phones top category.", "tags": "electronics trend eid"},
    {"id": "trend-002", "text": "Grocery online orders surged 40% post-Ramadan. Oil and rice top sellers.", "tags": "grocery trend ramadan"},
    {"id": "trend-003", "text": "Fast fashion demand rising 18% among 18-30 demographic in Dhaka.", "tags": "clothing fashion trend youth"},
    {"id": "trend-004", "text": "Home appliances category growing at 15% MoM driven by WFH demand.", "tags": "home_appliances trend wfh"},
    {"id": "trend-005", "text": "Skincare and beauty products seeing 30% YoY growth, driven by social media influence.", "tags": "health_beauty trend skincare"},
    {"id": "trend-006", "text": "Price-sensitive shoppers comparing 3+ shops before buying electronics. Competitive pricing key.", "tags": "electronics price sensitivity"},
    {"id": "trend-007", "text": "Consumers prefer bundled deals over individual discounts in grocery category.", "tags": "grocery bundle discount"},
]


# ---------------------------------------------------------------------------
# Tier 1 — Embedding models (200 req/day total)
#   Primary:   gemini-embedding-exp-03-07  (Embedding 2 — 100/day)
#   Secondary: text-embedding-004           (Embedding 1 — 100/day)
# ---------------------------------------------------------------------------
_EMBEDDING_MODELS = [
    "models/gemini-embedding-exp-03-07",  # Gemini Embedding 2 primary
    "models/text-embedding-004",           # Gemini Embedding 1 fallback
]


def _get_embedding_function() -> embedding_functions.GoogleGenerativeAiEmbeddingFunction:
    api_key = os.getenv("GEMINI_API_KEY", "")
    # Try primary, fall back to secondary on any error at ChromaDB collection time
    for model in _EMBEDDING_MODELS:
        try:
            ef = embedding_functions.GoogleGenerativeAiEmbeddingFunction(
                api_key=api_key,
                model_name=model,
            )
            return ef
        except Exception as e:
            logger.warning(f"[ChromaStore] Embedding model {model} failed: {e}, trying next")
    raise RuntimeError("All embedding models failed")


def _get_client() -> chromadb.PersistentClient:
    return chromadb.PersistentClient(path=_CHROMA_DIR)


def seed_collections() -> None:
    """
    Seed ChromaDB with mock Daraz data + ad templates.
    Safe to call multiple times — skips existing documents.
    """
    client = _get_client()
    ef = _get_embedding_function()

    pricing_col = client.get_or_create_collection(
        "pricing_context", embedding_function=ef
    )
    marketing_col = client.get_or_create_collection(
        "marketing_context", embedding_function=ef
    )

    # Load mock dataset
    with open(_DATASET_PATH, "r", encoding="utf-8") as f:
        dataset: Dict[str, List[Dict[str, Any]]] = json.load(f)

    # --- Seed pricing_context: competitor products ---
    existing_ids = set(pricing_col.get()["ids"])
    docs, ids, metas = [], [], []
    for category, items in dataset.items():
        for i, item in enumerate(items):
            doc_id = f"comp-{category}-{i}"
            if doc_id in existing_ids:
                continue
            text = (
                f"Product: {item['name']} | Price: {item['price']} BDT | "
                f"Original: {item.get('original_price', item['price'])} BDT | "
                f"Seller: {item.get('seller', 'Unknown')} | Category: {category} | "
                f"Platform: {item.get('platform', 'Daraz')}"
            )
            docs.append(text)
            ids.append(doc_id)
            metas.append({
                "category": category,
                "price": float(item["price"]),
                "name": item["name"],
                "seller": item.get("seller", ""),
                "url": item.get("url", ""),
            })

    if docs:
        pricing_col.add(documents=docs, ids=ids, metadatas=metas)
        logger.info(f"[ChromaStore] Seeded {len(docs)} products into pricing_context")

    # --- Seed marketing_context: templates + trend snippets ---
    existing_ids = set(marketing_col.get()["ids"])
    docs, ids, metas = [], [], []

    for tmpl in _AD_TEMPLATES:
        if tmpl["id"] not in existing_ids:
            docs.append(tmpl["text"])
            ids.append(tmpl["id"])
            metas.append({"type": "template", "tags": tmpl["tags"]})

    for snip in _TREND_SNIPPETS:
        if snip["id"] not in existing_ids:
            docs.append(snip["text"])
            ids.append(snip["id"])
            metas.append({"type": "trend", "tags": snip["tags"]})

    if docs:
        marketing_col.add(documents=docs, ids=ids, metadatas=metas)
        logger.info(f"[ChromaStore] Seeded {len(docs)} items into marketing_context")


def retrieve_pricing_context(product_name: str, category: str | None, n: int = 5) -> List[str]:
    """MMR retrieval from pricing_context collection."""
    client = _get_client()
    ef = _get_embedding_function()
    col = client.get_or_create_collection("pricing_context", embedding_function=ef)

    where = {"category": category} if category else None
    query = f"{product_name} price competitor market"

    try:
        results = col.query(
            query_texts=[query],
            n_results=min(n, col.count()),
            where=where,
            include=["documents", "metadatas", "distances"],
        )
        return results["documents"][0] if results["documents"] else []
    except Exception as e:
        logger.warning(f"[ChromaStore] pricing retrieval failed: {e}")
        return []


def retrieve_marketing_context(product_name: str, category: str | None, n: int = 5) -> List[str]:
    """MMR retrieval from marketing_context collection."""
    client = _get_client()
    ef = _get_embedding_function()
    col = client.get_or_create_collection("marketing_context", embedding_function=ef)

    query = f"{product_name} {category or ''} campaign ad marketing"

    try:
        results = col.query(
            query_texts=[query],
            n_results=min(n, col.count()),
            include=["documents", "metadatas", "distances"],
        )
        return results["documents"][0] if results["documents"] else []
    except Exception as e:
        logger.warning(f"[ChromaStore] marketing retrieval failed: {e}")
        return []
