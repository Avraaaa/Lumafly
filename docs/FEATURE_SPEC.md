# Feature Specification — CloudCamp SME Intelligence Platform

## Overview

AI-powered all-in-one dashboard for Bangladeshi SMEs. Two surfaces: public customer storefront + admin business dashboard. AI recommends, human decides.

## User Roles

| Role | Access | Description |
|------|--------|-------------|
| Owner | Full admin | Business owner. Approves AI suggestions, manages settings |
| Staff | Limited admin | Manages products, views analytics. Cannot approve financial changes |
| Viewer | Read-only admin | Views reports and analytics |
| Customer | Public site | Browses products, uses chatbot, places orders |

## F1: Product Management

**Admin can:** add/edit/delete/archive products, upload images (Supabase Storage), assign categories, set price/cost/previous price, set stock quantity, set expiry/shelf-life date, add comparison data and tags, CSV/Excel bulk import with validation report.

**Acceptance:** upload endpoint accepts <10MB files, validates schema, returns line-by-line errors, stores timestamp. Product CRUD fully functional with image gallery support.

## F2: Public Storefront

Product catalog with search and filters, product detail pages with images/description/price/availability, category navigation with hierarchical breadcrumbs, product comparison (2-4 products side-by-side), shopping cart and checkout flow, customer account with order history.

**Acceptance:** SSR pages indexed by search engines, sub-second page loads, mobile-responsive.

## F3: Customer Service AI

Public chatbot available on all storefront pages. Answers product questions, compares products, explains policies. Sandboxed: can only access product catalog and published policies. Never accesses admin data, financials, or other customers' PII. Escalates unknown issues to admin. Logs all conversations to admin dashboard.

**Acceptance:** chatbot responds in <3s, confidence-based escalation (threshold <0.7), conversation visible in admin, sandbox verified by test.

## F4: AI Business Assistant

Admin-facing RAG-powered Q&A. Can answer: which products sold most, what to stock up on, near-expiry products, offer suggestions, customer targeting, profit estimates, high-view-low-sale products. Full access to all shop data.

**Acceptance:** answers cite specific products/numbers/dates, responds within 5s, handles ambiguous questions gracefully.

## F5: Analytics Engine

Tracks: product views, sales trends, conversion rates, customer behavior, popular/low-performing products, traffic sources. Dashboard with date range picker, charts, KPI cards.

**Acceptance:** events tracked via `analytics_events` table, dashboard loads in <2s, data refreshes within 1 minute.

## F6: Inventory Management

Monitors: stock levels, low-stock alerts, overstock detection, expiry/shelf-life tracking. AI suggests: reorder quantities, discount for expiring items, dead stock actions.

**Acceptance:** daily automated analysis via Celery, suggestions routed to approval queue, expiry alerts 30 days before.

## F7: Competitor Intelligence

Auto-discovers matching products on Daraz/Pickaboo/Chaldal. Fuzzy-matches shop products (>70% confidence). Tracks competitor prices on schedule (every 6h). Calculates market variance scores (0-100, tiers: safe/opportunity/critical).

**Acceptance:** scraper handles rate limits, price change events emitted, variance scores updated within 1 hour of scrape.

## F8: Pricing Engine

Competitor price comparison, cost + margin analysis, historical price elasticity, demand-based pricing suggestions. Variance scoring integration (safe/opportunity/critical tiers). Impact simulation before applying changes.

**Acceptance:** suggestions include expected impact on sales/margin, warnings when discount reduces profit below threshold.

## F9: Marketing Engine

AI-generated campaign suggestions: discounts, bundles, targeted promotions. Marketing copy generation for email, SMS, social media. Campaign performance tracking (impressions, clicks, conversions, revenue).

**Acceptance:** campaigns flow through approval queue, copy generated in <10s, performance tracked post-launch.

## F10: Accounting/Finance

Revenue/cost tracking from orders. Product-level and campaign-level profitability. Monthly income estimation. BD tax estimates (VAT 15%, supplementary duty). Manual expense entry.

**Acceptance:** all outputs labeled ESTIMATES. Auto-generated financial records from orders. Downloadable reports.

## F11: Admin Approval System

AI suggestions queued with status: pending -> approved/rejected/edited/scheduled/expired. Owner reviews with full context. Audit trail for every decision.

**Acceptance:** notification on new pending item, one-click approve/reject, edit-and-approve flow, scheduled execution via Celery.

## F12: Customer Management

Customer profiles with purchase history, behavioral preferences, support history. Segments: new, repeat, high_value, at_risk, churned. Lifetime value estimates.

**Acceptance:** auto-segmentation based on purchase frequency/recency/value, profiles link to orders and chat history.
