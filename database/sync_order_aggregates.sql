-- Run this once in the Supabase SQL Editor after importing orders/order_items/customers via CSV.
-- It re-derives the aggregate fields that the checkout API normally updates as side-effects.

-- 1. Recalculate customer aggregate stats from actual orders
UPDATE customers c
SET
    total_orders      = sub.order_count,
    lifetime_value    = sub.total_revenue,
    first_purchase_at = sub.first_order,
    last_purchase_at  = sub.last_order,
    segment = CASE
        WHEN sub.total_revenue >= 10000 THEN 'high_value'
        WHEN sub.order_count   >= 2     THEN 'repeat'
        ELSE 'new'
    END
FROM (
    SELECT
        customer_id,
        COUNT(*)        AS order_count,
        SUM(total)      AS total_revenue,
        MIN(created_at) AS first_order,
        MAX(created_at) AS last_order
    FROM orders
    WHERE customer_id IS NOT NULL
    GROUP BY customer_id
) sub
WHERE c.id = sub.customer_id;

-- 2. Backfill product sales counts and adjust stock from order_items.
-- No status filter: the checkout service increments sales counts on creation regardless of status.
-- recent_sales_7d / recent_sales_30d are computed relative to NOW() at run time.
--
-- stock_qty logic (pre-import baseline = current stock_qty, never touched by the previous sync):
--   post_decrement = stock_qty - total_sold
--   post_decrement < 0   → random 1–15   (went negative; replenishment scenario)
--   post_decrement > 10  → random 20–40  (healthy remaining stock; add realistic buffer)
--   0 ≤ post_decrement ≤ 10 → random 13–28 (low but viable stock)
--
-- DIAGNOSTIC: run this first to check product_id integrity.
-- If it returns > 0, order_items reference products that don't exist — sales_count won't sync for those rows.
-- SELECT COUNT(*) FROM order_items oi
-- LEFT JOIN products p ON p.id = oi.product_id
-- WHERE oi.product_id IS NOT NULL AND p.id IS NULL;

-- Only products that appear in order_items are updated; products with no sales are left unchanged.
UPDATE products p
SET
    sales_count      = COALESCE(sub.total_qty, 0),
    recent_sales_7d  = COALESCE(sub.qty_7d,    0),
    recent_sales_30d = COALESCE(sub.qty_30d,   0),
    stock_qty = CASE
        WHEN (p.stock_qty - COALESCE(sub.total_qty, 0)) < 0
            THEN floor(random() * 15 + 1)::int
        WHEN (p.stock_qty - COALESCE(sub.total_qty, 0)) > 10
            THEN floor(random() * 21 + 20)::int
        ELSE
            floor(random() * 16 + 13)::int
    END
FROM (
    SELECT
        oi.product_id,
        SUM(oi.quantity)                                                            AS total_qty,
        SUM(oi.quantity) FILTER (WHERE o.created_at >= NOW() - INTERVAL '7 days')  AS qty_7d,
        SUM(oi.quantity) FILTER (WHERE o.created_at >= NOW() - INTERVAL '30 days') AS qty_30d
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE oi.product_id IS NOT NULL
    GROUP BY oi.product_id
) sub
WHERE p.id = sub.product_id;
