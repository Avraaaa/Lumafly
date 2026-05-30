# Decision Log

> Why we chose what we chose. Append-only. Newest at bottom.

---

### D001: Project Stack Selection
**Date**: 2026-05-10  
**Context**: CloudCamp Buildathon — SME market intelligence platform  
**Decision**: FastAPI (Python) backend, React (Vite + shadcn + Tailwind) frontend, PostgreSQL primary DB  
**Rationale**:
- FastAPI: native OpenAPI spec generation, async support for scraping pipelines, Python ML ecosystem (Prophet, XGBoost, scikit-learn)
- React + Vite: fast HMR, shadcn gives accessible components without vendor lock-in
- PostgreSQL: ACID compliance for pricing/financial data, pgvector extension for embeddings (avoids separate vector DB initially)
**Alternatives Rejected**:
- Django: heavier ORM, less async-friendly for scraper workloads
- Next.js: SSR unnecessary for dashboard-only app
- MongoDB: no ACID guarantees for financial pricing data

---

### D002: Modular Service Architecture
**Date**: 2026-05-10  
**Decision**: Separate service modules within single FastAPI app (monolith-first), extractable to microservices later  
**Rationale**:
- Buildathon timeline demands fast iteration
- Service boundaries defined in code (separate packages) but deployed as single process
- docker-compose ready for splitting when needed
**Trade-off**: Slightly coupled deployment, but avoids premature distributed systems complexity

---

### D003: Scraping Strategy
**Date**: 2026-05-10  
**Decision**: Direct HTTP scraping with BeautifulSoup/httpx, not browser automation (Playwright/Selenium)  
**Rationale**:
- Target platforms (Daraz, Pickaboo, Chaldal) have semi-structured HTML + some API endpoints
- Browser automation 10-50x slower per request
- Proxy rotation + user-agent cycling sufficient for anti-bot
**Risk**: If platforms add heavy JS rendering, may need Playwright fallback per-platform

---

### D004: Vector Storage — pgvector First
**Date**: 2026-05-10  
**Decision**: Use pgvector extension on PostgreSQL before considering standalone Qdrant  
**Rationale**:
- One fewer infrastructure dependency
- Sufficient for <100K vectors (SME inventory scale)
- Migration path to Qdrant clear if performance insufficient
**Revisit**: Phase 3, after measuring embedding query latency

---

### D005: Neo4j for Knowledge Graph
**Date**: 2026-05-10  
**Decision**: Neo4j for product-competitor relationship graph  
**Rationale**:
- Native graph traversal (Cypher) dramatically simpler than recursive SQL for "find all products competing with X in category Y on platform Z"
- Cluster-based candidate retrieval turns O(n) scoring into O(k) where k << n
**Alternative Rejected**: NetworkX (in-memory only, no persistence, no concurrent access)

---

<!-- TEMPLATE for new entries:

### D00X: [Title]
**Date**: YYYY-MM-DD  
**Context**: [What prompted this decision]  
**Decision**: [What was decided]  
**Rationale**: [Why]  
**Alternatives Rejected**: [What else was considered]  
**Revisit**: [When/if to reconsider]

-->
