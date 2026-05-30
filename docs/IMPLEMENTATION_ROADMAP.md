# Implementation Roadmap

> Progressive build plan. Each phase builds on previous. Docs marked 🔵 = create now, 🟡 = populate during phase, 🟢 = auto-generated.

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

## Phase 0: Project Skeleton ← YOU ARE HERE

**Goal**: Documentation + empty project structure + DB schema draft.

**Deliverables**:
- [x] ARCHITECTURE.md
- [x] FEATURE_SPEC.md
- [x] IMPLEMENTATION_ROADMAP.md (this file)
- [x] DECISIONS.md (initial entries)
- [x] DATA_FLOW.md (skeleton with Mermaid)
- [x] database/schema.sql (core tables)
- [x] ai_context/ skeleton files
- [ ] Project scaffolding (backend/, frontend/, docker-compose.yml)

**No code written yet. Pure planning.**

---

## Phase 1: Data Ingestion Foundation

**Goal**: SME can upload inventory CSV → stored in PostgreSQL.

**Features**: F1 (Inventory Ingestion)

**Services Built**:
- `api-gateway` (FastAPI shell + auth)
- `ingest-service` (CSV parser + validator)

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

**Docs Updated**:
- 🟡 FUNCTION_INDEX.json (run generate_index.py)
- 🟡 DECISIONS.md (why CSV first, auth strategy)
- 🟡 DATA_FLOW.md (ingestion flow diagram)

**Exit Criteria**: Upload CSV → see products in DB → validation errors returned.

---

## Phase 2: Competitor Scraping

**Goal**: Auto-link inventory to competitor products. Scrape prices on schedule.

**Features**: F2 (Competitor Linking), F3 (Market Scraping)

**Services Built**:
- `scraper-service` (crawler + scheduler)

**Backend Work**:
```
backend/services/scraper/
├── crawler.py       # Platform-specific scrapers
├── matcher.py       # Fuzzy product matching
├── scheduler.py     # APScheduler / Celery beat
├── platforms/
│   ├── daraz.py
│   ├── pickaboo.py
│   └── chaldal.py
```

**DB Tables**: `competitor_products`, `price_snapshots`, `scrape_jobs`

**Docs Updated**:
- 🟡 SERVICE_MAP.json (add scraper-service group)
- 🟡 CALL_GRAPH.mmd (ingest → scraper flow)
- 🟡 DATA_FLOW.md (scraping pipeline diagram)
- 🟡 DECISIONS.md (scraping strategy, rate limiting approach)

**Exit Criteria**: Products auto-matched to Daraz listings. Price history accumulating.

---

## Phase 3: Market Vectorization

**Goal**: Convert raw market data into ML embeddings.

**Features**: F4 (Market Vectorization)

**Services Built**:
- `vector-service` (ML pipeline)

**Backend Work**:
```
backend/services/vector/
├── embedder.py      # Feature extraction → vector
├── models/
│   ├── prophet.py   # Time-series forecasting
│   └── xgboost.py   # Market signal features
├── store.py         # pgvector / Qdrant interface
```

**DB**: pgvector extension on PostgreSQL OR standalone Qdrant

**Docs Updated**:
- 🟡 DECISIONS.md (pgvector vs Qdrant, embedding dimensions)
- 🟡 DATA_FLOW.md (vectorization pipeline)

**Exit Criteria**: Each product has n-dim embedding. Semantic similarity queries work.

---

## Phase 4: Knowledge Graph

**Goal**: Graph-based product-competitor relationships for fast candidate retrieval.

**Features**: F5 (Knowledge Graph)

**Services Built**:
- `graph-service` (Neo4j interface)

**Backend Work**:
```
backend/services/graph/
├── builder.py       # Graph construction from PG data
├── queries.py       # Cypher query templates
├── sync.py          # Incremental graph updates
```

**Infra**: Neo4j container in docker-compose

**Exit Criteria**: Price change on Daraz → graph returns affected SME products in <100ms.

---

## Phase 5: Elasticity Scoring

**Goal**: Calculate market variance scores per product.

**Features**: F6 (Elasticity Scoring)

**Services Built**:
- `scoring-service` (math engine)

**Backend Work**:
```
backend/services/scoring/
├── elasticity.py    # Cosine similarity scorer
├── tiers.py         # Threshold classifier (Safe/Opportunity/Critical)
├── batch.py         # Bulk scoring pipeline
```

**Exit Criteria**: All products scored 0-100%. Tier classifications correct against test data.

---

## Phase 6: Decision Engine

**Goal**: Automated action routing based on variance tiers.

**Features**: F7 (Decision Engine + Notifications)

**Services Built**:
- `notification-service` (WebSocket + email)

**Backend Work**:
```
backend/services/scoring/
├── decision.py      # Tier → action router
backend/services/notification/
├── ws.py            # WebSocket manager
├── email.py         # Email digest sender
├── templates/       # Notification templates
```

**Exit Criteria**: Opportunity score → dashboard notification appears. Critical score → triggers RAG.

---

## Phase 7: RAG Integration

**Goal**: AI-generated pricing strategies and marketing campaigns.

**Features**: F8 (RAG: Pricing + Marketing)

**Services Built**:
- `rag-service` (LLM orchestration)

**Backend Work**:
```
backend/services/rag/
├── retriever.py     # Context retrieval from DB + vector store
├── augmenter.py     # Prompt construction
├── generator.py     # LLM API calls
├── pricing.py       # Pricing-RAG specific logic
├── marketing.py     # Marketing-RAG specific logic
```

**Exit Criteria**: Opportunity zone → human-readable pricing suggestion. Critical zone → campaign draft with reasoning.

---

## Phase 8: Dashboard Frontend

**Goal**: Full SME dashboard with real-time market intelligence.

**Features**: F9 (Dashboard)

**Frontend Work**:
```
frontend/
├── src/
│   ├── pages/
│   │   ├── Overview.tsx
│   │   ├── Pricing.tsx
│   │   ├── Campaigns.tsx
│   │   ├── Notifications.tsx
│   │   ├── Inventory.tsx
│   │   └── Settings.tsx
│   ├── components/
│   │   ├── PriceChart.tsx      # Steam-chart style
│   │   ├── VarianceGauge.tsx   # Market health indicator
│   │   ├── AlertCard.tsx
│   │   └── CampaignPreview.tsx
│   ├── hooks/
│   │   ├── useWebSocket.ts
│   │   └── useMarketData.ts
```

**Exit Criteria**: Dashboard shows live market data. Notifications render. Price charts interactive.

---

## Phase 9: Campaign Launcher + Polish

**Goal**: End-to-end flow complete. User can act on AI recommendations.

**Features**: F10 (Campaign Launcher)

**Work**:
- Campaign editing UI
- Export functionality
- Ad platform integration hooks
- E2E testing
- Performance optimization

**Exit Criteria**: Full user journey works: Upload → Scrape → Score → Recommend → Act.

---

## Dependency Graph

```mermaid
graph TD
    P0[Phase 0: Skeleton] --> P1[Phase 1: Ingestion]
    P1 --> P2[Phase 2: Scraping]
    P2 --> P3[Phase 3: Vectorization]
    P2 --> P4[Phase 4: Knowledge Graph]
    P3 --> P5[Phase 5: Elasticity Scoring]
    P4 --> P5
    P5 --> P6[Phase 6: Decision Engine]
    P6 --> P7[Phase 7: RAG Layer]
    P6 --> P8[Phase 8: Dashboard]
    P7 --> P8
    P8 --> P9[Phase 9: Campaign Launcher]
```
