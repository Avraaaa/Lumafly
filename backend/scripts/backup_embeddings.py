"""
Backup all embedding tables and matched competitor_products to JSON.

Usage:
    python -m backend.scripts.backup_embeddings
    # or from the repo root with venv active:
    python backend/scripts/backup_embeddings.py
"""

import asyncio
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlparse


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _load_env(env_path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    if not env_path.exists():
        return env
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def _parse_db_url(sqlalchemy_url: str) -> dict:
    """Return asyncpg.connect() kwargs parsed from a SQLAlchemy DATABASE_URL."""
    url = sqlalchemy_url.replace("postgresql+asyncpg://", "postgresql://", 1)
    parsed = urlparse(url)
    return {
        "host": parsed.hostname or "",
        "port": parsed.port or 5432,
        "user": unquote(parsed.username or ""),
        "password": unquote(parsed.password or ""),
        "database": parsed.path.lstrip("/"),
    }


def _default_value(value):
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value)


# ---------------------------------------------------------------------------
# Main backup logic
# ---------------------------------------------------------------------------

QUERIES: dict[str, str] = {
    "competitor_embeddings": """
        SELECT
            ce.id,
            ce.competitor_product_id,
            ce.embedding::text  AS embedding,
            ce.model_version,
            ce.computed_at,
            -- context from competitor_products
            cp.product_id,
            cp.external_url,
            cp.external_name,
            cp.match_confidence,
            cp.matched_by,
            cp.matched_at,
            cp.match_reason
        FROM competitor_embeddings ce
        JOIN competitor_products cp ON cp.id = ce.competitor_product_id
        ORDER BY ce.computed_at DESC
    """,
    "market_embeddings": """
        SELECT
            me.id,
            me.product_id,
            me.embedding::text  AS embedding,
            me.model_version,
            me.computed_at
        FROM market_embeddings me
        ORDER BY me.computed_at DESC
    """,
    "knowledge_embeddings": """
        SELECT
            ke.id,
            ke.shop_id,
            ke.content_type,
            ke.ref_id,
            ke.ref_type,
            ke.content_summary,
            ke.embedding::text  AS embedding,
            ke.model_version,
            ke.computed_at,
            ke.metadata
        FROM knowledge_embeddings ke
        ORDER BY ke.computed_at DESC
    """,
    "matched_competitor_products": """
        SELECT
            cp.id,
            cp.product_id,
            cp.platform_id,
            cp.external_url,
            cp.external_name,
            cp.external_seller,
            cp.match_confidence,
            cp.is_verified,
            cp.brand,
            cp.category,
            cp.price,
            cp.original_price,
            cp.discount_percentage,
            cp.stock_status,
            cp.rating,
            cp.review_count,
            cp.sold_count,
            cp.scraped_at,
            cp.matched_by,
            cp.matched_at,
            cp.match_reason,
            cp.created_at
        FROM competitor_products cp
        WHERE cp.matched_by IS NOT NULL
        ORDER BY cp.matched_at DESC
    """,
}


async def backup(conn_kwargs: dict, out_dir: Path) -> None:
    import asyncpg  # imported here so the script fails fast if not installed

    out_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

    print(f"Connecting to database ({conn_kwargs['host']}:{conn_kwargs['port']})...")
    conn = await asyncpg.connect(**conn_kwargs, ssl="require", statement_cache_size=0)

    try:
        summary: dict[str, int] = {}

        for table_key, query in QUERIES.items():
            print(f"  Exporting {table_key}...", end=" ", flush=True)
            try:
                rows = await conn.fetch(query)
            except Exception as exc:
                print(f"SKIPPED ({exc})")
                continue

            records = [dict(row) for row in rows]
            out_file = out_dir / f"{ts}_{table_key}.json"
            out_file.write_text(
                json.dumps(records, indent=2, default=_default_value),
                encoding="utf-8",
            )
            summary[table_key] = len(records)
            print(f"{len(records)} rows -> {out_file.name}")

        # Write manifest
        manifest = {
            "backup_timestamp": ts,
            "tables": summary,
            "db_host": conn_kwargs["host"],
        }
        manifest_file = out_dir / f"{ts}_manifest.json"
        manifest_file.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(f"\nManifest written to {manifest_file}")

    finally:
        await conn.close()


def main() -> None:
    import socket

    repo_root = Path(__file__).resolve().parents[2]
    env = _load_env(repo_root / "backend" / ".env")

    db_url = env.get("DATABASE_URL", "")
    if not db_url:
        print("ERROR: DATABASE_URL not found in backend/.env", file=sys.stderr)
        sys.exit(1)

    conn_kwargs = _parse_db_url(db_url)

    # Fallback: Supabase direct host if pooler hostname doesn't resolve
    supabase_url = env.get("SUPABASE_URL", "")
    project_ref = ""
    if supabase_url:
        m = re.search(r"https://([^.]+)\.supabase\.co", supabase_url)
        if m:
            project_ref = m.group(1)

    try:
        socket.getaddrinfo(conn_kwargs["host"], conn_kwargs["port"])
    except OSError:
        if project_ref:
            direct_host = f"db.{project_ref}.supabase.co"
            print(f"Pooler host unreachable; trying direct host {direct_host}:5432")
            conn_kwargs["host"] = direct_host
            conn_kwargs["port"] = 5432
            conn_kwargs["user"] = "postgres"
        else:
            print("ERROR: Cannot resolve database host and no project_ref fallback.", file=sys.stderr)
            sys.exit(1)

    out_dir = repo_root / "backups" / "embeddings"
    print(f"Backup destination: {out_dir}")
    asyncio.run(backup(conn_kwargs, out_dir))
    print("\nDone.")


if __name__ == "__main__":
    main()
