import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.config import get_settings
from backend.services.auth.routes import router as auth_router
from backend.services.products.routes import router as products_router
from backend.services.catalog.routes import router as catalog_router
from backend.services.analytics.routes import router as analytics_router
from backend.services.inventory.routes import router as inventory_router
from backend.services.marketing.routes import router as marketing_router
from backend.services.pricing.routes import router as pricing_router
from backend.services.finance.routes import router as finance_router
from backend.services.customers.routes import router as customers_router
from backend.services.orders.routes import router as orders_router
from backend.services.chat.routes import router as chat_router
from backend.services.ai.routes import router as ai_router
from backend.services.approvals.routes import router as approvals_router
from backend.services.scraper.routes import router as scraper_router
from backend.services.notifications.routes import router as notifications_router
from backend.services.matching.routes import router as matching_router
from backend.services.scheduler import scheduler_loop


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(scheduler_loop())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


settings = get_settings()

app = FastAPI(
    title="CloudCamp SME Intelligence Platform",
    description="AI-powered business dashboard for SMEs",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/api/auth", tags=["Auth"])
app.include_router(products_router, prefix="/api/products", tags=["Products"])
app.include_router(catalog_router, prefix="/api/catalog", tags=["Catalog"])
app.include_router(analytics_router, prefix="/api/analytics", tags=["Analytics"])
app.include_router(inventory_router, prefix="/api/inventory", tags=["Inventory"])
app.include_router(marketing_router, prefix="/api/marketing", tags=["Marketing"])
app.include_router(pricing_router, prefix="/api/pricing", tags=["Pricing"])
app.include_router(finance_router, prefix="/api/finance", tags=["Finance"])
app.include_router(customers_router, prefix="/api/customers", tags=["Customers"])
app.include_router(orders_router, prefix="/api/orders", tags=["Orders"])
app.include_router(chat_router, prefix="/api/chat", tags=["Chat"])
app.include_router(ai_router, prefix="/api/ai", tags=["AI Assistant"])
app.include_router(approvals_router, prefix="/api/approvals", tags=["Approvals"])
app.include_router(scraper_router, prefix="/api/scraping", tags=["Scraping"])
app.include_router(matching_router, prefix="/api/matching", tags=["Matching"])
app.include_router(notifications_router, prefix="/api/notifications", tags=["Notifications"])


@app.get("/api/health")
async def health():
    return {"status": "ok"}
