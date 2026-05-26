# Implementation Roadmap — CloudCamp SME Intelligence Platform

## Status Audit

- **Audit date:** 2026-05-26
- **Completion standard:** Strict only. Mark an item complete only when behavior is implemented; scaffolds and placeholder routes do not count.
- **Current backend status:** `backend/` is currently untracked and contains scaffolded code beyond the checked items.
- **Note:** Backend routes exist for many future modules, but route handlers that return `"Not implemented"` are not counted as implemented.
- **Schema count note:** `database/schema.sql` currently defines 23 tables. Model and migration completion is measured against those schema-defined tables.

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
- [ ] Order management (CRUD + status flow)
- [ ] Cart + checkout on public site
- [ ] Customer profile creation on first purchase
- [ ] Customer management admin pages
- [ ] Customer segmentation logic
- [ ] Purchase history views

### Week 9: Competitor Scraping
- [ ] Daraz scraper adapter
- [ ] Pickaboo scraper adapter
- [ ] Chaldal scraper adapter
- [ ] Fuzzy product matching
- [ ] Celery scheduled scraping (6h interval)
- [ ] Price change event emission

### Week 10: Inventory Engine
- [ ] Stock level monitoring
- [ ] Low-stock / overstock / expiry alerts
- [ ] AI reorder suggestion chain
- [ ] Inventory dashboard page
- [ ] Suggestions → approval queue

### Week 11: Pricing Engine
- [ ] Competitor price comparison views
- [ ] Variance scoring integration
- [ ] AI pricing suggestion chain
- [ ] Price impact simulator
- [ ] Pricing dashboard page

### Week 12: Marketing Engine
- [ ] Campaign management (CRUD)
- [ ] AI campaign suggestion chain
- [ ] Marketing copy generation
- [ ] Campaign performance tracking
- [ ] Marketing dashboard page

**Phase 2 Exit Criteria:** Full order flow works, competitor prices tracked, AI generates inventory/pricing/marketing suggestions through approval queue.

## Phase 3: Scale + Polish (Weeks 13-18)

### Week 13: Finance Engine
- [ ] Revenue/cost auto-tracking from orders
- [ ] Product-level profitability
- [ ] Monthly P&L reports
- [ ] BD tax estimation (VAT 15%)
- [ ] Manual expense entry
- [ ] Finance dashboard page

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
