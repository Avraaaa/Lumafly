"""Lightweight conversation intelligence: categorization, keyword extraction, and feature tagging.

Fully rule-based with keyword pattern matching — no external NLP dependencies.
Bangla, Banglish, and English are all handled in a single pass.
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
        "কবে পাব", "কখন পাব", "delivery kobe", "order korbo",
    ]),
    ("price_inquiry", [
        "price", "cost", "how much", "what is the price", "discount",
        "offer", "sale price", "deal", "promo", "voucher", "coupon",
        "কত", "দাম", "মূল্য", "ছাড়", "অফার", "dam koto", "daam",
    ]),
    ("stock_availability", [
        "in stock", "available", "availability", "out of stock", "when",
        "stock", "have", "do you have", "আছে", "স্টক", "পাওয়া যাবে",
        "পাওয়া যায়", "ache", "stok ache",
    ]),
    ("recommendation_request", [
        "recommend", "suggestion", "suggest", "best", "which one",
        "what should i", "which is better", "top", "popular", "favourite",
        "পরামর্শ", "কোনটা ভালো", "কোনটা নেব", "bhalo", "nibo",
    ]),
    ("product_inquiry", [
        "tell me about", "what is", "describe", "features", "specification",
        "size", "weight", "colour", "color", "material", "ingredients",
        "কি", "বলুন", "বিবরণ", "বৈশিষ্ট্য", "রং", "মাপ",
    ]),
]

PRICE_KEYWORDS = {
    "price", "cost", "how much", "discount", "offer", "sale", "deal",
    "দাম", "মূল্য", "কত", "ছাড়", "dam", "daam",
}
STOCK_KEYWORDS = {
    "stock", "available", "availability", "in stock", "out of stock",
    "আছে", "স্টক", "ache",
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
    tokens = re.findall(r"[a-zA-Zঀ-৿]{3,}", combined)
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


# ---------------------------------------------------------------------------
# Chat feature extraction (Week 16)
# ---------------------------------------------------------------------------

# Intent detection — keyword sets, first match wins.
# ORDER MATTERS: more specific multi-word patterns must come before general ones.
_INTENT_RULES: list[tuple[str, list[str]]] = [
    ("return_question", [
        "return policy", "how to return", "can i return", "refund policy",
        "exchange policy", "ফেরত দেওয়া", "রিটার্ন পলিসি", "রিফান্ড পলিসি",
    ]),
    ("complaint", [
        "not working", "broken", "damaged", "wrong product", "poor quality",
        "complaint", "fraud", "cheat", "fake",
        "সমস্যা", "ভাঙা", "ত্রুটি", "অভিযোগ",
    ]),
    ("comparison", [
        "vs", "versus", "compare", "difference between", "which is better",
        "which one", "better than", "কোনটা ভালো", "পার্থক্য",
    ]),
    ("delivery_question", [
        "when will", "how long", "delivery time", "shipping time", "arrive",
        "tracking", "কবে পাব", "কখন পাব", "ডেলিভারি কবে", "কতদিন",
        "delivery kobe", "koto din",
    ]),
    ("pre_purchase_question", [
        "price", "cost", "how much", "available", "in stock", "features",
        "size", "color", "quality", "warranty", "guarantee", "ingredients",
        "দাম", "কত", "মাপ", "রং", "আছে", "ছাড়", "ওয়ারেন্টি",
        "কিনব", "নিব", "nibo", "kinbo",
        # Banglish price/availability queries
        "dam", "daam", "koto", "ache ki", "pawa jabe",
    ]),
]

# Feature topic keyword map — maps keywords to topic labels
_FEATURE_TOPIC_MAP: dict[str, str] = {
    # price / discount
    "price": "price", "cost": "price", "how much": "price", "দাম": "price",
    "মূল্য": "price", "কত": "price", "dam": "price", "daam": "price",
    "discount": "discount", "offer": "discount", "sale": "discount",
    "voucher": "discount", "coupon": "discount", "ছাড়": "discount",
    "অফার": "discount", "promo": "discount",
    # size
    "size": "size", "মাপ": "size", "dimension": "size", "length": "size",
    "width": "size", "height": "size", "weight": "size",
    # color
    "color": "color", "colour": "color", "রং": "color", "rang": "color",
    # quality
    "quality": "quality", "ভালো": "quality", "bhalo": "quality",
    "আসল": "quality", "original": "quality", "genuine": "quality",
    # battery
    "battery": "battery", "ব্যাটারি": "battery", "charge": "battery",
    "backup": "battery",
    # warranty
    "warranty": "warranty", "guarantee": "warranty", "ওয়ারেন্টি": "warranty",
    "গ্যারান্টি": "warranty",
    # ingredients / materials
    "ingredients": "ingredients", "material": "ingredients",
    "উপাদান": "ingredients", "উপকরণ": "ingredients",
    # expiry
    "expiry": "expiry", "expire": "expiry", "expiration": "expiry",
    "মেয়াদ": "expiry",
    # compatibility
    "compatible": "compatibility", "compatibility": "compatibility",
    "works with": "compatibility",
    # delivery
    "delivery": "delivery", "shipping": "delivery", "ডেলিভারি": "delivery",
    "কবে পাব": "delivery", "কখন পাব": "delivery",
    # return policy
    "return": "return_policy", "refund": "return_policy",
    "exchange": "return_policy", "ফেরত": "return_policy",
    "রিটার্ন": "return_policy", "রিফান্ড": "return_policy",
}

# Sentiment signals
_POSITIVE_SIGNALS = {
    "great", "good", "excellent", "amazing", "love", "perfect", "thanks",
    "helpful", "nice", "wonderful", "fantastic", "happy", "satisfied",
    "ভালো", "চমৎকার", "সুন্দর", "ধন্যবাদ",
}
_NEGATIVE_SIGNALS = {
    "bad", "terrible", "awful", "horrible", "worst", "disappointed",
    "useless", "broken", "wrong", "fake", "fraud", "poor", "pathetic",
    "ভাঙা", "সমস্যা", "বাজে", "খারাপ", "অভিযোগ",
}

# Purchase stage signals
_STAGE_RULES: list[tuple[str, list[str]]] = [
    ("support_after_purchase", [
        "i ordered", "i bought", "i received", "delivery", "tracking",
        "return", "refund", "আমি অর্ডার করেছি", "পেয়েছি", "ফেরত",
    ]),
    ("ready_to_buy", [
        "i want to buy", "i want to order", "how to buy", "place order",
        "add to cart", "কিনব", "নিব", "অর্ডার করব", "kinbo", "nibo",
        "order korbo",
    ]),
    ("considering", [
        "compare", "vs", "difference", "which one", "better", "should i",
        "কোনটা ভালো", "তুলনা", "পার্থক্য",
    ]),
]

# SKU-like pattern: 2+ uppercase letters followed by 2+ digits (e.g. AB123, SKU001)
_SKU_PATTERN = re.compile(r"\b([A-Z]{2,}[0-9]{2,}|[0-9]{2,}[A-Z]{2,})\b")


def extract_chat_features(text: str) -> dict[str, Any]:
    """Extract structured signals from a single customer chat message.

    Returns a dict suitable for storing in ChatMessage.metadata_json under
    key "features". All fields always present; empty lists/None for no signal.

    Fields:
        intent: one of pre_purchase_question | complaint | comparison |
                delivery_question | return_question | general
        feature_topics: list of matched topic labels
        sentiment: positive | neutral | negative
        purchase_stage: browsing | considering | ready_to_buy | support_after_purchase
        mentioned_skus: list of SKU-like tokens found in the text
        mentioned_features: free-form feature tokens not already in feature_topics
        confidence: float 0.0-1.0 based on how many signal slots matched
    """
    normalized = _normalize(text)
    signals_matched = 0
    total_slots = 6  # intent, topics, sentiment, stage, skus, features

    # --- Intent ---
    intent = "general"
    for intent_label, patterns in _INTENT_RULES:
        for pattern in patterns:
            if pattern in normalized:
                intent = intent_label
                signals_matched += 1
                break
        if intent != "general":
            break

    # --- Feature topics ---
    feature_topics: list[str] = []
    for keyword, topic in _FEATURE_TOPIC_MAP.items():
        if keyword in normalized and topic not in feature_topics:
            feature_topics.append(topic)
    if feature_topics:
        signals_matched += 1

    # --- Sentiment ---
    tokens_set = set(re.findall(r"[a-zA-Zঀ-৿]+", normalized))
    pos_hits = tokens_set & _POSITIVE_SIGNALS
    neg_hits = tokens_set & _NEGATIVE_SIGNALS
    if neg_hits:
        sentiment = "negative"
        signals_matched += 1
    elif pos_hits:
        sentiment = "positive"
        signals_matched += 1
    else:
        sentiment = "neutral"

    # --- Purchase stage ---
    purchase_stage = "browsing"
    for stage_label, patterns in _STAGE_RULES:
        for pattern in patterns:
            if pattern in normalized:
                purchase_stage = stage_label
                signals_matched += 1
                break
        if purchase_stage != "browsing":
            break

    # --- Mentioned SKUs ---
    mentioned_skus = _SKU_PATTERN.findall(text.upper())
    if mentioned_skus:
        signals_matched += 1

    # --- Mentioned features (free-form tokens not covered by topics) ---
    topic_tokens: set[str] = set()
    for kw in _FEATURE_TOPIC_MAP:
        topic_tokens.update(kw.split())
    free_tokens = [
        t for t in re.findall(r"[a-zA-Zঀ-৿]{4,}", normalized)
        if t not in _STOP_WORDS and t not in topic_tokens
    ]
    token_freq = Counter(free_tokens)
    mentioned_features = [tok for tok, _ in token_freq.most_common(5)]
    if mentioned_features:
        signals_matched += 1

    confidence = round(signals_matched / total_slots, 2)

    return {
        "intent": intent,
        "feature_topics": feature_topics,
        "sentiment": sentiment,
        "purchase_stage": purchase_stage,
        "mentioned_skus": list(dict.fromkeys(mentioned_skus)),  # deduplicated
        "mentioned_features": mentioned_features,
        "confidence": confidence,
    }
