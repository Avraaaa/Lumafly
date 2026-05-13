from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from datetime import timedelta
from contextlib import asynccontextmanager

from database.connection import get_db, engine, Base
from api_gateway.auth import create_access_token, ACCESS_TOKEN_EXPIRE_MINUTES, verify_password
from api_gateway.routes import ingest, auth, products, dashboard, recommendations
from services.ingest.models import User, Shop
from services.rag.models import Recommendation

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Seed ChromaDB with mock Daraz data + ad templates
    try:
        from services.rag.chroma_store import seed_collections
        seed_collections()
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning(f"ChromaDB seed skipped: {e}")
    yield

app = FastAPI(title="Sanjibani API Gateway", version="1.0.0", lifespan=lifespan)

ALLOWED_ORIGINS = [
    "http://localhost:5173",  # Vite dev server
    "http://localhost:3000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ingest.router)
app.include_router(auth.router)
app.include_router(products.router)
app.include_router(dashboard.router)
app.include_router(recommendations.router)

@app.post("/token")
async def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends(), db: AsyncSession = Depends(get_db)):
    stmt = select(User).where(User.email == form_data.username)
    result = await db.execute(stmt)
    user = result.scalars().first()

    if not user or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

@app.get("/")
async def root():
    return {"message": "Sanjibani API Gateway Operational"}
