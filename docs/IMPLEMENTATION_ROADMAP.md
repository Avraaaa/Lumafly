# Implementation Roadmap

> **Updated: May 13, 2026** — Scoring engine + tier classifier built. API bug fixes applied.
> Original 10-phase roadmap compressed into 4-day sprint.
> Deadline: May 15, 2026. Deliverables: 1-page summary + 3-min demo video.

## Documentation Lifecycle

| Document | When Created | When Populated | How |
|----------|-------------|----------------|-----|
| `docs/ARCHITECTURE.md` | 🔵 Phase 0 | 🔵 Phase 0 | Manual — defines system shape |
| `docs/FEATURE_SPEC.md` | 🔵 Phase 0 | 🔵 Phase 0 | Manual — acceptance criteria per feature |
| `docs/IMPLEMENTATION_ROADMAP.md` | 🔵 Phase 0 | 🔵 Phase 0 | Manual — this file |
| `docs/DECISIONS.md` | 🔵 Phase 0 | 🟡 Ongoing | Manual — append entries as decisions made |
| `docs/DATA_FLOW.md` | 🔵 Phase 0 (skeleton) | 🟡 Phase 1+ | Hybrid — update Mermaid diagrams as services built |
| `database/schema.sql` | 🔵 Phase 0 (core tables) | 🟡 Phase 1+ | Manual — extend per phase |
| `ai_context/FUNCTION_INDEX.json` | 🔵 Phase 0 (empty) | 🟢 Phase 1+ | Auto — `scripts/generate_index.py` |
| `ai_context/SERVICE_MAP.json` | 🔵 Phase 0 (skeleton) | 🟡 Phase 1+ | AI-assisted — group functions after writing them |
| `ai_context/CALL_GRAPH.mmd` | 🔵 Phase 0 (skeleton) | 🟡 Phase 1+ | Hybrid — update as call chains emerge |
| `docs/API_SPEC.yaml` | 🟢 Phase 1 | 🟢 Auto | Auto — FastAPI generates at runtime |

---

## Phase 0: Project Skeleton ✅ COMPLETE

**Goal**: Documentation + empty project structure + DB schema draft.

**Deliverables**:
- [x] ARCHITECTURE.md
- [x] FEATURE_SPEC.md
- [x] IMPLEMENTATION_ROADMAP.md (this file)
- [x] DECISIONS.md (initial entries)
- [x] DATA_FLOW.md (skeleton with Mermaid)
- [x] database/schema.sql (core tables — all phases pre-defined)
- [x] ai_context/ skeleton files
- [x] Project scaffolding (backend/, frontend/, docker-compose.yml)

---

## Phase 1: Data Ingestion Foundation ✅ PARTIAL

**Goal**: SME can upload inventory CSV → stored in PostgreSQL.

**Features**: F1 (Inventory Ingestion)

**Status**:
- [x] FastAPI app shell + CORS middleware (`api_gateway/main.py`)
- [x] JWT auth + `/token` endpoint (`api_gateway/auth.py`)
- [x] CSV/Excel parser + validator (`services/ingest/parser.py`)
- [x] Field normalization (`services/ingest/normalizer.py`)
- [x] Upload route with SKU conflict resolution (`routes/ingest.py`)
- [ ] User registration endpoint
- [ ] End-to-end test with live PostgreSQL

**Backend Work**:
```
backend/
├── api_gateway/
│   ├── main.py          # FastAPI app, CORS, auth middleware
│   ├── auth.py          # JWT token handling
│   └── routes/
│       └── ingest.py    # POST /api/v1/inventory/upload
├── services/
│   └── ingest/
│       ├── parser.py    # CSV/Excel parsing + validation
│       ├── normalizer.py # SKU dedup, field normalization
│       └── models.py    # SQLAlchemy models
```

**DB Tables**: `shops`, `users`, `products`, `upload_logs`

**Exit Criteria**: Upload CSV → see products in DB → validation errors returned.

---

## 🏁 4-Day Demo Sprint (May 12–15)

> Phases 2–9 from original roadmap compressed into 4-day sprint.
> Focus: end-to-end demo flow with real data.
> Skip: pgvector, Neo4j, WebSocket, campaign launcher.

### Demo Architecture (Sprint Scope)

```
┌──────────────────────────────────────────────┐
│          FRONTEND (React + Vite)              │
│  Overview │ Pricing │ Recommendations │ Inv   │
└────────────────────┬─────────────────────────┘
                     │ REST API
┌────────────────────▼─────────────────────────┐
│           API GATEWAY (FastAPI)               │
│        Auth │ Routing │ Validation            │
└──┬──────┬──────┬──────┬──────┬───────────────┘
   │      │      │      │      │
   ▼      ▼      ▼      ▼      ▼
┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐
│Ingest││Scrape││Score ││ RAG  ││Decide│
│  Svc ││  Svc ││Engine││Layer ││Engine│
└──┬───┘└──┬───┘└──┬───┘└──┬───┘└──┬───┘
   │       │       │       │       │
   ▼       ▼       ▼       ▼       ▼
┌──────────────────────────────────────────────┐
│     PostgreSQL + Daraz API + Gemini LLM       │
└──────────────────────────────────────────────┘
```

---

### Day 1 — May 12: Backend Core + Real Scraping ← START HERE

**Goal**: Complete ingestion + real Daraz scraping + scoring engine.

#### Morning: Finish Phase 1
- [x] Fix existing API gateway bugs (parser NaN/None crash, price<0 crash, dashboard O(n²) lookup)
- [x] Add user registration endpoint (`POST /api/v1/auth/register`) — already existed, confirmed working
- [ ] Test CSV upload end-to-end with PostgreSQL

#### Afternoon: Daraz Scraper + Scoring
- [ ] Build Daraz scraper (`backend/services/scraper/daraz.py`)
  - ~~Extract `window.pageData` JSON from search result pages~~
  - ~~Parse: product name, price, original_price, seller, URL, rating~~
  - **DEFERRED** — using `mockdarazdataset.json` (18 products: electronics/grocery/clothing)
- [x] Build mock data loader (`backend/services/scraper/mock_loader.py`)
  - Keyword-based matcher against mock dataset (confidence scored)
  - `get_mock_products(category)`, `find_mock_matches(name, category)`
- [ ] Build product matcher (`backend/services/scraper/matcher.py`) — DEFERRED (mock_loader sufficient)
  - ~~Fuzzy match (fuzzywuzzy)~~ — simple keyword overlap used instead
- [ ] API endpoint: `POST /api/v1/scraper/crawl` — DEFERRED (no live scraper yet)
- [x] Build scoring engine (`backend/services/scoring/`)
  - [x] `elasticity.py` — price variance, market avg/min/max computation
  - [x] `tiers.py` — Safe (<15%) / Opportunity (15-40%) / Critical (≥40%) + 0-100 score
  - [x] `models.py` — `CompetitorProduct`, `VarianceScore` SQLAlchemy models
- [x] API endpoint: `GET /api/v1/products/{id}/score` (`routes/products.py`)
- [x] API endpoint: `GET /api/v1/products/batch-score` (scores all shop products)
- [x] API endpoint: `GET /api/v1/dashboard/overview` (`routes/dashboard.py`)

**Backend Work**:
```
backend/services/
├── scraper/
│   ├── __init__.py
│   ├── daraz.py         # Daraz pageData JSON extractor
│   └── matcher.py       # Fuzzy product matching
├── scoring/
│   ├── __init__.py
│   ├── elasticity.py    # Variance scoring
│   └── tiers.py         # Tier classification
backend/api_gateway/routes/
├── scraper.py           # Scraper trigger endpoints
├── products.py          # Product CRUD + scoring
└── dashboard.py         # Dashboard summary stats
```

**DB Tables used**: `competitor_products`, `price_snapshots`, `platforms`

**Scraping Strategy**:
```python
# Daraz embeds product data as window.pageData JSON
# robots.txt allows /products/ and /catalog/
# Cherry-picked queries, rate-limited: 1 req/5s
import requests, re, json

def scrape_daraz_search(query: str, limit: int = 10):
    url = f"https://www.daraz.com.bd/catalog/?q={query}"
    headers = {"User-Agent": "Mozilla/5.0 ..."}
    resp = requests.get(url, headers=headers)
    match = re.search(r'window\.pageData\s*=\s*(\{.+?\});', resp.text)
    if match:
        data = json.loads(match.group(1))
        items = data['mods']['listItems']
        return [{'name': item['name'], 'price': item['price'],
                 'original_price': item.get('originalPrice'),
                 'seller': item.get('sellerName'),
                 'url': f"https:{item['productUrl']}",
                 'platform': 'daraz'} for item in items[:limit]]
```

**Exit**: Upload CSV → scrape real Daraz prices → products scored with real market data.

---

### Day 2 — May 13: AI Intelligence Layer

**Goal**: RAG pipeline + decision engine. AI generates recommendations from real data.

#### Morning: RAG Pipeline
- [x] Set up Gemini API integration (`backend/services/rag/`)
  - Tiered model pool: Embedding (Tier 1), Generation (Tier 4)
  - Round-robin cycling + 20 req/min sliding-window rate limiter
  - Ollama fallback on full exhaustion
- [x] Build retriever: ChromaDB local vector store seeded from `mockdarazdataset.json`
  - Pricing context: competitor products
  - Marketing context: ad templates + trend snippets (5 each)
- [x] Build prompt templates:
  - **Pricing-RAG** (`pricing_rag.py`): structured JSON output `{suggested_price, reasoning}`
  - **Marketing-RAG** (`marketing_rag.py`): few-shot → `{headline, body, cta, explanation}`
- [x] API endpoint: `POST /api/v1/recommendations/generate`

#### Afternoon: Decision Engine
- [x] Decision router (`services/decision/engine.py`): Score tier → action
  - Safe → log only, skip
  - Opportunity → `pricing_rag` → store Recommendation
  - Critical → `marketing_rag` → store Recommendation
- [x] Store recommendations in DB with source citations (uses existing `recommendations` table)
- [x] API endpoint: `GET /api/v1/recommendations` (list all, filterable by type/status)
- [x] Batch scoring script: `scripts/batch_score.py` (runnable via `uv run python scripts/batch_score.py`)

**Backend Work**:
```
backend/services/
├── rag/
│   ├── __init__.py
│   ├── retriever.py     # Context retrieval from DB
│   ├── generator.py     # Gemini LLM API calls
│   ├── pricing.py       # Pricing-RAG logic
│   └── marketing.py     # Marketing-RAG logic
├── decision/
│   ├── __init__.py
│   └── engine.py        # Tier → action router
backend/api_gateway/routes/
└── recommendations.py   # AI recommendation endpoints
```

**DB Tables used**: `variance_scores`, `recommendations`

**Exit**: Product score → AI generates pricing/campaign recommendation → stored in DB.

---

### Day 3 — May 14: Frontend Dashboard

**Goal**: React dashboard showing real data + AI recommendations.

#### Morning: Foundation + Core Views
- [ ] Initialize React + Vite project
- [ ] Design system: dark theme, modern UI, BD color palette
- [ ] Overview page: market health cards, alert counts, product stats
- [ ] Inventory page: product table with search/filter + upload button

#### Afternoon: AI-Powered Views
- [ ] Pricing panel: price comparison bar chart (Recharts)
  - SME price vs competitor avg vs AI suggested price
- [ ] Recommendations view: AI-generated cards with accept/reject
- [ ] Simple Bangla/English toggle (i18n for key UI labels)
- [ ] Connect all views to backend APIs

**Frontend Work**:
```
frontend/
├── src/
│   ├── pages/
│   │   ├── Overview.tsx
│   │   ├── Pricing.tsx
│   │   ├── Inventory.tsx
│   │   └── Recommendations.tsx
│   ├── components/
│   │   ├── PriceChart.tsx
│   │   ├── VarianceGauge.tsx
│   │   ├── AlertCard.tsx
│   │   └── RecommendationCard.tsx
│   └── hooks/
│       └── useMarketData.ts
```

**Exit**: Full dashboard showing real data + AI recommendations.

---

### Day 4 — May 15: Demo + Submit

**Goal**: Polish, record 3-min video, write 1-page summary. SUBMIT.

#### Morning: Polish + Test
- [ ] End-to-end test: register → upload → scrape → score → AI recommendations
- [ ] Fix bugs, polish UI animations
- [ ] Pre-cache LLM responses for demo reliability
- [ ] Prepare seed data script (one-command demo setup)

#### Afternoon: Demo Production
- [ ] Record 3-minute demo video:
  - **0:00-0:30** — Problem: BD SMEs lack market intelligence, lose margins
  - **0:30-1:00** — Solution: AI-powered pricing + campaign intelligence
  - **1:00-2:00** — Live demo: upload → scrape Daraz → score → AI recommendation
  - **2:00-2:30** — Architecture diagram + tech stack walkthrough
  - **2:30-3:00** — Impact KPIs + scalability roadmap
- [ ] Write 1-page structured project summary
- [ ] Submit before deadline

**Exit**: Submission complete. 🎯

---

## Post-Sprint: Full Roadmap (After Qualification)

> These phases resume after BuildFest qualification. Full implementation for June 12 physical event.

### Phase 3: Market Vectorization (DEFERRED)

**Goal**: Convert raw market data into ML embeddings.

**Services**: `vector-service` — Prophet/XGBoost → pgvector embeddings.

**Exit**: Each product has n-dim embedding. Semantic similarity queries work.

---

### Phase 4: Knowledge Graph (DEFERRED)

**Goal**: Graph-based product-competitor relationships for fast candidate retrieval.

**Services**: `graph-service` — Neo4j interface, Cypher queries.

**Exit**: Price change on Daraz → graph returns affected SME products in <100ms.

---

### Phase 5: Advanced Scoring (DEFERRED)

**Goal**: Cosine similarity scoring using vector embeddings.

**Services**: `scoring-service` — full cosine similarity with embeddings.

**Exit**: All products scored using ML embeddings, not just price comparison.

---

### Phase 6: Decision Engine v2 (DEFERRED)

**Goal**: WebSocket notifications + email digests.

**Services**: `notification-service` — real-time push + email.

**Exit**: Opportunity → live dashboard notification. Critical → email + RAG trigger.

---

### Phase 7: RAG v2 (DEFERRED)

**Goal**: Enhanced RAG with vector retrieval + source citations.

**Exit**: RAG uses vector similarity for context, not just DB queries.

---

### Phase 8: Dashboard v2 (DEFERRED)

**Goal**: Full dashboard with all 6 views + WebSocket real-time updates.

**Exit**: Steam-chart pricing, campaign preview, notification center.

---

### Phase 9: Campaign Launcher (DEFERRED)

**Goal**: End-to-end: AI draft → user edit → launch to ad platforms.

**Exit**: Full user journey: Upload → Scrape → Score → Recommend → Act.

---

## Dependency Graph

```mermaid
graph TD
    P0[Phase 0: Skeleton ✅] --> P1[Phase 1: Ingestion ⚡]
    P1 --> D1[Day 1: Scraping + Scoring]
    D1 --> D2[Day 2: RAG + Decision Engine]
    D2 --> D3[Day 3: Frontend Dashboard]
    D3 --> D4[Day 4: Demo + Submit 🎯]
    D4 --> P3[Phase 3: Vectorization]
    D4 --> P4[Phase 4: Knowledge Graph]
    P3 --> P5[Phase 5: Advanced Scoring]
    P4 --> P5
    P5 --> P6[Phase 6: Notifications]
    P6 --> P7[Phase 7: RAG v2]
    P6 --> P8[Phase 8: Dashboard v2]
    P7 --> P8
    P8 --> P9[Phase 9: Campaign Launcher]
    
    style P0 fill:#22c55e
    style P1 fill:#f59e0b
    style D1 fill:#3b82f6
    style D2 fill:#3b82f6
    style D3 fill:#3b82f6
    style D4 fill:#ef4444
    style P3 fill:#6b7280
    style P4 fill:#6b7280
    style P5 fill:#6b7280
    style P6 fill:#6b7280
    style P7 fill:#6b7280
    style P8 fill:#6b7280
    style P9 fill:#6b7280
```

**Legend**: 🟢 Complete | 🟡 In Progress | 🔵 Sprint Day | 🔴 Deadline | ⬜ Deferred
