# Week 7-8 Store, Orders, and Customers Merge Plan

## Status

- Backend batch 1: completed.
- Frontend cart, checkout UI, purchase confirmation, admin order UI, and admin customer UI: remaining work.
- Public purchase history lookup by email/phone: skipped because it can leak customer orders.
- Authenticated customer purchase history: skipped for now because the current public customer login/profile flow is not established enough to safely expose it.

## Backend Batch 1 Implemented

- Added order Pydantic schemas for checkout requests, order list/detail responses, order item snapshots, customer summaries, and status updates.
- Added customer Pydantic schemas for customer list/detail responses, segment summaries, and admin customer order history.
- Added order service helpers to validate shops, products, quantities, active status, and stock; compute server-side subtotal/tax/shipping/total; generate collision-resistant order numbers; create orders and order item snapshots; decrement stock; increment `sales_count`; and create/update customer metrics.
- Added customer service helpers for admin customer listing, detail lookup, segment summaries, and customer order history.
- No migrations were added because the current schema already includes `orders`, `order_items`, `customers`, customer metrics, order status/payment status, and product stock/sales fields.

## Endpoints Implemented

- `POST /api/orders/checkout`
  - Public guest checkout.
  - Requires valid `shop_id`.
  - Never trusts client-side prices.
  - Validates active products, positive quantities, duplicate items, and stock.

- `GET /api/orders`
  - Admin order list.
  - Allows `owner`, `staff`, and `viewer`.
  - Scoped to `current_user.shop_id`.
  - Supports `status`, `search`, `limit`, and `offset`.

- `GET /api/orders/{order_id}`
  - Admin order detail with line items.
  - Allows `owner`, `staff`, and `viewer`.
  - Scoped to `current_user.shop_id`.

- `PUT /api/orders/{order_id}/status`
  - Admin order status mutation.
  - Allows `owner` and `staff`.
  - Scoped to `current_user.shop_id`.
  - Validates status against the existing schema values.

- `GET /api/customers`
  - Admin customer list.
  - Allows `owner`, `staff`, and `viewer`.
  - Scoped to `current_user.shop_id`.
  - Supports `search`, `segment`, `limit`, and `offset`.

- `GET /api/customers/segments`
  - Admin customer segment summaries.
  - Allows `owner`, `staff`, and `viewer`.
  - Scoped to `current_user.shop_id`.

- `GET /api/customers/{customer_id}`
  - Admin customer detail.
  - Allows `owner`, `staff`, and `viewer`.
  - Scoped to `current_user.shop_id`.

- `GET /api/customers/{customer_id}/orders`
  - Admin customer order history.
  - Allows `owner`, `staff`, and `viewer`.
  - Scoped to `current_user.shop_id`.

## Assumptions

- Guest checkout is acceptable because the current storefront/catalog is public and unauthenticated.
- Customer records are created/updated by `(shop_id, email)` only when checkout includes an email.
- Checkout without email can still create an order, but it will not create a customer profile.
- Tax and shipping are returned as `0.00`; the existing `orders` table has `tax_amount` but no shipping column.
- Payment integration is not part of this batch; checkout creates orders with `payment_status = "unpaid"`.
- Segment defaults are `new`, `repeat`, and `high_value`; `at_risk` and `churned` remain for future churn logic.
- High-value threshold is BDT 10,000 lifetime value.

## Remaining Work

- Frontend cart state, cart page, checkout page, and confirmation screen.
- Admin Orders and Customers pages.
- Safe authenticated customer purchase history after the app has a clear customer auth/profile model.
- Optional finance integration from orders in a later batch.
- End-to-end checkout and admin workflow tests after frontend implementation.
