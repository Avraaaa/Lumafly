"""
Marketing-RAG chain — triggered on Critical zone (>40% variance).

Retrieves ad templates + trend snippets from ChromaDB, builds a few-shot
prompt, calls Gemini (via llm_client round-robin), parses campaign draft.

Output schema:
  { "headline": str, "body": str, "cta": str, "explanation": str }
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from services.rag.llm_client import generate
from services.rag.chroma_store import retrieve_marketing_context

logger = logging.getLogger(__name__)

_SYSTEM_PROMPT = """\
You are a marketing copywriter for a small Bangladeshi e-commerce shop.
Your job is to write a ready-to-post social media campaign for a product \
that is critically overpriced vs. competitors.

Rules:
- Respond ONLY in valid JSON with exactly four fields: \
"headline", "body", "cta", "explanation"
- "headline": punchy title (max 10 words)
- "body": campaign body text (max 40 words), Bangla-friendly tone
- "cta": call-to-action phrase (max 6 words)
- "explanation": one sentence why this campaign should convert (max 20 words)
- Do NOT add any text outside the JSON

Few-shot examples:

Example 1 — Electronics overpriced vs market:
{"headline": "Best Price on Infinix Hot 60i — Today Only!",
 "body": "Stop overpaying! Get the Infinix Hot 60i for just 13,500 BDT — 10% below market average. Free delivery in Dhaka. Limited stock!",
 "cta": "Order Now & Save Big",
 "explanation": "Price anchoring against market average drives urgency and perceived savings."}

Example 2 — Clothing critically overpriced:
{"headline": "Denim Jeans Flash Sale — 40% Off Market Price",
 "body": "We're slashing prices on our Denim Jeans! Now at 900 BDT vs 1,500 elsewhere. Style meets savings — grab yours today.",
 "cta": "Claim Your Discount",
 "explanation": "Explicit competitor comparison builds trust and FOMO, boosting conversion."}
"""


def _build_prompt(
    product_name: str,
    sme_price: float,
    variance_pct: float,
    market_avg: float,
    category: Optional[str],
    context_chunks: List[str],
) -> str:
    context_block = "\n".join(f"- {c}" for c in context_chunks) or "No trend data available."
    return f"""{_SYSTEM_PROMPT}

[CONTEXT]
{context_block}

[TASK]
Product: {product_name}
Category: {category or "general"}
Current SME price: {sme_price} BDT
Market average: {market_avg} BDT
Variance from market: {variance_pct:+.1f}% (positive = SME more expensive — CRITICAL overpricing)

Write a campaign to drive sales. Respond with JSON only:"""


def _parse_json(raw: str) -> Dict[str, Any]:
    """Extract JSON even if LLM wraps it in markdown fences."""
    cleaned = re.sub(r"```(?:json)?", "", raw).strip().strip("`").strip()
    match = re.search(r"\{.*?\}", cleaned, re.DOTALL)
    if not match:
        raise ValueError(f"No JSON found in LLM output: {raw[:200]}")
    return json.loads(match.group())


async def run_marketing_rag(
    product_name: str,
    sme_price: float,
    variance_pct: float,
    market_avg: float,
    category: Optional[str] = None,
    competitors: Optional[List[Dict]] = None,
) -> Dict[str, Any]:
    """
    Run marketing RAG for a Critical-zone product.

    Returns:
        {
          "headline": str,
          "body": str,
          "cta": str,
          "explanation": str,
          "model_used": str,
          "context_chunks": list[str],
        }
    """
    context_chunks = retrieve_marketing_context(product_name, category, n=5)

    # Inject top competitor as extra context
    if competitors:
        context_chunks.insert(
            0,
            f"Top competitor: {competitors[0].get('name')} at "
            f"{competitors[0].get('price')} BDT on {competitors[0].get('platform', 'Daraz')}"
        )

    prompt = _build_prompt(
        product_name, sme_price, variance_pct, market_avg, category, context_chunks
    )

    raw, model_used = await generate(prompt)

    try:
        parsed = _parse_json(raw)
        result = {
            "headline": str(parsed.get("headline", "")),
            "body": str(parsed.get("body", "")),
            "cta": str(parsed.get("cta", "")),
            "explanation": str(parsed.get("explanation", "")),
        }
    except Exception as e:
        logger.warning(f"[MarketingRAG] JSON parse failed: {e}. Raw: {raw[:300]}")
        # Graceful fallback
        result = {
            "headline": f"Special Offer: {product_name}",
            "body": (
                f"Get {product_name} at {sme_price} BDT. "
                f"Market average is {market_avg:.0f} BDT. Great value!"
            ),
            "cta": "Shop Now",
            "explanation": "Generic fallback campaign (LLM parse error).",
        }

    return {
        **result,
        "model_used": model_used,
        "context_chunks": context_chunks,
    }
