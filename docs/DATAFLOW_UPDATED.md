# Data Flow — CloudCamp SME Intelligence Platform

## Updated Principle

The platform uses two data lanes:

1. **Structured lane:** prices, stock, expiry, sales, views, conversions, ratings, margins, campaign metrics, finance records.
2. **Semantic lane:** product descriptions, scraped competitor text, customer questions, extracted feature topics, recommendation explanations.

The structured lane is the source of truth for calculations. The semantic lane improves matching, retrieval, clustering, and explanations.

---

## Overall Pipeline

```txt
Product Entry / Import
        │
        v
PostgreSQL product truth ───────────────┐
        │                               │
        │                               v
        │                       Product Embeddings
        │                               │
        │                               v
        │                            pgvector
        │                               │
        │                               v
Customer Views / Orders / Chat ──> Analytics + Feature Extraction
        │                               │
        │                               v
        │                         Engine Input Layer
        │                               │
Competitor Scraping ──> Normalization ──┤
        │                 │             │
        │                 v             │
        │       Competitor Embeddings    │
        │                 │             │
        │                 v             │
        └──────> Similarity Matching ────┘
                          │
                          v
        Pricing / Marketing / Inventory / Finance Engines
                          │
                          v
                    Approval Queue
                          │
                          v
                    Owner / Authorized Approval
                          │
                          v
          Execute Action + Notify + Track Result
```

---

## Flow 1: Product Ingestion and Enrichment

```txt
SME Owner / Staff
    │
    ├── Manual product form
    │   └── POST /api/products
    │       ├── validate fields
    │       ├── compute discount_percentage
    │       ├── store product
    │       ├── store images
    │       └── trigger embedding refresh
    │
    └── CSV/Excel import
        └── POST /api/products/import
            ├── parse file
            ├── validate required fields
            ├── normalize SKU/category/color/brand/expiry/price
            ├── compute discount_percentage
            ├── insert/update products
            ├── log upload result
            └── trigger embedding refresh
```

Product records should include SKU, category, brand, color, materials, image, current price, original price, cost price, stock, expiry date, views, reviews, rating, sold count, recent sales, and active/archive status.

---

## Flow 2: Product Edit Safety

```txt
Admin edits product
    │
    v
PUT /api/products/{id}
    ├── fetch existing product by shop_id + product_id
    ├── preserve shop_id
    ├── preserve is_active unless explicitly changed
    ├── preserve category/image relations unless explicitly changed
    ├── validate price/stock/expiry/rating
    ├── save update
    ├── refresh embedding
    └── return updated product
            │
            v
Frontend redirects to /admin/products?highlight=<product_id>
```

The product must remain visible in admin after update unless deliberately archived.

---

## Flow 3: Customer Analytics Events

```txt
Customer action on public storefront
    │
    v
POST /api/analytics/event
    ├── event_type
    ├── session_id
    ├── customer_id, nullable
    ├── product_id / sku, nullable
    ├── category_id, nullable
    ├── current_url
    ├── referrer
    ├── campaign identifiers, if present
    ├── metadata JSON
    └── timestamp
```

Tracked actions:

- Page view
- Product view
- Search
- Category view
- Add to cart
- Checkout started
- Order completed
- Campaign impression
- Campaign click
- Campaign conversion
- Chat started
- Chat message
- Chat escalation

---

## Flow 4: Chat Context and Feature Extraction

```txt
Customer sends chat message
    │
    v
POST /api/chat/{conversation_id}/message
    ├── save raw message
    ├── capture current page context
    ├── identify product_id / sku from page or message
    ├── classify intent
    ├── extract feature_topic
    ├── detect sentiment
    ├── infer purchase_stage
    ├── save extracted analytics
    ├── answer using sandboxed product/policy RAG
    └── escalate if confidence is low
```

Example extracted feature topics:

- Price
- Discount
- Size
- Color
- Material
- Quality
- Battery
- Warranty
- Ingredients
- Expiry
- Compatibility
- Delivery
- Return policy

---

## Flow 5: Competitor Scraping

```txt
Manual trigger or scheduled job
    │
    v
Scraper Service
    ├── choose own product/category/search query
    ├── create scrape_job
    ├── run Daraz/Pickaboo adapter
    ├── extract product fields
    ├── normalize fields
    ├── upsert competitor_products
    ├── insert price_snapshots
    ├── save raw_payload
    ├── trigger competitor embedding refresh
    └── mark scrape_job completed/failed
```

Scraper output is evidence only. It does not directly change pricing.

---

## Flow 6: Product Similarity Matching

```txt
Own product embedding + metadata
    │
    v
Candidate competitor products from same/similar category
    │
    v
Similarity Engine
    ├── embedding similarity
    ├── token overlap
    ├── brand match
    ├── category match
    ├── feature overlap
    ├── price sanity check
    └── confidence score
            │
            ├── < 0.70 reject
            ├── 0.70-0.84 needs review
            └── >= 0.85 usable for pricing evidence
```

---

## Flow 7: Campaign Attribution

```txt
Marketing campaign created
    │
    v
Generate campaign link
    ├── cc_campaign=<campaign_id>
    ├── utm_source
    ├── utm_medium
    └── utm_campaign
            │
            v
Customer clicks campaign link
    │
    v
analytics_events
    ├── campaign_click
    ├── product_view
    ├── add_to_cart
    ├── checkout_started
    └── order_completed / campaign_conversion
            │
            v
Marketing dashboard
    ├── impressions
    ├── clicks
    ├── CTR
    ├── conversions
    ├── revenue
    ├── gross_profit
    ├── campaign_cost
    ├── ROI / ROAS
    └── incremental_profit vs 7d/30d baseline
```

---

## Flow 8: Engine Input Layer

Instead of each engine running random queries independently, shared analytics functions should provide reusable signals:

```txt
EngineInputService
    ├── get_product_performance(product_id, window)
    ├── get_recent_sales(product_id, 7d/30d)
    ├── get_conversion_metrics(product_id)
    ├── get_customer_question_topics(product_id)
    ├── get_competitor_market_position(product_id)
    ├── get_inventory_status(product_id)
    ├── get_expiry_status(product_id)
    └── get_campaign_baseline(product_id/campaign_id)
```

---

## Flow 9: Pricing Suggestion

```txt
Pricing Engine trigger
    │
    v
Collect inputs
    ├── price/cost/margin
    ├── stock
    ├── recent sales
    ├── views/conversion
    ├── customer price questions
    ├── competitor median/low/high
    ├── match confidence
    └── expiry status
            │
            v
Rule-based computation
    ├── below-cost guard
    ├── low-stock promotion guard
    ├── expiry clearance exception
    ├── price-friction signal
    └── expected impact
            │
            v
Optional LLM explanation
            │
            v
Approval Queue
```

---

## Flow 10: Marketing Suggestion

```txt
Marketing Engine trigger
    │
    v
Collect inputs
    ├── high view / low sale products
    ├── low view / high rating products
    ├── customer feature questions
    ├── search trends
    ├── customer segments
    ├── stock and expiry
    ├── margin and campaign cost
    └── competitor position
            │
            v
Rule-based campaign candidate
            │
            v
LLM copy + explanation
            │
            v
Approval Queue
            │
            v
Campaign tracking after approval
```

---

## Flow 11: Inventory Expiry Suggestion

```txt
Inventory scan
    │
    v
For each product
    ├── if expiry_date is null -> not_applicable
    ├── if expired -> expired
    ├── if 0-7 days -> critical_expiry
    ├── if 8-30 days -> expiring_soon
    ├── if 31-60 days -> watch
    └── else -> safe
            │
            v
Suggestion rules
    ├── expired -> remove/mark unsellable
    ├── critical -> urgent owner alert
    ├── expiring soon + stock -> clearance campaign
    ├── watch -> monitor
    └── safe -> normal inventory logic
```

---

## Flow 12: Finance Calendar and Notification Flow

```txt
Finance / Inventory / Marketing / Pricing event
    │
    v
NotificationService
    ├── create notification record
    ├── check user preferences
    ├── send WebSocket alert
    ├── send email if enabled
    └── send WhatsApp if provider configured
```

Finance calendar items come from expenses, supplier payments, tax/VAT estimate dates, campaign budgets, subscription renewals, and inventory purchase planning.
