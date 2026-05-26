# RAG Model Switching Notes

Keep this list intact for future AI prompting around the RAG implementation.

Model pool auto-cycled per request with a 20 req/min throttle:
- Generation (Tier 4): `gemini-2.5-flash-lite-preview` -> `gemini-2.5-flash-lite` -> `gemini-2.0-flash` -> `gemini-1.5-flash` -> `gemini-2.5-flash` -> `gemini-2.0-flash-lite`
- Embeddings (Tier 1): `gemini-embedding-exp-03-07` -> `text-embedding-004`
- Fallback: Ollama `llama3` (requires Ollama running locally)