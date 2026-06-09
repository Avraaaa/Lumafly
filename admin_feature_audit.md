# CloudCamp SME Intelligence Platform: Feature & Architecture Audit

This document provides a comprehensive audit of the features, user interface configurations, and code architecture of the **CloudCamp SME Intelligence Platform**. This analysis maps out the exact functionality available in the storefront and the admin dashboard, including its navigation tabs, administrative sub-sections, interactive tools, API calls, and the underlying file structure.

> [!NOTE]
> All references to the `luxe-retail` folder have been strictly excluded from this audit. The current codebase analysis focuses solely on the production-active application paths inside `frontend` and `backend`.

---

## 1. Storefront (Public-Facing) Features

The storefront (`frontend/app/(public)`) is the primary public-facing interface where customers browse products, manage their cart, checkout, and view their order history.

### Main Navigation Header (`StoreNavbar.tsx`)
The public-facing navigation menu contains the following paths and tabs:
- **Shop (`/shop`):** A paginated, searchable catalog of all active products. Supports sorting by price and name, search query filtering, and category selection.
- **Categories (`/#categories`):** Anchor link routing to the homepage category grid.
- **New Arrivals (`/#new-arrivals`):** Anchor link routing to the homepage new-arrivals product showcase.
- **Cart (`/cart`):** Sidebar/page displaying the current cart items, quantities, and subtotal.
- **My Account (`/account`):** Accessed by authenticated customers to manage profiles and view purchase history.
- **Authentication links:** Dynamic toggle showing "Sign In" (`/login`) and "Register" (`/register`) for guests, or "My Account" for logged-in users. Includes a direct path to the administrative login (`/admin/login`).
- **Language Switcher:** Toggle to switch locales between English (`en`) and Bengali (`bn`).

### Additional Storefront Components
- **Search Bar:** Collapsible search input in the navbar that triggers query tracking events and redirects to the `/shop` route with the query string.
- **Chat Widget (`ChatWidget.tsx`):** A floating AI-powered conversational shopping assistant that helps customers find products, answer specifications, and escalate queries to a human support agent (generating custom conversation flags in the admin panel).
- **Attribution & Tracking (`TrackStorefrontPage`):** Storefront visits and search queries are tracked and linked to active marketing campaigns via UTM parameters.

---

## 2. Admin Dashboard Layout & Sidebar Map

The Admin Dashboard is a multi-tenant sidebar application (`frontend/app/(admin)/admin/layout.tsx`) that enforces role-based access control. If a customer attempts to access `/admin/*` or if an unauthenticated user enters the admin area, they are redirected to `/admin/login` or `/`.

The sidebar maps out the **15 core admin navigation features**:

```mermaid
graph TD
    A[Admin Dashboard Sidebar] --> B[1. Dashboard]
    A --> C[2. Products]
    A --> D[3. Categories]
    A --> E[4. Orders]
    A --> F[5. Customers]
    A --> G[6. Inventory]
    A --> H[7. Pricing]
    A --> I[8. Marketing]
    A --> J[9. Finance]
    A --> K[10. AI Assistant]
    A --> L[11. Conversations]
    A --> M[12. Approvals]
    A --> N[13. Notifications]
    A --> O[14. Analytics]
    A --> P[15. Competitor Scraping]
```

---

## 3. Detailed Admin Dashboard Tab Audit

Below is a detailed breakdown of the tabs, administrative sub-sections, interactive tools, API calls, and file locations for each of the 15 admin pages.

### 1. Dashboard (`/admin/dashboard`)
*   **Purpose:** The central command center showing high-level business status, KPIs, system health metrics, and direct links to pending approvals.
*   **Sub-sections / Tabs:**
    - **KPI Metrics Ribbon:** Displays critical cards: Total Sales (৳), Active Orders Count, Average Order Value (AOV), Profit Margin, and Competitor Match Rate.
    - **System Alerts & Logs:** Real-time system operations logs showing database sync and API activity.
    - **AI Operational Insights:** An AI-generated summary panel with suggestions on urgent tasks.
*   **Interactive Elements:**
    - "Quick Action" buttons linking directly to the approvals queue.
    - View logs toggle.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/dashboard/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/analytics/`

### 2. Products (`/admin/products`)
*   **Purpose:** Inventory catalog management allowing staff to search, sort, update, import, and archive product listings.
*   **Sub-sections / Tabs:**
    - **Product Queue:** A data table supporting search and column sorting (Name, SKU, Price, Stock, Status).
    - **Product Creation (`/admin/products/new`):** Multi-tab form for adding a product.
    - **Product Details & Edit (`/admin/products/[id]/edit`):** Detailed product modifier page.
    - **Import Dialog (`ImportDialog`):** Interactive modal for bulk CSV/JSON catalog imports.
*   **Interactive Elements:**
    - Search field for title and SKU filtering.
    - "Archive" button to toggle product status (`is_active` to false).
    - Edit button linking to the update page.
    - Product detail redirect on click.
*   **Underlying File Structure:**
    - **Frontend pages:**
        - `frontend/app/(admin)/admin/products/page.tsx` (Catalog List)
        - `frontend/app/(admin)/admin/products/new/page.tsx` (Add Product)
        - `frontend/app/(admin)/admin/products/[id]/page.tsx` (Details)
        - `frontend/app/(admin)/admin/products/[id]/edit/page.tsx` (Edit Product Form)
    - **Frontend Components:** `frontend/components/admin/products/`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/products/` & `backend/services/catalog/`

### 3. Categories (`/admin/categories`)
*   **Purpose:** Catalog structure organization to group products.
*   **Sub-sections / Tabs:**
    - **Category Queue:** Single-view table with sorting by Name, Slug, and Sort Order.
    - **Category Form (`CategoryForm`):** A side drawer/modal for adding or editing a category. Supports entering names in English and Bangla (locale-aware fields).
*   **Interactive Elements:**
    - Filter search field.
    - Drawer trigger to "Add Category" or "Edit".
    - "Delete" button with a confirmation modal.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/categories/page.tsx`
    - **Frontend Components:** `frontend/components/admin/categories/CategoryForm.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/catalog/`

### 4. Orders (`/admin/orders`)
*   **Purpose:** Process incoming purchases, track status, handle fulfillment, and update payment information.
*   **Sub-sections / Tabs:**
    - **Order Queue:** Standard table filtered by order statuses using interactive status pills:
      - *All, Pending, Confirmed, Shipped, Delivered, Cancelled, Returned*.
    - **Order Detail Page (`/admin/orders/[id]`):** In-depth order viewer breaking down:
      - *Fulfillment Action Ribbon:* Dropdown selectors to transition Order Status (`pending` → `confirmed` → `shipped` → `delivered` → `cancelled` → `returned`) and Payment Status (`unpaid`, `paid`, `partial`, `refunded`).
      - *Customer Segment Profile Card:* Quick-view of customer lifetime value (LTV), segments, and contact info.
      - *Line Items Table:* List of items purchased, unit price, discounts, and total.
      - *Shipping Address Summary:* Formatted customer location details.
*   **Interactive Elements:**
    - Status pills for sorting and filtering.
    - Update Order Status and Payment Status dropdowns and buttons.
    - Tracking number inputs.
*   **Underlying File Structure:**
    - **Frontend pages:**
        - `frontend/app/(admin)/admin/orders/page.tsx` (List)
        - `frontend/app/(admin)/admin/orders/[id]/page.tsx` (Detail & Operations)
    - **Frontend Components:** `frontend/components/admin/store-format.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/orders.ts`
    - **Backend services:** `backend/services/orders/`

### 5. Customers (`/admin/customers`)
*   **Purpose:** CRM for customer relations, tracking spending behaviors, managing segments, and researching purchase histories.
*   **Sub-sections / Tabs:**
    - **CRM Queue:** List of registered customers filtered by system-identified segment pills:
      - *All, New, Repeat, High Value, At Risk, Churned*.
    - **Customer Detail Page (`/admin/customers/[id]`):** Account overview detailing customer metrics, order lists, addresses, and status history.
*   **Interactive Elements:**
    - "Segment" pills for filtering the CRM table.
    - Search input for name, email, or phone.
    - View customer link routing to profile cards.
*   **Underlying File Structure:**
    - **Frontend pages:**
        - `frontend/app/(admin)/admin/customers/page.tsx` (List)
        - `frontend/app/(admin)/admin/customers/[id]/page.tsx` (Detail Profile)
    - **Frontend API wrapper:** `frontend/lib/api/client.ts` (wrapper calls `customers.ts`)
    - **Backend services:** `backend/services/customers/`

### 6. Inventory (`/admin/inventory`)
*   **Purpose:** Real-time stock level monitoring, low-stock warnings, expiry metrics, and automated reorder alerts.
*   **Sub-sections / Tabs:**
    - **Inventory Health Ribbon:** KPI indicators showing count of Active, Out of Stock, Low Stock, Expired, Critical Expiry (≤7 days), Expiring Soon (8–30 days), and Watch list (31–60 days).
    - **AI Suggestions Panel:** Shows prioritized reorder intelligence alerts (e.g. Critical, High, Normal reorders).
    - **Low Stock Table:** Products below threshold, sorted by sales, views, and stock count.
    - **Expiring Products Table:** Tracks batch expiries showing days left, batch size, and views.
*   **Interactive Elements:**
    - "Generate Suggestions" button to trigger the backend AI reorder pipeline.
    - "Clear Suggestions" button.
    - Expand/Collapse toggles for tables.
    - Interactive links to approve suggestions inside Approvals.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/inventory/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/inventory/`

### 7. Pricing (`/admin/pricing`)
*   **Purpose:** Market pricing intelligence comparing system prices against scraped competitor listings, suggesting updates, and simulating margins.
*   **Sub-sections / Tabs:**
    - **Pricing Dashboard Layout (4 side-by-side modules):**
      - *Variance Scoring:* Tables matching system products with scraped Daraz/Pickaboo entries showing percentage discrepancies.
      - *Competitor Snapshots:* Price checks showing competitor high/low/average listings.
      - *Pricing Suggestions Panel:* AI RAG-generated recommendations with a direct button to write proposals to the Approvals queue.
      - *Margin Simulator:* Interactive input widgets calculating estimated revenues, net margins, and margin shifts when altering unit costs or sales prices.
*   **Interactive Elements:**
    - Suggestion queue approve/reject buttons.
    - Simulation input widgets (Unit Cost, Current Price, New Price, Quantity).
    - "Generate Suggestions" action.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/pricing/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/pricing/`

### 8. Marketing (`/admin/marketing`)
*   **Purpose:** Campaign creation, attribution tracking, AI-generated campaign strategies, and AI copy variants.
*   **Sub-sections / Tabs:**
    - **Marketing Queue:** List of campaigns filtered by status tabs:
      - *All, Draft, Active, Scheduled, Paused, Completed*.
    - **Campaign Suggestion Panel:** RAG-recommended campaigns generated by AI (budget, expected outcome, channels, affected products). Approving a suggestion inserts it directly as a Draft.
    - **Copy Generator Modal:** AI-suggested variations of marketing copy (Headline, Body, CTA) tailored for target channels (SMS, Facebook, WhatsApp).
    - **Fulfillment & Metrics Section:** View attribution analytics (CTR, conversions, revenue, ROAS, ROI) per campaign.
*   **Interactive Elements:**
    - "Generate Suggestions" button to run the AI marketing advisor.
    - Campaign details expander showing UTM links, attribution, and lift reports.
    - "Create Campaign" drawer/form.
    - Status changer selector (transitions from Draft → Active → Completed).
    - Copy to clipboard icons.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/marketing/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/marketing.ts`
    - **Backend services:** `backend/services/marketing/`

### 9. Finance (`/admin/finance`)
*   **Purpose:** High-level finance analytics displaying profitability reports, upcoming liabilities, cash flows, and P&L balances.
*   **Sub-sections / Tabs:**
    - **Finance Command Center (5 administrative cards/charts):**
      - *KPI Ribbon:* Total Revenue, Cost of Goods Sold (COGS), Gross Profit, Margin, and Operating Expenses.
      - *Profitability Analysis:* Direct product margin lists.
      - *Obligations Tracker:* Lists upcoming supplier invoices, rent, utility payments, and tax dates.
      - *Cash Flow Visualization:* Line graphs showcasing inflows vs. outflows.
      - *Profit & Loss Statement (P&L):* Tabular balance summary.
*   **Interactive Elements:**
    - Date range selection dropdown.
    - Tab triggers.
    - PDF exports (if configured).
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/finance/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/finance/`

### 10. AI Assistant (`/admin/assistant`)
*   **Purpose:** RAG-enabled chat console allowing owners to query their product catalogs, compare sales performance, and get business guidance.
*   **Sub-sections / Tabs:**
    - **Chat Interface:** Standard conversational thread with model speed tags.
    - **Embed Pipeline Tool:** Button to rebuild the vector database index (`triggerEmbedding`).
*   **Interactive Elements:**
    - Question input form.
    - "Index Products" action trigger.
    - "Clear History" button.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/assistant/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/ai/` & `backend/rag/`

### 11. Conversations (`/admin/conversations`)
*   **Purpose:** Live chat customer support manager that consolidates customer messages from the storefront chat widget.
*   **Sub-sections / Tabs:**
    - **Conversations Split-Pane:**
      - *Sidebar Inbox:* Active chat queues categorized by status tabs: *Active, Resolved, Escalated*.
      - *Chat Thread:* Scrolling history displaying AI responses, client queries, and admin overrides.
      - *Resolution Control Panel:* Actions to resolve/escalate chats and add categorical tags.
*   **Interactive Elements:**
    - Filters for status tabs.
    - Category tagging tags.
    - Input text area to reply.
    - Status changer switches.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/conversations/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/chat/`

### 12. Approvals (`/admin/approvals`)
*   **Purpose:** Human-in-the-loop review board where owners approve or reject suggestions from the AI systems (pricing suggestions, campaign structures, reorder tasks) before they take effect.
*   **Sub-sections / Tabs:**
    - **Approvals Queue:** Filterable logs grouped by status tabs:
      - *Pending, Approved, Rejected*.
    - **Module Filter:** Filter queue list by AI module (Pricing, Marketing, Inventory).
    - **Suggestion Details Modal (`DetailsRenderer`):** Layout changing to render specific metadata depending on the item type (campaign config, reorder count, pricing matrix).
*   **Interactive Elements:**
    - Individual checkmarks (Approve) and crosses (Reject) per item.
    - Bulk rejection toggle.
    - Detail modal trigger.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/approvals/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/approvals/`

### 13. Notifications (`/admin/notifications`)
*   **Purpose:** Alerting system that controls how and when notifications (e.g. low stock, pending approvals) are sent to staff.
*   **Sub-sections / Tabs:**
    - **Contacts Panel:** Panel to create and opt-out alert targets (email, mobile phone).
    - **Event Preference Matrix:** A table linking **10 events** (Low Stock, Out of Stock, Expiry Alert, Underperforming Campaign, Pricing Suggestion, Inventory Suggestion, Approval Pending, Order Paid, Customer Escalation, Daily Business Summary) to **4 delivery channels** (WebSocket, Browser Push, Email, Manual WhatsApp).
    - **Delivery Logs:** History showing dispatch times, recipients, statuses (Sent, Failed, Manual Action), and failure reasons.
*   **Interactive Elements:**
    - Trigger daily business summary test.
    - Send test notification trigger.
    - Register device for browser push permissions.
    - Toggle channel checkboxes in the preference table.
    - Form to add new alert contacts.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/notifications/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/notifications/`

### 14. Analytics (`/admin/analytics`)
*   **Purpose:** Deep analytics dashboard breaking down performance metrics, visitor actions, and chat behaviors.
*   **Sub-sections / Tabs:**
    - Contains **5 sub-tabs** inside the analytics page:
      1.  **Product Signals (Behavior):** Renders item click rates, search-to-detail conversions, and popular products.
      2.  **Sales Intelligence (Sales):** Revenue charts, conversion rate summaries, and average order value trends.
      3.  **Search Terms (Search):** Lists terms customers look up on the shop, showing search counts and exit rates.
      4.  **Chat Insights (Chat):** Shows AI chat widget metrics (escalation count, common keywords, AI resolve rates).
      5.  **Conversion Funnels (Funnels):** Visual bar representation tracking users from Homepage → Product Detail → Add to Cart → Checkout → Completed Order.
*   **Interactive Elements:**
    - Five tab navigation buttons.
    - Date range sliders.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/analytics/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts`
    - **Backend services:** `backend/services/analytics/`

### 15. Competitor Scraping (`/admin/scraping`)
*   **Purpose:** Ingests external product listings to monitor market pricing.
*   **Sub-sections / Tabs:**
    - Contains **4 sub-tabs** inside the page:
      1.  **Overview:** Lists platforms (Daraz, Pickaboo), connection statuses, and buttons to trigger manual scraping batches.
      2.  **Jobs:** Historical log of scrape jobs showing start times, platforms, products scanned, and completed statuses.
      3.  **Scraped Products:** A searchable list of all scraped competitor items (names, pricing, URLs, and image links).
      4.  **Matches:** Displays product matches identified by semantic embedding similarity between the catalog and crawled products, showing similarity scores.
*   **Interactive Elements:**
    - Scraper triggers.
    - Match confirmation and overrides.
    - Search fields.
*   **Underlying File Structure:**
    - **Frontend page:** `frontend/app/(admin)/admin/scraping/page.tsx`
    - **Frontend API wrapper:** `frontend/lib/api/client.ts` (wrappers link to `scraping.ts` and `matching.ts`)
    - **Backend services:** `backend/services/scraper/` and `backend/services/matching/`

---

## 4. Key Takeaways & Feature Summary Table

| Tab Name | Main Purpose | Core Sub-views/Sub-tabs | Key API Integrations |
| :--- | :--- | :--- | :--- |
| **Dashboard** | Business health snapshot | KPIs, System Logs, AI Insights | `listApprovals`, `listProducts` |
| **Products** | Inventory management | Queue list, Create Form, Edit View | `listProducts`, `archiveProduct` |
| **Categories** | Catalog classification | Table, Bengali/English Form | `listCategories`, `deleteCategory` |
| **Orders** | Fulfillment pipeline | Queue list, Detailed order review | `listOrders`, `updateOrderStatus` |
| **Customers** | CRM & customer history | Segment views, Profile summaries | `listCustomers`, `getCustomer` |
| **Inventory** | Stock & expiry logs | Health stats, Low stock list, Expiry tracker | `getLowStockProducts`, `getInventoryStatus` |
| **Pricing** | Competitor price variances | variance tables, Suggestion card, Margin Simulator | `listScrapedProducts`, `getPricingSuggestions` |
| **Marketing** | Campaigns & Copy generation | Campaign table, AI Copy variant dialog | `listCampaigns`, `generateCampaignCopy` |
| **Finance** | Profit, Liability, obligations | Profit analysis, Cash flow, P&L sheet | `listFinanceObligations`, `getFinanceSummary` |
| **AI Assistant** | Business advisor chat | RAG dialogue box, Embedding pipeline | `askBusinessQuestion`, `triggerEmbedding` |
| **Conversations** | Live customer support | Inbox list, tag selector, Chat feed | `listConversations`, `resolveConversation` |
| **Approvals** | AI review manager | Pending queue, Approved list, rejected list | `listApprovals`, `approveItem`, `rejectItem` |
| **Notifications** | Alerts configuration | Contacts builder, Preferred Matrix, Deliver logs | `listNotificationDeliveries`, `upsertNotificationPreference` |
| **Analytics** | Deep site stats | Product, Sales, Search, Chat, Funnel tabs | `getAnalyticsSummary`, `getFunnelMetrics` |
| **Scraping** | Crawl competitor info | Setup overview, Job history, Crawled list, Matches | `listScrapedProducts`, `listScraperJobs` |

---
