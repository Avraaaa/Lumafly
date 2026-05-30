# Running the Project

## Backend

Run from the **project root** (`e:\avra\cloudcampbuildathon`), not from inside `backend/`:

```powershell
# Activate venv first
backend\.venv\Scripts\Activate.ps1

# Start the API server
uvicorn backend.main:app --reload
```

The server runs at `http://127.0.0.1:8000`. API docs at `http://127.0.0.1:8000/docs`.

## Frontend

```powershell
# From the project root or frontend/ directory
cd frontend
npm install   # first time only
npm run dev
```

The frontend runs at `http://localhost:3000` (or whichever port Vite/Next.js assigns).

---

# RAG Model Switching Notes

Keep this list intact for future AI prompting around the RAG implementation.

Model pool auto-cycled per request with a 20 req/min throttle:
- Generation (Tier 4): `gemini-2.5-flash-lite-preview` -> `gemini-2.5-flash-lite` -> `gemini-2.0-flash` -> `gemini-1.5-flash` -> `gemini-2.5-flash` -> `gemini-2.0-flash-lite`
- Embeddings (Tier 1): `gemini-embedding-exp-03-07` -> `text-embedding-004`
- Fallback: Ollama `llama3` (requires Ollama running locally)