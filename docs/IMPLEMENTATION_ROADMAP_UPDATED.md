# Implementation Roadmap — CloudCamp SME Intelligence Platform

## Update Metadata

- **Updated on:** 2026-06-05
- **Purpose of update:** Extend the previous roadmap with richer product data, behavioral analytics, scraper + similarity matching, campaign tracking, improved engine feeds, finance planning tools, notifications, Bangla rendering fixes, permission management, and UI polish.
- **Ordering rule for this version:** Admin roles and UI improvement are intentionally placed at the end, because the immediate priority is to make the data and intelligence engines correct first.
- **Completion standard:** Strict. Mark an item complete only when the behavior is implemented end-to-end, tested from UI/API, and backed by real database state. Scaffolds, placeholder routes, mock-only charts, or disconnected UI do not count.

---

## Current Product Direction

The platform is no longer just an SME dashboard with separate AI modules. The updated direction is:

> **A data-driven SME intelligence platform where product data, customer behavior, chats, competitor prices, campaign tracking, inventory, expiry, and finance data continuously feed owner-approved pricing, marketing, and inventory decisions.**

The guiding principle is:

> **PostgreSQL stores the business truth. pgvector helps with semantic matching, retrieval, and explanation. AI recommends, the owner decides.**

Structured fields such as price, stock, expiry date, sales, views, rating, discount, conversion rate, margin, and campaign ROI must remain relational and queryable. Embeddings should be used for semantic product matching, scraped competitor matching, customer question clustering, RAG explanations, and assistant retrieval.

---

## Phase Summary

| Phase | Status | Focus | Key Deliverables |
|-------|--------|-------|------------------|
| Phase 1 | Completed / keep stable | Foundation + MVP | Auth, product CRUD, public storefront, RAG, chatbot, analytics, approval queue |
| Phase 2 | Mostly completed / harden | Intelligence modules | Orders, customers, inventory, pricing, marketing, finance |
| Phase 3 | New priority | Product + analytics data foundation | Enriched product fields, product edit bug fix, customer behavior tracking, chat feature extraction |
| Phase 4 | New priority | Scraper + similarity engine | Daraz/Pickaboo integration, scraped product normalization, vector matching, competitor confidence scoring |
| Phase 5 | New priority | Engine integration | Pricing, marketing, and inventory engines use enriched product + customer + competitor data |
| Phase 6 | New priority | Finance planning + communication | Finance calendar/cashflow tools, email/WhatsApp notifications, Bangla rendering fixes |
| Phase 7 | Last | Admin roles and permissions | Permission matrix, role-specific access, approval thresholds, audit trail |
| Phase 8 | Last | UI polish | Dashboard visual hierarchy, approval cards, responsive polish, charts and empty states |

---

# Phase 1: Foundation + MVP

## Week 1: Project Bootstrap

- [x] FastAPI backend skeleton
- [x] SQLAlchemy models and Alembic migration setup
- [x] Supabase Auth integration
- [x] Next.js storefront + admin shell
- [x] Supabase client setup
- [x] Customer/admin portal separation

## Week 2: Product Management

- [x] Product CRUD endpoints and admin UI
- [x] Category management
- [x] Image upload through Supabase Storage
- [x] CSV/Excel bulk import with validation
- [x] Product list/detail pages in admin dashboard

## Week 3: Public Storefront

- [x] Product catalog
- [x] Product detail pages with images
- [x] Search and category navigation
- [x] Responsive storefront layout
- [x] Cart and checkout flow

## Week 4: RAG Engine

- [x] Product catalog embedding pipeline
- [x] pgvector retrieval
- [x] Admin business assistant
- [x] Customer-service chatbot with product/catalog sandboxing

## Week 5: AI Features

- [x] Business assistant RAG chain
- [x] Customer-service chatbot chain
- [x] Conversation persistence
- [x] Admin chat viewer

## Week 6: Analytics + Approval Queue

- [x] Basic analytics event tracking
- [x] Dashboard KPI cards
- [x] Approval queue backend and UI
- [x] WebSocket notification foundation

**Phase 1 exit criteria:** Owner can add products, see them on the public site, ask AI questions, customers can browse and chat, analytics are tracked, and AI suggestions can flow through the approval queue.

---

# Phase 2: Existing Intelligence Modules

## Week 7-8: Orders + Customers

- [x] Order management
- [x] Cart + checkout
- [x] Customer profile creation
- [x] Customer management admin pages
- [x] Customer segmentation
- [x] Customer order history

## Week 9: Competitor Scraping

- [ ] Daraz scraper adapter merged into backend service
- [ ] Pickaboo scraper adapter merged into backend service
- [ ] Scraper output normalized into competitor product schema
- [ ] Similarity matching connected to pricing engine
- [ ] Scheduled scraping or manual trigger with job history

**Note:** Real scraper integration remains a major open item. The previous pricing demos relied on seeded competitor data. The updated roadmap moves this to Phase 4 with semantic matching.

## Week 10: Inventory Engine

- [x] Stock monitoring
- [x] Low-stock alerts
- [x] Expiry alert foundation
- [x] AI reorder suggestions
- [x] Suggestions routed to approval queue
- [x] Manual stock adjustment

## Week 11: Pricing Engine

- [x] Competitor price comparison views
- [x] Variance scoring
- [x] Pricing suggestions
- [x] Price impact simulator
- [x] Pricing dashboard
- [x] Direction-aware pricing tiers

## Week 12: Marketing Engine

- [x] Campaign CRUD
- [x] Campaign suggestion generation
- [x] Marketing copy generation
- [x] Campaign tracking foundation
- [x] Marketing dashboard page

## Week 13: Finance Engine

- [x] Revenue/cost tracking from orders
- [x] Product-level profitability
- [x] Monthly P&L reports
- [x] BD VAT estimate
- [x] Manual expense CRUD
- [x] Finance dashboard page

---

# Phase 3: Product + Analytics Data Foundation

## Week 14: Enriched Product Data Model

### Goal

Make every product useful for pricing, marketing, inventory, finance, customer service, and competitor matching.

### Product fields to support

- [x] `sku`
- [x] `name`
- [x] `name_bn`
- [x] `description`
- [x] `description_bn`
- [x] `brand`
- [x] `category_id`
- [x] `color`
- [x] `materials`
- [x] `image_url` or primary image relation
- [x] `current_price`
- [x] `original_price`
- [x] `cost_price`
- [x] `discount_percentage`, computed from original/current price
- [x] `stock_qty`
- [x] `sold_count`
- [x] `recent_sales_7d`
- [x] `recent_sales_30d`
- [x] `view_count`
- [x] `review_count`
- [x] `rating`
- [x] `expiry_date`, nullable
- [x] `is_active`
- [x] `archived_at`
- [x] `last_price_changed_at`
- [x] `last_stock_updated_at`

### Implementation tasks

- [x] Add missing database columns through Alembic migration.
- [x] Update Pydantic create/update/import schemas.
- [x] Extend CSV/Excel import to accept the new fields.
- [x] Normalize color, brand, material, expiry date, price, and SKU values.
- [x] Calculate `discount_percentage` automatically whenever price changes.
- [x] Update admin product create/edit forms.
- [x] Update public product pages to show relevant fields.
- [x] Ensure `expiry_date` is optional and category-aware.
- [x] Add validation: `current_price >= 0`, `original_price >= current_price` when original price exists, `stock_qty >= 0`, `rating between 0 and 5`.

### Acceptance criteria

- [x] Product import accepts enriched fields.
- [x] Product edit preserves all existing values unless intentionally changed.
- [x] Discount percentage is computed consistently.
- [x] Products without expiry dates do not trigger expiry alerts.
- [x] Products with expiry dates appear correctly in inventory expiry views.

---

## Week 15: Fix Edited Product Disappearing Bug

### Goal

Ensure edited products remain visible in admin product pages and public catalog when active.

### Likely bug causes to check

- [x] Edit endpoint accidentally clears `shop_id`.
- [x] Edit form sends `is_active=false` unintentionally.
- [ ] Edit form sends invalid or empty `category_id`.
- [ ] Product slug changes but list/detail pages still use old slug.
- [ ] Admin list filters out products after edit because of archived/draft status.
- [ ] Image update breaks product-image relationship.
- [x] Next.js cache or stale query hides the updated product.
- [ ] Product search/filter state remains active after edit.

### Implementation tasks

- [x] Add backend regression test: create product -> update product -> list products -> product still appears.
- [x] Add backend regression test: active product remains visible in public catalog after edit.
- [x] Add API guard so update cannot clear `shop_id`.
- [x] Preserve `is_active` unless explicitly changed.
- [x] Preserve category/image relations unless explicitly changed.
- [x] After product update, redirect to `/admin/products?highlight=<product_id>`.
- [x] Add UI toast confirming product update and visibility status.

### Acceptance criteria

- Editing name, price, stock, category, color, image, or description does not remove the product from admin list.
- Active edited products remain visible on the storefront.
- Archived products are intentionally hidden and visibly marked as archived in admin.

---

## Week 16: Customer Behavior + Chat Context Analytics

### Goal

Turn customer actions and questions into structured signals that can feed pricing, marketing, inventory, and the business assistant.

### Events to track

- [x] `page_view`
- [x] `product_view`
- [x] `search`
- [x] `category_view`
- [x] `add_to_cart`
- [x] `remove_from_cart`
- [x] `checkout_started`
- [x] `order_completed`
- [x] `campaign_impression`
- [x] `campaign_click`
- [x] `campaign_conversion`
- [x] `chat_started`
- [x] `chat_message`
- [x] `chat_escalated`

### Chat context to save

- [x] `session_id`
- [x] `customer_id`, nullable
- [x] `current_url`
- [x] `page_type`
- [x] `product_id`, nullable
- [x] `sku`, nullable (as `context_sku` / `primary_sku` / `mentioned_skus`)
- [x] `category_id`, nullable
- [x] `referrer`
- [x] `locale`
- [x] `device_type`
- [x] `message_text`
- [x] `bot_response`
- [x] `timestamp`

### Chat feature extraction

For each relevant customer message, extract:

- [x] `intent`, such as pre-purchase question, complaint, comparison, delivery question, return question
- [x] `feature_topic`, such as price, discount, size, color, quality, battery, warranty, ingredients, expiry, compatibility, delivery, return policy
- [x] `sentiment`
- [x] `purchase_stage`, such as browsing, considering, ready_to_buy, support_after_purchase
- [x] `confidence`
- [x] `mentioned_skus`
- [x] `mentioned_features`

### Analytics aggregates

- [x] Top viewed products
- [x] Frequently bought products
- [x] High-view low-sale products
- [x] Low-view high-rating products
- [x] Frequently searched terms
- [x] Frequently asked product features by SKU
- [x] Add-to-cart conversion by product
- [x] Product conversion rate by time window
- [x] Recent sales: 7-day and 30-day
- [x] Customer segment behavior by category/product

### Acceptance criteria

- Admin can see which products are frequently viewed and bought.
- Admin can see which product features customers ask about most.
- Pricing, marketing, and inventory engines can consume these analytics through service functions, not direct duplicate queries.
- Customer chatbot remains sandboxed and does not expose admin/finance/private customer data.

---

# Phase 4: Scraper + Similarity Engine

## Week 17: Daraz/Pickaboo Scraper Integration

**Completed: 2026-06-05**

### Goal

Merge existing Daraz and Pickaboo scrapers into the backend so competitor data becomes a real input for pricing and marketing.

### Implementation tasks

- [x] Create scraper adapter interface: `search_products(query, category, limit)` and `scrape_product(url)`.
- [x] Add Daraz adapter (`DarazScraper` — async httpx port of standalone scraper.py).
- [x] Add Pickaboo adapter (`PickabooScraper` — httpx + BeautifulSoup HTML scraper).
- [x] Normalize scraped fields into one schema (`ScrapedProduct` dataclass in `normalizer.py`).
- [x] Store scraper jobs with status, platform, query, category, started_at, completed_at, error JSON.
- [x] Store competitor product records separately from price snapshots.
- [x] Store price snapshots every time a competitor product is scraped.
- [x] Add manual admin action: scrape competitors for this product (`POST /api/scraping/jobs/product/{id}`).
- [x] Add safe rate limiting and retry/backoff (`AsyncRateLimiter` + exponential backoff for 429).
- [x] Add robots/terms awareness note in scraper docs (module-level docstrings in daraz.py, pickaboo.py).
- [x] Add `ScrapeBlockedError` / `ScraperRateLimitedError` exception types.
- [x] Add per-platform circuit breaker (30-minute cooldown on block).
- [x] Add concurrent job guard (409 if same platform already running).
- [x] Add `blocked` status to `scrape_jobs` CHECK constraint.
- [x] Alembic migration `20260605_0008` applied.

### Scraped fields

- [x] `platform`
- [x] `title` (stored as `external_name`)
- [x] `brand`
- [x] `seller` (stored as `external_seller`)
- [x] `category`
- [x] `price`
- [x] `original_price`
- [x] `discount_percentage`
- [x] `stock_status`
- [x] `rating`
- [x] `review_count`
- [x] `sold_count`
- [x] `image_url`
- [x] `product_url` (stored as `external_url`)
- [x] `scraped_at`
- [x] `raw_payload`

### Acceptance criteria

- [x] Admin can trigger competitor scraping for one product or category.
- [x] Scrape result is stored and visible in admin (`/admin/scraping`).
- [x] Scraped products are not trusted until matched and confidence-scored (match_confidence stays NULL, product_id stays NULL until Week 18).

---

## Week 18: Product Similarity + Competitor Matching

**Completed: 2026-06-05**

### Goal

Match own products with scraped competitor products accurately enough for pricing suggestions.

### Matching score components

- [x] Embedding cosine similarity between competitor product text and own product embeddings.
- [x] Brand name match bonus (+0.10).
- [x] Category match bonus (+0.08).
- [x] Price sanity check penalty (-0.15 if price ratio > 3x).

### Confidence tiers

- [x] `< 0.70` → no match (skipped).
- [x] `0.70 – 0.84` → `needs_review` (stored, not used by pricing until verified).
- [x] `>= 0.85` → `high_confidence` (pricing engine uses directly).

### Implementation tasks

- [x] Create `backend/services/matching/` service module.
- [x] `competitor_embeddings` table via Alembic migration `20260605_0009`.
- [x] `match_reason` (JSONB) and `matched_by` columns added to `competitor_products`.
- [x] `embed_unembedded_competitors()` — vectorize scraped competitor text using all-MiniLM-L6-v2.
- [x] `find_product_matches()` — pgvector cosine search + metadata scoring.
- [x] `run_batch_matching()` — embed all + match all unmatched in one call.
- [x] `verify_match()`, `reject_match()`, `manually_link()` — human review actions.
- [x] `match_reason` JSON stored per match (embedding_score, brand_match, category_match, price_ok, tier).
- [x] 6 API endpoints under `/api/matching/`.
- [x] Admin Matches tab in `/admin/scraping` with tier filter, verify/reject/link actions.
- [x] Pricing engine unchanged — already filters by `match_confidence >= 0.70` and joins via `product_id`.

### Acceptance criteria

- [x] Pricing engine only uses competitor matches above the configured confidence threshold.
- [x] Low-confidence (`needs_review`) matches are stored but not trusted until human-verified.
- [x] Admin can see `match_reason` explaining why two products were matched (embedding score, brand/category/price signals).

---

# Phase 5: Engine Integration and Intelligence Hardening

## Week 19: Product and Competitor Embedding Refresh

**Completed: 2026-06-06**

### Goal

Keep the semantic index useful for assistant answers, product matching, marketing suggestions, and customer question retrieval.

### What to embed

- [x] Enriched own product text: SKU, name, category, brand, color, material, description, tags, key features.
- [x] Scraped competitor product text: platform, title, brand, category, seller, features.
- [x] Customer question summaries by SKU and feature topic.
- [x] Campaign summaries and performance notes.
- [x] Inventory/pricing recommendation summaries for future assistant context.

### What not to rely on embeddings for

- [x] Price arithmetic
- [x] Stock arithmetic
- [x] Expiry comparisons
- [x] Rating filters
- [x] Sales counts
- [x] Views and conversion calculations

These must remain relational calculations.

### Acceptance criteria

- [x] Product update triggers embedding refresh (BackgroundTasks on create/update in products/routes.py).
- [x] Scraper result triggers competitor embedding refresh (asyncio.create_task after run_scrape_job).
- [x] Assistant can retrieve product/customer/competitor context (RAG retrieve() includes knowledge_embeddings in admin mode).
- [x] Engines use structured data first, embeddings second.

---

## Week 20: Pricing Engine Upgrade

### Goal

Use enriched product data, customer analytics, and competitor matches to make safer pricing suggestions.

### Inputs

- [x] Current price
- [x] Original price
- [x] Cost price
- [x] Margin
- [x] Stock quantity
- [x] Recent sales 7d/30d
- [x] Views
- [x] Add-to-cart rate
- [x] Conversion rate
- [x] Customer price questions
- [x] Competitor median price
- [x] Competitor low/high price
- [x] Match confidence
- [x] Rating/review count
- [x] Expiry status

### Rules

- [x] Never suggest a price below cost unless explicitly marked as clearance/expiry liquidation.
- [x] Avoid discounting high-sales low-stock products.
- [x] Treat high views + many price questions + low conversion as price-friction signal.
- [x] Treat high views + few price questions + low conversion as possible product-page/trust issue, not always pricing.
- [x] Treat low-confidence competitor matches as evidence only, not final decision.
- [x] Include expected impact and risk level.

### Acceptance criteria

- [x] Pricing suggestions include evidence, confidence, expected revenue/profit impact, and risk warning.
- [x] Suggestions that reduce profit are marked risky and require owner approval.
- [x] Pricing simulator uses the same input window as the suggestion engine.

---

## Week 21: Marketing Engine Upgrade ✅ Completed

### Goal

Make marketing recommendations use campaign attribution, product analytics, customer questions, inventory, expiry, and margin.

### Inputs

- [x] Views by product
- [x] Sales by product
- [x] Conversion rate
- [x] Search terms
- [x] Chat feature topics by SKU
- [x] Customer segment behavior
- [x] Stock quantity
- [x] Expiry status
- [x] Rating/reviews
- [x] Competitor price position
- [x] Campaign performance history

### Suggestions to support

- [x] High views + low sales: improve offer, product page, trust, price, or campaign targeting.
- [x] High rating + low views: discovery campaign.
- [x] Near expiry + enough stock: clearance campaign.
- [x] Frequently asked feature: campaign copy should highlight that feature.
- [x] High sales + low stock: avoid promotion until restocked.
- [x] Competitor cheaper: suggest bundle/value messaging instead of blind discount.
- [x] Segment-specific campaigns based on customer behavior.

### Campaign tracking

- [x] Generate campaign links with `cc_campaign`, `utm_source`, `utm_medium`, and `utm_campaign`.
- [x] Track impressions, clicks, product views, add-to-cart, checkout started, conversions, revenue, and profit.
- [x] Compare campaign period with 7-day and 30-day baseline.
- [x] Calculate CTR, conversion rate, revenue, gross profit, campaign cost, ROAS, ROI, and incremental profit.
- [x] Show underperforming campaigns and suggested corrective action.

### Acceptance criteria

- Marketing suggestions never ignore stock, expiry, or margin.
- Campaign performance is measured through real analytics events.
- Campaign cards show baseline vs campaign-period performance.

---

## Week 22: Inventory Engine Expiry Upgrade ✅ Completed

**Completed: 2026-06-06**

### Goal

Make expiry handling reliable and category-aware.

### Expiry statuses

- [x] `not_applicable`: expiry date is null
- [x] `expired`: expiry date before today
- [x] `critical_expiry`: 0-7 days
- [x] `expiring_soon`: 8-30 days
- [x] `watch`: 31-60 days
- [x] `safe`: more than 60 days

### Implementation tasks

- [x] Add category rules for expiry relevance (`expiry_relevant` boolean on Category, migration 20260606_0012).
- [x] Do not show expiry alerts for electronics/clothing/accessories unless expiry is manually set.
- [x] Remove expired products from normal storefront selling (catalog routes filter `expiry_date > today OR NULL`).
- [x] Generate clearance suggestions for expiring products with enough stock (tiered: 60%/35%/15% off).
- [x] Block reorder suggestions for products that are expired or nearly expired.
- [x] Add expiry-aware marketing suggestions (critical/expiring_soon/watch tier campaigns).

### Acceptance criteria

- [x] Expired products are clearly visible in inventory admin (included in expiring list with red badge).
- [x] Near-expiry products produce actionable suggestions (tiered discounts by status).
- [x] Products without expiry dates are not falsely flagged.

---

# Phase 6: Finance Planning, Notifications, and Bangla Fixes

## Week 23: Finance Calendar and Planning Tools

### Goal

Make the finance tab more useful than static revenue tables.

### Tools to add

- [ ] Finance calendar for tax/VAT, rent, payroll, supplier payments, loan payments, campaign budget dates, and subscription renewals.
- [ ] Cash flow timeline showing expected incoming and outgoing money.
- [ ] Expense schedule for recurring and one-time expenses.
- [ ] Campaign budget timeline with planned spend, actual spend, revenue, and profit.
- [ ] Inventory purchase planning timeline.
- [ ] Product profitability table with margin and units sold.
- [ ] Campaign profitability report.
- [ ] Aged receivables/payables, if credit orders or supplier bills are added.
- [ ] PDF/Excel export for monthly reports.

### Acceptance criteria

- Finance dashboard shows not only what happened, but also upcoming money obligations.
- Calendar items are tied to real finance/expense/campaign records.
- Exported reports clearly label estimates and assumptions.

---

## Week 24: Zero-Cost Notifications

### Goal

Send important business alerts through free channels only: dashboard/WebSocket, Browser Push, optional free SMTP config, and manual WhatsApp `wa.me` links.

### Notification provider design

```txt
NotificationService
  -> WebSocketProvider
  -> BrowserPushProvider
  -> FreeSmtpEmailProvider
  -> WhatsAppManualLinkProvider
```

### Events to notify

- [x] Low stock
- [x] Out of stock
- [x] Expiry alert
- [ ] Campaign underperforming
- [x] Pricing suggestion ready
- [x] Inventory suggestion ready
- [x] Approval pending
- [x] Order paid
- [x] Customer escalation
- [x] Daily business summary

### Implementation tasks

- [x] Add SQLAlchemy models and Alembic migration for notification contacts, preferences, templates, events, deliveries, and browser push subscriptions.
- [x] Add English notification templates with locale field ready for Bangla.
- [x] Add user notification contacts and event/channel preferences.
- [x] Add Browser Push provider using VAPID config and skip logging when missing.
- [x] Add optional free SMTP provider and skip logging when SMTP is not configured.
- [x] Add manual WhatsApp provider that only generates `wa.me` links and never sends automatically.
- [x] Store delivery status, failure reason, manual URL, provider, and timestamps.
- [x] Keep WebSocket notifications for in-dashboard real time alerts.
- [x] Add notification API endpoints for contacts, preferences, events, deliveries, VAPID public key, push subscribe/unsubscribe, test notification, and daily summary.
- [x] Add admin Notifications Settings page with contacts, browser push/test actions, event/channel matrix, recent deliveries, and WhatsApp action links.
- [x] Integrate event creation for low stock, inventory suggestions, approval pending, customer escalation, and daily business summary.
- [x] Add focused backend tests for service/provider behavior.

### Acceptance criteria

- [x] Owner can receive dashboard/WebSocket alerts.
- [x] Browser Push can be enabled when free VAPID config and the `pywebpush` package exist.
- [x] Optional SMTP email is skipped with a logged reason when SMTP is not configured.
- [x] WhatsApp requires manual owner action through a saved `wa.me` URL.
- [x] Notification preferences, opt-outs, and quiet hours prevent spam.
- [x] Backend pytest execution verified for Week 24 notification tests in a project-local Python 3.12 test environment.

---

## Week 25: Bangla Rendering and Localization Fixes

### Goal

Make Bangla work consistently across admin and public pages.

### Implementation tasks

- [x] Audit all pages for hardcoded English labels.
- [x] Add missing translation keys for products, inventory, pricing, finance, marketing, customers, conversations, approvals, notifications, and roles.
- [x] Translate status labels such as critical, overpriced, underpriced, low stock, expiring, pending, approved, rejected, scheduled.
- [x] Add proper Bangla font fallback.
- [x] Localize currency as BDT.
- [x] Localize date and number formatting.
- [x] Use `name_bn`, `description_bn`, and category Bangla fields where available.
- [x] Keep fallback to English when Bangla field is missing.
- [x] Fix layout overflow caused by Bangla text length.

### Acceptance criteria

- Changing language affects all major admin and storefront pages.
- Product/category/status labels render correctly in Bangla.
- Bangla text does not break cards, tables, or approval details.

### Completed implementation notes

- Added shared locale helpers for localized product/category text, safe Bangla fallback, BDT currency, dates, numbers, and notification/role labels.
- Updated public catalog, product cards/detail, admin product list/detail/edit, and notification settings to use locale-aware labels and formatting.
- Passed `category_name_bn` through the public catalog API so storefront products can render Bangla category names.
- Verified with `npx tsc --noEmit`, targeted ESLint for changed files, and `npm run build`. Full `npm run lint` is still blocked by pre-existing unrelated lint errors in analytics, marketing, and scraping pages.

---

# Phase 7: Admin Roles and Permissions

## Week 26: Role and Permission Management

### Goal

Move from broad roles to a permission-aware admin system.

### Roles

- [ ] Owner
- [ ] Manager
- [ ] Inventory Staff
- [ ] Marketing Staff
- [ ] Finance Staff
- [ ] Support Staff
- [ ] Viewer
- [ ] Customer

### Permission areas

- [ ] Products
- [ ] Orders
- [ ] Customers
- [ ] Inventory
- [ ] Pricing
- [ ] Marketing
- [ ] Finance
- [ ] Conversations
- [ ] Approvals
- [ ] Settings
- [ ] Notifications
- [ ] Scraper jobs

### Permission actions

- [ ] Read
- [ ] Create
- [ ] Update
- [ ] Delete/archive
- [ ] Approve
- [ ] Export
- [ ] Manage settings

### Approval thresholds

- [ ] Price below cost requires Owner.
- [ ] Discount above configured threshold requires Owner.
- [ ] Campaign budget above configured threshold requires Owner.
- [ ] Large stock adjustment requires Owner or Manager.
- [ ] Finance export requires Owner or Finance Staff.

### Implementation tasks

- [ ] Add permission matrix.
- [ ] Add route-level backend permission checks.
- [ ] Add frontend nav hiding based on permissions.
- [ ] Add disabled states with explanation for unauthorized actions.
- [ ] Add audit trail for sensitive actions.
- [ ] Add owner-only settings page for role assignment.

### Acceptance criteria

- Staff only see and do what their role allows.
- Sensitive AI recommendations require the correct approver.
- Every approval or risky action is audit logged.

---

# Phase 8: UI Improvement and Demo Polish

## Week 27: Admin Dashboard UI Improvement

### Goal

Make the platform feel like a practical ERP/commerce admin tool instead of a prototype.

### UI principles

- [ ] Use color intentionally for status, risk, and priority.
- [ ] Avoid random gradients or over-rounded AI-looking cards.
- [ ] Keep tables dense but readable.
- [ ] Make AI recommendations explain evidence, impact, and risk.
- [ ] Use charts only where they clarify trends.
- [ ] Add useful empty states.
- [ ] Keep Bangla text responsive.

### Pages to polish first

- [ ] Dashboard overview
- [ ] Approval queue
- [ ] Products
- [ ] Inventory
- [ ] Pricing
- [ ] Marketing
- [ ] Finance
- [ ] Customer conversations

### Approval queue redesign

Each suggestion card should show:

- [ ] Recommendation title
- [ ] Module: pricing, marketing, inventory, finance
- [ ] Reason
- [ ] Evidence
- [ ] Expected impact
- [ ] Risk
- [ ] Source data
- [ ] Approve / Edit / Reject / Schedule actions

### Dashboard improvements

- [ ] KPI cards with trend indicators.
- [ ] Action center for urgent items.
- [ ] Top viewed products.
- [ ] High view / low sale products.
- [ ] Low-stock and expiring products.
- [ ] Campaign performance summary.
- [ ] Finance summary from finance service, not mock values.
- [ ] AI business summary with citations to internal numbers.

### Acceptance criteria

- UI feels consistent across modules.
- Approval queue is readable without raw JSON.
- Dashboard data matches the underlying module pages.
- Demo flow is understandable in 3 minutes.

---

# Updated Priority Order

1. Fix edited products disappearing.
2. Add enriched product fields and import support.
3. Fix expiry logic in inventory.
4. Add customer behavior and chat feature analytics.
5. Add campaign attribution and baseline tracking.
6. Vectorize enriched product/customer/scraped competitor text.
7. Merge Daraz/Pickaboo scrapers.
8. Implement product similarity matching.
9. Upgrade pricing engine with richer signals.
10. Upgrade marketing engine with analytics + attribution.
11. Upgrade inventory engine with expiry-aware actions.
12. Add finance calendar and planning tools.
13. Add email/WhatsApp notification providers.
14. Fix Bangla rendering and localization coverage.
15. Add admin roles and permission management.
16. Polish UI and demo experience.

---

# Demo Narrative After These Updates

> The owner adds or imports products with price, stock, expiry, SKU, images, rating, reviews, and product details. Customers browse, search, chat, and buy. The system tracks which products are viewed, which are bought, what features customers ask about, and which campaigns convert. Scrapers collect competitor products from Daraz and Pickaboo, then the similarity engine matches them to our own products. Pricing, marketing, and inventory engines combine all of this evidence to create suggestions. Every risky decision goes to the owner through the approval queue. The platform becomes an AI-powered business command center for SMEs, not just a storefront.
