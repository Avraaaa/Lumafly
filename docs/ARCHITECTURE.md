# Architecture — CloudCamp SME Intelligence Platform

## System Overview

```
                    +-----------------+
                    |   Vercel CDN    |
                    +--------+--------+
                             |
              +--------------+--------------+
              |                             |
    +---------v---------+     +------------v-----------+
    | Public Storefront  |     | Admin Dashboard         |
    | (Next.js SSR)      |     | (Next.js Client-Side)   |
    | superxyz.com       |     | admin.superxyz.com      |
    +--------+-----------+     +------------+------------+
              |                             |
              +-------------+---------------+
                            |
                   +--------v--------+
                   |  Supabase Auth   |
                   +--------+--------+
                            |
                   +--------v--------+
                   | FastAPI Gateway  |  :8000
                   | (API + WebSocket)|
                   +--------+--------+
                            |
         +------------------+------------------+
         |                  |                  |
  +------v------+  +-------v-------+  +-------v-------+
  | Product Svc  |  | Analytics Svc  |  | RAG Engine     |
  | Inventory Svc|  | Customer Svc   |  | (Gemini/Ollama)|
  | Marketing Svc|  | Finance Svc    |  | Embeddings     |
  | Pricing Svc  |  | Approval Svc   |  | Retrieval      |
  | Scraper Svc  |  | Chatbot Svc    |  | Generation     |
  +------+------+  +-------+-------+  +-------+-------+
         |                  |                  |
         +------------------+------------------+
                            |
              +-------------+-------------+
              |             |             |
     +--------v---+  +-----v----+  +-----v-----+
     | PostgreSQL  |  | pgvector |  |   Redis    |
     | (Supabase)  |  | (in PG)  |  | (Cache+Q)  |
     +-------------+  +----------+  +-----------+
```

## Architecture Pattern

**Modular monolith.** All services run in a single FastAPI process organized as separate modules under `backend/services/`. Clear boundaries for future extraction into microservices if needed.

## Tech Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| Frontend | Next.js 15 (App Router) | SSR for public SEO, client-side for admin |
| UI | Tailwind CSS + shadcn/ui | Rapid prototyping, consistent design |
| Backend | Python 3.12 + FastAPI | Async-first, native OpenAPI, ML ecosystem |
| ORM | SQLAlchemy 2.0 (async) | Mature async support |
| Database | Supabase PostgreSQL | Managed, includes Auth + Storage + Realtime |
| Vector DB | pgvector (in PostgreSQL) | No extra infra, sufficient for SME scale |
| Auth | Supabase Auth | Built-in social login, RLS integration |
| Storage | Supabase Storage | Product images, CSV uploads |
| AI Generation | Gemini API (6-model cycling) | Free tier generous, rate limit resilience |
| AI Embeddings | Gemini Embedding API | 256-dim vectors, 2-model cycling |
| AI Fallback | Ollama + llama3 | Offline/rate-limit fallback |
| Task Queue | Celery + Redis | Scraping, embeddings, scheduled analysis |
| Cache | Redis | API responses, rate limiting |
| Deployment | Vercel (FE) + Railway (BE) | Startup-friendly, auto-scaling |

## Service Modules

| Service | Responsibility |
|---------|----------------|
| auth | Supabase Auth integration, role checking |
| products | CRUD, CSV import, image upload |
| catalog | Public product listing, search |
| analytics | Event tracking, aggregation, dashboard data |
| inventory | Stock monitoring, expiry alerts, reorder suggestions |
| marketing | Campaign management, copy generation, performance |
| pricing | Price analysis, competitor comparison, impact simulation |
| finance | Revenue/cost tracking, P&L, tax estimates |
| customers | Profiles, segmentation, lifetime value |
| orders | Order CRUD, status management |
| chat | Customer service chatbot, escalation |
| ai | Business assistant RAG Q&A |
| approvals | Suggestion queue, approve/reject/edit workflow |
| scraper | Competitor price monitoring (Daraz/Pickaboo/Chaldal) |
| notifications | WebSocket + email delivery |

## RAG Engine

Located at `backend/rag/`. Shared infrastructure used by all AI-powered services.

- **model_pool.py** — Gemini model cycling (6 gen models, 2 embedding models) with 20 req/min throttle + Ollama fallback
- **embedder.py** — Text to 256-dim vector via Gemini embedding API
- **retriever.py** — pgvector cosine similarity search with module-specific filtering
- **generator.py** — LLM generation with context augmentation
- **chains/** — Module-specific RAG chains (assistant, customer_service, pricing, marketing, inventory)

## Data Layer

- **PostgreSQL (Supabase):** 28 tables covering shops, users, products, orders, customers, competitors, analytics, marketing, finance, chat, embeddings, scoring, recommendations, approvals, notifications
- **pgvector:** 256-dimension embeddings with ivfflat index for similarity search
- **Redis:** Celery broker, API response cache, rate limiting counters

## Security Model

- **Multi-tenancy:** All tables keyed by `shop_id`, enforced by Supabase RLS policies
- **Auth:** Supabase Auth JWT validated on every API request via FastAPI dependency
- **RBAC:** Owner/Staff/Viewer roles checked per endpoint
- **Chatbot sandbox:** Customer service RAG index excludes admin/financial/PII data
- **Rate limiting:** 100 req/min authenticated, 30 req/min public
- **Input validation:** Pydantic models on all endpoints
