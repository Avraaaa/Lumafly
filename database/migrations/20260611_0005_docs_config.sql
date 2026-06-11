-- Phase: docs_config table for /docs live pitch deck & admin control
-- Access control settings, pitch content, team, tech docs, and roadmap
-- stored as key-value JSONB rows for easy admin editing.

CREATE TABLE IF NOT EXISTS docs_config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Trigger: keep updated_at current on any update
CREATE OR REPLACE FUNCTION docs_config_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS docs_config_updated_at ON docs_config;
CREATE TRIGGER docs_config_updated_at
  BEFORE UPDATE ON docs_config
  FOR EACH ROW EXECUTE FUNCTION docs_config_set_updated_at();

-- ── Seed default rows ──────────────────────────────────────────────────────────

INSERT INTO docs_config (key, value) VALUES (
  'settings',
  '{
    "is_public": true,
    "start_at": "2026-06-10T00:00:00Z",
    "end_at": "2026-06-14T23:59:59Z"
  }'::jsonb
) ON CONFLICT (key) DO NOTHING;

INSERT INTO docs_config (key, value) VALUES (
  'pitch',
  '{
    "problem": "Bangladesh'\''s 7.8 million SMEs operate blind in a competitive market. Shop owners manually check competitor prices, miss market trends, and make pricing decisions based on guesswork — costing them 15–30% in lost revenue every month. There is no affordable, Bengali-first intelligence tool built for local commerce.",
    "solution": "Lumafly is an AI-powered retail intelligence platform that automatically tracks competitor pricing, analyzes market trends, and delivers actionable recommendations through a RAG-powered assistant. Shop owners get enterprise-grade competitive intelligence at a price built for SMEs — starting free.",
    "why_now": "Bangladesh e-commerce is growing 25% annually. 67% of SMEs now operate digital storefronts. AI infrastructure costs have dropped 90% in two years, making real-time market intelligence accessible outside enterprise budgets for the first time. The window to define this category is open right now.",
    "market": "Total addressable market: $2.4B (Bangladesh SME digital commerce tools). Serviceable market: $340M (tech-enabled SME retailers). Initial focus: 50,000 digitally active SMEs in Dhaka and Chittagong metro areas, expanding to 8 divisional hubs.",
    "business_model": "SaaS subscriptions: Free tier (1 shop, 50 products, basic analytics), Growth at $29/month (3 shops, unlimited products, full AI recommendations, competitor tracking), Enterprise at custom pricing (white-label, API access, priority support). Secondary revenue from premium AI query credits and data export.",
    "traction": "Full platform built in 72 hours at CloudCamp Buildathon 2026. 16 FastAPI microservices deployed. AI RAG pipeline live with pgvector semantic search. Real-time competitor scraping engine operational. Bengali AI assistant trained on local commerce patterns. Multi-tenant architecture ready for agency scale.",
    "competition": "Global tools (Prisync, Wiser, Competera) start at $500/month and have no Bengali language support, no local market data, and no understanding of Bangladeshi commerce dynamics. Local alternatives are manual spreadsheets. No competitor has built Bengali-first AI for this market.",
    "advantage": "1. Bengali-first AI — assistant understands local product names, pricing norms, and commerce patterns. 2. Embedded competitor scraping with full price snapshot history. 3. RAG pipeline with pgvector for semantic product matching across platforms. 4. Multi-tenant SaaS architecture supporting agency and white-label use cases. 5. Built on open models — no per-query API cost ceiling.",
    "gtm": "Phase 1 (Months 1–3): SME accelerator partnerships with BEI, BASIS, and e-CAB for distribution. Phase 2 (Months 4–9): Direct sales to Dhaka and Chittagong retail clusters, agency partnerships. Phase 3 (Months 10–18): API integrations with Daraz, Shajgoj, Chaldal marketplaces. Target: 500 paying subscribers in 12 months.",
    "vision": "Become the Bloomberg Terminal for Bangladeshi SME retail — the operating system every shop owner opens before making any inventory, pricing, or marketing decision. Expand to South Asian emerging markets where the same information asymmetry exists."
  }'::jsonb
) ON CONFLICT (key) DO NOTHING;

INSERT INTO docs_config (key, value) VALUES (
  'team',
  '{
    "members": [
      {
        "id": "1",
        "name": "Team Member 1",
        "role": "Full-Stack Engineer & Product Lead",
        "email": "member1@example.com",
        "avatar_url": ""
      },
      {
        "id": "2",
        "name": "Team Member 2",
        "role": "AI/ML Engineer",
        "email": "member2@example.com",
        "avatar_url": ""
      },
      {
        "id": "3",
        "name": "Team Member 3",
        "role": "Backend Engineer",
        "email": "member3@example.com",
        "avatar_url": ""
      }
    ]
  }'::jsonb
) ON CONFLICT (key) DO NOTHING;

INSERT INTO docs_config (key, value) VALUES (
  'tech',
  '{
    "overview": "Lumafly is a full-stack SaaS platform built on a microservices architecture. The frontend is a Next.js 16 App Router application. The backend consists of 16 FastAPI services communicating via a shared PostgreSQL database. AI features are powered by a RAG pipeline using pgvector for semantic search and Gemini/Groq for generation.",
    "frontend": "Next.js 16.2 (App Router), React 19, Tailwind CSS v4, shadcn/ui (base-nova), next-intl for Bangla/English i18n, Supabase SSR for authentication, Lucide icons.",
    "backend": "FastAPI (Python), asyncpg, SQLAlchemy 2.0 (async ORM), Pydantic v2, Redis (optional task queue), Alembic migrations, 16 domain microservices.",
    "database": "Supabase PostgreSQL with pgvector extension. UUID primary keys, JSONB for flexible data, TIMESTAMPTZ throughout. Multi-tenant via shop_id on all tables. Cascade rules: deleting a shop cascades to all data. Vector embeddings at 384 dimensions (all-MiniLM-L6-v2).",
    "ai": "RAG pipeline: sentence-transformers (all-MiniLM-L6-v2) for 384-dim embeddings, pgvector ivfflat index for ANN search. Generation: Gemini 2.5 Flash / Groq LLaMA 3.3-70B with auto-cycling and 20 req/min throttle. Bengali language support via prompt engineering.",
    "infrastructure": "Frontend: Vercel (Next.js, Edge/Fluid Compute). Backend: Railway (FastAPI Docker containers). Database: Supabase cloud PostgreSQL. Auth: Supabase JWT with row-level security. CI: GitHub Actions.",
    "architecture": "Browser → Next.js (Vercel) → FastAPI Gateway (Railway) → 16 domain services → PostgreSQL (Supabase). Auth flow: Supabase JWT → middleware validation → role-based routing. AI flow: user query → embedding → pgvector ANN search → RAG context → Gemini/Groq generation → streamed response.",
    "api_endpoints": "Auth: /api/auth/login, /api/auth/register, /api/auth/whoami. Products: /api/products (CRUD, bulk CSV). Catalog: /api/catalog/search (public). Analytics: /api/analytics/summary. AI: /api/ai/chat (RAG). Scraping: /api/scraping/jobs. Pricing: /api/pricing/signals. Full OpenAPI spec at /docs (FastAPI native)."
  }'::jsonb
) ON CONFLICT (key) DO NOTHING;

INSERT INTO docs_config (key, value) VALUES (
  'roadmap',
  '{
    "short_term": [
      "Production deployment on Vercel + Railway",
      "Onboard first 10 pilot SMEs in Dhaka",
      "Bengali AI assistant fine-tuning with local product catalog",
      "Competitor scraping coverage: Daraz, Shajgoj, Chaldal",
      "Email/SMS notification system for pricing alerts"
    ],
    "mid_term": [
      "500 paying subscribers milestone",
      "Marketplace API integrations (Daraz, Facebook Commerce)",
      "Mobile app (React Native) for on-the-go pricing checks",
      "Agency white-label tier launch",
      "Demand forecasting module with seasonal patterns"
    ],
    "long_term": [
      "Expand to India, Pakistan, Sri Lanka emerging SME markets",
      "GraphRAG implementation for supply chain relationship mapping",
      "B2B data marketplace: anonymized SME market intelligence",
      "Lumafly Score: public creditworthiness signal for SME lending",
      "Series A fundraise targeting $5M"
    ]
  }'::jsonb
) ON CONFLICT (key) DO NOTHING;
