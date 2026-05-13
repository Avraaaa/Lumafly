"""
Mock Daraz data loader — reads mockdarazdataset.json instead of live scraping.
Drop-in replacement for daraz.py scraper during demo/dev phase.

Usage:
    from services.scraper.mock_loader import get_mock_products, get_all_mock_products
"""
import json
import os
from typing import List, Dict, Any

_DATASET_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "mockdarazdataset.json")


def _load_dataset() -> Dict[str, List[Dict[str, Any]]]:
    """Load the mock Daraz dataset from JSON file."""
    abs_path = os.path.abspath(_DATASET_PATH)
    with open(abs_path, "r", encoding="utf-8") as f:
        return json.load(f)


def get_mock_products(category: str) -> List[Dict[str, Any]]:
    """
    Return mock products for a given category.

    Args:
        category: one of 'electronics', 'grocery', 'clothing'

    Returns:
        List of product dicts with keys: name, price, original_price, seller, platform, url
    """
    dataset = _load_dataset()
    category_key = category.lower().strip()
    return dataset.get(category_key, [])


def get_all_mock_products() -> List[Dict[str, Any]]:
    """Return all mock products across all categories, with 'category' field injected."""
    dataset = _load_dataset()
    result = []
    for category, items in dataset.items():
        for item in items:
            result.append({**item, "category": category})
    return result


def find_mock_matches(product_name: str, category: str | None = None) -> List[Dict[str, Any]]:
    """
    Simple keyword-based matcher against mock data.
    Returns all mock products whose name shares ≥1 significant word with product_name.

    Args:
        product_name: SME product name to match
        category: optional category filter
    """
    stop_words = {"for", "and", "the", "with", "of", "in", "a", "an", "to", "-", "&"}
    query_words = {w.lower() for w in product_name.split() if w.lower() not in stop_words and len(w) > 2}

    candidates = get_mock_products(category) if category else get_all_mock_products()
    matches = []
    for item in candidates:
        item_words = {w.lower() for w in item["name"].split() if w.lower() not in stop_words and len(w) > 2}
        overlap = query_words & item_words
        if overlap:
            confidence = len(overlap) / max(len(query_words), 1)
            matches.append({**item, "confidence_score": round(confidence, 3)})

    # Sort by confidence descending
    matches.sort(key=lambda x: x["confidence_score"], reverse=True)
    return matches
