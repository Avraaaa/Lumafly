# Data Flow — CloudCamp SME Intelligence Platform

## Overall Pipeline

```
Product Entry ──> PostgreSQL ──> Embeddings ──> pgvector
                      │                            │
Competitor Scraping ──┘                            │
                      │                            │
                      v                            v
              Variance Scoring <──── Similarity Search
                      │
                      v
              Decision Engine
              ├── Safe: log only
              ├── Opportunity: Pricing RAG ──> Approval Queue
              └── Critical: Marketing RAG ──> Approval Queue
                                                    │
                                                    v
                                            Owner Approves ──> Execute Action
                                                    │
                                                    v
                                              Notifications
```

## Flow 1: Product Ingestion

```
SME Owner
    │
    ├── Manual entry (admin dashboard form)
    │   └── POST /api/products/ ──> validate (Pydantic) ──> INSERT products
    │
    └── CSV/Excel bulk import
        └── POST /api/products/import
            ──> parse file (pandas)
            ──> validate schema + data types
            ──> normalize (SKU dedup, price formatting)
            ──> INSERT products (batch)
            ──> INSERT upload_logs (success/error counts)
            ──> return validation report to user
```

## Flow 2: Competitor Scraping

```
Celery Beat (every 6 hours)
    │
    v
Scraper Service
    ├── For each active platform (Daraz, Pickaboo, Chaldal):
    │   ├── INSERT scrape_jobs (status: running)
    │   ├── Fetch competitor product pages (httpx/BeautifulSoup)
    │   ├── Extract: price, original_price, in_stock, seller
    │   ├── INSERT price_snapshots
    │   ├── UPDATE scrape_jobs (status: completed, products_scraped)
    │   └── If price delta > threshold:
    │       └── Emit PRICE_CHANGED event ──> trigger scoring
    │
    └── On error:
        └── UPDATE scrape_jobs (status: failed, errors JSONB)
```

## Flow 3: Product Matching

```
New product added
    │
    v
Matcher Service
    ├── Fuzzy match product name against competitor listings
    ├── Score match confidence (0.0 - 1.0)
    ├── If confidence > 0.7:
    │   └── INSERT competitor_products (is_verified: false)
    └── Admin reviews matches in dashboard
        └── UPDATE competitor_products (is_verified: true/delete)
```

## Flow 4: Variance Scoring

```
PRICE_CHANGED event  OR  scheduled daily run
    │
    v
Scoring Service
    ├── Fetch product embeddings from pgvector
    ├── Fetch competitor price vectors
    ├── Cosine similarity: SME price vs market price
    ├── Score = 0-100 (market variance percentage)
    ├── Tier classification:
    │   ├── <15%: safe
    │   ├── 15-40%: opportunity
    │   └── >40%: critical
    ├── INSERT variance_scores
    └── Route to Decision Engine
```

## Flow 5: RAG Recommendation Generation

```
Decision Engine trigger (opportunity/critical tier)
    │
    v
RAG Engine
    ├── 1. Retrieve: query pgvector for relevant context
    │   ├── Product data, competitor prices, sales history
    │   ├── Module-specific filtering (pricing vs marketing)
    │   └── Top-k results (k=10)
    │
    ├── 2. Augment: build prompt with context
    │   ├── System prompt (module-specific)
    │   ├── Retrieved context
    │   └── User query or trigger data
    │
    ├── 3. Generate: call Gemini (cycling) or Ollama fallback
    │   ├── Try current model in rotation
    │   ├── On rate limit: cycle to next model
    │   ├── On all Gemini exhausted: fallback to Ollama
    │   └── Parse structured JSON response
    │
    ├── INSERT recommendations (status: pending)
    ├── INSERT approval_queue
    └── INSERT notifications ──> WebSocket push to admin
```

## Flow 6: Approval Workflow

```
Owner opens /dashboard/approvals
    │
    v
View pending items (sorted by priority, then created_at)
    │
    ├── Approve
    │   ├── UPDATE approval_queue (status: approved)
    │   ├── Execute action (update price / create campaign / etc.)
    │   └── Log decision (decided_by, decided_at, notes)
    │
    ├── Reject
    │   ├── UPDATE approval_queue (status: rejected)
    │   └── Log reason
    │
    ├── Edit & Approve
    │   ├── Owner modifies suggestion payload
    │   ├── UPDATE approval_queue (status: edited, edited_payload)
    │   └── Execute modified action
    │
    └── Schedule
        ├── Owner sets execution date
        ├── UPDATE approval_queue (status: scheduled)
        └── Celery task executes at scheduled time
```

## Flow 7: Customer Service Chat

```
Customer opens chat widget on public site
    │
    v
POST /api/chat/start ──> INSERT chat_conversations
    │
    v
Customer sends message
    │
    v
POST /api/chat/{id}/message
    ├── INSERT chat_messages (role: customer)
    ├── Intent classification (Gemini)
    │   ├── product_question ──> RAG with product context
    │   ├── policy_question ──> RAG with policy context
    │   ├── comparison ──> RAG with comparison data
    │   ├── complaint ──> check known issues ──> attempt resolution
    │   └── unknown ──> offer escalation
    ├── Generate response (sandboxed RAG - products + policies only)
    ├── INSERT chat_messages (role: ai)
    └── If confidence < 0.7:
        └── Offer "connect with a human" option
            └── POST /api/chat/{id}/escalate
                ├── UPDATE chat_conversations (status: escalated)
                └── Notify admin
```

## Flow 8: Analytics Events

```
User action on public site (page view, product view, search, cart, purchase)
    │
    v
POST /api/analytics/event
    ├── Rate limit check (30 req/min per IP)
    ├── INSERT analytics_events (event_type, product_id, session_id, metadata)
    └── UPDATE products.view_count (for product_view events, debounced)

Admin views /dashboard/analytics
    │
    v
GET /api/analytics/dashboard
    ├── Aggregate queries on analytics_events
    ├── Group by: time period, product, event_type
    ├── Calculate: conversion rate, popular products, traffic sources
    └── Return pre-computed summaries (cached in Redis, 60s TTL)
```

## Flow 9: Order Processing

```
Customer checkout
    │
    v
POST /api/orders/
    ├── Validate cart items (stock available, prices current)
    ├── INSERT orders + order_items
    ├── UPDATE products.stock_qty (decrement)
    ├── UPDATE products.sales_count (increment)
    ├── INSERT financial_records (type: revenue)
    ├── INSERT financial_records (type: cost, from order_items.cost_price)
    ├── UPDATE customers (total_orders, lifetime_value, last_purchase_at)
    ├── Auto-segment customer (based on updated totals)
    └── INSERT analytics_events (type: purchase)
```
