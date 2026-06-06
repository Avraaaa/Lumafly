"""
Diagnostic: test import → matching → variance pipeline end-to-end.
Run from repo root:
    backend\.venv\Scripts\python.exe scripts/test_pipeline.py
"""
import asyncio
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from backend.config import get_settings
from backend.models.competitor import CompetitorProduct, PriceSnapshot
from backend.models.shop import Shop


def _engine():
    settings = get_settings()
    return create_async_engine(
        settings.database_url,
        echo=False,
        connect_args={"statement_cache_size": 0},
    )


async def step_import(session: AsyncSession) -> None:
    from backend.services.scraper.service import import_competitor_json_file

    json_path = ROOT / "scraper demo" / "scraperactual" / "products_data.json"
    if not json_path.exists():
        print(f"  ERROR: JSON not found at {json_path}")
        return

    before = await session.scalar(select(func.count()).select_from(CompetitorProduct))
    print(f"  competitor_products before: {before}")

    # Quick platform smoke-test in the same session before the full import
    from backend.services.scraper.service import get_or_create_platform
    print("  testing platform upsert in main session...")
    t_plat = time.perf_counter()
    plat = await get_or_create_platform(session, "daraz", "https://www.daraz.com.bd")
    print(f"  platform ok: id={plat.id}  ({time.perf_counter()-t_plat:.1f}s)")

    print("  running full import (batches of 200)...")
    t0 = time.perf_counter()
    result = await import_competitor_json_file(session, json_path)
    await session.commit()
    elapsed = time.perf_counter() - t0

    after = await session.scalar(select(func.count()).select_from(CompetitorProduct))
    snap_count = await session.scalar(select(func.count()).select_from(PriceSnapshot))
    print(f"  import result: {result}  ({elapsed:.1f}s)")
    print(f"  competitor_products after: {after}")
    print(f"  price_snapshots total: {snap_count}")


async def step_match(session: AsyncSession, shop_id) -> None:
    from backend.rag.engine import RAGEngine
    from backend.services.matching.service import run_batch_matching

    rag = RAGEngine(session)
    print("  running batch matching (this embeds + vector-searches each competitor)...")
    t0 = time.perf_counter()
    result = await run_batch_matching(session, rag, shop_id)
    await session.commit()
    elapsed = time.perf_counter() - t0
    print(f"  matching result: {result}  ({elapsed:.1f}s)")


async def step_variance(session: AsyncSession, shop_id) -> None:
    from backend.services.pricing.service import recompute_variance_scores

    t0 = time.perf_counter()
    count = await recompute_variance_scores(session, shop_id)
    await session.commit()
    elapsed = time.perf_counter() - t0
    print(f"  variance scores computed: {count}  ({elapsed:.1f}s)")


async def main() -> None:
    engine = _engine()
    maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with maker() as session:
        shop = await session.scalar(select(Shop).limit(1))
        if shop is None:
            print("FATAL: no shops in DB — seed demo products first")
            return
        print(f"Using shop: {shop.id}  ({shop.name})")

        print("\n=== STEP 1: Import ===")
        try:
            await step_import(session)
        except Exception as exc:
            print(f"  IMPORT FAILED: {type(exc).__name__}: {exc}")
            raise

        print("\n=== STEP 2: Matching ===")
        try:
            await step_match(session, shop.id)
        except Exception as exc:
            print(f"  MATCHING FAILED: {type(exc).__name__}: {exc}")
            raise

        print("\n=== STEP 3: Variance ===")
        try:
            await step_variance(session, shop.id)
        except Exception as exc:
            print(f"  VARIANCE FAILED: {type(exc).__name__}: {exc}")
            raise

    await engine.dispose()
    print("\nDone.")


if __name__ == "__main__":
    asyncio.run(main())
