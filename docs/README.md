# CloudCamp SME Intelligence Platform

AI-powered all-in-one business dashboard for small and medium enterprises in Bangladesh.

## What It Does

- **Public Storefront** — Customers browse products, search, compare, and chat with AI support
- **Admin Dashboard** — Business owners manage products, analytics, inventory, marketing, pricing, finance, and customers with AI-assisted recommendations
- **RAG Engine** — AI ingests all business data and provides contextual recommendations
- **Approval System** — AI recommends, human decides. Nothing executes without owner approval.

## Project Structure

```
cloudcampbuildathon/
├── backend/                    # Python FastAPI API server
│   ├── main.py                 # App entry point
│   ├── config.py               # Settings (pydantic-settings)
│   ├── deps.py                 # Shared dependencies (DB, auth)
│   ├── models/                 # SQLAlchemy ORM models
│   ├── services/               # Business logic modules
│   │   ├── auth/               # Supabase Auth integration
│   │   ├── products/           # Product CRUD + import
│   │   ├── catalog/            # Public product listing
│   │   ├── analytics/          # Event tracking + dashboards
│   │   ├── inventory/          # Stock management + AI alerts
│   │   ├── marketing/          # Campaign management + AI
│   │   ├── pricing/            # Price analysis + AI
│   │   ├── finance/            # Revenue/cost + tax estimates
│   │   ├── customers/          # Profiles + segmentation
│   │   ├── orders/             # Order management
│   │   ├── chat/               # Customer service chatbot
│   │   ├── ai/                 # Business assistant
│   │   ├── approvals/          # AI suggestion workflow
│   │   ├── scraper/            # Competitor monitoring
│   │   └── notifications/      # WebSocket + email
│   ├── rag/                    # RAG engine (embed, retrieve, generate)
│   ├── tasks/                  # Celery background tasks
│   └── migrations/             # Alembic DB migrations
├── frontend/                   # Next.js 15 (App Router)
│   ├── app/(public)/           # Public storefront routes
│   ├── app/(dashboard)/        # Admin dashboard routes
│   └── components/             # Shared + shadcn/ui components
├── database/
│   └── schema.sql              # Full PostgreSQL schema (28 tables)
├── docs/                       # Project documentation
├── ai_context/                 # Auto-generated AI metadata
└── scripts/                    # Utility scripts
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 15, Tailwind CSS, shadcn/ui |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2.0 |
| Database | Supabase PostgreSQL + pgvector |
| Auth | Supabase Auth |
| AI | Gemini API (6-model cycling) + Ollama fallback |
| Queue | Celery + Redis |
| Deployment | Vercel (frontend) + Railway (backend) |

## Quick Start

```powershell
# Backend
cd backend
.venv\Scripts\Activate.ps1
uvicorn main:app --reload --port 8000

# Frontend
cd frontend
pnpm install
pnpm dev

# Celery worker (for background tasks)
cd backend
celery -A tasks.celery_app worker --loglevel=info
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — System design and tech stack
- [Feature Spec](docs/FEATURE_SPEC.md) — Feature descriptions and acceptance criteria
- [Data Flow](docs/DATA_FLOW.md) — How data moves through the system
- [Decisions](docs/DECISIONS.md) — Design decision log
- [Roadmap](docs/IMPLEMENTATION_ROADMAP.md) — Implementation phases and milestones

## Environment Variables

Required in `backend/.env`:
- `DATABASE_URL` — Supabase PostgreSQL connection string
- `SECRET_KEY` — JWT signing key
- `GEMINI_API_KEY` — Google Gemini API key
- `OLLAMA_BASE_URL` — Ollama fallback URL (default: http://localhost:11434)
