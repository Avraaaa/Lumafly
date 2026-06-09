```md
# CloudCamp Admin UI Menu Structure - Current Feature Set Only

## Main Admin Sidebar

CloudCamp Admin should reorganize the existing admin modules into these business-facing menus:

```text
Overview
Sales
Catalog
Customers
Growth
Finance
Reports
Settings
Ask AI
```

This is only a UI/navigation reorganization. Do not add new backend features.

Existing modules map like this:

```text
Dashboard             -> Overview
Approvals             -> Overview / Approval Queue
Orders                -> Sales
Products              -> Catalog
Categories            -> Catalog
Inventory             -> Catalog
Customers             -> Customers
Conversations         -> Customers
Marketing             -> Growth
Pricing               -> Growth
Competitor Scraping   -> Growth / Settings
Finance               -> Finance
Analytics             -> Reports
Notifications         -> Settings
AI Assistant          -> Ask AI / Settings
```

---

## 1. Overview

Purpose: shop health snapshot and owner action center.

Current features:

```text
Overview
- KPI Summary
  - Monthly Revenue
  - Today's Orders
  - Registered Customers
  - Active Campaigns
  - Product Views
  - Search Activity
  - Escalated Chats
  - Pending Approvals

- AI Action Center
  - Pending pricing recommendations
  - Pending marketing recommendations
  - Pending inventory recommendations
  - Review links to Approval Queue

- Operations Health
  - Inventory alerts
  - Pricing signals
  - Customer demand signals
  - Escalated conversations

- Approval Queue
  - Pending
  - Approved
  - Rejected
  - Pricing recommendations
  - Marketing recommendations
  - Inventory recommendations
  - Details view
  - Approve
  - Reject
  - Edit and approve where supported
```

Do not create new Overview widgets beyond existing dashboard, analytics, approvals, inventory, pricing, and conversation data.

---

## 2. Sales

Purpose: customer order review, fulfillment status, payment status, and order detail management.

Current features:

```text
Sales
- Orders
  - Order list
  - Search by order number, customer, or phone
  - Status filters
    - All
    - Pending
    - Confirmed
    - Shipped
    - Delivered
    - Cancelled
    - Returned

  - Orders table
    - Order
    - Customer
    - Status
    - Payment
    - Total
    - Created
    - Actions

  - Order detail
    - Customer information
    - Guest checkout state
    - Customer segment
    - Lifetime value
    - Total orders
    - Line items
    - Shipping address
    - Notes
    - Totals
    - Payment method
    - Order metadata
    - Order status update
    - Payment status update
```

Current storefront order features:

```text
Public Store
- Cart
- Checkout
- Order creation
- Order confirmation
- Customer account order history
```

Do not add separate Payments, Fulfillment, Returns, or Shipping modules unless backend views already exist.

---

## 3. Catalog

Purpose: product catalog, categories, inventory health, expiry tracking, and reorder suggestions.

Current features:

```text
Catalog
- Products
  - Product table
    - Name
    - SKU
    - Category
    - Price
    - Stock
    - Status
    - Actions

  - Product search/filter
  - Column sorting
  - Add product
  - Edit product
  - Product detail
  - Archive product
  - Product image upload
  - Primary image selection
  - Delete product image
  - Import products by CSV/Excel

- Categories
  - Category table
    - Name
    - Slug
    - Sort Order
    - Actions

  - Add category
  - Edit category
  - Delete category
  - Bengali name
  - Parent category
  - Sort order

- Inventory
  - Inventory health KPIs
    - Active products
    - Out of stock
    - Low stock
    - Expiring soon
    - Total units

  - Low stock products
  - Expiring products
  - AI reorder suggestions
  - Generate AI suggestions
  - Clear suggestions
```

Do not add purchase orders, supplier management, warehouse transfers, barcode tools, or new inventory systems.

---

## 4. Customers

Purpose: CRM, customer segmentation, customer profiles, purchase history, and customer chat review.

Current features:

```text
Customers
- Customer List
  - Search customers
  - Segment filters
    - All
    - New
    - Repeat
    - High Value
    - At Risk
    - Churned

  - Customer table
    - Customer
    - Segment
    - Total Orders
    - Lifetime Value
    - Last Purchase
    - Created
    - Actions

- Customer Profile
  - Profile
  - Purchase metrics
  - Saved address
  - Purchase history
  - Linked order history

- Conversations
  - Conversation list
  - Status
    - Active
    - Resolved
    - Escalated

  - Conversation detail
  - Customer messages
  - AI responses
  - Admin replies
  - Conversation category/topic
  - Resolve conversation
  - Resolve all conversations
```

Do not add loyalty programs, coupons, email campaigns, manual segmentation builders, or customer notes unless already implemented.

---

## 5. Growth

Purpose: campaigns, AI marketing ideas, pricing intelligence, copy generation, and competitor market data.

Current features:

```text
Growth
- Marketing Campaigns
  - Campaign list
  - Status filters
    - All
    - Draft
    - Scheduled
    - Active
    - Paused
    - Completed
    - Cancelled

  - Campaign KPIs
    - Total campaigns
    - Active campaigns
    - Draft campaigns
    - Active budget

  - New campaign
  - Edit campaign
  - Delete campaign
  - Campaign status update
  - Campaign tracking link
  - Attribution metrics
    - Views
    - Clicks
    - Conversions
    - Revenue
    - Rate

- AI Campaign Suggestions
  - Generate suggestions
  - Clear suggestions
  - Suggested platform
  - Audience
  - Budget
  - Key message
  - Focus
  - Scope
  - How to run

- Marketing Copy
  - Generate copy
  - Copy variants
  - Copy to clipboard

- Pricing Intelligence
  - Competitor variance scores
  - Competitor price feed
  - Pending pricing suggestions
  - Generate suggestions
  - Clear suggestions
  - Export CSV
  - Price impact simulator
  - Proposed price
  - Current price
  - Cost price
  - Market median
  - Suggested target
  - Revenue impact
  - Profit impact

- Market Data
  - Competitor scraping status
  - Platform cards
    - Daraz
    - Pickaboo
    - Chaldal

  - Scraper jobs
  - Scraped competitor products
  - Product matching
  - Confirm match
  - Reject match
  - Manual link
  - Import demo data
  - Run matching
```

Use “Market Data” or “Market Prices” as the business-facing label instead of “Competitor Scraping” if reorganizing the sidebar.

Do not add ad platform integrations, automatic campaign publishing, budget spend syncing, or social account connections.

---

## 6. Finance

Purpose: revenue, cost, profitability, expenses, cash flow, obligations, and campaign profitability.

Current features:

```text
Finance
- Overview
  - Revenue
  - Estimated Cost
  - Gross Profit
  - Expenses
  - Net Profit
  - Estimated VAT
  - Date period filter
    - 30d
    - 60d
    - 90d

- Product Profitability
  - Product
  - SKU
  - Units Sold
  - Revenue
  - Estimated Cost
  - Gross Profit
  - Margin %

- Monthly P&L
  - Month
  - Orders
  - Revenue
  - Estimated Cost
  - Gross Profit
  - Expenses
  - Net result

- Manual Expenses
  - Add expense
  - Edit expense
  - Delete expense
  - Description
  - Category
  - Date
  - Amount

- Obligations Calendar
  - Upcoming obligations
  - Add obligation
  - Edit obligation
  - Delete obligation
  - Mark completed

- Cash Flow
  - Cash flow timeline
  - Inflows
  - Outflows
  - Cash movement summary

- Campaign Profitability
  - Campaign revenue
  - Campaign cost
  - ROI
  - ROAS
```

Do not add bank sync, Google Calendar sync, payroll processing, automatic tax filing, invoices, or accounting integrations.

---

## 7. Reports

Purpose: read-only analytics dashboard.

Current features:

```text
Reports
- Product Signals
  - Product views
  - Sales
  - Ratings
  - Add to cart
  - Checkout conversion
  - High views, low sales
  - Well-rated, low visibility

- Sales Intelligence
  - Frequently bought products
  - Recent sales
  - Units sold
  - Order counts
  - 7-day sales
  - 30-day sales

- Search Terms
  - Search query
  - Count

- Chat Insights
  - Feature topic
  - Chat-derived signals

- Funnels
  - View to cart
  - Cart to checkout
  - Funnel metrics

- Filters
  - Date range
  - SKU filter
```

Reports should stay read-only. Do not put approval actions or mutation buttons here.

---

## 8. Settings

Purpose: notifications and technical maintenance tools that already exist.

Current features:

```text
Settings
- Notifications
  - Contacts
    - Add contact
    - Email
    - Phone
    - Label
    - Opt-out state

  - Event preferences
    - Low Stock
    - Out of Stock
    - Expiry Alert
    - Campaign Underperforming
    - Pricing Suggestion Ready
    - Inventory Suggestion Ready
    - Approval Pending
    - Order Paid
    - Customer Escalation
    - Daily Business Summary

  - Delivery channels
    - Dashboard/WebSocket
    - Browser Push
    - Email via Resend

  - Recent deliveries
    - Time
    - Channel
    - Status
    - Reason
    - Action

  - Enable push

- AI Maintenance
  - Index Products
  - Index Knowledge
  - Clear chat history

- Market Data Maintenance
  - Platform block/unblock
  - Trigger scrape job
  - Import demo data
  - Run matching
  - Confirm match
  - Reject match
  - Manual competitor product link
```

Do not add store settings, staff role management, permissions management, business type settings, payment settings, shipping settings, or integrations unless already implemented.

---

## 9. Ask AI

Purpose: existing RAG-enabled business assistant.

Current features:

```text
Ask AI
- Chat console
  - Chat thread
  - User questions
  - AI answers
  - Sources

- Chat prompt
  - Prompt textarea
  - Send button

- Chat controls
  - Clear history
  - Index Products
  - Index Knowledge
```

Ask AI can answer business questions.

Ask AI should not directly change prices, campaigns, stock, orders, payment status, or customer records. Suggested actions should go through the existing approval flow where applicable.

---

## Public Storefront Features

Current public-facing features:

```text
Storefront
- Home page
- Shop page
- Category browsing
- New arrivals section
- Product detail page
- Product search
- Cart
- Checkout
- Order confirmation
- Customer login
- Customer registration
- Customer account
- Customer order history
- AI chat widget
- Language switcher
- Campaign attribution tracking
- Storefront analytics tracking
```

Do not add wishlist, reviews submission, coupons, returns portal, loyalty points, payment gateway UI, or shipping provider tracking unless implemented.

---

## Final Rule

Do not implement new backend features for this redesign.

Only reorganize existing modules into fewer business-facing menus:

```text
Overview
Sales
Catalog
Customers
Growth
Finance
Reports
Settings
Ask AI
```

Existing backend/admin modules should remain usable behind these menus:

```text
Dashboard
Products
Categories
Orders
Customers
Inventory
Pricing
Marketing
Finance
AI Assistant
Conversations
Approvals
Notifications
Analytics
Competitor Scraping
```
```