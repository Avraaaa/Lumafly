# Feature Specification — CloudCamp SME Intelligence Platform

## Overview

CloudCamp SME Intelligence Platform is an AI-powered all-in-one dashboard for Bangladeshi small and medium businesses. It has two surfaces:

1. **Public storefront** for customers.
2. **Admin dashboard** for the business owner and staff.

The system collects product data, customer behavior, conversations, orders, inventory, competitor prices, campaign performance, and finance records. AI uses that data to recommend pricing, marketing, inventory, and operational actions. The owner stays in control through the approval queue.

---

## Core Principle

**AI recommends. Human decides.**

No risky business action should execute automatically. Price changes, campaigns, inventory actions, and financial decisions must pass through the approval queue unless the owner explicitly configures automation rules later.

---

## User Roles

| Role | Access Summary |
|------|----------------|
| Owner | Full access, approval authority, settings, roles, finance |
| Manager | Operational admin access, limited approval authority |
| Inventory Staff | Stock, expiry, reorder workflows |
| Marketing Staff | Campaigns, copy, customer segments, campaign tracking |
| Finance Staff | Finance, expenses, reports, tax estimates |
| Support Staff | Customer conversations and escalation handling |
| Viewer | Read-only access to selected reports |
| Customer | Public storefront, account, orders, chatbot |

Detailed permissions are handled in the roadmap's final admin role phase.

---

## F1: Product Management and Product Intelligence Data

Admin can add, edit, delete/archive, import, and manage products.

### Product fields

- Product ID
- SKU
- Name
- Bangla name
- Category
- Brand
- Color
- Materials
- Description
- Bangla description
- Image URL / gallery
- Current price
- Original price
- Cost price
- Discount percentage
- Stock quantity
- Sold count
- Recent sales 7d/30d
- View count
- Review count
- Rating
- Expiry date, nullable
- Active/archive status

### Acceptance

- CSV/Excel import supports enriched product fields.
- Discount percentage is computed from original/current price.
- Expiry date is optional and category-aware.
- Edited products remain visible unless intentionally archived.

---

## F2: Public Storefront

Customers can browse products, search, filter by category, view product details, add to cart, check out, and view order history.

### Acceptance

- Storefront pages are responsive.
- Product data shown on public pages matches admin data.
- Product views, search, add-to-cart, checkout, and purchases create analytics events.

---

## F3: Customer Service AI

The customer chatbot answers product and policy questions using only public-safe product/catalog/policy data.

### Required behavior

- Answer product questions.
- Compare products.
- Explain delivery/return/basic policies.
- Escalate uncertain or sensitive issues.
- Save conversations to admin.
- Save current page/product context.
- Extract feature topics from customer messages.

### Acceptance

- Chatbot cannot access finance, admin metrics, private customer data, or other customers' orders.
- Admin can see conversations and extracted product/feature interests.

---

## F4: AI Business Assistant

Admin-facing assistant can answer business questions using shop data.

### It should answer

- Which products sold most?
- Which products have high views but low sales?
- Which products should be restocked?
- Which products are near expiry?
- Which products are overpriced/underpriced?
- Which campaigns performed best?
- What should be marketed this week?
- What are the expected profit risks?

### Acceptance

- Answers cite specific products, numbers, dates, and source modules.
- Assistant uses structured business data first and embeddings second.

---

## F5: Analytics Engine

Tracks customer behavior and converts it into useful product intelligence.

### Events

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

### Derived analytics

- Top viewed products
- Frequently bought products
- High view / low sale products
- Low view / high rating products
- Frequently asked features by SKU
- Search terms
- Conversion rate
- Add-to-cart rate
- Recent sales 7d/30d
- Customer segment behavior

### Acceptance

- Pricing, marketing, and inventory engines consume analytics through reusable service functions.

---

## F6: Inventory Engine

Monitors stock, overstock, low stock, and expiry/shelf-life risk.

### Expiry statuses

- Not applicable
- Expired
- Critical expiry: 0-7 days
- Expiring soon: 8-30 days
- Watch: 31-60 days
- Safe: more than 60 days

### Suggestions

- Reorder low-stock high-demand products.
- Avoid promoting low-stock products.
- Discount near-expiry stock.
- Remove expired products from normal sale.
- Detect slow/dead stock.

### Acceptance

- Products without expiry date do not produce false expiry warnings.
- Inventory suggestions include evidence and go to approval queue.

---

## F7: Competitor Intelligence and Scraper System

Scrapers collect competitor product data from Daraz and Pickaboo first, with Chaldal optional later.

### Scraped fields

- Platform
- Title
- Brand
- Seller
- Category
- Price
- Original price
- Discount percentage
- Stock status
- Rating
- Review count
- Sold count if available
- Image URL
- Product URL
- Scraped timestamp
- Raw payload

### Acceptance

- Scraped data is normalized.
- Scraped products are vectorized.
- Competitor matches require confidence scoring.
- Pricing engine only trusts matches above threshold.

---

## F8: Similarity Matching Engine

Matches own products with scraped competitor products.

### Matching signals

- Embedding similarity
- Name token overlap
- Brand match
- Category match
- Feature overlap
- Price sanity check
- Optional future image similarity

### Confidence tiers

- Below 0.70: reject
- 0.70-0.84: needs review
- 0.85 and above: usable for pricing evidence

### Acceptance

- Admin can review and verify matches.
- Pricing suggestions explain which competitor products were used.

---

## F9: Pricing Engine

Suggests safer prices using product, customer, competitor, margin, stock, and expiry data.

### Inputs

- Current/original/cost price
- Margin
- Stock quantity
- Recent sales
- Views and conversion rate
- Customer price questions
- Competitor median price
- Rating/review count
- Expiry status

### Acceptance

- Never suggests below-cost pricing unless marked as clearance/liquidation.
- Includes expected revenue/profit impact.
- Includes confidence and risk level.
- Routes suggestions to approval queue.

---

## F10: Marketing Engine

Generates campaigns and copy based on product performance, customer interest, stock, expiry, margin, and competitor position.

### Suggestions

- Promote high-rating low-view products.
- Improve offer/product page for high-view low-sale products.
- Create clearance campaigns for near-expiry stock.
- Highlight features customers frequently ask about.
- Avoid promoting low-stock items.
- Recommend bundles/value messaging when competitors are cheaper.

### Tracking

- Campaign links include campaign and UTM identifiers.
- Track impressions, clicks, product views, add-to-cart, checkout, conversions, revenue, profit, cost, ROI, ROAS, and incremental profit.
- Compare campaign performance against 7-day and 30-day baseline.

### Acceptance

- Campaign reports show whether campaigns actually improved performance.
- Marketing suggestions do not ignore inventory or margin.

---

## F11: Accounting and Finance

Tracks revenue, costs, expenses, product profitability, campaigns, monthly P&L, and BD VAT estimate.

### New planning tools

- Finance calendar
- Cash flow timeline
- Expense schedule
- Campaign budget timeline
- Inventory purchase planning timeline
- Product profitability report
- Campaign profitability report
- Exportable reports

### Acceptance

- Finance tab shows past performance and upcoming obligations.
- Reports label estimates and assumptions.

---

## F12: Approval System

All AI recommendations are reviewed by the owner or authorized staff.

### Status flow

- Pending
- Approved
- Rejected
- Edited
- Scheduled
- Expired

### Acceptance

- Approval cards show reason, evidence, expected impact, risk, and source data.
- Sensitive actions require authorized role.
- All decisions are audit logged.

---

## F13: Customer Management

Customer profiles include purchase history, preferences, support history, and behavior segments.

### Segments

- New
- Repeat
- High value
- At risk
- Churned

### Acceptance

- Customer profile links orders, conversation summaries, and product interests.
- Customer segment behavior can feed marketing recommendations.

---

## F14: Notifications

The system sends alerts through dashboard WebSocket first, then email, then WhatsApp provider abstraction.

### Notification types

- Low stock
- Expiry alert
- Pricing suggestion ready
- Inventory suggestion ready
- Campaign started
- Campaign underperforming
- Approval pending
- Customer escalation
- Daily summary

### Acceptance

- Notification preferences prevent spam.
- Delivery status is stored.

---

## F15: Bangla Localization

The platform supports English and Bangla across public and admin pages.

### Acceptance

- Static labels translate.
- Status labels translate.
- Product/category Bangla fields display when available.
- Currency/date/number formatting matches locale.
- Bangla text does not break layout.

---

## F16: Admin Role and Permission Management

Permission-based admin management controls who can view, edit, approve, export, and configure each module.

### Acceptance

- Staff only see allowed modules.
- Sensitive actions require owner or configured permission.
- Permissions are enforced in backend, not only hidden in frontend.

---

## F17: UI and Dashboard Polish

Admin UI should feel like a practical ERP/commerce admin tool.

### Acceptance

- Dashboard data matches module pages.
- Approval queue is readable and not raw JSON.
- KPI cards, charts, badges, and action center are consistent.
- Demo flow is understandable in 3 minutes.
