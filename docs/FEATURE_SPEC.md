# Feature Specification

> Each feature maps to a Phase in IMPLEMENTATION_ROADMAP.md. Acceptance criteria define "done."

---

## F1: Inventory Ingestion

**Phase**: 1  
**Service**: ingest-service  

**User Story**: SME owner uploads CSV/Excel of current inventory → system validates, normalizes, stores in shop DB.

**Inputs**:
- CSV/Excel file (columns: product_name, sku, category, price, stock_qty, description)
- Shop ID (from auth context)

**Outputs**:
- Normalized product records in PostgreSQL
- Validation report (rejected rows + reasons)

**Acceptance Criteria**:
- [ ] Upload endpoint accepts CSV/Excel up to 10MB
- [ ] Validates required columns exist
- [ ] Rejects malformed rows, returns line-by-line error report
- [ ] Deduplicates by SKU within same shop
- [ ] Stores normalized records with `created_at`, `updated_at` timestamps

---

## F2: Competitor Linking

**Phase**: 2  
**Service**: scraper-service  

**User Story**: After inventory upload, system auto-discovers matching products on Daraz/Pickaboo/Chaldal and links them.

**Inputs**:
- Product names + categories from shop inventory
- Platform configs (scraping targets)

**Outputs**:
- Competitor product links stored in `competitor_products` table
- Match confidence score per link

**Acceptance Criteria**:
- [ ] Fuzzy-match shop products to competitor listings (>70% similarity threshold)
- [ ] Store competitor: platform, url, price, seller, last_scraped
- [ ] Manual override: user can confirm/reject auto-matches from dashboard
- [ ] Scraping respects rate limits (configurable per platform)

---

## F3: Market Scraping Pipeline

**Phase**: 2  
**Service**: scraper-service  

**User Story**: System periodically scrapes linked competitor products for price/stock changes.

**Inputs**:
- Linked competitor URLs from DB
- Cron schedule (configurable, default: every 6 hours)

**Outputs**:
- Price history records in `price_snapshots` table
- Change-detection events pushed to scoring pipeline

**Acceptance Criteria**:
- [ ] Scheduled scraping via Celery/APScheduler
- [ ] Handles anti-bot measures (proxy rotation, user-agent cycling)
- [ ] Stores price + availability per scrape
- [ ] Emits `PRICE_CHANGED` event when delta > configurable threshold

---

## F4: Market Vectorization

**Phase**: 3  
**Service**: vector-service  

**User Story**: System converts raw market data into vector embeddings capturing semantic market meaning.

**Inputs**:
- Sales time-series data
- Competitor price snapshots
- Demand signals (search trends, stock levels)

**Outputs**:
- Market state vector **S ∈ ℝⁿ** stored in vector DB
- Per-product embedding updated on each scrape cycle

**Acceptance Criteria**:
- [ ] Prophet/XGBoost model trained on sales history
- [ ] Generates n-dimensional embedding per product-market pair
- [ ] Embeddings stored in pgvector or Qdrant
- [ ] Batch + incremental update modes

---

## F5: Knowledge Graph Construction

**Phase**: 4  
**Service**: graph-service  

**User Story**: Products, competitors, and demand signals mapped as graph relationships for fast candidate retrieval.

**Inputs**:
- Product catalog
- Competitor links
- Category taxonomy

**Outputs**:
- Neo4j graph with nodes: Product, Competitor, Category, Platform
- Edges: COMPETES_WITH, SIMILAR_TO, SOLD_ON, TRENDING_IN

**Acceptance Criteria**:
- [ ] Graph populated from PostgreSQL product + competitor data
- [ ] Candidate retrieval: given a competitor price change, return all affected SME products in <100ms
- [ ] Graph updates incrementally (no full rebuild per cycle)

---

## F6: Elasticity Scoring

**Phase**: 5  
**Service**: scoring-service  

**User Story**: System calculates market variance score (0-100%) for each product using cosine similarity.

**Inputs**:
- SME price vector
- Market price vector (from competitors + trends)

**Outputs**:
- Variance score per product
- Tier classification: Safe / Opportunity / Critical

**Acceptance Criteria**:
- [ ] Cosine similarity formula implemented and unit-tested
- [ ] Score normalized to 0-100%
- [ ] Tier thresholds configurable (default: 15%, 40%)
- [ ] Batch scoring across full inventory completes in <30s for 10K products

---

## F7: Decision Engine + Notifications

**Phase**: 6  
**Service**: scoring-service + notification-service  

**User Story**: Based on variance tier, system triggers appropriate action pipeline.

**Decision Matrix**:

| Tier | Variance | Action |
|------|----------|--------|
| Safe | <15% | Log only. No notification |
| Opportunity | 15-40% | Push notification + suggested price + competitor data |
| Critical | >40% | Generate campaign template + pricing recommendation |

**Acceptance Criteria**:
- [ ] Safe zone: scores logged, no user-facing action
- [ ] Opportunity zone: WebSocket push to dashboard + email digest
- [ ] Critical zone: triggers RAG pipeline, stores generated content
- [ ] Notification history persisted for audit trail

---

## F8: RAG Integration

**Phase**: 7  
**Service**: rag-service  

**User Story**: AI generates human-readable pricing strategies and marketing campaigns from market data.

**Sub-features**:

### F8a: Pricing-RAG
- **Trigger**: Opportunity zone score
- **Retrieves**: Competitor margins, shipping costs, stock levels, sales velocity
- **Generates**: Suggested price + reasoning + competitor comparison chart data

### F8b: Marketing-RAG
- **Trigger**: Critical trend score
- **Retrieves**: Social media trends, ad templates, audience sentiment, product descriptions
- **Generates**: Campaign draft (headline, body, CTA, target audience) + conversion explanation

**Acceptance Criteria**:
- [ ] RAG pipeline: Retrieve → Augment prompt → LLM Generate
- [ ] LLM provider configurable (OpenAI / local model)
- [ ] Generated content stored with source citations
- [ ] User can edit generated content before publishing

---

## F9: Dashboard

**Phase**: 8  
**Service**: Frontend (React)  

**User Story**: SME owner views market intelligence, manages pricing, reviews campaigns from single interface.

**Views**:
1. **Overview**: Market health summary, active alerts count, inventory stats
2. **Pricing Panel**: Steam-chart style price history, competitor overlay, suggested prices
3. **Campaign Builder**: AI-generated drafts, edit interface, launch controls
4. **Notifications**: Alert timeline with action buttons
5. **Inventory**: Product list with search, filter, bulk actions
6. **Settings**: Scraping config, threshold tuning, API keys

**Acceptance Criteria**:
- [ ] Responsive layout (desktop-first, mobile-friendly)
- [ ] Real-time updates via WebSocket
- [ ] Interactive price charts (Recharts or Chart.js)
- [ ] Campaign preview with mock ad rendering

---

## F10: Campaign Launcher

**Phase**: 9  
**Service**: rag-service + external APIs  

**User Story**: User reviews AI-generated campaign, edits if needed, launches to ad platforms.

**Acceptance Criteria**:
- [ ] Campaign template editable in-dashboard
- [ ] Export to common formats (image + copy)
- [ ] Integration hooks for future ad platform APIs
- [ ] Launch audit log with timestamp + user approval
