\# CloudCamp Agent Instructions



\## Project



CloudCamp SME Intelligence Platform.



Architecture:

\- Frontend: Next.js App Router + Tailwind + shadcn/ui

\- Backend: FastAPI + SQLAlchemy async

\- Auth: Supabase Auth

\- Database/Storage: Supabase/Postgres/Storage

\- AI: RAG, pgvector, Gemini/Groq/Ollama where already configured



\## Do Not Add



\- Better Auth

\- Drizzle ORM

\- Neon-specific database code

\- Luxe Retail package.json dependencies

\- Next.js API routes that duplicate FastAPI backend

\- Fake local-only admin behavior

\- Broad rewrites



\## Week 7-8 Goal



Implement store/order/customer functionality:

\- Cart + checkout on public site

\- Order creation and status flow

\- Customer profile creation/update on first purchase

\- Purchase history views

\- Admin order management

\- Admin customer management

\- Basic segmentation if schema supports it



Use Luxe Retail only as UX/behavior reference, not as architecture source.



\## Working Rules



\- Work in small batches.

\- Plan before coding.

\- Keep route handlers thin.

\- Put backend business logic in services/helpers.

\- Scope all shop data by shop\_id.

\- Use existing auth/RBAC patterns.

\- No `any` in TypeScript.

\- Run checks after each batch.



\## Check Commands



Frontend:

```bash

cd frontend

npm run lint

npx tsc --noEmit

npm run build

