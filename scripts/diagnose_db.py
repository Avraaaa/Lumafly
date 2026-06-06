"""
Raw asyncpg diagnostic — bypasses SQLAlchemy entirely.
Checks pg_stat_activity, pg_locks, existing platforms, and tests a direct INSERT.
Run: backend\.venv\Scripts\python.exe scripts/diagnose_db.py
"""
import asyncio
import sys
from pathlib import Path
from urllib.parse import urlparse, unquote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import asyncpg
from backend.config import get_settings


def _conn_kwargs() -> dict:
    """Parse DATABASE_URL into asyncpg.connect() kwargs, handling encoded passwords."""
    url = get_settings().database_url
    parsed = urlparse(url)
    return dict(
        host=parsed.hostname,
        port=parsed.port or 6543,
        user=unquote(parsed.username or ""),
        password=unquote(parsed.password or ""),
        database=(parsed.path or "/postgres").lstrip("/"),
        ssl="require",
        statement_cache_size=0,
    )


async def main() -> None:
    print("Connecting via raw asyncpg...")
    conn = await asyncpg.connect(**_conn_kwargs())
    print("Connected.\n")

    print("=== pg_stat_activity (non-idle) ===")
    rows = await conn.fetch("""
        SELECT pid, state, wait_event_type, wait_event,
               left(query, 150) AS query
        FROM pg_stat_activity
        WHERE state <> 'idle'
        ORDER BY state
    """)
    if rows:
        for r in rows:
            print(dict(r))
    else:
        print("  (none)")

    print("\n=== platforms table ===")
    rows = await conn.fetch("SELECT id, name FROM platforms ORDER BY name")
    if rows:
        for r in rows:
            print(dict(r))
    else:
        print("  (empty)")

    print("\n=== statement_timeout setting ===")
    row = await conn.fetchrow("SHOW statement_timeout")
    print(" ", dict(row))

    print("\n=== idle_in_transaction_session_timeout ===")
    row = await conn.fetchrow("SHOW idle_in_transaction_session_timeout")
    print(" ", dict(row))

    print("\n=== Test INSERT into platforms (rolled back) ===")
    try:
        await conn.execute("BEGIN")
        result = await conn.fetch(
            "INSERT INTO platforms (name, base_url, is_active) "
            "VALUES ('_diag_test', 'https://test.local', true) RETURNING id"
        )
        await conn.execute("ROLLBACK")
        print(f"  SUCCESS — id={result[0]['id']} (rolled back)")
    except Exception as exc:
        await conn.execute("ROLLBACK")
        print(f"  FAILED — {type(exc).__name__}: {exc}")

    await conn.close()
    print("\nDone.")


if __name__ == "__main__":
    asyncio.run(main())
