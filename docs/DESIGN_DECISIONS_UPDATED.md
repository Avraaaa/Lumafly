# Design Decisions Log — Updated

## D001: Project Stack Selection

**Decision:** Use FastAPI backend, Next.js frontend, Supabase PostgreSQL/Auth/Storage, pgvector, local embeddings, Groq generation, and optional Redis.

**Rationale:** This stack is fast to build, affordable for SMEs, deployable on Vercel/Railway/Supabase, and supports both structured business data and AI-powered retrieval.

---

## D002: Modular Monolith Architecture

**Decision:** Keep one FastAPI application with clear service modules under `backend/services/<name>/`.

**Rationale:** Buildathon timeline favors simple deployment and debugging. Service boundaries still make future extraction possible.

---

## D003: One Next.js App for Public + Admin

**Decision:** Use one Next.js app for both public storefront and admin dashboard, separated by route/domain logic.

**Rationale:** Shared components, shared deployment, SSR for public pages, and faster iteration.

---

## D004: Supabase Auth Over Custom Auth

**Decision:** Use Supabase Auth for authentication and user metadata.

**Rationale:** Reduces auth complexity, integrates with Supabase, and supports future role metadata.

---

## D005: PostgreSQL + pgvector Instead of Neo4j / Separate Vector DB

**Decision:** Use PostgreSQL for relational data and pgvector for semantic search.

**Rationale:** SME-scale data does not need graph DB or separate vector DB yet. Keeping data in one Postgres-backed system reduces operational cost.

---

## D006: Structured Data First, Embeddings Second

**Decision:** Business decisions must use relational data first. Embeddings are used for semantic matching, retrieval, clustering, and explanation.

**Rationale:** Price, stock, expiry, sales, views, campaign ROI, and profit are numeric truths. Vector similarity cannot replace these calculations.

**Examples:**

- Use SQL/date logic for expiry status.
- Use SQL aggregations for recent sales and views.
- Use vector search for product/competitor matching and RAG context.

---

## D007: Local 384-Dim Embeddings

**Decision:** Use local `all-MiniLM-L6-v2` sentence-transformer embeddings with 384 dimensions.

**Rationale:** Low cost, CPU-friendly, avoids per-call embedding API cost, and is good enough for product/catalog/customer-question matching at SME scale.

---

## D008: Groq Generation With Fallback

**Decision:** Use Groq for fast LLM generation, with Ollama/rule-based fallback.

**Rationale:** The platform needs fast assistant replies and recommendation explanations, but must remain usable if hosted generation fails.

---

## D009: AI Recommends, Human Decides

**Decision:** AI suggestions go to the approval queue before execution.

**Rationale:** Pricing, marketing, inventory, and finance actions can affect real money. Owner control builds trust and avoids accidental harm.

**Exception:** Customer chatbot may respond directly, but only from sandboxed product/catalog/policy data.

---

## D010: Enriched Product Data as Engine Fuel

**Decision:** Product records should include enough data for pricing, marketing, inventory, finance, search, and scraping.

**Required fields include:** SKU, category, brand, color, image, current price, original price, cost price, stock, expiry date, views, reviews, rating, sold count, recent sales, and discount percentage.

**Rationale:** The engines cannot make useful suggestions from name/price/description alone.

---

## D011: Customer Behavior and Chat Context Are First-Class Data

**Decision:** Store page context and product/SKU context for customer chat and analytics events.

**Rationale:** A customer asking about battery while viewing a headphone product is a stronger signal than a generic chat message. This improves marketing copy, pricing diagnosis, and inventory planning.

---

## D012: Campaign Attribution Over Manual Marketing Results

**Decision:** Marketing performance must be tracked through campaign links and analytics events.

**Rationale:** A campaign should be judged by impressions, clicks, conversions, revenue, profit, cost, ROI, ROAS, and baseline lift, not by manual notes.

---

## D013: Scraper Data Is Evidence, Not Truth

**Decision:** Daraz/Pickaboo scraper output is stored as competitor evidence and must pass similarity matching before pricing engines trust it.

**Rationale:** Scraped category results can contain mismatches. Bad matches would create bad pricing suggestions.

---

## D014: Similarity Matching Uses Hybrid Scoring

**Decision:** Match own products to competitors using embeddings plus structured rules.

**Signals:** embedding similarity, token overlap, brand, category, feature overlap, and price sanity.

**Rationale:** Embeddings alone can confuse adjacent products. Rules alone miss semantic similarity. Hybrid scoring is safer.

---

## D015: Expiry Logic Is Category-Aware

**Decision:** Expiry is nullable and only meaningful for relevant categories or manually configured products.

**Rationale:** Grocery/beauty products need expiry handling. Clothing/electronics usually should not trigger expiry warnings unless explicitly set.

---

## D016: Shared Engine Input Layer

**Decision:** Pricing, marketing, inventory, and finance engines should consume shared analytics/service functions.

**Rationale:** This prevents inconsistent calculations across modules and makes the assistant easier to ground in real numbers.

---

## D017: Notification Provider Abstraction

**Decision:** Implement notifications through a provider pattern: WebSocket, Email, WhatsApp.

**Rationale:** The dashboard already needs real-time alerts, but owners also need external reminders. Provider abstraction keeps future WhatsApp integration clean.

---

## D018: Permission-Based Admin Roles

**Decision:** Move beyond Owner/Staff/Viewer into permission-aware roles.

**Rationale:** Real SMEs may have different people handling inventory, marketing, finance, and support. Sensitive actions need role-based control.

**Roadmap placement:** This is intentionally implemented after the intelligence/data work.

---

## D019: UI Polish After Data Correctness

**Decision:** UI polish is important but should come after core data correctness, engine reliability, tracking, and role safety.

**Rationale:** A polished UI showing wrong numbers is worse than a plain UI showing correct evidence. Final polish should focus on clarity, approval readability, status colors, dashboard consistency, and demo flow.
