"""Week 16 regression tests: chat feature extraction from customer messages."""
from pathlib import Path
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.services.chat.conversation_intel import extract_chat_features


# ---------------------------------------------------------------------------
# Intent detection
# ---------------------------------------------------------------------------

def test_intent_price_inquiry_english() -> None:
    result = extract_chat_features("What is the price of this product?")
    assert result["intent"] == "pre_purchase_question"


def test_intent_price_inquiry_bangla() -> None:
    result = extract_chat_features("এটার দাম কত?")
    assert result["intent"] == "pre_purchase_question"


def test_intent_price_inquiry_banglish() -> None:
    result = extract_chat_features("dam koto?")
    assert result["intent"] == "pre_purchase_question"


def test_intent_complaint() -> None:
    result = extract_chat_features("This product is broken and I want a refund")
    assert result["intent"] == "complaint"


def test_intent_delivery_question_english() -> None:
    result = extract_chat_features("When will my order arrive?")
    assert result["intent"] == "delivery_question"


def test_intent_delivery_question_bangla() -> None:
    result = extract_chat_features("কবে পাব?")
    assert result["intent"] == "delivery_question"


def test_intent_return_question() -> None:
    result = extract_chat_features("What is your return policy?")
    assert result["intent"] == "return_question"


def test_intent_comparison() -> None:
    result = extract_chat_features("Which one is better, A or B?")
    assert result["intent"] == "comparison"


def test_intent_general_fallback() -> None:
    result = extract_chat_features("Hello there!")
    assert result["intent"] == "general"


# ---------------------------------------------------------------------------
# Feature topics
# ---------------------------------------------------------------------------

def test_feature_topic_price_en() -> None:
    result = extract_chat_features("How much does this cost?")
    assert "price" in result["feature_topics"]


def test_feature_topic_discount_bn() -> None:
    result = extract_chat_features("কোনো ছাড় আছে?")
    assert "discount" in result["feature_topics"]


def test_feature_topic_delivery() -> None:
    result = extract_chat_features("What is the delivery time?")
    assert "delivery" in result["feature_topics"]


def test_feature_topic_warranty() -> None:
    result = extract_chat_features("Does this have a warranty?")
    assert "warranty" in result["feature_topics"]


def test_feature_topic_color_bangla() -> None:
    result = extract_chat_features("কোন রং পাওয়া যাবে?")
    assert "color" in result["feature_topics"]


def test_feature_topic_size_bangla() -> None:
    result = extract_chat_features("মাপ কত?")
    assert "size" in result["feature_topics"]


def test_feature_topic_return_policy() -> None:
    result = extract_chat_features("Can I return this if it doesn't fit?")
    assert "return_policy" in result["feature_topics"]


# ---------------------------------------------------------------------------
# Sentiment
# ---------------------------------------------------------------------------

def test_sentiment_positive() -> None:
    result = extract_chat_features("Great product, I love it!")
    assert result["sentiment"] == "positive"


def test_sentiment_negative() -> None:
    result = extract_chat_features("This is terrible and broken")
    assert result["sentiment"] == "negative"


def test_sentiment_neutral() -> None:
    result = extract_chat_features("What sizes are available?")
    assert result["sentiment"] == "neutral"


# ---------------------------------------------------------------------------
# Purchase stage
# ---------------------------------------------------------------------------

def test_purchase_stage_ready_to_buy_english() -> None:
    result = extract_chat_features("I want to buy this, how do I place an order?")
    assert result["purchase_stage"] == "ready_to_buy"


def test_purchase_stage_ready_to_buy_banglish() -> None:
    result = extract_chat_features("ami kinbo, order korbo ki vabe?")
    assert result["purchase_stage"] == "ready_to_buy"


def test_purchase_stage_considering() -> None:
    result = extract_chat_features("What is the difference between these two?")
    assert result["purchase_stage"] == "considering"


def test_purchase_stage_support_after_purchase() -> None:
    result = extract_chat_features("I received my delivery but the item is wrong")
    assert result["purchase_stage"] == "support_after_purchase"


def test_purchase_stage_browsing_fallback() -> None:
    result = extract_chat_features("What color options do you have?")
    assert result["purchase_stage"] == "browsing"


# ---------------------------------------------------------------------------
# SKU extraction
# ---------------------------------------------------------------------------

def test_sku_extraction() -> None:
    result = extract_chat_features("Do you have SKU123 in stock?")
    assert "SKU123" in result["mentioned_skus"]


def test_sku_extraction_multiple() -> None:
    result = extract_chat_features("I want AB001 or XY999")
    assert "AB001" in result["mentioned_skus"]
    assert "XY999" in result["mentioned_skus"]


def test_no_false_positive_sku() -> None:
    result = extract_chat_features("Hello, how are you?")
    assert result["mentioned_skus"] == []


# ---------------------------------------------------------------------------
# Output structure
# ---------------------------------------------------------------------------

def test_output_always_has_all_keys() -> None:
    result = extract_chat_features("hi")
    required_keys = {"intent", "feature_topics", "sentiment", "purchase_stage",
                     "mentioned_skus", "mentioned_features", "confidence"}
    assert required_keys == set(result.keys())


def test_confidence_is_float_between_0_and_1() -> None:
    result = extract_chat_features("What is the price and delivery time for AB123?")
    assert 0.0 <= result["confidence"] <= 1.0


def test_confidence_higher_for_richer_messages() -> None:
    simple = extract_chat_features("hi")
    rich = extract_chat_features(
        "What is the price and discount for AB123? I want to buy it, great product!"
    )
    assert rich["confidence"] > simple["confidence"]
