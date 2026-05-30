import asyncio
import uuid
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from backend.config import get_settings
from backend.rag.engine import _get_st_model


FRONTEND_ENV = Path(__file__).resolve().parents[2] / "frontend" / ".env.local"
MODEL_VERSION = "all-MiniLM-L6-v2"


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
                SELECT p.id::text AS id, p.name, p.description, p.sku, p.category
                FROM products p
                LEFT JOIN market_embeddings me ON me.product_id = p.id
                WHERE p.shop_id = CAST(:shop_id AS uuid)
                  AND p.is_active = true
                  AND me.id IS NULL
                ORDER BY p.created_at
            """),
            {"shop_id": str(shop_id)},
        )
        products = result.mappings().all()

    if not products:
        print(f"No unembedded products for shop {shop_id}.")
        await engine.dispose()
        return

    model = _get_st_model()
    embedded = 0
    for product in products:
        text_content = " ".join(
            part
            for part in [
                product["name"],
                product["description"],
                product["sku"],
                product["category"],
            ]
            if part
        )
        loop = asyncio.get_running_loop()
        embedding = await loop.run_in_executor(
            None,
            lambda t=text_content: model.encode(t, normalize_embeddings=True).tolist(),
        )
        vec_str = "[" + ",".join(str(value) for value in embedding) + "]"
        async with session_factory() as session:
            await session.execute(
                text("""
                    INSERT INTO market_embeddings
                        (id, product_id, embedding, model_version, computed_at)
                    VALUES
                        (uuid_generate_v4(), CAST(:product_id AS uuid), CAST(:embedding AS vector), :model_version, NOW())
                    ON CONFLICT ON CONSTRAINT uq_market_embeddings_product_id
                    DO UPDATE SET
                        embedding = EXCLUDED.embedding,
                        model_version = EXCLUDED.model_version,
                        computed_at = EXCLUDED.computed_at
                """),
                {
                    "product_id": product["id"],
                    "embedding": vec_str,
                    "model_version": MODEL_VERSION,
                },
            )
            await session.commit()
        embedded += 1

    await engine.dispose()
    print(f"Embedded {embedded} products for shop {shop_id}.")


if __name__ == "__main__":
    asyncio.run(main())
