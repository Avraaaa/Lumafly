import asyncio
import uuid
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from backend.config import get_settings


FRONTEND_ENV = Path(__file__).resolve().parents[2] / "frontend" / ".env.local"


def read_frontend_shop_id() -> uuid.UUID:
    for line in FRONTEND_ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith("NEXT_PUBLIC_SHOP_ID="):
            return uuid.UUID(line.split("=", 1)[1].strip().strip('"'))
    raise RuntimeError("NEXT_PUBLIC_SHOP_ID not found")


async def main() -> None:
    shop_id = read_frontend_shop_id()
    settings = get_settings()
    engine = create_async_engine(
        settings.database_url,
        connect_args={"statement_cache_size": 0},
    )
    session_factory = async_sessionmaker(engine)
    async with session_factory() as session:
        result = await session.execute(
            text("""
                SELECT count(*) AS total, count(me.id) AS embedded
                FROM products p
                LEFT JOIN market_embeddings me ON me.product_id = p.id
                WHERE p.shop_id = CAST(:shop_id AS uuid)
                  AND p.is_active = true
            """),
            {"shop_id": str(shop_id)},
        )
        row = result.mappings().one()
        print(f"products={row['total']} embedded={row['embedded']}")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
