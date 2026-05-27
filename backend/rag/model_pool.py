"""Model pool with automatic rotation for Gemini generation and embedding models.

Implements the cycling rules from the project spec:
- Generation (Tier 4): gemini-2.5-flash-lite-preview -> gemini-2.5-flash-lite ->
  gemini-2.0-flash -> gemini-1.5-flash -> gemini-2.5-flash -> gemini-2.0-flash-lite
- Embeddings (Tier 1): gemini-embedding-exp-03-07 -> text-embedding-004
- Fallback: Ollama llama3

Throttled to 20 requests/minute per model tier.
"""

from __future__ import annotations

import time
from collections import deque

from backend.config import get_settings


# Gemini model lists — commented out while using sentence-transformers locally.
# Re-enable by uncommenting and wiring back into ModelPool.next_generation_model /
# next_embedding_model, and restoring the genai.embed_content call in engine.py.
#
# GENERATION_MODELS: list[str] = [
#     "gemini-2.5-flash-lite-preview",
#     "gemini-2.5-flash-lite",
#     "gemini-2.0-flash",
#     "gemini-1.5-flash",
#     "gemini-2.5-flash",
#     "gemini-2.0-flash-lite",
# ]
#
# EMBEDDING_MODELS: list[str] = [
#     "gemini-embedding-exp-03-07",
#     "text-embedding-004",
# ]

FALLBACK_MODEL: str = "llama3"

RATE_LIMIT_RPM: int = 20


class ModelPool:
    """Manages model rotation and rate limiting for Gemini API calls.

    Each call to `next_generation_model` or `next_embedding_model` advances
    the pointer to the next model in the rotation, cycling back to the
    start after exhausting the list. A sliding-window rate limiter enforces
    the 20 req/min cap per tier.
    """

    def __init__(self) -> None:
        self._gen_index: int = 0
        self._emb_index: int = 0
        self._groq_model: str = get_settings().groq_model

        # Sliding window timestamps for rate limiting (per tier)
        self._gen_timestamps: deque[float] = deque()
        self._emb_timestamps: deque[float] = deque()

    def _prune_window(self, timestamps: deque[float]) -> None:
        """Remove timestamps older than 60 seconds from the window."""
        cutoff = time.monotonic() - 60.0
        while timestamps and timestamps[0] < cutoff:
            timestamps.popleft()

    def _is_rate_limited(self, timestamps: deque[float]) -> bool:
        """Check whether the tier has hit the 20 req/min limit."""
        self._prune_window(timestamps)
        return len(timestamps) >= RATE_LIMIT_RPM

    def _record_request(self, timestamps: deque[float]) -> None:
        """Record a request timestamp."""
        timestamps.append(time.monotonic())

    def next_generation_model(self) -> str:
        """Return the configured Groq model while Gemini generation is disabled."""
        # Gemini rotation disabled — re-enable by restoring GENERATION_MODELS list
        # and the cycling logic below:
        # if self._is_rate_limited(self._gen_timestamps):
        #     return FALLBACK_MODEL
        # model = GENERATION_MODELS[self._gen_index % len(GENERATION_MODELS)]
        # self._gen_index += 1
        # self._record_request(self._gen_timestamps)
        # return model
        return self._groq_model

    def next_embedding_model(self) -> str:
        """Embedding handled by sentence-transformers; this always returns fallback."""
        # Gemini embedding disabled — re-enable by restoring EMBEDDING_MODELS list
        # and the cycling logic below:
        # if self._is_rate_limited(self._emb_timestamps):
        #     return FALLBACK_MODEL
        # model = EMBEDDING_MODELS[self._emb_index % len(EMBEDDING_MODELS)]
        # self._emb_index += 1
        # self._record_request(self._emb_timestamps)
        # return model
        return FALLBACK_MODEL

    @property
    def current_generation_model(self) -> str:
        return self._groq_model

    @property
    def current_embedding_model(self) -> str:
        return FALLBACK_MODEL

    def generation_requests_remaining(self) -> int:
        self._prune_window(self._gen_timestamps)
        return max(0, RATE_LIMIT_RPM - len(self._gen_timestamps))

    def embedding_requests_remaining(self) -> int:
        self._prune_window(self._emb_timestamps)
        return max(0, RATE_LIMIT_RPM - len(self._emb_timestamps))
