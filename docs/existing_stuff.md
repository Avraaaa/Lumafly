# CloudCamp Feature Set

This document outlines the current features implemented in the CloudCamp SME Intelligence Platform, reflecting the existing admin UI, backend services, and public storefront.

## Admin Navigation Structure

The admin sidebar is organized into the following business-facing menus:

- **Overview** (Dashboard, Approvals)
- **Sales** (Orders)
- **Catalog** (Products, Categories, Inventory)
- **Customers** (Customers, Conversations)
- **Growth** (Marketing, Pricing, Market Data)
- **Finance** (Finance)
- **Analytics** (Reports)
- **Settings** (Notifications, AI Maintenance, Market Data Maintenance)
- **Docs** (System Documentation)
- **Ask AI** (RAG-enabled Business Assistant)

---

## 1. Overview

**Purpose:** Shop health snapshot and owner action center.

**Features:**
- **KPI Summary:** Monthly Revenue, Today's Orders, Registered Customers, Active Campaigns, Product Views, Search Activity, Escalated Chats, Pending Approvals.
- **AI Action Center:** Pending pricing, marketing, and inventory recommendations, with review links to the Approval Queue.
- **Operations Health:** Inventory alerts, pricing signals, customer demand signals, escalated conversations.
- **Approval Queue:** Status views (Pending, Approved, Rejected) for Pricing, Marketing, and Inventory recommendations. Includes details view, approve, reject, and edit capabilities.

---

## 2. Sales

**Purpose:** Customer order review, fulfillment status, payment status, and order detail management.

**Features:**
- **Orders List:** Search by order number, customer, or phone. Status filters (All, Pending, Confirmed, Shipped, Delivered, Cancelled, Returned).
- **Orders Table:** Displays Order ID, Customer, Status, Payment, Total, Created date, and Actions.
- **Order Detail:** Shows customer information, guest checkout state, customer segment, lifetime value, total orders, line items, shipping address, notes, totals, payment method, and order metadata. Allows updating order status and payment status.

---

## 3. Catalog

**Purpose:** Product catalog, categories, inventory health, expiry tracking, and reorder suggestions.

**Features:**
- **Products:** Product table (Name, SKU, Category, Price, Stock, Status). Search, filter, and sort. Actions include add, edit, detail view, archive, image upload, primary image selection, image deletion, and CSV/Excel import.
- **Categories:** Category table (Name, Slug, Sort Order). Add, edit, and delete categories. Supports Bengali name, parent category, and sort order.
- **Inventory:** Health KPIs (Active products, Out of stock, Low stock, Expiring soon, Total units). Views for low stock and expiring products. AI reorder suggestions (generate, clear).

---

## 4. Customers

**Purpose:** CRM, customer segmentation, customer profiles, purchase history, and customer chat review.

**Features:**
- **Customer List:** Search customers. Segment filters (All, New, Repeat, High Value, At Risk, Churned). Table views (Customer, Segment, Total Orders, Lifetime Value, Last Purchase, Created).
- **Customer Profile:** View profile, purchase metrics, saved addresses, purchase history, and linked order history.
- **Conversations:** Chat list with status filters (Active, Resolved, Escalated). Conversation detail view showing customer messages, AI responses, admin replies, and conversation category/topic. Ability to resolve individual or all conversations.

---

## 5. Growth

**Purpose:** Campaigns, AI marketing ideas, pricing intelligence, copy generation, and competitor market data.

**Features:**
- **Marketing Campaigns:** Campaign list with status filters (Draft, Scheduled, Active, Paused, Completed, Cancelled). KPIs (Total/Active/Draft campaigns, Active budget). Create, edit, delete, and status updates. Tracks views, clicks, conversions, revenue, and rate via attribution links.
- **AI Campaign Suggestions:** Generate and clear suggestions (platform, audience, budget, key message, focus, scope, how to run).
- **Marketing Copy:** Generate copy variants and copy to clipboard.
- **Pricing Intelligence:** Competitor variance scores, competitor price feed, and pending pricing suggestions. Impact simulator (proposed price, current price, cost price, market median, suggested target, revenue/profit impact). Export to CSV.
- **Market Data (Scraping):** Competitor scraping status. Platform cards (Daraz, Pickaboo, Chaldal). Scraper jobs and scraped competitor products view. Product matching actions (Confirm, Reject, Manual link, Import demo data, Run matching).

---

## 6. Finance

**Purpose:** Revenue, cost, profitability, expenses, cash flow, obligations, and campaign profitability.

**Features:**
- **Overview:** Revenue, Estimated Cost, Gross Profit, Expenses, Net Profit, Estimated VAT. Date period filters (30d, 60d, 90d).
- **Product Profitability:** Detailed table by Product/SKU (Units Sold, Revenue, Estimated Cost, Gross Profit, Margin %).
- **Monthly P&L:** Month-by-month breakdown of Orders, Revenue, Estimated Cost, Gross Profit, Expenses, and Net result.
- **Manual Expenses:** Add, edit, delete expenses with Description, Category, Date, Amount.
- **Obligations Calendar:** Upcoming obligations tracking (Add, Edit, Delete, Mark completed).
- **Cash Flow:** Cash flow timeline showing inflows, outflows, and cash movement summary.
- **Campaign Profitability:** Campaign revenue, cost, ROI, and ROAS.

---

## 7. Analytics

**Purpose:** Read-only analytics dashboard for store insights.

**Features:**
- **Product Signals:** Product views, Sales, Ratings, Add to cart, Checkout conversion, High views/low sales, Well-rated/low visibility.
- **Sales Intelligence:** Frequently bought products, recent sales, units sold, order counts, 7-day and 30-day sales.
- **Search Terms:** Search queries and counts.
- **Chat Insights:** Feature topic and chat-derived signals.
- **Funnels:** View to cart, Cart to checkout, and funnel metrics.
- **Filters:** Date range and SKU filter.

---

## 8. Settings

**Purpose:** Notifications and technical maintenance tools.

**Features:**
- **Notifications:** Contacts (Add contact, Email, Phone, Label, Opt-out state). Event preferences (Low Stock, Out of Stock, Expiry Alert, Campaign Underperforming, Pricing Suggestion Ready, Inventory Suggestion Ready, Approval Pending, Order Paid, Customer Escalation, Daily Business Summary). Delivery channels (Dashboard/WebSocket, Browser Push, Email via Resend). Recent deliveries log and enable push option.
- **AI Maintenance:** Index Products, Index Knowledge, Clear chat history.
- **Market Data Maintenance:** Platform block/unblock, trigger scrape job, import demo data, run matching, confirm/reject match, manual competitor product link.

---

## 9. Docs

**Purpose:** Internal system documentation reference.

**Features:**
- Access to project architecture, data flow, API specs, and feature specs.

---

## 10. Ask AI

**Purpose:** RAG-enabled business assistant.

**Features:**
- **Chat Console:** Chat thread, user questions, AI answers, and source citations.
- **Chat Prompt:** Textarea and send functionality.
- **Chat Controls:** Clear history, Index Products, Index Knowledge.

---

## Public Storefront

**Purpose:** Customer-facing e-commerce application.

**Features:**
- **Pages:** Home page, Shop page, Category browsing, New arrivals section, Product detail page.
- **Shopping Flow:** Product search, Cart management, Checkout, Order confirmation.
- **Customer Accounts:** Login, Registration, Account dashboard, Order history.
- **Experience:** AI chat widget, Language switcher.
- **Tracking:** Campaign attribution tracking, Storefront analytics tracking.