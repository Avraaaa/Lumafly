"""
Market coverage enrichment script.

Ensures the pricing engine has varied competitor coverage across shop products
without re-scraping or re-importing data.

Steps:
  1. Load active own products + current linked competitor counts
  2. Assign target tier and competitor count per product (signal-aware, seeded)
  3. Part C: Link existing unlinked scraped rows using text/category similarity
  4. Part D: Optionally generate synthetic competitor rows (--allow-generated-fill)
  5. Insert price_snapshots for every newly linked/created row

Usage:
    uv run python backend/scripts/enrich_market_coverage.py --dry-run   (default)
    uv run python backend/scripts/enrich_market_coverage.py --apply
    uv run python backend/scripts/enrich_market_coverage.py --apply --allow-generated-fill
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import random
import re
import sys
import time
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
sys.path.insert(0, str(REPO_ROOT))

from dotenv import load_dotenv  # noqa: E402
load_dotenv(BACKEND_DIR / ".env")

from sqlalchemy import text  # noqa: E402
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402

from backend.config import get_settings  # noqa: E402

FRONTEND_ENV = REPO_ROOT / "frontend" / ".env.local"

# ─────────────────────────────────────────────────────────────────────────────
# Price band definitions
# competitor price = own_price * uniform(lo, hi)
# must produce an *average* competitor price that puts the variance tier as named
# ─────────────────────────────────────────────────────────────────────────────
PRICE_BANDS: dict[str, tuple[float, float]] = {
    "safe":                 (0.92, 1.08),
    "overpriced":           (0.78, 0.89),
    "critical_overpriced":  (0.55, 0.77),
    "underpriced":          (1.15, 1.35),
    "critical_underpriced": (1.40, 2.00),
}

SELLERS = [
    ("Daraz",    "www.daraz.com.bd"),
    ("Pickaboo", "www.pickaboo.com"),
    ("Chaldal",  "www.chaldal.com"),
    ("Shajgoj",  "www.shajgoj.com"),
    ("Rokomari", "www.rokomari.com"),
    ("Bikroy",   "www.bikroy.com"),
]

TARGET_TIERS = [
    "low_confidence",
    "safe",
    "overpriced",
    "critical_overpriced",
    "underpriced",
    "critical_underpriced",
]

# Approximate % of products assigned to each tier
TIER_WEIGHTS = {
    "low_confidence":       0.10,
    "safe":                 0.30,
    "overpriced":           0.25,
    "critical_overpriced":  0.15,
    "underpriced":          0.20,
    "critical_underpriced": 0.00,  # folded into underpriced when product count is small
}

# Target competitor count ranges per tier (min, max)
TIER_COUNTS: dict[str, tuple[int, int]] = {
    "low_confidence":       (0, 2),
    "safe":                 (2, 5),
    "overpriced":           (3, 8),
    "critical_overpriced":  (4, 7),
    "underpriced":          (3, 10),
    "critical_underpriced": (2, 5),
}


# ─────────────────────────────────────────────────────────────────────────────
# Text helpers (inline copies from match_competitor_products.py)
# ─────────────────────────────────────────────────────────────────────────────

def normalize_text(s: Optional[str]) -> str:
    if not s:
        return ""
    s = s.lower()
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def token_overlap_score(a: str, b: str) -> float:
    ta = set(normalize_text(a).split())
    tb = set(normalize_text(b).split())
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def price_sanity(cp_price: Any, prod_price: Any) -> float:
    try:
        p1 = float(cp_price)
        p2 = float(prod_price)
    except (TypeError, ValueError):
        return 0.0
    if p1 <= 0 or p2 <= 0:
        return 0.0
    ratio = max(p1, p2) / min(p1, p2)
    if ratio <= 3.0:
        return 1.0
    if ratio <= 5.0:
        return 0.5
    return 0.0


# ─────────────────────────────────────────────────────────────────────────────
# Env helper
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


# ─────────────────────────────────────────────────────────────────────────────
# Tier assignment
# ─────────────────────────────────────────────────────────────────────────────

def assign_tiers(products: list[dict], seed: int, max_per: int) -> dict[str, dict]:
    """
    Returns {product_id: {"target_tier": str, "target_count": int}}.
    Uses a seeded shuffle so dry-run and apply produce the same assignments.
    critical_underpriced is merged into underpriced when fewer than 10 products.
    """
    rng = random.Random(seed)

    tiers_to_use = list(TARGET_TIERS)
    if len(products) < 10:
        # merge critical_underpriced into underpriced
        tiers_to_use = [t for t in tiers_to_use if t != "critical_underpriced"]

    shuffled = list(products)
    rng.shuffle(shuffled)

    n = len(shuffled)
    assignments: dict[str, dict] = {}

    # Build a list of tier labels proportional to weights
    tier_list: list[str] = []
    for tier in tiers_to_use:
        w = TIER_WEIGHTS.get(tier, 0.0)
        # for critical_underpriced absorbed case, skip
        count = max(1, round(w * n)) if tier != "critical_underpriced" else 0
        tier_list.extend([tier] * count)

    # Pad or trim to exactly n
    while len(tier_list) < n:
        tier_list.append("safe")
    tier_list = tier_list[:n]
    rng.shuffle(tier_list)

    for prod, tier in zip(shuffled, tier_list):
        lo, hi = TIER_COUNTS.get(tier, (2, 4))
        target = rng.randint(lo, hi)
        target = min(target, max_per)
        assignments[prod["id"]] = {"target_tier": tier, "target_count": target}

    return assignments


# ─────────────────────────────────────────────────────────────────────────────
# Name / URL helpers
# ─────────────────────────────────────────────────────────────────────────────

def slugify(s: str) -> str:
    s = normalize_text(s)
    return re.sub(r"\s+", "-", s)[:50]


def make_external_url(seller_domain: str, product_name: str) -> str:
    short = uuid.uuid4().hex[:8]
    slug = slugify(product_name)
    return f"https://{seller_domain}/products/{short}-{slug}.html"


def make_external_name(product_name: str, seller: str, rng: random.Random) -> str:
    variants = [
        product_name,
        f"{product_name} - {seller}",
        f"{seller} {product_name}",
    ]
    return rng.choice(variants)


# ─────────────────────────────────────────────────────────────────────────────
# DB queries
# ─────────────────────────────────────────────────────────────────────────────

async def load_products_with_coverage(session_factory: async_sessionmaker, shop_id: Optional[uuid.UUID]) -> list[dict]:
    shop_filter = "AND p.shop_id = CAST(:shop_id AS uuid)" if shop_id else ""
    async with session_factory() as session:
        result = await session.execute(
            text(f"""
                SELECT
                    p.id::text,
                    p.name,
                    p.category,
                    p.price,
                    p.brand,
                    p.sku,
                    COUNT(cp.id) AS current_count
                FROM products p
                LEFT JOIN competitor_products cp
                    ON cp.product_id = p.id
                    AND (cp.matched_by IS NULL OR cp.matched_by != 'rejected')
                WHERE p.is_active = true
                {shop_filter}
                GROUP BY p.id, p.name, p.category, p.price, p.brand, p.sku
                ORDER BY p.name
            """),
            {"shop_id": str(shop_id)} if shop_id else {},
        )
        return [dict(r) for r in result.mappings()]


async def load_order_counts(session_factory: async_sessionmaker) -> dict[str, int]:
    """Returns {product_id_str: order_count_90d}. Returns empty dict if table doesn't exist."""
    async with session_factory() as session:
        try:
            result = await session.execute(text("""
                SELECT oi.product_id::text, COUNT(*) AS order_count
                FROM order_items oi
                JOIN orders o ON o.id = oi.order_id
                WHERE o.created_at > NOW() - INTERVAL '90 days'
                GROUP BY oi.product_id
            """))
            return {row[0]: int(row[1]) for row in result}
        except Exception:
            return {}


async def load_unlinked_scraper_rows(session_factory: async_sessionmaker) -> list[dict]:
    async with session_factory() as session:
        result = await session.execute(text("""
            SELECT
                id::text,
                external_name,
                brand,
                category,
                price,
                stock_status,
                image_url,
                external_seller,
                external_url
            FROM competitor_products
            WHERE product_id IS NULL
              AND (matched_by IS NULL OR matched_by != 'rejected')
            ORDER BY scraped_at DESC NULLS LAST
        """))
        return [dict(r) for r in result.mappings()]


async def load_platforms(session_factory: async_sessionmaker) -> dict[str, int]:
    """Returns {lowercase_name: platform_id}."""
    async with session_factory() as session:
        result = await session.execute(text("SELECT id, name FROM platforms"))
        return {row[1].lower(): row[0] for row in result}


async def apply_links(session_factory: async_sessionmaker, links: list[dict]) -> int:
    """UPDATE existing scraped rows to link them to a product."""
    if not links:
        return 0
    async with session_factory() as session:
        for lnk in links:
            await session.execute(text("""
                UPDATE competitor_products
                SET product_id     = CAST(:pid AS uuid),
                    match_confidence = :conf,
                    match_reason   = CAST(:reason AS jsonb),
                    matched_by     = 'market_enrichment',
                    matched_at     = NOW()
                WHERE id = CAST(:cp_id AS uuid)
                  AND product_id IS NULL
            """), {
                "pid": lnk["product_id"],
                "conf": str(lnk["match_confidence"]),
                "reason": json.dumps(lnk["match_reason"]),
                "cp_id": lnk["cp_id"],
            })
        await session.commit()
    return len(links)


async def insert_generated_rows(session_factory: async_sessionmaker, rows: list[dict]) -> list[str]:
    """INSERT synthetic competitor_products. Returns list of new cp IDs."""
    if not rows:
        return []
    new_ids: list[str] = []
    async with session_factory() as session:
        for r in rows:
            cp_id = str(uuid.uuid4())
            new_ids.append(cp_id)
            await session.execute(text("""
                INSERT INTO competitor_products (
                    id, product_id, platform_id,
                    external_url, external_name, external_seller,
                    brand, category,
                    price, original_price, stock_status,
                    rating, review_count, sold_count,
                    match_confidence, match_reason, raw_payload,
                    matched_by, matched_at,
                    is_verified, scraped_at, created_at
                ) VALUES (
                    CAST(:id AS uuid),
                    CAST(:product_id AS uuid),
                    :platform_id,
                    :external_url, :external_name, :external_seller,
                    :brand, :category,
                    :price, :original_price, :stock_status,
                    :rating, :review_count, :sold_count,
                    :match_confidence,
                    CAST(:match_reason AS jsonb),
                    CAST(:raw_payload AS jsonb),
                    'market_enrichment', NOW(),
                    false, NOW(), NOW()
                )
            """), {
                "id": cp_id,
                "product_id": r["product_id"],
                "platform_id": r.get("platform_id"),
                "external_url": r["external_url"],
                "external_name": r["external_name"],
                "external_seller": r["external_seller"],
                "brand": r.get("brand"),
                "category": r.get("category"),
                "price": str(r["price"]),
                "original_price": str(r["original_price"]) if r.get("original_price") else None,
                "stock_status": r.get("stock_status", "in_stock"),
                "rating": str(r["rating"]),
                "review_count": r["review_count"],
                "sold_count": r["sold_count"],
                "match_confidence": str(r["match_confidence"]),
                "match_reason": json.dumps(r["match_reason"]),
                "raw_payload": json.dumps(r["raw_payload"]),
            })
        await session.commit()
    return new_ids


async def insert_snapshots(session_factory: async_sessionmaker, snapshots: list[dict]) -> None:
    if not snapshots:
        return
    async with session_factory() as session:
        for s in snapshots:
            await session.execute(text("""
                INSERT INTO price_snapshots (id, competitor_product_id, price, in_stock, scraped_at)
                VALUES (uuid_generate_v4(), CAST(:cp_id AS uuid), :price, :in_stock, NOW())
            """), {
                "cp_id": s["cp_id"],
                "price": str(s["price"]),
                "in_stock": s["in_stock"],
            })
        await session.commit()


# ─────────────────────────────────────────────────────────────────────────────
# Part C — link existing scraped rows
# ─────────────────────────────────────────────────────────────────────────────

def find_best_link(
    scraper_row: dict,
    products: list[dict],
    assignments: dict[str, dict],
    already_covered: dict[str, int],
    min_score: float,
) -> Optional[tuple[str, float]]:
    """Return (product_id, score) for the best linkable product, or None."""
    best_pid: Optional[str] = None
    best_score = -1.0

    for prod in products:
        pid = prod["id"]
        info = assignments.get(pid)
        if info is None:
            continue
        if info["target_tier"] == "low_confidence":
            continue
        if already_covered.get(pid, 0) >= info["target_count"]:
            continue

        cat_score = 1.0 if (
            scraper_row.get("category") and prod.get("category")
            and normalize_text(scraper_row["category"]) == normalize_text(prod["category"])
        ) else token_overlap_score(
            scraper_row.get("category") or "", prod.get("category") or ""
        )

        tok_score = token_overlap_score(
            scraper_row.get("external_name") or "", prod.get("name") or ""
        )

        price_ok = price_sanity(scraper_row.get("price"), prod.get("price"))

        final = 0.40 * cat_score + 0.40 * tok_score + 0.20 * price_ok

        if final >= min_score and final > best_score:
            best_score = final
            best_pid = pid

    if best_pid is None:
        return None
    return best_pid, best_score


# ─────────────────────────────────────────────────────────────────────────────
# Part D — generate synthetic competitor rows
# ─────────────────────────────────────────────────────────────────────────────

def generate_competitor_rows(
    product: dict,
    target_tier: str,
    count: int,
    platforms: dict[str, int],
    rng: random.Random,
) -> list[dict]:
    rows: list[dict] = []
    if count <= 0:
        return rows

    own_price = float(product.get("price") or 0)
    if own_price <= 0:
        return rows

    lo, hi = PRICE_BANDS.get(target_tier, (0.92, 1.08))

    for _ in range(count):
        seller_name, seller_domain = rng.choice(SELLERS)
        comp_price = round(own_price * rng.uniform(lo, hi), 2)
        orig_price = round(comp_price * rng.uniform(1.0, 1.20), 2)
        stock_status = "out_of_stock" if rng.random() < 0.10 else "in_stock"

        # platform_id: use matching platform if exists
        platform_id = None
        for key, pid in platforms.items():
            if seller_name.lower() in key or key in seller_name.lower():
                platform_id = pid
                break

        ext_name = make_external_name(product["name"], seller_name, rng)
        ext_url = make_external_url(seller_domain, product["name"])

        match_reason = {
            "source": "generated_market_sample",
            "method": "market_enrichment",
            "target_tier": target_tier,
            "created_for": "pricing_engine_coverage",
        }
        raw_payload = {
            "market_enrichment": True,
            "origin": "generated_market_sample",
            "created_for": "pricing_engine_coverage",
        }

        rows.append({
            "product_id": product["id"],
            "platform_id": platform_id,
            "external_url": ext_url,
            "external_name": ext_name,
            "external_seller": seller_name,
            "brand": product.get("brand"),
            "category": product.get("category"),
            "price": comp_price,
            "original_price": orig_price,
            "stock_status": stock_status,
            "rating": round(rng.uniform(3.7, 4.8), 1),
            "review_count": rng.randint(5, 800),
            "sold_count": rng.randint(3, 2000),
            "match_confidence": round(rng.uniform(0.72, 0.90), 4),
            "match_reason": match_reason,
            "raw_payload": raw_payload,
        })
    return rows


# ─────────────────────────────────────────────────────────────────────────────
# Main
# ─────────────────────────────────────────────────────────────────────────────

async def run(args: argparse.Namespace) -> None:
    t0 = time.time()
    rng = random.Random(args.seed)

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
            print("No --shop-id. Loading all active products.")

    mode = "--apply" if args.apply else "DRY RUN"
    print(f"\n=== Enrich Market Coverage [{mode}] ===")
    print(f"seed={args.seed}  min_score={args.candidate_score}  max_per_product={args.max_per_product}")
    print(f"allow_generated_fill={args.allow_generated_fill}\n")

    # ── Step 1: Load data ─────────────────────────────────────────────────────
    products = await load_products_with_coverage(session_factory, shop_id)
    if not products:
        print("No active products found.")
        await engine.dispose()
        return
    print(f"Loaded {len(products)} active products.")

    order_counts = await load_order_counts(session_factory)
    platforms = await load_platforms(session_factory)
    print(f"Order count data: {len(order_counts)} products with 90-day orders.")

    # ── Step 2: Assign target tiers ───────────────────────────────────────────
    assignments = assign_tiers(products, args.seed, args.max_per_product)

    # Apply order_count modifier (+2 for popular products)
    for prod in products:
        pid = prod["id"]
        if order_counts.get(pid, 0) > 20:
            info = assignments[pid]
            info["target_count"] = min(info["target_count"] + 2, args.max_per_product)

    # ── Step 3 (Part C): Link existing unlinked scraped rows ──────────────────
    print("Loading unlinked scraped competitor rows ...")
    unlinked = await load_unlinked_scraper_rows(session_factory)
    print(f"Found {len(unlinked)} unlinked scraped rows.")

    # Track current coverage (start from DB counts)
    covered: dict[str, int] = {p["id"]: int(p["current_count"]) for p in products}
    prod_by_id = {p["id"]: p for p in products}

    links_to_write: list[dict] = []
    used_scraper_ids: set[str] = set()

    for scraper_row in unlinked:
        best = find_best_link(
            scraper_row, products, assignments, covered, args.candidate_score
        )
        if best is None:
            continue
        best_pid, score = best
        links_to_write.append({
            "cp_id": scraper_row["id"],
            "product_id": best_pid,
            "match_confidence": round(score, 4),
            "match_reason": {
                "source": "existing_competitor_catalog",
                "method": "text_and_category_match",
                "token_overlap": round(
                    token_overlap_score(scraper_row.get("external_name") or "",
                                        prod_by_id[best_pid]["name"]), 4),
                "category_match": round(
                    1.0 if normalize_text(scraper_row.get("category")) ==
                    normalize_text(prod_by_id[best_pid].get("category")) else
                    token_overlap_score(scraper_row.get("category") or "",
                                        prod_by_id[best_pid].get("category") or ""), 4),
                "price_sanity": round(
                    price_sanity(scraper_row.get("price"), prod_by_id[best_pid].get("price")), 4),
                "final": round(score, 4),
            },
            "price": scraper_row.get("price") or 0,
            "stock_status": scraper_row.get("stock_status") or "in_stock",
        })
        covered[best_pid] = covered.get(best_pid, 0) + 1
        used_scraper_ids.add(scraper_row["id"])

    print(f"Existing rows to link: {len(links_to_write)}")

    # ── Step 4 (Part D): Generate synthetic rows ──────────────────────────────
    generated_rows: list[dict] = []
    if args.allow_generated_fill:
        for prod in products:
            pid = prod["id"]
            info = assignments[pid]
            if info["target_tier"] == "low_confidence":
                continue
            shortage = info["target_count"] - covered.get(pid, 0)
            if shortage <= 0:
                continue
            rows = generate_competitor_rows(
                prod, info["target_tier"], shortage, platforms, rng
            )
            generated_rows.extend(rows)

    print(f"Synthetic rows to generate: {len(generated_rows)}")

    # ── Part H: Build summary table ───────────────────────────────────────────
    # Compute expected market stats per product for summary
    # Collect all prices (linked + generated) per product
    prices_by_prod: dict[str, list[float]] = {p["id"]: [] for p in products}

    # Existing scraped rows that are ALREADY linked (before this run)
    # We don't re-query — just show what we know
    for lnk in links_to_write:
        try:
            prices_by_prod[lnk["product_id"]].append(float(lnk["price"]))
        except (ValueError, TypeError):
            pass

    for gen in generated_rows:
        prices_by_prod[gen["product_id"]].append(float(gen["price"]))

    # Print summary
    print()
    hdr = (f"{'Product':<35} {'Price':>7} {'Old':>4} {'New':>4} "
           f"{'Min':>7} {'Median':>7} {'Max':>7}  {'Target Tier':<22}  Sources")
    print(hdr)
    print("-" * len(hdr))

    low_conf_products: list[str] = []
    total_existing_linked = 0
    total_generated = 0

    for prod in products:
        pid = prod["id"]
        info = assignments[pid]
        old_count = int(prod["current_count"])
        new_existing = sum(1 for lnk in links_to_write if lnk["product_id"] == pid)
        new_gen = sum(1 for g in generated_rows if g["product_id"] == pid)
        new_count = old_count + new_existing + new_gen

        total_existing_linked += new_existing
        total_generated += new_gen

        if info["target_tier"] == "low_confidence":
            low_conf_products.append(prod["name"])
            continue

        prices = prices_by_prod.get(pid, [])
        if prices:
            mn = min(prices)
            mx = max(prices)
            med = sorted(prices)[len(prices) // 2]
        else:
            mn = mx = med = 0.0

        name_col = (prod["name"] or "")[:34]
        own_price = float(prod.get("price") or 0)
        tier_col = info["target_tier"]
        src_col = f"{new_existing} existing, {new_gen} gen"
        price_str = f"{own_price:.0f}" if own_price else "?"
        mn_str = f"{mn:.0f}" if mn else "-"
        med_str = f"{med:.0f}" if med else "-"
        mx_str = f"{mx:.0f}" if mx else "-"

        print(f"{name_col:<35} {price_str:>7} {old_count:>4} {new_count:>4} "
              f"{mn_str:>7} {med_str:>7} {mx_str:>7}  {tier_col:<22}  {src_col}")

    if low_conf_products:
        print(f"\n--- Staying as low_confidence (no enrichment): {len(low_conf_products)}")
        for n in low_conf_products[:5]:
            print(f"    {n}")
        if len(low_conf_products) > 5:
            print(f"    ... and {len(low_conf_products) - 5} more")

    print(f"\n--- Totals: linked_existing={total_existing_linked}  "
          f"generated={total_generated}  "
          f"snapshots={total_existing_linked + total_generated}")

    if not args.apply:
        print("\nDRY RUN -- pass --apply to write changes to DB")
        await engine.dispose()
        return

    # ── Write to DB ───────────────────────────────────────────────────────────
    print("\nWriting to DB ...")

    # Part C: link existing rows
    n_linked = await apply_links(session_factory, links_to_write)
    print(f"  Linked existing rows: {n_linked}")

    # Build snapshot list for linked rows
    snapshots: list[dict] = []
    for lnk in links_to_write:
        try:
            p = float(lnk["price"])
            if p > 0:
                snapshots.append({
                    "cp_id": lnk["cp_id"],
                    "price": lnk["price"],
                    "in_stock": (lnk.get("stock_status") or "in_stock") != "out_of_stock",
                })
        except (ValueError, TypeError):
            pass

    # Part D: insert generated rows
    if generated_rows:
        new_ids = await insert_generated_rows(session_factory, generated_rows)
        print(f"  Generated rows inserted: {len(new_ids)}")
        for i, gen in enumerate(generated_rows):
            if i < len(new_ids):
                snapshots.append({
                    "cp_id": new_ids[i],
                    "price": gen["price"],
                    "in_stock": gen.get("stock_status", "in_stock") != "out_of_stock",
                })

    # Part F: insert price snapshots
    await insert_snapshots(session_factory, snapshots)
    print(f"  Price snapshots inserted: {len(snapshots)}")

    await engine.dispose()
    elapsed = time.time() - t0
    print(f"\nDone in {elapsed:.1f}s")
    print("Next step: click 'Compute Variance Scores' in the matching UI, or POST /pricing/generate-suggestions")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Enrich market coverage for pricing engine demo.")
    p.add_argument("--dry-run", action="store_true", default=False,
                   help="Print summary only — no DB writes (default when --apply not passed).")
    p.add_argument("--apply", action="store_true",
                   help="Write links and generated rows to DB.")
    p.add_argument("--shop-id", default=None)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--min-auto-score", type=float, default=0.72,
                   help="Not used in this script; kept for CLI symmetry.")
    p.add_argument("--candidate-score", type=float, default=0.60,
                   help="Minimum text similarity to link an existing scraped row.")
    p.add_argument("--max-per-product", type=int, default=12)
    p.add_argument("--allow-generated-fill", action="store_true",
                   help="Generate synthetic competitor rows where coverage is still lacking.")
    return p.parse_args()


if __name__ == "__main__":
    args = parse_args()
    asyncio.run(run(args))
