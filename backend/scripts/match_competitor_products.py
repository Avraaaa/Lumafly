"""
Batch match competitor products to own shop products using local sentence-transformers.

Usage (default is dry-run — no writes):
    uv run python backend/scripts/match_competitor_products.py --limit 100 --batch-size 64
    uv run python backend/scripts/match_competitor_products.py --limit 100 --batch-size 64 --apply
    uv run python backend/scripts/match_competitor_products.py --batch-size 64 --apply

Railway notes (for later):
  - Run SentenceTransformer(...) at build/startup to pre-download; cache at ~/.cache/huggingface.
  - Mount a persistent volume for the model cache to avoid re-downloading on each deploy.
  - 6821-row embedding job must run as a Railway cron/worker, not inside a request handler.
  - Consider a dedicated Railway worker service; use Celery or a simple task queue.
"""

from __future__ import annotations

import argparse
import asyncio
import re
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

# ── Path bootstrap so backend package is importable ──────────────────────────
REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
sys.path.insert(0, str(REPO_ROOT))

# Load .env before importing backend config
from dotenv import load_dotenv  # noqa: E402
load_dotenv(BACKEND_DIR / ".env")

import numpy as np  # noqa: E402
from sentence_transformers import SentenceTransformer  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402

from backend.config import get_settings  # noqa: E402

FRONTEND_ENV = REPO_ROOT / "frontend" / ".env.local"
MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
MODEL_VERSION = "all-MiniLM-L6-v2"


# ─────────────────────────────────────────────────────────────────────────────
# Text helpers
# ─────────────────────────────────────────────────────────────────────────────

def normalize_text(s: Optional[str]) -> str:
    if not s:
        return ""
    s = s.lower()
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def token_overlap_score(a: str, b: str) -> float:
    """Jaccard similarity on word token sets."""
    ta = set(normalize_text(a).split())
    tb = set(normalize_text(b).split())
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def category_match_score(cp_cat: Optional[str], prod_cat: Optional[str]) -> float:
    a, b = normalize_text(cp_cat), normalize_text(prod_cat)
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    return token_overlap_score(a, b) * 0.5


def brand_match_score(cp_brand: Optional[str], prod_name: Optional[str]) -> float:
    """products table has no brand column — compare cp brand against product name tokens."""
    a = normalize_text(cp_brand)
    b = normalize_text(prod_name)
    if not a or not b:
        return 0.0
    return 1.0 if a in b else token_overlap_score(a, b)


def price_sanity_score(cp_price: Optional[Any], prod_price: Optional[Any]) -> float:
    try:
        p1 = float(cp_price)
        p2 = float(prod_price)
    except (TypeError, ValueError):
        return 0.0
    if p1 <= 0 or p2 <= 0:
        return 0.0
    ratio = max(p1, p2) / min(p1, p2)
    if ratio <= 2.0:
        return 1.0
    if ratio <= 3.0:
        return 0.5
    return 0.0


def build_competitor_text(row: Any) -> str:
    parts: list[str] = []
    for field in ("external_name", "brand", "category", "external_seller"):
        v = row[field]
        if v:
            parts.append(str(v))
    for field in ("price", "original_price", "discount_percentage", "stock_status",
                  "rating", "review_count", "sold_count"):
        v = row[field]
        if v is not None:
            parts.append(str(v))
    return " ".join(parts).strip()


def build_product_text(row: Any) -> str:
    parts: list[str] = []
    for field in ("name", "sku", "category", "description"):
        v = row[field]
        if v:
            parts.append(str(v))
    tags = row["tags"]
    if tags:
        parts.extend(tags)
    price = row["price"]
    if price is not None:
        parts.append(str(price))
    return " ".join(parts).strip()


def vec_to_str(v: list[float]) -> str:
    return "[" + ",".join(str(x) for x in v) + "]"


# ─────────────────────────────────────────────────────────────────────────────
# DB helpers
# ─────────────────────────────────────────────────────────────────────────────

def read_shop_id_from_env() -> Optional[uuid.UUID]:
    if not FRONTEND_ENV.exists():
        return None
    for line in FRONTEND_ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith("NEXT_PUBLIC_SHOP_ID="):
            raw = line.split("=", 1)[1].strip().strip('"')
            try:
                return uuid.UUID(raw)
            except ValueError:
                return None
    return None


async def check_matched_at_exists(session_factory: async_sessionmaker) -> bool:
    async with session_factory() as session:
        result = await session.execute(text("""
            SELECT COUNT(*) FROM information_schema.columns
            WHERE table_name = 'competitor_products' AND column_name = 'matched_at'
        """))
        return result.scalar_one() > 0


async def load_products(session_factory: async_sessionmaker, shop_id: Optional[uuid.UUID]) -> list[dict]:
    shop_filter = "AND p.shop_id = CAST(:shop_id AS uuid)" if shop_id else ""
    async with session_factory() as session:
        result = await session.execute(
            text(f"""
                SELECT p.id::text, p.name, p.sku, p.category, p.description, p.tags, p.price
                FROM products p
                WHERE p.is_active = true
                {shop_filter}
                ORDER BY p.created_at
            """),
            {"shop_id": str(shop_id)} if shop_id else {},
        )
        return [dict(r) for r in result.mappings()]


async def load_existing_product_embedding_ids(session_factory: async_sessionmaker) -> set[str]:
    async with session_factory() as session:
        result = await session.execute(text("SELECT product_id::text FROM market_embeddings"))
        return {row[0] for row in result}


async def upsert_product_embeddings(
    session_factory: async_sessionmaker,
    product_id: str,
    embedding: list[float],
) -> None:
    async with session_factory() as session:
        await session.execute(text("""
            INSERT INTO market_embeddings (id, product_id, embedding, model_version, computed_at)
            VALUES (uuid_generate_v4(), CAST(:pid AS uuid), CAST(:emb AS vector), :mv, NOW())
            ON CONFLICT ON CONSTRAINT uq_market_embeddings_product_id
            DO UPDATE SET embedding = EXCLUDED.embedding,
                          model_version = EXCLUDED.model_version,
                          computed_at = EXCLUDED.computed_at
        """), {"pid": product_id, "emb": vec_to_str(embedding), "mv": MODEL_VERSION})
        await session.commit()


async def load_competitor_products(
    session_factory: async_sessionmaker,
    only_unmatched: bool,
    limit: Optional[int],
) -> list[dict]:
    where = "WHERE cp.product_id IS NULL" if only_unmatched else ""
    limit_clause = f"LIMIT {limit}" if limit else ""
    async with session_factory() as session:
        result = await session.execute(text(f"""
            SELECT cp.id::text, cp.external_name, cp.brand, cp.category,
                   cp.external_seller, cp.price, cp.original_price,
                   cp.discount_percentage, cp.stock_status,
                   cp.rating, cp.review_count, cp.sold_count,
                   cp.product_id::text AS product_id
            FROM competitor_products cp
            {where}
            ORDER BY cp.scraped_at DESC NULLS LAST
            {limit_clause}
        """))
        return [dict(r) for r in result.mappings()]


async def load_existing_competitor_embedding_ids(
    session_factory: async_sessionmaker,
    competitor_ids: list[str],
) -> set[str]:
    if not competitor_ids:
        return set()
    async with session_factory() as session:
        result = await session.execute(text("""
            SELECT competitor_product_id::text
            FROM competitor_embeddings
            WHERE competitor_product_id = ANY(CAST(:ids AS uuid[]))
        """), {"ids": competitor_ids})
        return {row[0] for row in result}


async def insert_competitor_embeddings_batch(
    session_factory: async_sessionmaker,
    rows: list[tuple[str, list[float]]],  # (competitor_product_id, embedding)
) -> None:
    if not rows:
        return
    async with session_factory() as session:
        for cp_id, emb in rows:
            await session.execute(text("""
                INSERT INTO competitor_embeddings
                    (id, competitor_product_id, embedding, model_version, computed_at)
                VALUES
                    (uuid_generate_v4(), CAST(:cp_id AS uuid), CAST(:emb AS vector), :mv, NOW())
                ON CONFLICT ON CONSTRAINT uq_competitor_embeddings_cp_id DO NOTHING
            """), {"cp_id": cp_id, "emb": vec_to_str(emb), "mv": MODEL_VERSION})
        await session.commit()


async def load_all_product_embeddings(session_factory: async_sessionmaker) -> tuple[list[str], np.ndarray]:
    """Returns (product_id_list, embeddings_matrix shape (N, 384))."""
    async with session_factory() as session:
        result = await session.execute(text("""
            SELECT me.product_id::text, me.embedding::text
            FROM market_embeddings me
            ORDER BY me.computed_at
        """))
        rows = result.fetchall()
    if not rows:
        return [], np.empty((0, 384), dtype=np.float32)
    ids = [r[0] for r in rows]
    vecs = []
    for r in rows:
        raw = r[1].strip("[]").split(",")
        vecs.append([float(x) for x in raw])
    return ids, np.array(vecs, dtype=np.float32)


async def load_competitor_embeddings_batch(
    session_factory: async_sessionmaker,
    competitor_ids: list[str],
) -> dict[str, np.ndarray]:
    """Returns {competitor_product_id: embedding_vector}."""
    if not competitor_ids:
        return {}
    async with session_factory() as session:
        result = await session.execute(text("""
            SELECT competitor_product_id::text, embedding::text
            FROM competitor_embeddings
            WHERE competitor_product_id = ANY(CAST(:ids AS uuid[]))
        """), {"ids": competitor_ids})
        rows = result.fetchall()
    out: dict[str, np.ndarray] = {}
    for cp_id, raw in rows:
        vals = raw.strip("[]").split(",")
        out[cp_id] = np.array([float(x) for x in vals], dtype=np.float32)
    return out


async def apply_matches_batch(
    session_factory: async_sessionmaker,
    matches: list[dict],
    has_matched_at: bool,
) -> None:
    """Write auto-linked matches and candidates to competitor_products.

    Auto-matches get matched_by='auto'. Candidates get matched_by=NULL
    (product_id + confidence are written so they appear in Needs Review).
    """
    if not matches:
        return
    now_ts = datetime.now(tz=timezone.utc)
    async with session_factory() as session:
        for m in matches:
            is_candidate = m.get("is_candidate", False)
            if has_matched_at:
                await session.execute(text("""
                    UPDATE competitor_products
                    SET product_id = CAST(:pid AS uuid),
                        match_confidence = :conf,
                        match_reason = CAST(:reason AS jsonb),
                        matched_by = :matched_by,
                        matched_at = CAST(:ts AS timestamptz)
                    WHERE id = CAST(:cp_id AS uuid)
                      AND product_id IS NULL
                """), {
                    "pid": m["product_id"],
                    "conf": str(m["confidence"]),
                    "reason": _reason_json(m),
                    "matched_by": None if is_candidate else "auto",
                    "ts": now_ts,
                    "cp_id": m["competitor_id"],
                })
            else:
                await session.execute(text("""
                    UPDATE competitor_products
                    SET product_id = CAST(:pid AS uuid),
                        match_confidence = :conf,
                        match_reason = CAST(:reason AS jsonb),
                        matched_by = :matched_by
                    WHERE id = CAST(:cp_id AS uuid)
                      AND product_id IS NULL
                """), {
                    "pid": m["product_id"],
                    "conf": str(m["confidence"]),
                    "reason": _reason_json(m),
                    "matched_by": None if is_candidate else "auto",
                    "cp_id": m["competitor_id"],
                })
        await session.commit()


def _reason_json(m: dict) -> str:
    import json
    return json.dumps({
        "emb": round(m["emb_score"], 4),
        "cat": round(m["cat_score"], 4),
        "tok": round(m["tok_score"], 4),
        "brand": round(m["brand_score"], 4),
        "price": round(m["price_score"], 4),
        "final": round(m["confidence"], 4),
    })


# ─────────────────────────────────────────────────────────────────────────────
# Main
# ─────────────────────────────────────────────────────────────────────────────

async def run(args: argparse.Namespace) -> None:
    t0 = time.time()

    settings = get_settings()
    engine = create_async_engine(
        settings.database_url,
        connect_args={"statement_cache_size": 0},
    )
    session_factory = async_sessionmaker(engine)

    # ── Resolve shop_id ───────────────────────────────────────────────────────
    shop_id: Optional[uuid.UUID] = None
    if args.shop_id:
        shop_id = uuid.UUID(args.shop_id)
    else:
        shop_id = read_shop_id_from_env()
        if shop_id:
            print(f"Using shop_id from frontend .env.local: {shop_id}")
        else:
            print("No --shop-id provided and none found in frontend/.env.local. Loading all products.")

    only_unmatched_flag = not args.include_matched
    print("\n=== Config ===")
    print(f"min_auto_score  : {args.min_auto_score}")
    print(f"candidate_score : {args.candidate_score}")
    print(f"apply           : {args.apply}")
    print(f"write_candidates: {args.write_candidates}")
    print(f"only_unmatched  : {only_unmatched_flag}")
    print("==============\n")

    # ── Check matched_at column ───────────────────────────────────────────────
    has_matched_at = await check_matched_at_exists(session_factory)
    if not has_matched_at:
        print("WARNING: matched_at column not found in competitor_products.")
        print("  Run: uv run python -m alembic -c backend/alembic.ini upgrade head")
        print("  matched_at will be skipped in writes.")

    # ── Authenticate with HuggingFace Hub (optional — public model works without) ──
    if settings.hf_token:
        try:
            from huggingface_hub import login as hf_login
            hf_login(token=settings.hf_token, add_to_git_credential=False)
            print("Authenticated with HuggingFace Hub.")
        except Exception as e:
            print(f"HF login failed (token may be invalid) -- continuing unauthenticated: {e}")

    # ── Load sentence-transformers model ──────────────────────────────────────
    print(f"Loading model {MODEL_NAME} ...")
    model = SentenceTransformer(MODEL_NAME)
    print("Model loaded.")

    # ── Step 1: Embed own products ─────────────────────────────────────────────
    stats = {
        "prod_embedded": 0,
        "prod_skipped": 0,
        "comp_embedded": 0,
        "comp_skipped": 0,
        "auto_matched": 0,
        "candidates": 0,
        "unmatched": 0,
        "confidences": [],
    }

    if not args.skip_embedding:
        print("\n[1/4] Embedding own products ...")
        products = await load_products(session_factory, shop_id)
        existing_prod_ids = await load_existing_product_embedding_ids(session_factory)
        to_embed_prods = [p for p in products if p["id"] not in existing_prod_ids]
        stats["prod_skipped"] = len(products) - len(to_embed_prods)

        if to_embed_prods:
            texts = [build_product_text(p) for p in to_embed_prods]
            vecs = model.encode(texts, batch_size=args.batch_size, normalize_embeddings=True, show_progress_bar=True)
            for prod, vec in zip(to_embed_prods, vecs):
                await upsert_product_embeddings(session_factory, prod["id"], vec.tolist())
                stats["prod_embedded"] += 1
            print(f"  Products embedded: {stats['prod_embedded']}, skipped: {stats['prod_skipped']}")
        else:
            print(f"  All {stats['prod_skipped']} products already embedded.")

    # ── Step 2: Embed competitor products ─────────────────────────────────────
    only_unmatched = only_unmatched_flag
    print(f"\n[2/4] Loading competitor products (only_unmatched={only_unmatched}, limit={args.limit}) ...")
    competitors = await load_competitor_products(session_factory, only_unmatched, args.limit)
    print(f"  Loaded {len(competitors)} competitor products.")

    if not args.skip_embedding:
        comp_ids = [c["id"] for c in competitors]
        already_embedded_ids = await load_existing_competitor_embedding_ids(session_factory, comp_ids)
        to_embed_comps = [c for c in competitors if c["id"] not in already_embedded_ids]
        stats["comp_skipped"] = len(competitors) - len(to_embed_comps)

        if to_embed_comps:
            print(f"  Embedding {len(to_embed_comps)} competitors (skipping {stats['comp_skipped']} already done) ...")
            batch_rows: list[tuple[str, list[float]]] = []
            for i in range(0, len(to_embed_comps), args.batch_size):
                batch = to_embed_comps[i : i + args.batch_size]
                texts = [build_competitor_text(c) for c in batch]
                vecs = model.encode(texts, batch_size=args.batch_size, normalize_embeddings=True, show_progress_bar=False)
                for c, vec in zip(batch, vecs):
                    batch_rows.append((c["id"], vec.tolist()))
                stats["comp_embedded"] += len(batch)
                if stats["comp_embedded"] % 500 == 0:
                    print(f"  ... embedded {stats['comp_embedded']} competitors so far")
            await insert_competitor_embeddings_batch(session_factory, batch_rows)
            print(f"  Competitor embeddings created: {stats['comp_embedded']}, skipped: {stats['comp_skipped']}")
        else:
            print(f"  All {stats['comp_skipped']} competitor embeddings already exist.")

    # ── Step 3: Load all product embeddings into memory ───────────────────────
    print("\n[3/4] Loading product embeddings into memory ...")
    prod_ids, prod_embs = await load_all_product_embeddings(session_factory)
    print(f"  Loaded {len(prod_ids)} product embeddings.")

    if len(prod_ids) == 0:
        print("No product embeddings available. Run without --skip-embedding first.")
        await engine.dispose()
        return

    # Build a lookup: prod_id -> product row
    all_products_by_id = {p["id"]: p for p in await load_products(session_factory, shop_id)}

    # ── Step 4: Match competitors ─────────────────────────────────────────────
    print(f"\n[4/4] Matching {len(competitors)} competitors ...")
    if args.apply:
        print("  Mode: --apply (writes ENABLED)")
    else:
        print("  Mode: DRY RUN (pass --apply to write)")

    comp_ids = [c["id"] for c in competitors]
    comp_emb_map = await load_competitor_embeddings_batch(session_factory, comp_ids)

    pending_writes: list[dict] = []
    top_matches: list[dict] = []

    for i, comp in enumerate(competitors):
        if i > 0 and i % 100 == 0:
            print(f"  Progress: {i}/{len(competitors)} checked, "
                  f"{stats['auto_matched']} matched, {stats['candidates']} candidates ...")

        comp_vec = comp_emb_map.get(comp["id"])
        if comp_vec is None:
            stats["unmatched"] += 1
            continue

        # Dot product similarity (embeddings are normalized)
        sims = prod_embs @ comp_vec  # shape (N,)
        best_idx = int(np.argmax(sims))
        emb_score = float(sims[best_idx])
        best_prod_id = prod_ids[best_idx]
        best_prod = all_products_by_id.get(best_prod_id)
        if best_prod is None:
            stats["unmatched"] += 1
            continue

        cat_score = category_match_score(comp.get("category"), best_prod.get("category"))
        tok_score = token_overlap_score(
            (comp.get("external_name") or ""),
            (best_prod.get("name") or ""),
        )
        brand_score = brand_match_score(comp.get("brand"), best_prod.get("name"))
        price_score = price_sanity_score(comp.get("price"), best_prod.get("price"))

        final = (
            0.55 * emb_score
            + 0.20 * cat_score
            + 0.15 * tok_score
            + 0.05 * brand_score
            + 0.05 * price_score
        )

        match_info = {
            "competitor_id": comp["id"],
            "comp_name": comp.get("external_name") or "",
            "comp_price": comp.get("price"),
            "product_id": best_prod_id,
            "prod_name": best_prod.get("name") or "",
            "prod_price": best_prod.get("price"),
            "emb_score": emb_score,
            "cat_score": cat_score,
            "tok_score": tok_score,
            "brand_score": brand_score,
            "price_score": price_score,
            "confidence": final,
        }

        passes_guardrails = (
            emb_score >= 0.60
            and tok_score >= 0.08
            and cat_score > 0
        )

        if final >= args.min_auto_score and passes_guardrails:
            stats["auto_matched"] += 1
            stats["confidences"].append(final)
            pending_writes.append(match_info)
            if len(top_matches) < 20:
                top_matches.append({**match_info, "tier": "auto"})
            if args.apply and len(pending_writes) >= 200:
                await apply_matches_batch(session_factory, pending_writes, has_matched_at)
                pending_writes.clear()
        elif final >= args.candidate_score or (final >= args.min_auto_score and not passes_guardrails):
            stats["candidates"] += 1
            if len(top_matches) < 20:
                top_matches.append({**match_info, "tier": "candidate"})
            if args.write_candidates:
                pending_writes.append({**match_info, "is_candidate": True})
        else:
            stats["unmatched"] += 1

    # Flush remaining writes
    if args.apply and pending_writes:
        await apply_matches_batch(session_factory, pending_writes, has_matched_at)

    await engine.dispose()
    elapsed = time.time() - t0

    # ── Print summary ─────────────────────────────────────────────────────────
    avg_conf = (
        sum(stats["confidences"]) / len(stats["confidences"])
        if stats["confidences"] else 0.0
    )

    print("\n" + "=" * 50)
    print("=== Match Summary ===")
    print("=" * 50)
    print(f"Total competitors checked : {len(competitors)}")
    print(f"Embeddings created        : {stats['comp_embedded']}")
    print(f"Embeddings skipped        : {stats['comp_skipped']}")
    cand_note = "written as needs_review" if args.write_candidates else "not written (pass --write-candidates)"
    print(f"Auto-matched              : {stats['auto_matched']}  (>= {args.min_auto_score}, guardrails pass)")
    print(f"Candidates                : {stats['candidates']}  ({args.candidate_score}-{args.min_auto_score} OR guardrails fail, {cand_note})")
    print(f"Unmatched                 : {stats['unmatched']}  (< {args.candidate_score})")
    print(f"Average confidence        : {avg_conf:.4f}")
    print(f"Runtime                   : {elapsed:.1f}s")
    if not args.apply:
        print("\nDRY RUN -- pass --apply to write product_id to DB")

    print("\n--- Top 20 Proposed Matches ---")
    header = f"{'#':<3} {'Tier':<10} {'Conf':>6}  {'Comp Name':<35} {'CompP':>8}  {'Prod Name':<35} {'ProdP':>8}  {'Emb':>6}"
    print(header)
    print("-" * len(header))
    for idx, m in enumerate(top_matches, 1):
        cn = (m["comp_name"] or "")[:34]
        pn = (m["prod_name"] or "")[:34]
        cp = f"{float(m['comp_price']):.0f}" if m["comp_price"] else "N/A"
        pp = f"{float(m['prod_price']):.0f}" if m["prod_price"] else "N/A"
        print(
            f"{idx:<3} {m['tier']:<10} {m['confidence']:>6.4f}  {cn:<35} {cp:>8}  {pn:<35} {pp:>8}  {m['emb_score']:>6.4f}"
        )


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Batch match competitor products to own products.")
    p.add_argument("--shop-id", default=None, help="UUID of shop to filter own products.")
    p.add_argument("--limit", type=int, default=None, help="Max competitors to process (default: all).")
    p.add_argument("--batch-size", type=int, default=64, help="Encode batch size.")
    p.add_argument("--min-auto-score", type=float, default=0.72, help="Threshold for auto-linking.")
    p.add_argument("--candidate-score", type=float, default=0.60, help="Lower bound for candidate range.")
    p.add_argument("--apply", action="store_true", help="Write matches to DB (default is dry-run).")
    p.add_argument("--write-candidates", action="store_true", help="Also persist candidate matches (0.60–min-auto-score) as needs_review.")
    p.add_argument("--skip-embedding", action="store_true", help="Skip embedding step (assumes embeddings exist).")
    p.add_argument("--include-matched", action="store_true", help="Include already-matched competitors.")
    return p.parse_args()


if __name__ == "__main__":
    args = parse_args()
    asyncio.run(run(args))
