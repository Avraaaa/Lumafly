"""Analytics service layer — query functions for pricing, marketing, and inventory engines.

All callers should use these functions rather than writing their own analytics_events queries.
Revenue is always sourced from the orders table, never from analytics events.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def get_product_behavior_signals(
    db: AsyncSession,
    shop_id: UUID,
    product_id: UUID,
    days: int = 30,
) -> dict[str, Any]:
    """Return funnel signals for a single product from analytics events.

    Revenue/sales counts come from the orders table (source of truth), not events.
    """
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = await db.execute(
        text("""
            SELECT
                event_type,
                COUNT(*)::int AS cnt
            FROM analytics_events
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND product_id = CAST(:product_id AS uuid)
              AND event_type IN ('product_view', 'add_to_cart', 'checkout_started')
              AND created_at >= :since
            GROUP BY event_type
        """),
        {"shop_id": str(shop_id), "product_id": str(product_id), "since": since},
    )
    counts: dict[str, int] = {row["event_type"]: row["cnt"] for row in rows.mappings().all()}

    views = counts.get("product_view", 0)
    carts = counts.get("add_to_cart", 0)
    checkouts = counts.get("checkout_started", 0)

    return {
        "product_id": str(product_id),
        "days": days,
        "views": views,
        "add_to_cart": carts,
        "checkout_started": checkouts,
        "view_to_cart_rate": round(carts / views, 4) if views > 0 else None,
        "cart_to_checkout_rate": round(checkouts / carts, 4) if carts > 0 else None,
    }


async def get_high_view_low_sale_products(
    db: AsyncSession,
    shop_id: UUID,
    days: int = 30,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Products with above-average views but below-average sales — possible friction."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = await db.execute(
        text("""
            WITH view_counts AS (
                SELECT
                    product_id,
                    COUNT(*)::int AS views
                FROM analytics_events
                WHERE shop_id = CAST(:shop_id AS uuid)
                  AND event_type = 'product_view'
                  AND product_id IS NOT NULL
                  AND created_at >= :since
                GROUP BY product_id
            ),
            avg_stats AS (
                SELECT
                    AVG(views) AS avg_views
                FROM view_counts
            )
            SELECT
                vc.product_id::text,
                vc.views,
                p.name,
                p.price::float,
                p.sales_count,
                p.stock_qty,
                p.rating::float
            FROM view_counts vc
            JOIN avg_stats ON TRUE
            JOIN products p ON p.id = vc.product_id
            WHERE vc.views > avg_stats.avg_views * 1.5
              AND p.sales_count < (
                  SELECT AVG(sales_count) * 0.5 FROM products
                  WHERE shop_id = CAST(:shop_id AS uuid) AND is_active = TRUE
              )
              AND p.shop_id = CAST(:shop_id AS uuid)
              AND p.is_active = TRUE
            ORDER BY vc.views DESC
            LIMIT :limit
        """),
        {"shop_id": str(shop_id), "since": since, "limit": limit},
    )
    return [dict(row) for row in rows.mappings().all()]


async def get_low_view_high_rating_products(
    db: AsyncSession,
    shop_id: UUID,
    days: int = 30,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Well-rated products that aren't getting traffic — discovery opportunity."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = await db.execute(
        text("""
            WITH view_counts AS (
                SELECT
                    product_id,
                    COUNT(*)::int AS views
                FROM analytics_events
                WHERE shop_id = CAST(:shop_id AS uuid)
                  AND event_type = 'product_view'
                  AND product_id IS NOT NULL
                  AND created_at >= :since
                GROUP BY product_id
            ),
            avg_views AS (
                SELECT COALESCE(AVG(views), 0) AS val FROM view_counts
            )
            SELECT
                p.id::text AS product_id,
                COALESCE(vc.views, 0) AS views,
                p.name,
                p.price::float,
                p.sales_count,
                p.rating::float
            FROM products p
            LEFT JOIN view_counts vc ON vc.product_id = p.id
            CROSS JOIN avg_views
            WHERE p.shop_id = CAST(:shop_id AS uuid)
              AND p.is_active = TRUE
              AND p.rating >= 4.0
              AND (avg_views.val = 0 OR COALESCE(vc.views, 0) < GREATEST(avg_views.val * 0.5, 1))
            ORDER BY p.rating DESC, COALESCE(vc.views, 0) ASC
            LIMIT :limit
        """),
        {"shop_id": str(shop_id), "since": since, "limit": limit},
    )
    return [dict(row) for row in rows.mappings().all()]


async def get_top_search_terms(
    db: AsyncSession,
    shop_id: UUID,
    days: int = 30,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Most-searched queries extracted from analytics_events.metadata->>'query'."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = await db.execute(
        text("""
            SELECT
                metadata->>'query' AS query,
                COUNT(*)::int AS count
            FROM analytics_events
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND event_type = 'search'
              AND metadata->>'query' IS NOT NULL
              AND created_at >= :since
            GROUP BY metadata->>'query'
            ORDER BY count DESC
            LIMIT :limit
        """),
        {"shop_id": str(shop_id), "since": since, "limit": limit},
    )
    return [{"query": row["query"], "count": row["count"]} for row in rows.mappings().all()]


async def get_chat_feature_topics_by_sku(
    db: AsyncSession,
    shop_id: UUID,
    sku: str | None = None,
    days: int = 30,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Most-asked feature topics from chat messages, optionally filtered by SKU.

    Uses chat_messages.metadata_json->'features'->'feature_topics' populated by
    extract_chat_features() when customers send messages.
    """
    since = datetime.now(timezone.utc) - timedelta(days=days)

    # SKU filter: match context_sku or primary_sku stored in context metadata
    sku_filter = ""
    params: dict[str, Any] = {"shop_id": str(shop_id), "since": since, "limit": limit}
    if sku:
        sku_filter = """
            AND (
                m.metadata->'context'->>'context_sku' = :sku
                OR m.metadata->'context'->>'primary_sku' = :sku
                OR :sku = ANY(
                    ARRAY(SELECT jsonb_array_elements_text(
                        COALESCE(m.metadata->'features'->'mentioned_skus', '[]'::jsonb)
                    ))
                )
            )
        """
        params["sku"] = sku.upper()

    rows = await db.execute(
        text(f"""
            SELECT
                COALESCE(
                    m.metadata->'context'->>'context_sku',
                    m.metadata->'context'->>'primary_sku'
                ) AS sku,
                topic,
                COUNT(*)::int AS count
            FROM chat_conversations c
            JOIN chat_messages m ON m.conversation_id = c.id
            JOIN LATERAL jsonb_array_elements_text(
                COALESCE(m.metadata->'features'->'feature_topics', '[]'::jsonb)
            ) AS t(topic) ON TRUE
            WHERE c.shop_id = CAST(:shop_id AS uuid)
              AND m.role = 'customer'
              AND m.created_at >= :since
              {sku_filter}
            GROUP BY sku, topic
            ORDER BY count DESC, sku NULLS LAST
            LIMIT :limit
        """),
        params,
    )
    return [{"sku": row["sku"], "topic": row["topic"], "count": row["count"]} for row in rows.mappings().all()]


async def get_add_to_cart_conversion(
    db: AsyncSession,
    shop_id: UUID,
    days: int = 30,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Add-to-cart → checkout_started conversion rate per product."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = await db.execute(
        text("""
            SELECT
                ae.product_id::text,
                p.name,
                COUNT(*) FILTER (WHERE ae.event_type = 'add_to_cart')::int AS carts,
                COUNT(*) FILTER (WHERE ae.event_type = 'checkout_started')::int AS checkouts,
                COUNT(*) FILTER (WHERE ae.event_type = 'product_view')::int AS views
            FROM analytics_events ae
            LEFT JOIN products p ON p.id = ae.product_id
            WHERE ae.shop_id = CAST(:shop_id AS uuid)
              AND ae.product_id IS NOT NULL
              AND ae.event_type IN ('product_view', 'add_to_cart', 'checkout_started')
              AND ae.created_at >= :since
            GROUP BY ae.product_id, p.name
            HAVING COUNT(*) FILTER (WHERE ae.event_type = 'add_to_cart') > 0
            ORDER BY carts DESC
            LIMIT :limit
        """),
        {"shop_id": str(shop_id), "since": since, "limit": limit},
    )
    results = []
    for row in rows.mappings().all():
        carts = row["carts"]
        checkouts = row["checkouts"]
        views = row["views"]
        results.append({
            "product_id": row["product_id"],
            "name": row["name"],
            "views": views,
            "add_to_cart": carts,
            "checkout_started": checkouts,
            "view_to_cart_rate": round(carts / views, 4) if views > 0 else None,
            "cart_to_checkout_rate": round(checkouts / carts, 4) if carts > 0 else None,
        })
    return results


async def get_frequently_bought_products(
    db: AsyncSession,
    shop_id: UUID,
    days: int = 30,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Products appearing most often in paid, non-cancelled orders within the window.

    Source of truth: order_items + orders (not analytics events).
    """
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = await db.execute(
        text("""
            SELECT
                oi.product_id::text,
                p.name,
                p.price::float,
                p.sku,
                SUM(oi.quantity)::int AS units_sold,
                COUNT(DISTINCT oi.order_id)::int AS order_count
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            JOIN products p ON p.id = oi.product_id
            WHERE o.shop_id = CAST(:shop_id AS uuid)
              AND o.payment_status = 'paid'
              AND o.status NOT IN ('cancelled', 'returned')
              AND o.created_at >= :since
              AND oi.product_id IS NOT NULL
            GROUP BY oi.product_id, p.name, p.price, p.sku
            ORDER BY units_sold DESC
            LIMIT :limit
        """),
        {"shop_id": str(shop_id), "since": since, "limit": limit},
    )
    return [dict(row) for row in rows.mappings().all()]


async def get_recent_sales_by_product(
    db: AsyncSession,
    shop_id: UUID,
    limit: int = 50,
) -> list[dict[str, Any]]:
    """Compute accurate 7-day and 30-day sales counts directly from orders.

    Use this for analytics reporting. The product.recent_sales_7d / recent_sales_30d
    columns are updated at checkout for quick access but can drift over rolling windows;
    this function is always accurate.
    """
    now = datetime.now(timezone.utc)
    since_7d = now - timedelta(days=7)
    since_30d = now - timedelta(days=30)

    rows = await db.execute(
        text("""
            SELECT
                oi.product_id::text,
                p.name,
                p.sku,
                SUM(oi.quantity) FILTER (WHERE o.created_at >= :since_7d)::int AS sales_7d,
                SUM(oi.quantity) FILTER (WHERE o.created_at >= :since_30d)::int AS sales_30d
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            JOIN products p ON p.id = oi.product_id
            WHERE o.shop_id = CAST(:shop_id AS uuid)
              AND o.payment_status = 'paid'
              AND o.status NOT IN ('cancelled', 'returned')
              AND o.created_at >= :since_30d
              AND oi.product_id IS NOT NULL
            GROUP BY oi.product_id, p.name, p.sku
            ORDER BY sales_30d DESC
            LIMIT :limit
        """),
        {"shop_id": str(shop_id), "since_7d": since_7d, "since_30d": since_30d, "limit": limit},
    )
    return [dict(row) for row in rows.mappings().all()]


async def get_customer_segment_behavior(
    db: AsyncSession,
    shop_id: UUID,
    days: int = 30,
) -> list[dict[str, Any]]:
    """Event breakdown by customer segment (new / repeat / high_value)."""
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = await db.execute(
        text("""
            SELECT
                COALESCE(cu.segment, 'anonymous') AS segment,
                ae.event_type,
                COUNT(*)::int AS count
            FROM analytics_events ae
            LEFT JOIN customers cu ON cu.id = ae.customer_id
            WHERE ae.shop_id = CAST(:shop_id AS uuid)
              AND ae.created_at >= :since
            GROUP BY COALESCE(cu.segment, 'anonymous'), ae.event_type
            ORDER BY segment, count DESC
        """),
        {"shop_id": str(shop_id), "since": since},
    )
    return [dict(row) for row in rows.mappings().all()]
