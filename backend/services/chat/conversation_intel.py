"""Lightweight conversation intelligence: categorization and keyword extraction.

Fully rule-based with simple pattern matching — no external NLP dependencies.
AI enhancement can be added by wiring in a Groq call, but the rule-based path
always runs as a guaranteed fallback.
"""
from __future__ import annotations

import logging
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Category definitions — ordered by specificity (first match wins)
# ---------------------------------------------------------------------------
CATEGORY_RULES: list[tuple[str, list[str]]] = [
    ("complaint", [
        "problem", "issue", "broken", "wrong", "bad", "disappointed", "refund",
        "return", "not working", "damaged", "complaint", "terrible", "awful",
        "fraud", "cheat", "fake", "poor quality", "worst", "horrible",
        "সমস্যা", "ভাঙা", "ত্রুটি", "অভিযোগ",
    ]),
    ("order_support", [
        "order", "delivery", "shipping", "track", "tracking", "when will",
        "arrived", "not received", "cancel", "cancellation", "invoice",
        "payment", "paid", "পরিশোধ", "অর্ডার", "ডেলিভারি", "ট্র্যাক",
    ]),
    ("price_inquiry", [
        "price", "cost", "how much", "what is the price", "discount",
        "offer", "sale price", "deal", "promo", "voucher", "coupon",
        "কত", "দাম", "মূল্য", "ছাড়", "অফার",
    ]),
    ("stock_availability", [
        "in stock", "available", "availability", "out of stock", "when",
        "stock", "have", "do you have", "আছে", "স্টক", "পাওয়া যাবে",
        "পাওয়া যায়",
    ]),
    ("recommendation_request", [
        "recommend", "suggestion", "suggest", "best", "which one",
        "what should i", "which is better", "top", "popular", "favourite",
        "পরামর্শ", "কোনটা ভালো", "কোনটা নেব",
    ]),
    ("product_inquiry", [
        "tell me about", "what is", "describe", "features", "specification",
        "size", "weight", "colour", "color", "material", "ingredients",
        "কি", "বলুন", "বিবরণ", "বৈশিষ্ট্য",
    ]),
]

PRICE_KEYWORDS = {
    "price", "cost", "how much", "discount", "offer", "sale", "deal",
    "দাম", "মূল্য", "কত",
}
STOCK_KEYWORDS = {
    "stock", "available", "availability", "in stock", "out of stock",
    "আছে", "স্টক",
}
COMPLAINT_KEYWORDS = {
    "problem", "issue", "broken", "wrong", "return", "refund",
    "সমস্যা", "অভিযোগ",
}

# Common stop-words to strip during keyword extraction
_STOP_WORDS = {
    "i", "me", "my", "we", "you", "your", "it", "is", "am", "are", "was",
    "be", "been", "do", "did", "does", "have", "has", "had", "a", "an", "the",
    "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "about",
    "can", "will", "would", "could", "should", "please", "hi", "hello", "hey",
    "yes", "no", "ok", "okay", "thanks", "thank", "how", "what", "when",
    "where", "who", "which", "that", "this", "there", "here", "just", "get",
    "want", "need", "tell",
}


def _normalize(text: str) -> str:
    """Lowercase, collapse whitespace."""
    return re.sub(r"\s+", " ", text.lower().strip())


def categorize(customer_messages: list[str]) -> str:
    """Return the best-fit category for a conversation.

    Uses all customer messages combined. Falls back to 'general_question'.
    """
    if not customer_messages:
        return "general_question"

    combined = _normalize(" ".join(customer_messages))

    for category, patterns in CATEGORY_RULES:
        for pattern in patterns:
            if pattern in combined:
                return category

    return "general_question"


def extract_keywords(customer_messages: list[str], max_keywords: int = 8) -> list[str]:
    """Extract the most relevant keywords from customer messages.

    Returns a list of up to `max_keywords` unique keyword strings.
    Strategy:
    1. Known signal phrases (price/stock/complaint) are pulled directly.
    2. Remaining keywords: tokenize, strip stop-words, count frequency,
       return top tokens with length >= 3.
    """
    if not customer_messages:
        return []

    combined = _normalize(" ".join(customer_messages))
    found: list[str] = []

    # Step 1: pull known signal phrases first (multi-word priority)
    for phrase_set in (PRICE_KEYWORDS, STOCK_KEYWORDS, COMPLAINT_KEYWORDS):
        for phrase in phrase_set:
            if phrase in combined and phrase not in found:
                found.append(phrase)

    # Step 2: tokenize and frequency-rank
    tokens = re.findall(r"[a-zA-Z\u0980-\u09FF]{3,}", combined)
    token_counts = Counter(t for t in tokens if t not in _STOP_WORDS and t not in found)
    top_tokens = [tok for tok, _ in token_counts.most_common(max_keywords)]

    combined_result = found + [t for t in top_tokens if t not in found]
    return combined_result[:max_keywords]


# ---------------------------------------------------------------------------
# Derived status calculation (no DB write needed)
# ---------------------------------------------------------------------------

STALE_HOURS = 24  # conversations idle for this long are marked stale


def derive_status(
    stored_status: str,
    last_message_at: datetime | None,
    created_at: datetime,
) -> str:
    """Compute the effective display status for a conversation.

    - 'resolved' and 'escalated' are authoritative — always returned as-is.
    - 'active' conversations become 'stale' when idle for STALE_HOURS.
    - Conversations with no messages at all use created_at as the idle clock.
    """
    if stored_status in ("resolved", "escalated"):
        return stored_status

    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=STALE_HOURS)

    # Determine the most recent activity timestamp
    reference = last_message_at or created_at
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=timezone.utc)

    if reference < cutoff:
        return "stale"

    return "active"


def conversation_intel_summary(customer_messages: list[str]) -> dict[str, Any]:
    """Return category + keywords for a list of customer message contents."""
    return {
        "category": categorize(customer_messages),
        "keywords": extract_keywords(customer_messages),
    }
