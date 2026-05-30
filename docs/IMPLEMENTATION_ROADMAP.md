# Implementation Roadmap — CloudCamp SME Intelligence Platform

## Status Audit

- **Audit date:** 2026-05-28 (updated same day)
- **Completion standard:** Strict only. Mark an item complete only when behavior is implemented; scaffolds and placeholder routes do not count.
- **Current backend status:** `backend/` contains active implementation work beyond the checked items.
- **Note:** Backend routes exist for many future modules, but route handlers that return `"Not implemented"` are not counted as implemented.
- **Week 7-8 audit note:** Store/order/customer completion was checked against CloudCamp code only; `luxe-retail/` was ignored.
- **Week 11 pricing note:** Real Week 9 scraping is intentionally skipped for now; pricing intelligence uses the seeded competitor CSV output in `scraper demo/`.
- **Schema count note:** `database/schema.sql` currently defines 23 tables. Model and migration completion is measured against those schema-defined tables.
- **Auth separation (cc branch):** Customer/admin portal split implemented — separate login pages, customer register/account/orders, app_metadata role enforcement in middleware and layouts.

## Phase Summary

| Phase | Duration | Focus | Key Deliverables |
|-------|----------|-------|-----------------|
| Phase 1 | Weeks 1-6 | Foundation + MVP | Auth, products, catalog, RAG, chatbot, analytics, approvals |
| Phase 2 | Weeks 7-12 | Intelligence | Scraping, inventory, marketing, pricing, customers |
| Phase 3 | Weeks 13-18 | Scale + Polish | Finance, i18n, notifications, testing, deployment |

## Phase 1: Foundation + MVP (Weeks 1-6)

### Week 1: Project Bootstrap
- [x] FastAPI app skeleton (`main.py`, `config.py`, `deps.py`)
- [x] SQLAlchemy models for all schema-defined tables (23 tables)
- [x] Alembic migration setup + initial migration
- [x] Supabase Auth integration (register, login, role middleware)
- [x] Next.js app with Tailwind + shadcn/ui
- [x] Middleware for domain routing (public vs admin)
- [x] Supabase client setup in frontend
- [x] Customer/admin portal separation — separate login pages (`/login` vs `/admin/login`), customer register (`/register`), customer account (`/account`, `/account/orders`), `app_metadata.role` enforcement in proxy + layouts, `GET /api/auth/whoami`, `GET /api/auth/customer/me`

### Week 2: Product Management
- [x] Product CRUD endpoints + admin UI
- [x] Category management
- [x] Image upload via Supabase Storage
- [x] CSV/Excel bulk import with validation
- [x] Product list/detail pages in admin dashboard

### Week 3: Public Storefront
- [x] Product catalog with SSR (Next.js)
- [x] Product detail pages with images
- [x] Search with text filtering
- [x] Category navigation with breadcrumbs
- [x] Responsive layout for mobile

### Week 4: RAG Engine
- [x] Gemini model cycling (`model_pool.py`)
- [x] Embedding generation (`engine.embed_text`)
- [x] pgvector similarity search (`engine.retrieve`)
- [x] LLM generation with fallback (`engine.generate`)
- [x] Product catalog embedding pipeline (`/api/ai/embed-products`)

### Week 5: AI Features
- [x] Business assistant RAG chain + admin UI
- [x] Customer service chatbot RAG chain (sandboxed)
- [x] Chat widget on public site
- [x] Conversation persistence + admin chat viewer

### Week 6: Analytics + Approval Queue
- [x] Analytics event tracking (product views, searches)
- [x] Dashboard overview with KPI cards
- [x] Approval queue backend + UI
- [x] Notification system (WebSocket)

**Phase 1 Exit Criteria:** Owner can register, add products, see them on public site, ask AI questions, customer can browse and chat with bot, analytics tracking live, approval queue functional.

## Phase 2: Intelligence Layer (Weeks 7-12)

### Week 7-8: Orders + Customers
- [x] Order management (CRUD + status flow)
- [x] Cart + checkout on public site
- [x] Customer profile creation on first purchase
- [x] Customer management admin pages
- [x] Customer segmentation logic
- [x] Purchase history views (`GET /api/orders/my-orders` for authenticated customers)

### Week 9: Competitor Scraping
- [ ] Daraz scraper adapter
- [ ] Pickaboo scraper adapter
- [ ] Chaldal scraper adapter
- [ ] Fuzzy product matching
- [ ] Celery scheduled scraping (6h interval)
- [ ] Price change event emission

### Week 10: Inventory Engine
- [x] Stock level monitoring (`GET /api/inventory/status` — total, out-of-stock, low-stock, expiring counts)
- [x] Low-stock / overstock / expiry alerts (`GET /api/inventory/low-stock`, `GET /api/inventory/expiring`)
- [x] AI reorder suggestion chain (Groq-powered analysis with rule-based fallback via `POST /api/inventory/generate-suggestions`)
- [x] Inventory dashboard page (`/admin/inventory` — KPI cards, suggestions panel, stock + expiry tables)
- [x] Suggestions → approval queue (generated items inserted into `approval_queue` with `module="inventory"`, reviewed via existing Approvals UI)
- [x] Manual stock adjustment (`POST /api/inventory/adjust`)

### Week 11: Pricing Engine
- [x] Competitor price comparison views (`GET /api/pricing/competitors`, `/admin/pricing`)
- [x] Variance scoring integration (`variance_scores` computed from seeded competitor prices)
- [x] AI/rule-based pricing suggestion chain (`POST /api/pricing/generate-suggestions` -> `approval_queue`)
- [x] Price impact simulator (`POST /api/pricing/simulate`)
- [x] Pricing dashboard page (`/admin/pricing`)
- [x] Pricing engine hardening — directional tier system (critical_overpriced / overpriced / safe / underpriced / critical_underpriced / low_confidence), match-confidence filtering (≥0.70), median-based market reference price, direction-aware suggestions and simulator warnings, updated frontend labels and gap color coding

### Week 12: Marketing Engine
- [x] Campaign management CRUD (`GET/POST /api/marketing/campaigns`, `GET/PUT/DELETE /api/marketing/campaigns/{id}`, `PATCH /api/marketing/campaigns/{id}/status` — full status state machine: draft → scheduled/active → paused/completed/cancelled)
- [x] AI campaign suggestion chain (`POST /api/marketing/suggest` — Groq-powered with rule-based fallback; suggestions include platform, execution steps, target audience, budget; inserted into `approval_queue` with `module="marketing"`; approving a suggestion auto-creates a draft campaign)
- [x] Marketing copy generation (`POST /api/marketing/campaigns/{id}/copy` — returns 3 AI-generated variants with headline/body/CTA; clipboard copy in UI; Groq + rule-based fallback)
- [x] Campaign performance tracking (`/shop?cc_campaign=<campaign_id>` attribution writes real analytics events; checkout writes attributed conversion events; marketing dashboard calculates views, clicks, conversions, revenue, and conversion rate from `analytics_events` + orders; `results` JSONB remains manual/legacy notes only)
- [x] Recommendation intelligence hardening (marketing suggestions and admin business assistant now include admin-only customer question summaries, top viewed products, recent searches, low-conversion products, and low-stock avoidance signals; public chatbot remains sandboxed to product/catalog responses)
- [x] Marketing dashboard page (`/admin/marketing` — KPI cards, sortable/filterable campaign table, status transitions, create/edit/delete dialogs, AI suggestions panel with platform + execution steps, copy generation dialog)

**Phase 2 Exit Criteria:** Full order flow works, competitor prices tracked, AI generates inventory/pricing/marketing suggestions through approval queue.

## Phase 3: Scale + Polish (Weeks 13-18)

### Week 13: Finance Engine
- [x] Revenue/cost auto-tracking from orders (`GET /api/finance/summary` — paid, non-cancelled orders; cost from order_items.cost_price)
- [x] Product-level profitability (`GET /api/finance/products` — per-product revenue/cost/margin, labeled estimated if cost_price absent)
- [x] Monthly P&L reports (`GET /api/finance/monthly` — last N months with revenue, cost, gross profit, expenses, net profit, VAT)
- [x] BD tax estimation (VAT 15%) (`GET /api/finance/tax-estimate` — per month, labeled estimated, disclaimer included)
- [x] Manual expense entry (`GET/POST/PUT/DELETE /api/finance/expenses` — full CRUD with category, description, date)
- [x] Finance dashboard page (`/admin/finance` — KPI cards with period selector, product profitability table, monthly P&L table, expense CRUD)

### Week 14: Bangla + i18n
- [ ] next-intl setup
- [ ] UI string translation (EN/BN)
- [ ] Product description Bangla field support
- [ ] Category Bangla names
- [ ] Chatbot Bangla responses

### Week 15: Notifications + Communication
- [ ] Email notification delivery (SMTP)
- [ ] WebSocket real-time push
- [ ] Notification preferences per user
- [ ] Report export (PDF/Excel)

### Week 16: Product Comparison + Advanced Features
- [ ] Product comparison page (public site)
- [ ] Advanced search with facets
- [ ] Customer lifetime value calculation
- [ ] Churn risk detection

### Week 17-18: Testing + Deployment
- [ ] Unit tests (pytest) for all services
- [ ] API integration tests
- [ ] E2E tests (Playwright) for critical flows
- [ ] Security audit (RLS, sandbox, rate limits)
- [ ] Performance optimization (Redis caching)
- [ ] CI/CD with GitHub Actions
- [ ] Production deployment (Vercel + Railway)
- [ ] Monitoring + alerting setup

**Phase 3 Exit Criteria:** Platform fully functional in English + Bangla, all AI engines operational, tested, deployed, monitored.
