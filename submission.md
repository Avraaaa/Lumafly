# Data Lifecycle & Engineering — CloudCamp SME Market Intelligence

---

## 1. Data Sources

**Selected:**
- Internal own DB / app data
- User Uploads / Bulk Import
- Synthetic / AI-generated Data
- Public Web scraping *(schema and route framework present; scraper endpoints return HTTP 501 — not active in demo)*
- External APIs *(Supabase Auth, Groq LLM API, Supabase Storage)*

**Specific sources:**

The Supabase Postgres database has 26 tables across 7 functional phases:

| Domain | Tables |
|--------|--------|
| Core store | `shops`, `users`, `categories`, `products`, `product_images` |
| Commerce | `customers`, `orders`, `order_items` |
| Competitor tracking | `platforms`, `competitor_products`, `price_snapshots`, `scrape_jobs` |
| AI / Embeddings | `market_embeddings` (pgvector, 384-dim) |
| Intelligence | `variance_scores`, `analytics_events`, `recommendations`, `approval_queue`, `notifications` |
| Business ops | `marketing_campaigns`, `financial_records`, `chat_conversations`, `chat_messages` |
| System | `upload_logs` |

Demo data includes 40 seeded products (Fashion, Beauty, Grocery, Electronics, Home) with Unsplash images and synthetic competitor pricing snapshots used for pricing analysis demos.

---

## 2. Acquisition Methods

**Selected:**
- Bulk Upload
- API Pull / SDK integrations
- AI Extraction
- Automated Flows

**Details:**

**CSV / Excel import** is the primary data acquisition path. The `POST /api/products/import` endpoint (`backend/services/products/routes.py`) accepts `.csv`, `.xlsx`, and `.xls` files up to 10 MB / 2000 rows. Required column: `name`, `price`. Optional: `sku`, `description`, `description_bn`, `category`, `stock_qty`, `tags`, `previous_price`, `cost_price`, `unit`. All import events are logged to `upload_logs`.

**AI Extraction** — customer conversations and product data are processed by the RAG pipeline (`backend/rag/engine.py`) to generate searchable embeddings and business intelligence. Embeddings are triggered via `POST /api/ai/embed-products` (runs as a FastAPI background task).

**Automated Flows** — dashboard actions (pricing suggestions, inventory alerts, finance insights, marketing campaigns) feed the approval queue automatically based on product, order, and conversation activity.

**Web Scrapers** — `backend/services/scraper/` defines routes and the `scrape_jobs`/`price_snapshots` schema but all endpoints return HTTP 501. Competitor data in the demo is seeded synthetically.

---

## 3. Parsing, Formats & Cleaning

**Selected:**
- JSON
- CSV
- Images

**Parsers used:**
- FastAPI with Pydantic v2 schemas for all request/response validation
- `pandas` + `openpyxl` for CSV/Excel import parsing (`pandas==2.3.3`, `openpyxl==3.1.5`)
- Supabase Storage multipart upload for product images (stored at `{shop_id}/{product_id}/{uuid}.{ext}`)
- Structured JSON output parsing for AI-generated recommendations and campaign copy

**Formatters / converters:**
- All API responses are JSON; recommendation objects follow a typed `details: Record<string, unknown>` schema
- CSV import normalises optional fields and maps category names to UUIDs
- Product description supports bilingual fields (`description`, `description_bn`)

**Data cleaning & enrichment:**
- All records are scoped by `shop_id` at the database level
- Products are enriched with sales count, inventory status, pricing history, and AI-generated insights before surfacing in the dashboard
- Pydantic schemas enforce input validation on all 15 API service routers
- Import pipeline validates column presence, data types, and row limits before writing to Postgres

---

## 4. Storage Targets

**Selected:**
- Relational: Postgres
- Vector DB: pgvector
- Object Storage
- Cache / KV

**Details:**

| Store | Technology | Usage |
|-------|------------|-------|
| Relational DB | Supabase Postgres (asyncpg, pooler on port 6543, `ap-northeast-1`) | All 26 business tables |
| Vector DB | pgvector extension on the same Postgres instance | `market_embeddings` table, IVFFlat index, cosine similarity, 384 dimensions |
| Object Storage | Supabase Storage bucket `product-images` | Product image files |
| Cache / KV | Redis (`redis://localhost:6379/0` configured in `backend/config.py`) | Optional — configured but not actively wired in production flows |

pgvector is used in-process with the main Postgres instance rather than a separate vector database, reducing infrastructure cost and operational complexity.

---

## 5. Visualization

**Selected:**
- None (no charting library is used)

**Details:**

The admin dashboard renders all intelligence as structured data tables and stat cards using **shadcn UI components** (`@base-ui/react`, `lucide-react`, Tailwind CSS v4). No Recharts, Chart.js, or Grafana is present in the codebase.

KPIs, pricing tiers, inventory alerts, campaign status, customer summaries, and approval queue items are displayed as typed table rows, badge indicators, and summary cards — not charts. This keeps the bundle small and the data scannable.

---

## 7. Pipelines & Orchestration

**Orchestration:**

15 FastAPI service modules under `backend/services/` each own a domain:

`auth` · `products` · `catalog` · `orders` · `customers` · `inventory` · `pricing` · `finance` · `marketing` · `analytics` · `approvals` · `notifications` · `chat` · `ai` · `scraper`

All routers are registered in `backend/main.py` under `/api/{domain}`.

**Core AI pipeline (`backend/rag/`):**
1. **Embed** — `all-MiniLM-L6-v2` (sentence-transformers, local, CPU) converts product + business data to 384-dim vectors → stored in `market_embeddings`
2. **Retrieve** — pgvector cosine similarity search returns top-k=10 relevant records
3. **Generate** — Groq `llama-3.3-70b-versatile` produces the final natural language answer with conversation history (last 6 turns)
4. **Fallback** — Ollama `llama3.2:3b` → rule-based catalog summary

Rate limiting: 20 requests/min sliding window in `backend/rag/model_pool.py`.

**Scheduling / Triggers:**
No cron jobs. Business insights are triggered on-demand from dashboard actions: pricing suggestion generation, inventory suggestion generation, embedding refresh, and recommendation creation all use FastAPI `BackgroundTasks` or synchronous endpoint calls.

**Real-time:**
`GET /api/notifications/ws` provides a WebSocket stream for live notification delivery to the admin dashboard. `analytics_events` are written on storefront product views, searches, and cart actions.

---

## 8. Outbound APIs & Distribution

**REST API surface (15 routers, `backend/main.py`):**

```
/api/auth          /api/products     /api/catalog
/api/orders        /api/customers    /api/inventory
/api/pricing       /api/finance      /api/marketing
/api/analytics     /api/approvals    /api/notifications
/api/chat          /api/ai           /api/scraping
```

Health check: `GET /api/health`

**Webhooks & exports:**
AI-generated recommendations and business actions (pricing changes, campaign ideas, inventory reorders) are written to `approval_queue` before being applied. Owners review and approve/reject each action. The approval queue is the export boundary — actions can be extended to SMS, WhatsApp, or email workflows from there.

**Embeddings / model serving:**
- Local `all-MiniLM-L6-v2` via `sentence-transformers` (no external API, ~90 MB model downloaded from Hugging Face on first run)
- Groq Cloud API for generation (`groq==1.2.0`, `GROQ_API_KEY` env var, Railway production)
- Ollama local server as generation fallback (`OLLAMA_BASE_URL` env var)

---

## 9. Open Source Stack

**Backend (`backend/requirements-prod.txt`):**

| Category | Package |
|----------|---------|
| Web framework | `fastapi==0.136.1`, `uvicorn==0.46.0` |
| Data validation | `pydantic==2.13.4`, `pydantic-settings==2.14.1` |
| Database ORM | `sqlalchemy==2.0.49`, `asyncpg==0.31.0`, `alembic==1.18.4` |
| Embeddings | `sentence-transformers==5.5.1`, `torch==2.12.0`, `transformers==5.9.0` |
| LLM client | `groq==1.2.0`, `google-generativeai==0.8.6` |
| Data processing | `pandas==2.3.3`, `openpyxl==3.1.5`, `scipy==1.15.3`, `scikit-learn==1.7.2` |
| HTTP | `httpx==0.28.1` |
| Auth | `python-jose==3.5.0`, `passlib==1.7.4` |

**Frontend (`frontend/package.json`):**

| Category | Package |
|----------|---------|
| Framework | `next==16.2.6`, `react==19.2.4` |
| UI | `@base-ui/react==1.5.0`, `shadcn==4.8.0`, `tailwindcss==4`, `lucide-react==1.16.0` |
| Auth / DB client | `@supabase/supabase-js==2.106.2`, `@supabase/ssr==0.10.3` |
| Forms | `react-hook-form==7.76.1`, `@hookform/resolvers==5.4.0`, `zod==3.25.29` |
| i18n | `next-intl==4.13.0` |
| Notifications | `sonner==2.0.7` |

---

## 10. Quality, Governance & Observability

**Data quality:**
- All records are scoped to `shop_id` — no cross-tenant data leakage possible at the query level
- Pydantic v2 schemas validate every API input and output
- CSV import enforces column presence, data type coercion, and a 2000-row hard limit; failures are logged to `upload_logs` with row-level error detail
- Business logic (pricing tiers, inventory thresholds, finance calculations) uses structured rule-based computation before LLM involvement

**Privacy & compliance:**
- Customer PII (name, email, phone) is separated from internal business metrics by service boundary (`/api/catalog` vs `/api/customers`)
- The customer chatbot (`/api/chat`) only accesses product catalog and conversation history — it cannot read orders, financials, or admin data
- Admin routes (`/admin/*`) are protected by Supabase session middleware (`frontend/proxy.ts`); customers are blocked from the admin panel by `app_metadata.role` check

**Lineage & observability:**
- Every AI recommendation in `approval_queue` references the source data (products, orders, inventory, campaigns) that generated it
- The approval queue enforces human-in-the-loop review before any AI action is applied to the business
- `analytics_events` table records product views, searches, and campaign attributions with `session_id` and `metadata`
- Railway deploy logs capture all application errors including AI generation failures

**Cost & performance:**
- Embeddings run locally (`all-MiniLM-L6-v2`, CPU, ~90 MB) — zero per-call embedding cost
- pgvector on existing Postgres eliminates a separate vector database service
- Pricing, inventory, and finance modules use rule-based arithmetic for the bulk of computation; LLM calls are reserved for natural language generation (recommendations, campaign copy, chat replies)
- Groq free-tier API handles generation; Ollama provides a zero-cost local fallback

**Anything else:**
The platform is built on an AI-native data flow: store activity, customer conversations, product data, and sales records continuously feed a RAG pipeline that surfaces business intelligence tailored to the merchant. No custom model training is required. The combination of local embeddings, pgvector, structured business logic, and Groq generation makes the full AI stack affordable enough for SMEs with no ML budget.

---

## Publish Local Environment to Internet

**Selected:** Railway / Vercel deployment instead of local tunnel

- **Backend:** Railway (`https://sme-cloudcampbd-production.up.railway.app`) — FastAPI + Docker, auto-deploys from `cc` branch
- **Frontend:** Vercel (`https://multimart-nu.vercel.app`) — Next.js, auto-deploys from `cc` branch
- No ngrok, Cloudflare Tunnel, or localtunnel is used
