"""Seed competitor pricing data from the 'scraper demo' CSV files into the database.

Tables populated:
  platforms              — unique competitor platforms
  competitor_products    — matched competitor listings (product + platform + sku)
  price_snapshots        — current scraped prices + historical prices
  variance_scores        — per-product market variance score + tier

Run from project root:
  python -m backend.scripts.seed_competitor_data
"""

import asyncio
import csv
import os
import re
import sys
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CSV_DIR = PROJECT_ROOT / "scraper demo"

SCRAPED_PRICES_CSV = CSV_DIR / "demo_competitor_scraped_prices.csv"
SUMMARY_CSV = CSV_DIR / "demo_competitor_product_summary.csv"
HISTORY_CSV = CSV_DIR / "demo_competitor_price_history.csv"


def _get_asyncpg_url() -> str:
    """Convert SQLAlchemy DATABASE_URL to asyncpg-compatible DSN."""
    raw = os.environ.get("DATABASE_URL", "")
    if not raw:
        env_path = PROJECT_ROOT / "backend" / ".env"
        for line in env_path.read_text().splitlines():
            if line.startswith("DATABASE_URL"):
                raw = line.split("=", 1)[1].strip().strip('"')
                break
    if not raw:
        raise RuntimeError("DATABASE_URL not found")
    # Strip SQLAlchemy dialect prefix
    url = re.sub(r"^postgresql\+asyncpg://", "postgresql://", raw)
    # Use session-mode pooler (port 5432) instead of transaction-mode (port 6543)
    # so all statements in the script share one backend session.
    url = url.replace(":6543/", ":5432/")
    return url


def _variance_tier(our_vs_avg_pct: float, suggested_action: str) -> tuple[float, str]:
    """Compute (score 0–100, tier) from market delta and suggested action."""
    abs_pct = abs(our_vs_avg_pct)
    score = min(100.0, abs_pct * 1.5)  # 67% deviation -> 100 score

    action = suggested_action.lower()
    if "critical_overpriced" in action:
        tier = "critical_overpriced"
    elif "overpriced" in action or "lower" in action:
        tier = "overpriced"
    elif "significantly_underpriced" in action:
        tier = "critical_underpriced"
    elif "underpriced" in action or "raise" in action:
        tier = "underpriced"
    elif "review_match" in action or "low_confidence" in action:
        tier = "low_confidence"
    else:
        tier = "safe"

    return round(score, 2), tier


async def seed(conn):
    print("Clearing existing competitor data…")
    # Null out FK references before deleting
    await conn.execute("UPDATE recommendations SET variance_score_id = NULL WHERE variance_score_id IS NOT NULL")
    await conn.execute("DELETE FROM variance_scores")
    await conn.execute("DELETE FROM price_snapshots")
    await conn.execute("DELETE FROM competitor_products")
    await conn.execute("DELETE FROM platforms")
    await conn.execute("ALTER SEQUENCE platforms_id_seq RESTART WITH 1")

    # ── 0. Build SKU → real product_id mapping from DB ───────────────────────
    print("Loading product SKU map from database…")
    rows = await conn.fetch("SELECT id::text, sku FROM products")
    sku_to_product_id: dict[str, str] = {r["sku"]: r["id"] for r in rows}
    print(f"  {len(sku_to_product_id)} products found in database")

    # ── 1. Platforms ─────────────────────────────────────────────────────────
    print("Seeding platforms…")
    platform_names = set()
    with open(SCRAPED_PRICES_CSV, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            platform_names.add(row["competitor"].strip())

    platform_id_map: dict[str, int] = {}
    for name in sorted(platform_names):
        slug = name.lower().replace(" ", "_")
        pid = await conn.fetchval(
            """
            INSERT INTO platforms (name, base_url, is_active)
            VALUES ($1, $2, true)
            ON CONFLICT (name) DO UPDATE SET is_active = true
            RETURNING id
            """,
            name,
            f"https://{slug}.com",
        )
        platform_id_map[name] = pid

    print(f"  {len(platform_id_map)} platforms inserted")

    # ── 2. Competitor products + current price snapshots ─────────────────────
    print("Seeding competitor_products and price_snapshots (current)…")
    # key: (product_id, platform_name, competitor_sku) → competitor_product_id
    comp_product_map: dict[tuple, str] = {}
    skipped_count = 0
    cp_rows = []   # batch for competitor_products
    snap_rows = [] # batch for price_snapshots (current)

    with open(SCRAPED_PRICES_CSV, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sku = row["sku"].strip()
            product_id = sku_to_product_id.get(sku)
            if not product_id:
                skipped_count += 1
                continue
            platform_name = row["competitor"].strip()
            comp_sku = row["competitor_sku"].strip()
            comp_name = row["competitor_product_name"].strip()
            seller = row["seller_name"].strip()
            match_score = float(row["match_score"]) if row["match_score"] else 0.9
            source_url = row["source_url"].strip()
            price = Decimal(row["competitor_price_bdt"])
            orig_price_raw = row["competitor_original_price_bdt"].strip()
            orig_price = Decimal(orig_price_raw) if orig_price_raw else None
            in_stock = row["stock_status"].strip().lower() not in ("out_of_stock", "unavailable")
            scraped_at_str = row["scraped_at"].strip()
            try:
                scraped_at = datetime.fromisoformat(scraped_at_str.replace("Z", "+00:00"))
            except ValueError:
                scraped_at = datetime.now(timezone.utc)

            platform_id = platform_id_map.get(platform_name)
            if not platform_id:
                continue

            key = (product_id, platform_name, comp_sku)
            if key not in comp_product_map:
                cp_id = str(uuid.uuid4())
                comp_product_map[key] = cp_id
                cp_rows.append((cp_id, product_id, platform_id, source_url, comp_name, seller, match_score))

            cp_id = comp_product_map[key]
            snap_rows.append((str(uuid.uuid4()), cp_id, price, orig_price, in_stock, scraped_at))

    await conn.executemany(
        """
        INSERT INTO competitor_products
            (id, product_id, platform_id, external_url, external_name,
             external_seller, match_confidence, is_verified, created_at)
        VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, false, NOW())
        """,
        cp_rows,
    )
    await conn.executemany(
        """
        INSERT INTO price_snapshots
            (id, competitor_product_id, price, original_price, in_stock, scraped_at)
        VALUES ($1, $2::uuid, $3, $4, $5, $6)
        """,
        snap_rows,
    )
    print(f"  {len(cp_rows)} competitor products, {len(snap_rows)} current snapshots (skipped {skipped_count} unknown SKUs)")

    # ── 3. Historical price snapshots ────────────────────────────────────────
    print("Seeding historical price_snapshots…")
    new_cp_rows = []   # new competitor_products needed only for history
    hist_snap_rows = []

    with open(HISTORY_CSV, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sku = row["sku"].strip()
            product_id = sku_to_product_id.get(sku)
            if not product_id:
                continue
            platform_name = row["competitor"].strip()
            comp_sku = row["competitor_sku"].strip()
            price = Decimal(row["observed_price_bdt"])
            in_stock = row["stock_status"].strip().lower() != "out_of_stock"
            scraped_at_str = row["scraped_at"].strip()
            try:
                scraped_at = datetime.fromisoformat(scraped_at_str.replace("Z", "+00:00"))
            except ValueError:
                scraped_at = datetime.now(timezone.utc)

            key = (product_id, platform_name, comp_sku)
            cp_id = comp_product_map.get(key)
            if not cp_id:
                platform_id = platform_id_map.get(platform_name)
                if not platform_id:
                    continue
                cp_id = str(uuid.uuid4())
                comp_product_map[key] = cp_id
                new_cp_rows.append((
                    cp_id, product_id, platform_id,
                    f"https://demo-scrape.local/{platform_name.lower()}/{comp_sku}",
                    comp_sku,
                ))

            hist_snap_rows.append((str(uuid.uuid4()), cp_id, price, in_stock, scraped_at))

    if new_cp_rows:
        await conn.executemany(
            """
            INSERT INTO competitor_products
                (id, product_id, platform_id, external_url, external_name,
                 match_confidence, is_verified, created_at)
            VALUES ($1, $2::uuid, $3, $4, $5, 0.9, false, NOW())
            """,
            new_cp_rows,
        )
    await conn.executemany(
        """
        INSERT INTO price_snapshots
            (id, competitor_product_id, price, in_stock, scraped_at)
        VALUES ($1, $2::uuid, $3, $4, $5)
        """,
        hist_snap_rows,
    )
    print(f"  {len(new_cp_rows)} new competitor products, {len(hist_snap_rows)} historical snapshots inserted")

    # ── 4. Variance scores ───────────────────────────────────────────────────
    print("Seeding variance_scores…")
    score_rows = []

    with open(SUMMARY_CSV, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sku = row["sku"].strip()
            product_id = sku_to_product_id.get(sku)
            if not product_id:
                continue
            our_vs_avg = float(row["our_vs_market_avg_pct"])
            action = row["suggested_action"].strip()
            score, tier = _variance_tier(our_vs_avg, action)
            score_rows.append((str(uuid.uuid4()), product_id, score, tier))

    await conn.executemany(
        """
        INSERT INTO variance_scores (id, product_id, score, tier, computed_at)
        VALUES ($1, $2::uuid, $3, $4, NOW())
        """,
        score_rows,
    )
    print(f"  {len(score_rows)} variance scores inserted")
    print("\nDone.")


async def main():
    import asyncpg
    url = _get_asyncpg_url()
    print(f"Connecting to database…")
    conn = await asyncpg.connect(url, statement_cache_size=0)
    try:
        await seed(conn)
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
