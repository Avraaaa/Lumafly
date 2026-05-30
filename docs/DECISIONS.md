# Design Decisions Log

## D001: Project Stack Selection
**Decision:** FastAPI (Python) backend, Next.js 15 frontend, Supabase PostgreSQL
**Rationale:** FastAPI native OpenAPI + async for scrapers. Next.js App Router for SSR (public site SEO) + client-side (admin dashboard). Supabase bundles Auth + Storage + Realtime with PostgreSQL.
**Rejected:** Django (heavier), pure React/Vite (no SSR for public site), MongoDB (no ACID for financial data)

## D002: Modular Monolith Architecture
**Decision:** Single FastAPI process with service modules under `backend/services/<name>/`
**Rationale:** Buildathon timeline. Service boundaries in code, extractable later. Avoids distributed systems complexity.
**Trade-off:** Coupled deployment, but simpler ops and debugging.

## D003: Next.js for Both Sites
**Decision:** One Next.js app serves both public storefront and admin dashboard via middleware domain routing
**Rationale:** Shared component library, single deployment, SSR for public pages, client-side for admin.
**Alternative considered:** Separate React SPA for admin + Next.js for public. Rejected: double the deployment.

## D004: Supabase Auth Over Custom JWT
**Decision:** Use Supabase Auth for all authentication
**Rationale:** Already using Supabase for DB. Built-in social login, email/password, RLS integration. Reduces auth code to near-zero.
**Trade-off:** Vendor lock-in to Supabase auth. Mitigated: standard JWT, can swap to custom if needed.

## D005: Drop Neo4j
**Decision:** Use PostgreSQL with recursive CTEs and pgvector for all relationship/similarity queries
**Rationale:** One fewer database to manage. pgvector handles similarity search. PostgreSQL recursive CTEs handle graph-like traversals. SME-scale data (<100K records) doesn't need dedicated graph DB.
**Revisit trigger:** If relationship queries exceed 500ms at scale.

## D006: pgvector Over Standalone Vector DB
**Decision:** Use pgvector extension in PostgreSQL instead of Qdrant/Chroma/Weaviate
**Rationale:** One fewer dependency. Sufficient for <100K vectors (SME scale). Embeddings and metadata in same transaction. ivfflat index with 256-dim vectors.
**Revisit trigger:** Phase 3, after measuring embedding query latency.

## D007: Bangladesh-First Market
**Decision:** Target Bangladeshi SMEs initially. BDT currency, BD tax rules (VAT 15%), Daraz/Pickaboo/Chaldal platforms, Bangla language support.
**Rationale:** Focused market with clear competitor platforms. Architecture keeps currency/tax/language configurable for future expansion.

## D008: Gemini Model Cycling
**Decision:** Auto-cycle through 6 Gemini generation models and 2 embedding models with 20 req/min throttle. Ollama llama3 fallback.
**Rationale:** Maximizes free-tier usage across model variants. Automatic failover on rate limits. Offline fallback for development.

## D009: AI Recommends, Human Decides
**Decision:** All AI outputs go through approval_queue. No automated execution without owner approval.
**Rationale:** SME owners need control. Trust is built by transparency. Avoids AI errors with real business consequences.
**Exception:** Customer service chatbot responds directly (sandboxed to product info only).

## D010: Scraping Strategy
**Decision:** Direct HTTP scraping with BeautifulSoup/httpx, Playwright fallback per-platform
**Rationale:** Target BD platforms are semi-structured HTML. Browser automation 10-50x slower. Playwright only where JS rendering is required.
