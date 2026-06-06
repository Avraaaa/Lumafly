# Import + Matching Pipeline — Debug Attempts

## What we were trying to do
Load `scraper demo/scraperactual/products_data.json` (6821 scraped Daraz competitor products) into the Supabase DB (`competitor_products` + `price_snapshots`), then run matching to link them to shop products so the variance/pricing engine can see them.

---

## Run 1 — First bulk rewrite
**Code**: replaced per-item `SELECT + flush + flush` loop with bulk approach (one SELECT for all existing URLs, then `db.add_all` + flush).
**Error**:
```
asyncpg.exceptions.ConnectionDoesNotExistError: connection was closed in the middle of operation
SQL: INSERT INTO competitor_products ... [single row shown]
```
**Cause**: Single `db.add_all(6821_items)` + one `flush()` → giant INSERT statement (~18MB with raw_payload JSON per row). Supabase PgBouncer drops connection mid-statement.

---

## Run 2 — After batching to 200 rows per flush
**Code**: Loop `db.add_all(batch_200)` + `flush()` per batch.
**Error**:
```
asyncpg.exceptions.QueryCanceledError: canceling statement due to statement timeout
SQL: INSERT INTO platforms (name, base_url, is_active) VALUES ...
```
**Cause**: Added `_ensure_platforms_committed()` which opens a SECOND session (from `backend.deps.async_session`) for platform creation. The background task from the UI button click (running the OLD slow code) still had an open uncommitted transaction holding a lock on the `platforms` table → INSERT waited for lock → hit Supabase's 8-second `statement_timeout`.
**Fix attempted**: Restarted backend to kill stuck background task.

---

## Run 3 — After backend restart
**Same error** on platform INSERT (same `statement_timeout`).
**Cause**: The separate-session approach (`_ensure_platforms_committed` using `backend.deps.async_session`) consistently fails. Root cause uncertain — could be `idle_in_transaction_session_timeout` killing the inner session's connection during normalization, or connection pool exhaustion, or PgBouncer's transaction mode causing session state issues with two concurrent engines.

---

## Run 4 — Reverted to main-session platform creation
**Code**: Removed `_ensure_platforms_committed` entirely. Reverted to calling `get_or_create_platform(db, ...)` within the main session (same as original `upsert_competitor_product` pattern). Kept 200-row batch INSERTs.
**Result**: ✅ **SUCCEEDED**
```
platform ok: id=14  (0.8s)
import result: {'imported': 6821, 'new': 6821, 'updated': 0, 'skipped': 0, 'snapshots': 6821}  (875.8s)
competitor_products after: 6821
price_snapshots total: 6821
```
875 seconds (~14.6 minutes) total for the import. Slow because Supabase is in `ap-northeast-1` (Japan) and each 200-row batch of rows with large `raw_payload` JSON still takes ~25 seconds per batch.

**Matching step started** — was downloading `sentence-transformers/all-MiniLM-L6-v2` model when shell was killed at the 35-minute mark. Matching itself (embed 6821 competitors + vector-search against shop products) would take additional time.

---

## Current state of the DB
- `competitor_products`: 6821 rows ✅
- `price_snapshots`: 6821 rows ✅
- `competitor_products.product_id`: all NULL (matching not yet run)
- Variance scores: 0 (matching must run first)

---

## What still needs to happen
1. **Run matching** — `POST /matching/run` or run step 2 of `scripts/test_pipeline.py` standalone. Matching embeds each competitor product (sentence-transformers) and does a pgvector cosine similarity search against shop products. For 6821 items this will take a long time.
2. **Run variance** — after matching, call `POST /pricing/generate-suggestions`.

## Key lessons
- Platform `INSERT` must happen in the SAME session as the rest of the import (not a separate session). Separate session causes timeout on Supabase.
- 200-row batches work but are slow (~25s/batch × 35 batches = ~14 min). Smaller `raw_payload` or stripping it before insert would help.
- The import endpoint uses `asyncio.create_task` (background task). 14+ minutes is fine for a background task — UI shows "started" immediately.
- Matching per-item loop (6821 × embed + vector search) will be even slower. Consider batch embedding.
