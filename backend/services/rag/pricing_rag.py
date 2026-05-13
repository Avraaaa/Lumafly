"""
Pricing-RAG chain — triggered on Opportunity zone (15–40% variance).

Retrieves competitor pricing context from ChromaDB, builds prompt,
calls Gemini (via llm_client round-robin), parses JSON output.

Output schema:
  { "suggested_price": float, "reasoning": str }
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from services.rag.llm_client import generate
from services.rag.chroma_store import retrieve_pricing_context

logger = logging.getLogger(__name__)

_SYSTEM_PROMPT = """\
You are a market pricing advisor for a small Bangladeshi e-commerce shop.
Your job is to suggest an optimal selling price based on competitor market data.

Rules:
- Respond ONLY in valid JSON with exactly two fields: "suggested_price" and "reasoning"
- "suggested_price" must be a number (BDT)
- "reasoning" must be a single sentence (max 20 words) explaining the suggestion
- Do NOT add any text outside the JSON

Example response:
{"suggested_price": 14500, "reasoning": "Undercuts the market average by 3% while maintaining healthy margin above minimum competitor price."}
"""


def _build_prompt(
    product_name: str,
    sme_price: float,
    variance_pct: float,
    market_avg: float,
    market_min: float,
    market_max: float,
    context_chunks: List[str],
) -> str:
    context_block = "\n".join(f"- {c}" for c in context_chunks) or "No competitor data available."
    return f"""{_SYSTEM_PROMPT}

[CONTEXT]
{context_block}

[TASK]
Product: {product_name}
Current SME price: {sme_price} BDT
Market average: {market_avg} BDT
Market range: {market_min}–{market_max} BDT
Variance from market: {variance_pct:+.1f}% (positive = SME more expensive)

Respond with JSON only:"""


def _parse_json(raw: str) -> Dict[str, Any]:
    """Extract JSON even if LLM wraps it in markdown fences."""
    # Strip markdown code fences
    cleaned = re.sub(r"```(?:json)?", "", raw).strip().strip("`").strip()
    # Find first {...}
    match = re.search(r"\{.*?\}", cleaned, re.DOTALL)
    if not match:
        raise ValueError(f"No JSON found in LLM output: {raw[:200]}")
    return json.loads(match.group())


async def run_pricing_rag(
    product_name: str,
    sme_price: float,
    variance_pct: float,
    market_avg: float,
    market_min: float,
    market_max: float,
    category: Optional[str] = None,
    competitors: Optional[List[Dict]] = None,
) -> Dict[str, Any]:
    """
    Run pricing RAG for an Opportunity-zone product.

    Returns:
        {
          "suggested_price": float,
          "reasoning": str,
          "model_used": str,
          "context_chunks": list[str],
        }
    """
    context_chunks = retrieve_pricing_context(product_name, category, n=5)

    # Supplement with direct competitor data if available
    if competitors:
        for c in competitors[:3]:
            context_chunks.append(
                f"Competitor: {c.get('name')} | Price: {c.get('price')} BDT | "
                f"Seller: {c.get('seller')} | Confidence: {c.get('confidence_score', 1.0)}"
            )

    prompt = _build_prompt(
        product_name, sme_price, variance_pct,
        market_avg, market_min, market_max, context_chunks
    )

    raw, model_used = await generate(prompt)

    try:
        parsed = _parse_json(raw)
        suggested_price = float(parsed["suggested_price"])
        reasoning = str(parsed.get("reasoning", ""))
    except Exception as e:
        logger.warning(f"[PricingRAG] JSON parse failed: {e}. Raw: {raw[:300]}")
        # Graceful fallback: suggest market average
        suggested_price = round(market_avg * 0.97, 2)
        reasoning = "Suggested at 3% below market average (parse fallback)."

    return {
        "suggested_price": suggested_price,
        "reasoning": reasoning,
        "model_used": model_used,
        "context_chunks": context_chunks,
    }
