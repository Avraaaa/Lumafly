# Data Flow

> How data moves through system. Updated per phase as services built.

## Overview Flow

```mermaid
graph LR
    subgraph Input
        CSV[CSV Upload]
        API[Platform APIs]
        SCRAPE[Web Scraping]
    end

    subgraph Ingestion
        PARSE[Parser + Validator]
        NORM[Normalizer]
    end

    subgraph Storage
        PG[(PostgreSQL)]
        NEO[(Neo4j)]
        VEC[(Vector Store)]
        REDIS[(Redis)]
    end

    subgraph Processing
        EMB[Vectorizer]
        GRAPH[Graph Builder]
        SCORE[Elasticity Scorer]
        DECIDE[Decision Engine]
    end

    subgraph Output
        PRAG[Pricing-RAG]
        MRAG[Marketing-RAG]
        NOTIFY[Notifications]
        DASH[Dashboard]
    end

    CSV --> PARSE
    API --> PARSE
    PARSE --> NORM
    NORM --> PG

    SCRAPE --> PG
    PG --> GRAPH
    GRAPH --> NEO

    PG --> EMB
    EMB --> VEC

    VEC --> SCORE
    NEO --> SCORE
    SCORE --> DECIDE

    DECIDE -->|Safe| PG
    DECIDE -->|Opportunity| PRAG
    DECIDE -->|Critical| MRAG

    PRAG --> NOTIFY
    MRAG --> NOTIFY
    NOTIFY --> DASH
```

## Phase 1: Ingestion Flow (Detail)

```mermaid
sequenceDiagram
    actor SME as SME Owner
    participant GW as API Gateway
    participant ING as Ingest Service
    participant DB as PostgreSQL

    SME->>GW: POST /api/v1/inventory/upload (CSV)
    GW->>GW: Validate JWT
    GW->>ING: Forward file
    ING->>ING: Parse CSV rows
    ING->>ING: Validate schema
    ING->>ING: Normalize (dedup SKUs)
    
    alt Valid rows
        ING->>DB: INSERT products (batch)
        ING->>DB: INSERT upload_log (success)
    end
    
    alt Invalid rows
        ING->>ING: Collect errors
    end
    
    ING-->>GW: {inserted: N, errors: [...]}
    GW-->>SME: Upload report
```

## Phase 2: Scraping Flow (Detail)

> 🟡 To be populated when scraper-service built.

```mermaid
sequenceDiagram
    participant SCHED as Scheduler
    participant SCRAPE as Scraper
    participant PLAT as Daraz/Pickaboo/Chaldal
    participant DB as PostgreSQL
    participant Q as Event Queue

    SCHED->>SCRAPE: Trigger scrape job
    SCRAPE->>DB: Fetch linked competitor URLs
    
    loop Each competitor product
        SCRAPE->>PLAT: HTTP GET product page
        PLAT-->>SCRAPE: HTML response
        SCRAPE->>SCRAPE: Extract price, stock, seller
        SCRAPE->>DB: INSERT price_snapshot
        
        alt Price changed > threshold
            SCRAPE->>Q: Emit PRICE_CHANGED event
        end
    end
```

## Phase 5-6: Scoring + Decision Flow (Detail)

> 🟡 To be populated when scoring-service built.

```mermaid
sequenceDiagram
    participant Q as Event Queue
    participant SCORE as Scoring Service
    participant VEC as Vector Store
    participant NEO as Neo4j
    participant RAG as RAG Service
    participant NOTIFY as Notification Service
    participant DASH as Dashboard

    Q->>SCORE: PRICE_CHANGED event
    SCORE->>NEO: Get candidate SME products
    SCORE->>VEC: Fetch embeddings (SME + market)
    SCORE->>SCORE: Cosine similarity → variance %
    
    alt variance < 15%
        SCORE->>SCORE: Log. No action.
    end
    
    alt 15% <= variance <= 40%
        SCORE->>RAG: Trigger Pricing-RAG
        RAG-->>NOTIFY: Suggested price + reasoning
        NOTIFY->>DASH: Push notification (WebSocket)
    end
    
    alt variance > 40%
        SCORE->>RAG: Trigger Marketing-RAG
        RAG-->>NOTIFY: Campaign draft + explanation
        NOTIFY->>DASH: Push critical alert (WebSocket)
    end
```
