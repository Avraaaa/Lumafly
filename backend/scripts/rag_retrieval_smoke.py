import asyncio
import uuid
from pathlib import Path

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from backend.config import get_settings
from backend.rag.engine import RAGEngine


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
        rag = RAGEngine(session)
        embedding = await rag.embed_text("Which electronics products are available?")
        context = await rag.retrieve(embedding, shop_id=shop_id, top_k=5)
        print(f"retrieved={len(context)}")
        for item in context:
            print(f"- {item['name']} | {item.get('price')} BDT")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
