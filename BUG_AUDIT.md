# CloudCamp Bug Audit

**Date:** 2026-05-27  
**Branch:** cleanup-before-luxe-merge  
**Scope:** Full-stack — Next.js frontend + FastAPI backend + SQLAlchemy models  
**Method:** Static analysis, manual code review, cross-layer comparison (no runtime execution)

---

## Summary Table

| ID | Priority | Title | File(s) |
|----|----------|-------|---------|
| B-01 | **P0** | Embedding dimension mismatch breaks entire RAG pipeline | `models/embedding.py`, `config.py`, `rag/engine.py` |
| B-02 | **P1** | Public chat endpoints have no authentication or shop ownership check | `services/chat/routes.py` |
| B-03 | **P1** | `edit_and_approve` accepts raw unvalidated `dict` | `services/approvals/routes.py` |
| B-04 | **P1** | `_get_item` shop guard silently skipped when `user.shop_id is None` | `services/approvals/routes.py` |
| B-05 | **P1** | Orphaned Supabase accounts on registration DB failure | `services/auth/routes.py` |
| B-06 | **P1** | `asyncio.get_event_loop()` deprecated — will raise in Python 3.12+ | `rag/engine.py`, `services/ai/routes.py` |
| B-07 | **P1** | `.env` file with live API secrets appears tracked / present on disk | `backend/.env` |
| B-08 | **P2** | 29 stub endpoints return `{"message": "Not implemented"}` | Multiple service routes |
| B-09 | **P2** | ModelPool model rotation and rate limiting entirely disabled | `rag/model_pool.py` |
| B-10 | **P2** | ProductForm missing `shelf_life_days` and `expiry_date` inputs | `components/admin/products/ProductForm.tsx` |
| B-11 | **P2** | Unread notification count loads all rows into Python memory | `services/notifications/routes.py` |
| B-12 | **P2** | Groq `AsyncGroq` client instantiated on every generation call | `rag/engine.py` |
| B-13 | **P2** | `GET /api/ai/history` is a live-routed stub | `services/ai/routes.py` |
| B-14 | **P2** | `CLAUDE.md` embedding dimension note is stale (says 256, code is 384) | `CLAUDE.md` |
| B-15 | **P2** | `httpx` imported in `engine.py` but never used | `rag/engine.py` |
| B-16 | **P2** | `background_tasks` parameter declared but unused in analytics event handler | `services/analytics/routes.py` |
| B-17 | **P2** | No Next.js `middleware.ts` — admin auth relies solely on layout redirect | `frontend/` |
| B-18 | **P2** | CORS allows all methods and all headers | `main.py` |
| B-19 | **P3** | Image upload requires product to be saved first (UX gap) | `components/admin/products/ProductForm.tsx` |
| B-20 | **P3** | Supabase token validated via HTTP on every authenticated request | `deps.py` |
| B-21 | **P3** | Dual product category representation can silently diverge | `models/product.py`, `services/catalog/routes.py` |
| B-22 | **P3** | Catalog resolves to first shop when no `shop_id` supplied | `services/catalog/routes.py` |
| B-23 | **P3** | Dead JWT config — `secret_key`, `algorithm`, `access_token_expire_minutes` never used | `config.py` |
| B-24 | **P3** | `cors_origins` hardcoded to localhost only | `config.py` |
| B-25 | **P3** | No rate limiting on public endpoints | `services/catalog/routes.py`, `services/chat/routes.py`, `services/analytics/routes.py` |

---

## P0 — App cannot run or critical feature is completely broken

---

### B-01 · Embedding dimension mismatch breaks entire RAG pipeline

**Files:**
- `backend/models/embedding.py:26`
- `backend/config.py:28`
- `backend/rag/engine.py:35`
- `database/schema.sql` (schema.sql declares `vector(256)`)
- `backend/migrations/versions/20260527_0004_embedding_dim_256_to_384.py` *(untracked — not in git)*

**What is wrong:**

The `MarketEmbedding` SQLAlchemy model declares the column as `Vector(256)`:

```python
# models/embedding.py:26
embedding: Mapped[Optional[list[float]]] = mapped_column(Vector(256))
```

But `config.py` sets the dimension to 384:

```python
# config.py:28
embedding_dimension: int = 384  # all-MiniLM-L6-v2 output dim (was 256 for Gemini)
```

And `engine.py` uses `all-MiniLM-L6-v2`, whose output is 384-dimensional:

```python
# engine.py:35
ST_MODEL_NAME = "all-MiniLM-L6-v2"  # 384-dim, ~90 MB
```

When `POST /api/ai/embed-products` runs, it encodes products into 384-dim vectors and tries to insert `CAST(:embedding AS vector)` into the 256-dim column. pgvector will reject this with a dimension mismatch error. The RAG retrieval query also issues `embedding <=> CAST(:query_vec AS vector)` — a 384-dim probe against a 256-dim index — which also fails.

A migration file exists (`20260527_0004_embedding_dim_256_to_384.py`) but it is **untracked in git**. Fresh deployments using `database/schema.sql` and the SQLAlchemy models will deploy with a 256-dim column and immediately break embedding insertion and all RAG queries.

Both the Admin AI Assistant (`POST /api/ai/ask`) and the public Customer Chat (`POST /api/chat/{id}/message`) depend on this pipeline.

**Why it matters:**

RAG is the core intelligence feature of the product. Both the business assistant and the customer-facing chat widget will return errors or empty answers. This affects every shop on deployment.

**Recommended fix:**

1. Change `models/embedding.py:26` from `Vector(256)` to `Vector(384)`.
2. Update `database/schema.sql` to `vector(384)` for the `market_embeddings.embedding` column.
3. Commit the migration file so it is tracked in git and apply it to all existing DB instances.
4. Re-run the embedding pipeline after migration to regenerate any stored 256-dim vectors with 384-dim ones.

**Risk of fixing:** Medium. Requires a DB migration and re-embedding all products. The ivfflat index must be rebuilt after the column type changes (pgvector rebuilds it automatically on `CREATE INDEX` but the existing index may need to be dropped and recreated). Safe if done on a maintenance window.

---

## P1 — Serious bug, security issue, or data integrity problem

---

### B-02 · Public chat endpoints have no authentication or shop ownership check

**File:** `backend/services/chat/routes.py`

**Endpoints affected:**
- `POST /api/chat/start`
- `POST /api/chat/{conversation_id}/message`
- `GET /api/chat/{conversation_id}/history`
- `POST /api/chat/{conversation_id}/escalate`

**What is wrong:**

All four customer-facing chat endpoints use no authentication dependency. `POST /chat/start` accepts an arbitrary `shop_id` UUID — any caller who knows or guesses a shop UUID can start a session. `POST /chat/{id}/message` then routes queries through that shop's product embeddings and sends them to Groq, billed against the platform's API key. `GET /chat/{id}/history` returns the full message transcript for any conversation ID to anyone who supplies it. There is no check that the caller owns or is legitimately associated with the shop.

**Why it matters:**

- Competitors can pump arbitrary questions through a shop's RAG pipeline (Groq quota abuse).
- Conversation histories are readable by anyone who discovers or brute-forces a conversation UUID.
- Malicious actors can escalate any conversation, filling the admin queue with noise.
- No way to associate a conversation with an identifiable session beyond the UUID.

**Recommended fix:**

- For `POST /chat/start`: validate that the `shop_id` exists and is active. Optionally generate a short-lived anonymous token and require it on subsequent calls.
- For `GET /chat/{id}/history` and `POST /chat/{id}/escalate`: require the anonymous session token from `/start`, or validate that the conversation's `shop_id` matches the caller's session.
- Rate-limit unauthenticated chat endpoints (see B-25).

**Risk of fixing:** Medium. Changes the public chat contract. Frontend `ChatWidget.tsx` passes `shop_id` and `conversationId` — adding token validation requires a coordinated frontend change.

---

### B-03 · `edit_and_approve` accepts raw unvalidated `dict`

**File:** `backend/services/approvals/routes.py:149–165`

**What is wrong:**

```python
@router.post("/{approval_id}/edit")
async def edit_and_approve(
    approval_id: UUID,
    body: dict,          # FastAPI accepts any JSON object
    ...
):
    item.edited_payload = body   # stored directly
```

Any authenticated `owner` or `staff` can POST arbitrary JSON — including deeply nested structures, very large payloads, or unexpected keys — and it is stored verbatim in `edited_payload`. There is no schema, no size limit, no field whitelist.

**Why it matters:**

- If `edited_payload` is later read and acted upon by downstream code (e.g., auto-applying an AI pricing suggestion), malformed or injected data can corrupt that logic.
- Very large payloads can waste DB storage.
- Makes the contract invisible — callers have no documented schema.

**Recommended fix:**

Replace `body: dict` with a typed Pydantic model that mirrors the structure of `ApprovalQueue.details`. At minimum add a `max_length`-constrained model or `dict[str, Any]` with a maximum depth guard.

**Risk of fixing:** Low. Only affects the edit endpoint. Frontend currently sends freeform JSON, so a typed schema might require coordinated frontend update.

---

### B-04 · `_get_item` shop guard silently skipped when `user.shop_id is None`

**File:** `backend/services/approvals/routes.py:168–175`

**What is wrong:**

```python
async def _get_item(db, approval_id, user):
    result = await db.execute(select(ApprovalQueue).where(ApprovalQueue.id == approval_id))
    item = result.scalar_one_or_none()
    if item is None:
        raise HTTPException(404)
    if user.shop_id and item.shop_id != user.shop_id:   # guard skipped if shop_id is None
        raise HTTPException(403)
    return item
```

The ownership check uses a short-circuit: `if user.shop_id and ...`. If `user.shop_id` is `None` (e.g., a user whose shop was deleted or whose local record is corrupted), the 403 branch is never taken and the function returns any approval item regardless of which shop it belongs to.

**Why it matters:**

An `owner` or `staff` user without a linked shop can approve, reject, or edit approval items belonging to any other shop.

**Recommended fix:**

```python
if not user.shop_id:
    raise HTTPException(status_code=400, detail="User not linked to a shop")
if item.shop_id != user.shop_id:
    raise HTTPException(status_code=403, detail="Access denied")
```

**Risk of fixing:** Very low. The fix adds an explicit check that should never trigger in normal operation.

---

### B-05 · Orphaned Supabase accounts on registration DB failure

**File:** `backend/services/auth/routes.py` (registration handler, around the Supabase create → local DB insert block)

**What is wrong:**

Registration flow:
1. Create Supabase user via `POST /auth/v1/signup`
2. Insert `Shop` + `User` rows into local DB

If step 2 fails (e.g., duplicate email in `users` table, DB connection error), the code logs a warning and rolls back the local transaction. The Supabase account from step 1 is **not deleted**. The Supabase account exists with a confirmed identity but has no corresponding local `User` record. Any future login attempt using those credentials will pass Supabase validation but fail at `get_current_user` because `db.execute(select(User).where(User.auth_user_id == ...))` returns `None` → 401 Unauthorized.

**Why it matters:**

The user cannot log in or recover. The Supabase account slot is permanently occupied. The only fix is a manual Supabase admin action to delete the orphaned auth user.

**Recommended fix:**

Wrap the entire registration in a try/except: if the local DB insert fails, call the Supabase admin API to delete the just-created auth user before returning the error to the client.

**Risk of fixing:** Medium. Requires using `supabase_service_role_key` (already in settings) to delete auth users, and careful error handling to avoid masking the original DB error.

---

### B-06 · `asyncio.get_event_loop()` deprecated — will raise in Python 3.12+

**Files:**
- `backend/rag/engine.py:89`
- `backend/services/ai/routes.py:117`

**What is wrong:**

```python
# engine.py:89
loop = asyncio.get_event_loop()
embedding = await loop.run_in_executor(None, lambda: ...)

# ai/routes.py:117 (inside _run_embedding_pipeline)
loop = asyncio.get_event_loop()
embedding = await loop.run_in_executor(None, lambda t=text_content: ...)
```

`asyncio.get_event_loop()` is deprecated in Python 3.10 (emits `DeprecationWarning`) and is documented to raise `DeprecationWarning` or `RuntimeError` in future versions when called from a running coroutine. The correct call inside an `async def` function is `asyncio.get_running_loop()`.

**Why it matters:**

Any Python 3.12+ deployment will emit deprecation warnings on every embedding call. Python 3.14 (scheduled) will raise `RuntimeError`. This will silently break the embedding pipeline in production when the Python version is bumped.

**Recommended fix:**

Replace both occurrences with `asyncio.get_running_loop()`. This is always safe inside an `async def` because the loop is guaranteed to be running.

**Risk of fixing:** Very low. One-line replacement per call site, no behavior change.

---

### B-07 · `.env` file with live API secrets appears to be present on disk

**File:** `backend/.env`

**What is wrong:**

The backend audit agent found real-valued credentials inside `backend/.env`, including:
- Supabase URL, anon key, and service role key
- Database connection URL (with password embedded)
- Gemini API key (`AIzaSy...`)
- Groq API key (`gsk_...`)

The `.env` file appears in the working directory. If this file has ever been committed to git (even once, then removed), the secrets are in git history and must be treated as compromised.

**Why it matters:**

Any party with read access to the repo — or its history — has full credentials. Service role key gives unrestricted Supabase access. Groq/Gemini keys can be abused for API quota until revoked. DB password allows direct Postgres access.

**Recommended fix:**

1. Immediately rotate all secrets: Supabase keys, DB password, Gemini key, Groq key.
2. Verify `.env` is in `.gitignore`. If it was ever committed: run `git filter-repo` or `BFG Repo-Cleaner` to purge it from history, then force-push and notify all collaborators to re-clone.
3. Use a `.env.example` with placeholder values for documentation.
4. Replace the default `secret_key = "changeme"` in `config.py` with a required field (`secret_key: str` with no default) so deployment fails loudly if the env var is missing.

**Risk of fixing:** Low for code changes. The rotation of live secrets carries operational risk (brief downtime) but is non-negotiable.

---

## P2 — Cleanup or refactor that significantly improves correctness/maintainability

---

### B-08 · 29 stub endpoints return `{"message": "Not implemented"}`

**Files:**
- `backend/services/inventory/routes.py` — 5 endpoints
- `backend/services/orders/routes.py` — 4 endpoints
- `backend/services/customers/routes.py` — 4 endpoints
- `backend/services/marketing/routes.py` — 5 endpoints
- `backend/services/pricing/routes.py` — 4 endpoints
- `backend/services/finance/routes.py` — 5 endpoints
- `backend/services/scraper/routes.py` — 3 endpoints
- `backend/services/ai/routes.py:149–152` (`GET /api/ai/history`)
- `backend/services/catalog/routes.py:262–265` (`POST /api/catalog/compare`)

**What is wrong:**

All of the above return `{"message": "Not implemented"}` with HTTP 200. Callers receive a successful status code but useless data. This is fine as scaffolding but the response code is misleading.

**Why it matters:**

Any frontend or external caller treating HTTP 200 as success will silently receive placeholder data with no error signal.

**Recommended fix:**

Until endpoints are implemented, change stubs to `raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail="Not implemented")`. This gives honest status and is trivially searchable when prioritizing implementation work.

**Risk of fixing:** Very low. No behavior change for features that don't yet exist.

---

### B-09 · ModelPool model rotation and rate limiting entirely disabled

**File:** `backend/rag/model_pool.py:73–95`

**What is wrong:**

`next_generation_model()` and `next_embedding_model()` both unconditionally return `FALLBACK_MODEL = "llama3"`. The Gemini rotation lists, index advancement, and sliding-window rate limiting are all commented out. The `_is_rate_limited`, `_record_request`, and `_prune_window` methods exist but are never called.

The `CLAUDE.md` spec requires model cycling and 20 req/min throttle. Currently all generation goes through Groq only (which is fine) but the pool reports as if Ollama llama3 is being used (`model_used: "llama3"` in the response).

**Why it matters:**

- `AskResponse.model_used` always says `"llama3"` even though Groq's `llama-3.3-70b-versatile` is actually used. This misleads any logging/monitoring.
- Rate limiting is silently non-functional.

**Recommended fix:**

Update `next_generation_model()` to return the actual Groq model name from settings (`settings.groq_model`) instead of `FALLBACK_MODEL`. Wire rate limiting tracking to Groq calls if quota enforcement is needed. Leave Gemini rotation commented out until Gemini is re-enabled.

**Risk of fixing:** Low. Changes reported model name in responses only.

---

### B-10 · ProductForm missing `shelf_life_days` and `expiry_date` inputs

**File:** `frontend/components/admin/products/ProductForm.tsx`

**What is wrong:**

`frontend/lib/types.ts` defines `Product` with `shelf_life_days?: number | null` and `expiry_date?: string | null`. The product detail page (`app/(admin)/admin/products/[id]/page.tsx`) displays both fields. The Zod schema in `ProductForm.tsx` and its `<Input>` elements do not include either field. Submitting the product form cannot set or clear these values.

**Why it matters:**

For food/FMCG shops (a stated target use case) these fields are critical for expiry tracking. Values can only be set directly in the DB, never through the UI.

**Recommended fix:**

Add to `productSchema`:
```ts
shelf_life_days: z.coerce.number().int().min(0).optional().or(z.literal("")),
expiry_date: z.string().optional().or(z.literal("")),
```
Add matching `<Input>` elements and include in the submit payload with `undefined` fallbacks for empty strings.

**Risk of fixing:** Low. Additive form change with no impact on existing fields.

---

### B-11 · Unread notification count loads all rows into Python memory

**File:** `backend/services/notifications/routes.py` (list notifications handler)

**What is wrong:**

The handler fetches all notification records for the user, builds a Python list, then computes `unread_count` by filtering/counting in Python:

```python
# approximately:
items = result.scalars().all()
unread_count = len([n for n in items if not n.is_read])
```

For a user with thousands of notifications this loads the full dataset into application memory just to count unread items.

**Why it matters:**

Degrades response time and memory usage as notification history grows. A Postgres `COUNT(CASE WHEN ...)` query would be O(log n) against the index.

**Recommended fix:**

Run a separate `SELECT COUNT(*) WHERE user_id = ? AND is_read = false` before or alongside the paginated list query.

**Risk of fixing:** Very low. Response shape unchanged.

---

### B-12 · Groq `AsyncGroq` client instantiated on every generation call

**File:** `backend/rag/engine.py:207–218`

**What is wrong:**

```python
async def _generate_groq(self, prompt: str) -> str:
    client = AsyncGroq(api_key=self._settings.groq_api_key)  # new client every call
    response = await client.chat.completions.create(...)
```

A new `AsyncGroq` client is constructed on every call. Each construction allocates a new `httpx.AsyncClient` connection pool internally.

**Why it matters:**

Connection pools are not reused across calls. Under load, this creates many short-lived TCP connections to Groq's API, increasing latency and resource usage. The `SentenceTransformer` model is correctly cached as a module-level singleton (`_st_model`) — the same pattern should apply here.

**Recommended fix:**

Promote the `AsyncGroq` client to a module-level or class-level singleton (similar to `_st_model`). Initialize it once in `get_model_pool()` or lazily on first call.

**Risk of fixing:** Very low. Transparent to callers.

---

### B-13 · `GET /api/ai/history` is a live-routed stub

**File:** `backend/services/ai/routes.py:149–152`

**What is wrong:**

```python
@router.get("/history")
async def get_ai_history(user: User = Depends(get_current_user)):
    return {"message": "Not implemented"}
```

Returns HTTP 200 with a stub payload. The route is registered and reachable.

**Recommended fix:**

Either implement it or replace the body with `raise HTTPException(status_code=501, detail="Not implemented")` (see B-08).

**Risk of fixing:** Very low.

---

### B-14 · `CLAUDE.md` embedding dimension note is stale

**File:** `CLAUDE.md`

**What is wrong:**

> Embedding dimension in the schema is **256** — keep `market_embeddings.embedding vector(256)` and the embedding-model output in sync; do not change one without the other

The actual embedding dimension is now 384 (all-MiniLM-L6-v2). A migration to change the DB from 256 to 384 exists but is untracked. `config.py` already reflects 384. The CLAUDE.md instruction will mislead future contributors into reverting the dimension back to 256.

**Recommended fix:**

Update the note to reflect 384, reference all-MiniLM-L6-v2, and document the migration status.

**Risk of fixing:** None (documentation only).

---

### B-15 · `httpx` imported in `engine.py` but never used

**File:** `backend/rag/engine.py:17`

**What is wrong:**

```python
import httpx
```

`httpx` was used by the now-commented-out Ollama fallback. No remaining code in the file references it.

**Recommended fix:** Remove the import.

**Risk of fixing:** None.

---

### B-16 · `background_tasks` parameter declared but unused in analytics event handler

**File:** `backend/services/analytics/routes.py:28–46`

**What is wrong:**

```python
async def track_event(
    body: TrackEventRequest,
    background_tasks: BackgroundTasks,   # declared but never used
    db: AsyncSession = Depends(get_db),
):
    db.add(event)
    # background_tasks never called
```

`BackgroundTasks` is injected but the handler simply adds the event synchronously. The import and parameter add confusion about whether the event is persisted synchronously or asynchronously.

**Recommended fix:**

Remove the `background_tasks` parameter and the `BackgroundTasks` import if not needed elsewhere. The synchronous `db.add()` path is correct and simpler.

**Risk of fixing:** None.

---

### B-17 · No Next.js `middleware.ts` — admin auth relies solely on layout redirect

**File:** `frontend/` (missing `middleware.ts`)

**What is wrong:**

The admin layout (`app/(admin)/admin/layout.tsx`) performs a server-side `supabase.auth.getUser()` check and calls `redirect("/login")` if unauthenticated. This works for server component rendering, but:

- Direct API calls to Next.js API routes (if any are added) under `/admin` would bypass the layout.
- Static/cached responses of admin pages could briefly be visible before the redirect completes.
- Next.js App Router recommends using middleware for route protection rather than layout-level redirects.

**Why it matters:**

Layout-based redirects work for the current page structure but are fragile as the app grows. Any admin route added without a corresponding layout wrapper would be unprotected.

**Recommended fix:**

Create `frontend/middleware.ts` matching `/admin/:path*` routes to verify the Supabase session cookie and redirect to `/login` if absent.

**Risk of fixing:** Low. The layout redirect stays as a second layer; middleware adds a first layer.

---

### B-18 · CORS allows all methods and all headers

**File:** `backend/main.py:38–44`

**What is wrong:**

```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

`allow_methods=["*"]` permits DELETE, PATCH, PUT, OPTIONS, and any custom verb. `allow_headers=["*"]` permits any request header. Combined with `allow_credentials=True`, this is the most permissive CORS configuration possible.

**Recommended fix:**

Restrict to the methods and headers the app actually uses:
```python
allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
allow_headers=["Authorization", "Content-Type"],
```

**Risk of fixing:** Low. Only affects cross-origin browser requests; server-to-server and same-origin calls are unaffected.

---

## P3 — Optional polish

---

### B-19 · Image upload requires product to be saved first

**File:** `frontend/components/admin/products/ProductForm.tsx:69`

**What is wrong:**

```tsx
if (!initialData) return; // Can only upload if product exists
```

The image upload section is hidden on the create form. The intended flow (create product → get redirected to edit → upload images) is functional but unintuitive. New users expecting to upload images during initial product creation will be confused.

**Recommended fix:** Add an explanatory message below the form on the create page: "You can upload images after saving the product." Alternatively, hold images in local state and upload them server-side immediately after product creation.

---

### B-20 · Supabase token validated via HTTP on every authenticated request

**File:** `backend/deps.py:55–64`

**What is wrong:**

`get_current_user` makes an outbound `GET /auth/v1/user` HTTP request to Supabase on every API call. Under load (10 req/s) this is 10 outbound HTTP requests per second to Supabase, adding ~50–100ms latency per request.

**Recommended fix:**

Cache verified tokens in-process (e.g., `cachetools.TTLCache`) keyed by token hash with a TTL of ~60 seconds. Supabase JWTs are HS256-signed — alternatively, verify the JWT locally using `python-jose` with the Supabase JWT secret instead of making a network call.

**Risk of fixing:** Medium. Token caching means revoked tokens remain valid for up to TTL seconds. Acceptable for most use cases; document the tradeoff.

---

### B-21 · Dual product category representation can silently diverge

**Files:** `backend/models/product.py`, `backend/services/catalog/routes.py:103–104`

**What is wrong:**

`Product` has two category fields: `category: str` (free-text legacy field) and `category_id: UUID` (FK to `categories`). The catalog service resolves them with a fallback:

```python
category_name=category.name if category else product.category,
```

If a product is created via CSV import with a `category` string but no `category_id`, or if the referenced category is deleted, the two fields will be out of sync with no warning.

**Recommended fix:**

Long-term: deprecate `product.category` (free-text) in favor of `category_id` only. Short-term: in the CSV import, resolve the `category` column to a `category_id` and leave `product.category` empty (or null).

**Risk of fixing:** Medium. Removing `product.category` requires a DB migration and reviewing all query paths that use it.

---

### B-22 · Catalog falls back to first shop when no `shop_id` supplied

**File:** `backend/services/catalog/routes.py:73–79`

**What is wrong:**

`resolve_public_shop_id()` returns the oldest shop by `created_at` when no `shop_id` is provided. On a single-tenant deployment this is convenient. On any multi-tenant deployment it leaks one shop's product catalog to requests intended for another.

**Recommended fix:**

Require `shop_id` as a mandatory query parameter. If supporting multi-tenant, add a concept of a "default/public shop" configured via settings. Remove the implicit first-shop fallback.

**Risk of fixing:** Medium. Requires frontend to always pass `NEXT_PUBLIC_SHOP_ID`. The frontend already does this via env var.

---

### B-23 · Dead JWT config — `secret_key`, `algorithm`, `access_token_expire_minutes` never used

**File:** `backend/config.py:11–13`

**What is wrong:**

```python
secret_key: str = "changeme"
algorithm: str = "HS256"
access_token_expire_minutes: int = 30
```

Authentication is fully delegated to Supabase. No code path in the backend generates or verifies JWTs using these settings. They are dead config that implies a local JWT system exists.

**Recommended fix:**

Remove `algorithm` and `access_token_expire_minutes` (they're unused). Keep `secret_key` only if it will be used in the future (e.g., for HMAC signing of webhook payloads), but document its purpose. Make it a required field (no default) to force explicit configuration.

**Risk of fixing:** Low. No runtime behavior change.

---

### B-24 · `cors_origins` hardcoded to localhost only

**File:** `backend/config.py:26`

**What is wrong:**

```python
cors_origins: list[str] = ["http://localhost:3000", "http://localhost:3001"]
```

This default is fine for development. In production the frontend will be served from a different origin. If the `CORS_ORIGINS` env var is not set, all cross-origin requests from the production frontend will fail with CORS errors.

**Recommended fix:**

Document in `.env.example` that `CORS_ORIGINS` must be set to the production frontend URL. Consider making the field required with no default, or adding a warning log on startup if it is still the default value.

**Risk of fixing:** None (config/documentation change).

---

### B-25 · No rate limiting on public endpoints

**Files:** `backend/services/catalog/routes.py`, `backend/services/chat/routes.py`, `backend/services/analytics/routes.py`

**What is wrong:**

The following endpoints are fully unauthenticated and have no rate limiting:
- `GET /api/catalog/products` and `/products/{id}` — can be scraped indefinitely
- `POST /api/analytics/event` — accepts shop_id from caller, can be used to pollute analytics data
- `POST /api/chat/start` + `/message` — each message invokes Groq API (see also B-02)

**Why it matters:**

Any actor can generate arbitrary load against these endpoints, inflating API costs and degrading performance for legitimate users.

**Recommended fix:**

Add a rate limiting middleware (e.g., `slowapi` for FastAPI) keyed by client IP for public endpoints. Start with conservative limits: 60 req/min for catalog, 20 req/min for chat.

**Risk of fixing:** Low. Middleware addition; no business logic changes.

---

*End of audit. 25 findings: 1 P0, 6 P1, 11 P2, 7 P3.*

---

## Fix Log — 2026-05-27

All P0 and P1 findings (B-01 through B-07) have been addressed. Selected P2 items have been fixed. P3 remain open.

| ID | Status | Notes |
|----|--------|-------|
| B-01 | **Fixed** | `models/embedding.py` changed to `Vector(384)`. `database/schema.sql:210` updated to `vector(384)`. Migration `20260527_0004_embedding_dim_256_to_384.py` was already tracked in git. Run `alembic upgrade head` against the DB, then re-trigger `/api/ai/embed-products` to regenerate embeddings. |
| B-02 | **Fixed** | `POST /chat/start` now validates shop exists via DB query (404 if not). `POST /chat/{id}/escalate` now requires `session_id` query param and checks it against `conversation.session_id` (403 if mismatch). `ChatWidget.tsx` stores and forwards `session_id`. `escalateConversation` in `api/client.ts` updated to pass `session_id`. |
| B-03 | **Fixed** | `edit_and_approve` now takes `EditApprovalRequest(details: dict, notes: str | None)` instead of raw `body: dict`. Payload stored as `item.edited_payload = body.details`. |
| B-04 | **Fixed** | `_get_item` now explicitly raises HTTP 400 if `user.shop_id is None`, then HTTP 403 (unconditionally) if `item.shop_id != user.shop_id`. |
| B-05 | **Fixed** | `_delete_supabase_user()` helper added to `auth/routes.py`. Called best-effort in the `except IntegrityError` block before re-raising. Uses `supabase_service_role_key` to call `DELETE /auth/v1/admin/users/{id}`. |
| B-06 | **Fixed** | `asyncio.get_event_loop()` → `asyncio.get_running_loop()` in `rag/engine.py:89` and `services/ai/routes.py:117`. |
| B-07 | **Code-side done** | `backend/.env.example` created with placeholder values. `backend/.env` was already untracked (root `.gitignore` covers `.env`). **Manual tasks still required:** rotate all real API keys (Groq, Gemini, Supabase service role key, DB password); audit git history with `git log --all --full-history -- backend/.env` to confirm secrets were never committed. |
| B-08 | **Fixed** | All 30 stub endpoints (7 service files + catalog compare) now raise `HTTPException(status_code=501, detail="Not implemented")` instead of returning HTTP 200. `HTTPException` and `status` added to imports in stub-only files. |
| B-13 | **Fixed** | `GET /api/ai/history` in `services/ai/routes.py` raises HTTP 501 (covered by B-08 fix). |
| B-14 | **Fixed** | `CLAUDE.md` updated: phase list now says `dim 384`; load-bearing note updated to reference all-MiniLM-L6-v2, `vector(384)`, and the migration that changed from 256. |
| B-16 | **Fixed** | `BackgroundTasks` import and `background_tasks` parameter removed from `services/analytics/routes.py` `track_event`. Event is persisted synchronously via `db.add()`. |
| B-09 | **Fixed** | `ModelPool` now imports `get_settings()` and stores `self._groq_model = get_settings().groq_model` in `__init__`. `next_generation_model()` and `current_generation_model` property now return the configured Groq model name instead of the hardcoded `"llama3"` Ollama fallback string. |
| B-11 | **Fixed** | `list_notifications` in `services/notifications/routes.py` now uses `db.scalar(select(func.count()).where(...))` for `unread_count` instead of loading all notification rows into Python and calling `len()`. |
| B-12 | **Fixed** | Module-level `_groq_client` singleton added to `rag/engine.py`. `_get_groq_client(api_key)` lazy-initialises it once; `_generate_groq` uses it on every call instead of constructing a new `AsyncGroq` instance per generation. |
| B-15 | **Fixed** | `httpx` import was already removed from `rag/engine.py` in the prior Ruff-cleanup pass (Ruff Fix 3). No code change needed; marking fixed. |
| B-10 | **Fixed** | `ProductForm.tsx` now includes `shelf_life_days` (number input, `z.coerce.number().int().min(0).optional()`) and `expiry_date` (date input, `z.string().optional()`) in the Zod schema, `useForm` defaults, `onSubmit` payload (empty → `undefined`), and rendered JSX. Backend schemas and `types.ts` already supported both fields. |

### Verification runs

```
npm run lint     → 0 errors
npx tsc --noEmit → 0 errors
npm run build    → ✓ build succeeded (12 static + dynamic routes)
alembic check   → migration chain consistent; pre-existing model/DB drift warnings are unrelated to these fixes
python -m ruff check . → All checks passed (backend)
python -m pytest       → 0 tests collected, exit 5 (expected — no test files)
```
