"""One-shot script to run database/sync_order_aggregates.sql via asyncpg."""
import asyncio
import asyncpg

DB_URL = "postgresql://postgres.kpyywhvrwkbxeioexpla:+3%23%248FW2*r9Jud%2B@aws-1-ap-northeast-1.pooler.supabase.com:6543/postgres"

STATEMENTS = [
    # 1. Customer aggregates
    """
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
    WHERE c.id = sub.customer_id
    """,

    # 2. Product sales counts + stock adjustment
    """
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
    WHERE p.id = sub.product_id
    """,
]

DIAGNOSTIC = """
    SELECT COUNT(*) AS orphan_order_items
    FROM order_items oi
    LEFT JOIN products p ON p.id = oi.product_id
    WHERE oi.product_id IS NOT NULL AND p.id IS NULL
"""


async def main() -> None:
    conn = await asyncpg.connect(DB_URL)
    try:
        orphans = await conn.fetchval(DIAGNOSTIC)
        print(f"Diagnostic — order_items with no matching product: {orphans}")
        if orphans and orphans > 0:
            print("  WARNING: those rows won't contribute to sales_count")

        for i, stmt in enumerate(STATEMENTS, 1):
            tag = await conn.execute(stmt)
            print(f"Statement {i}: {tag}")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
