"""
One-shot repair: create missing local users row for test2@example.com.

Run with:
    backend\.venv\Scripts\python.exe backend\scripts\fix_test_user.py
"""

import asyncio
import uuid
from pathlib import Path

import httpx
import asyncpg

TARGET_EMAIL = "test2@example.com"


def load_env() -> dict[str, str]:
    env_file = Path(__file__).parent.parent / ".env"
    result: dict[str, str] = {}
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        result[key.strip()] = val.strip().strip('"').strip("'")
    return result


async def get_auth_user_id(supabase_url: str, service_role_key: str) -> str | None:
    headers = {
        "apikey": service_role_key,
        "Authorization": f"Bearer {service_role_key}",
    }
    async with httpx.AsyncClient(timeout=15) as client:
        # Try fetching all users — dev projects have very few
        resp = await client.get(
            f"{supabase_url}/auth/v1/admin/users",
            headers=headers,
            params={"per_page": 200, "page": 1},
        )

    if resp.status_code != 200:
        print(f"ERROR: Supabase admin users API returned {resp.status_code}: {resp.text}")
        return None

    payload = resp.json()
    users = payload.get("users", [])
    for u in users:
        if (u.get("email") or "").lower() == TARGET_EMAIL.lower():
            return u["id"]

    print(f"ERROR: {TARGET_EMAIL} not found in Supabase Auth (checked {len(users)} users)")
    return None


async def main() -> None:
    env = load_env()
    supabase_url = env["SUPABASE_URL"].rstrip("/")
    service_role_key = env["SUPABASE_SERVICE_ROLE_KEY"]
    database_url = env["DATABASE_URL"]
    shop_id = env["SHOP_ID"]

    print(f"Looking up {TARGET_EMAIL} in Supabase Auth …")
    auth_user_id_str = await get_auth_user_id(supabase_url, service_role_key)
    if not auth_user_id_str:
        return

    print(f"Found auth_user_id: {auth_user_id_str}")

    # asyncpg needs a plain postgresql:// DSN, not the SQLAlchemy-style one
    dsn = database_url.replace("postgresql+asyncpg://", "postgresql://")

    conn = await asyncpg.connect(dsn, statement_cache_size=0)
    try:
        existing = await conn.fetchrow(
            "SELECT id, email, role FROM users WHERE auth_user_id = $1",
            uuid.UUID(auth_user_id_str),
        )
        if existing:
            print(
                f"User row already exists — no action needed.\n"
                f"  id={existing['id']}  email={existing['email']}  role={existing['role']}"
            )
            return

        # Also check by email to surface any orphaned records
        existing_by_email = await conn.fetchrow(
            "SELECT id, auth_user_id FROM users WHERE email = $1",
            TARGET_EMAIL,
        )
        if existing_by_email:
            print(
                f"A users row with email={TARGET_EMAIL} already exists but with a DIFFERENT auth_user_id:\n"
                f"  existing auth_user_id={existing_by_email['auth_user_id']}\n"
                f"  supabase auth_user_id={auth_user_id_str}\n"
                f"Updating auth_user_id to match Supabase …"
            )
            await conn.execute(
                "UPDATE users SET auth_user_id = $1 WHERE email = $2",
                uuid.UUID(auth_user_id_str),
                TARGET_EMAIL,
            )
            print("Updated.")
            return

        # Insert fresh row
        new_id = uuid.uuid4()
        await conn.execute(
            """
            INSERT INTO users (id, shop_id, auth_user_id, email, password_hash, role, is_active)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            """,
            new_id,
            uuid.UUID(shop_id),
            uuid.UUID(auth_user_id_str),
            TARGET_EMAIL,
            "managed_by_supabase",
            "owner",
            True,
        )
        print(
            f"Created users row:\n"
            f"  id={new_id}\n"
            f"  shop_id={shop_id}\n"
            f"  auth_user_id={auth_user_id_str}\n"
            f"  email={TARGET_EMAIL}\n"
            f"  role=owner  is_active=True"
        )
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
