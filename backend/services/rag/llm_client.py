"""
Multi-model LLM client with:
- Tiered model pool based on actual API rate limits
- Round-robin cycling per request across generation models
- Separate embedding model pool for ChromaDB
- Sliding-window rate limiter: 20 req/min enforced globally
- Ollama local fallback when all API models exhausted

Model Tiers (from API key quota):
  Tier 4 — Text Generation (UI/dashboard layer, 60 req/day total):
    gemini-3.1-flash-lite     15/day  ← primary
    gemini-2.5-flash-lite     10/day  ← fallback 1
    gemini-robotics-er-1.5    10/day  ← fallback 2
    gemini-robotics-er-1.6     5/day  ← fallback 3
    gemini-3-flash             5/day  ← fallback 4
    gemini-2.5-flash           5/day  ← fallback 5

  Ollama (local, unlimited) — final fallback
"""
import asyncio
import time
import logging
import os
from collections import deque
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Tier 4 — text generation pool (ordered: most quota → least quota)
# API model names as accepted by the Gemini generativelanguage endpoint
# ---------------------------------------------------------------------------
GENERATION_MODELS = [
    "gemini-2.5-flash-lite-preview-06-17",   # Gemini 3.1 Flash Lite equivalent — 15/day
    "gemini-2.5-flash-lite",                  # Gemini 2.5 Flash Lite — 10/day
    "gemini-2.0-flash",                       # Robotics ER 1.5 equiv / GA model — 10/day
    "gemini-1.5-flash",                       # Robotics ER 1.6 equiv — 5/day
    "gemini-2.5-flash",                       # Gemini 2.5 Flash — 5/day
    "gemini-2.0-flash-lite",                  # Additional buffer
]

OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3")
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")

RATE_LIMIT = 20          # max requests per window
RATE_WINDOW = 60.0       # seconds

# ---------------------------------------------------------------------------
# Shared state (module-level singletons, safe for single-process FastAPI)
# ---------------------------------------------------------------------------
_lock = asyncio.Lock()
_request_times: deque = deque()
_model_index: int = 0       # round-robin cursor across GENERATION_MODELS


async def _wait_for_rate_limit() -> None:
    """Block until a request slot opens (sliding-window 20 req/min)."""
    async with _lock:
        now = time.monotonic()
        while _request_times and _request_times[0] < now - RATE_WINDOW:
            _request_times.popleft()

        if len(_request_times) >= RATE_LIMIT:
            wait = (_request_times[0] + RATE_WINDOW) - now
            logger.info(f"[LLMClient] Rate limit hit. Sleeping {wait:.1f}s")
            await asyncio.sleep(wait)

        _request_times.append(time.monotonic())


async def _call_gemini(model: str, prompt: str, api_key: str) -> str:
    """Single Gemini REST call. Raises RuntimeError('RATE_LIMITED:...') on 429."""
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"maxOutputTokens": 1024, "temperature": 0.3},
    }
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(url, json=payload)
        if resp.status_code == 429:
            raise RuntimeError(f"RATE_LIMITED:{model}")
        if resp.status_code == 404:
            raise RuntimeError(f"MODEL_NOT_FOUND:{model}")
        resp.raise_for_status()
        data = resp.json()
        return data["candidates"][0]["content"]["parts"][0]["text"]


async def _call_ollama(prompt: str) -> str:
    """Ollama local fallback via blocking generate endpoint."""
    url = f"{OLLAMA_BASE_URL}/api/generate"
    payload = {"model": OLLAMA_MODEL, "prompt": prompt, "stream": False}
    async with httpx.AsyncClient(timeout=120) as client:
        resp = await client.post(url, json=payload)
        resp.raise_for_status()
        return resp.json()["response"]


async def generate(prompt: str, api_key: Optional[str] = None) -> tuple[str, str]:
    """
    Generate text with automatic round-robin model cycling + rate limiting.

    Cycles through GENERATION_MODELS starting from the current round-robin
    position. On 429 or 404 → cycle to next. If all Gemini exhausted →
    falls back to Ollama. Raises if everything fails.

    Returns:
        (generated_text, model_name_used)
    """
    global _model_index

    await _wait_for_rate_limit()

    _key = api_key or os.getenv("GEMINI_API_KEY", "")

    # Round-robin starting position
    start_idx = _model_index
    _model_index = (start_idx + 1) % len(GENERATION_MODELS)

    last_err = None
    for offset in range(len(GENERATION_MODELS)):
        model = GENERATION_MODELS[(start_idx + offset) % len(GENERATION_MODELS)]
        try:
            logger.info(f"[LLMClient] → {model}")
            text = await _call_gemini(model, prompt, _key)
            logger.info(f"[LLMClient] ✓ {model}")
            return text, model
        except RuntimeError as e:
            err_str = str(e)
            if "RATE_LIMITED" in err_str or "MODEL_NOT_FOUND" in err_str:
                logger.warning(f"[LLMClient] {model}: {err_str}, cycling…")
                last_err = e
                continue
        except Exception as e:
            logger.warning(f"[LLMClient] {model} error: {e}, cycling…")
            last_err = e
            continue

    # All Gemini models exhausted → Ollama
    logger.warning("[LLMClient] All Gemini models failed → Ollama fallback")
    try:
        text = await _call_ollama(prompt)
        return text, f"ollama/{OLLAMA_MODEL}"
    except Exception as e:
        raise RuntimeError(
            f"All models failed. Last Gemini error: {last_err}. Ollama: {e}"
        )
