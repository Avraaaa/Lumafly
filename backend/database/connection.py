import os
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+asyncpg://postgres:postgres@localhost:5432/sanjibani")

connect_args = {"ssl": "require"} if "supabase.com" in DATABASE_URL else {}
connect_args.update({
    "prepared_statement_cache_size": 0,
    "statement_cache_size": 0
})
engine = create_async_engine(DATABASE_URL, echo=True, pool_pre_ping=True, connect_args=connect_args)
AsyncSessionLocal = async_sessionmaker(
    engine, class_=AsyncSession, expire_on_commit=False
)

Base = declarative_base()

async def get_db():
    async with AsyncSessionLocal() as session:
        yield session
