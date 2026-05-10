# CloudCamp Market Intelligence Platform

> SME-focused market awareness and dynamic pricing system for Bangladeshi e-commerce.

## System Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    FRONTEND (React/Vite)                     │
│  Dashboard │ Pricing Panel │ Campaign Builder │ Notifications│
└──────────────────────────┬──────────────────────────────────┘
                           │ REST/WebSocket
┌──────────────────────────▼──────────────────────────────────┐
│                   API GATEWAY (FastAPI)                       │
│            Auth │ Rate Limiting │ Request Routing             │
└───┬──────┬──────┬──────┬──────┬──────┬──────────────────────┘
    │      │      │      │      │      │
    ▼      ▼      ▼      ▼      ▼      ▼
┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐┌──────┐
│Ingest││Scrape││Vector││Graph ││Score ││ RAG  │
│  Svc ││  Svc ││  Svc ││  Svc ││Engine││Layer │
└──┬───┘└──┬───┘└──┬───┘└──┬───┘└──┬───┘└──┬───┘
   │       │       │       │       │       │
   ▼       ▼       ▼       ▼       ▼       ▼
┌─────────────────────────────────────────────┐
│              DATA LAYER                      │
│  PostgreSQL │ Redis │ Neo4j │ Vector Store   │
└─────────────────────────────────────────────┘
```

## Modules

### 1. DataIngest
- CSV/Excel upload + validation
- API integration connectors (Daraz, Pickaboo, Chaldal)
- Inventory normalization pipeline
- Shop database population

### 2. MarketScraper
- Competitor price monitoring (scheduled + event-driven)
- Product matching across platforms
- Trend signal extraction
- Rate-limited crawling with proxy rotation

### 3. VectorEngine
- Time-series feature extraction (Prophet / XGBoost)
- Market state vectorization: **S ∈ ℝⁿ**
- Embedding generation for sales metrics, competitor prices, demand signals
- Semantic similarity between market states

### 4. KnowledgeGraph
- Neo4j-backed product-competitor-demand relationship mapping
- Cluster-based candidate retrieval (replaces O(n) brute-force)
- Relationship types: COMPETES_WITH, SIMILAR_TO, TRENDING_IN, SOLD_BY

### 5. ElasticityScorer
- Cosine similarity: SME price vector vs market price vector
- Formula: `cos(P_sme, P_market) = Σ(P_sme·P_market) / (||P_sme|| · ||P_market||)`
- Output: 0-100% market variance score
- Drives 3-tier decision logic

### 6. DecisionEngine
- **Safe Zone** (<15%): No action. Market stable.
- **Opportunity Zone** (15-40%): Trigger Pricing-RAG. Notify user with suggested prices + competitor data.
- **Critical Trend** (>40%): Trigger Marketing-RAG. Generate campaign template + explanation.

### 7. RAG Layer
- **Pricing-RAG**: Retrieves competitor margins, shipping, stock levels, sales velocity → LLM generates pricing recommendation
- **Marketing-RAG**: Retrieves social trends, ad templates, audience sentiment → LLM generates campaign draft
- Shared pipeline: Retrieve → Augment → Generate

### 8. Dashboard
- Real-time market variance display
- Steam-chart-style pricing history
- Notification center (opportunity/critical alerts)
- Campaign review + launch interface
- Inventory management view

## Core Services

| Service | Language | Port | Responsibility |
|---------|----------|------|----------------|
| api-gateway | Python (FastAPI) | 8000 | Auth, routing, rate limiting |
| ingest-service | Python | 8001 | CSV parsing, API connectors |
| scraper-service | Python | 8002 | Competitor monitoring |
| vector-service | Python | 8003 | Embedding + time-series |
| graph-service | Python | 8004 | Neo4j queries |
| scoring-service | Python | 8005 | Elasticity calculation |
| rag-service | Python | 8006 | LLM orchestration |
| notification-service | Python | 8007 | WebSocket + email alerts |

## Frontend

- Dashboard (React + Vite + shadcn + Tailwind)
- Auth: JWT-based session management

## Databases

| Store | Purpose |
|-------|---------|
| PostgreSQL | Inventory, sales, users, pricing history |
| Redis | Session cache, job queues, rate limiting |
| Neo4j | Product-competitor knowledge graph |
| pgvector / Qdrant | Vector embeddings for market states |