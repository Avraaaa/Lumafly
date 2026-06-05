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
              AND COALESCE(vc.views, 0) < avg_views.val * 0.5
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
                m.metadata_json->'context'->>'context_sku' = :sku
                OR m.metadata_json->'context'->>'primary_sku' = :sku
                OR :sku = ANY(
                    ARRAY(SELECT jsonb_array_elements_text(
                        COALESCE(m.metadata_json->'features'->'mentioned_skus', '[]'::jsonb)
                    ))
                )
            )
        """
        params["sku"] = sku.upper()

    rows = await db.execute(
        text(f"""
            SELECT
                topic,
                COUNT(*)::int AS count
            FROM chat_conversations c
            JOIN chat_messages m ON m.conversation_id = c.id
            JOIN LATERAL jsonb_array_elements_text(
                COALESCE(m.metadata_json->'features'->'feature_topics', '[]'::jsonb)
            ) AS t(topic) ON TRUE
            WHERE c.shop_id = CAST(:shop_id AS uuid)
              AND m.role = 'customer'
              AND m.created_at >= :since
              {sku_filter}
            GROUP BY topic
            ORDER BY count DESC
            LIMIT :limit
        """),
        params,
    )
    return [{"topic": row["topic"], "count": row["count"]} for row in rows.mappings().all()]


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
                product_id::text,
                COUNT(*) FILTER (WHERE event_type = 'add_to_cart')::int AS carts,
                COUNT(*) FILTER (WHERE event_type = 'checkout_started')::int AS checkouts,
                COUNT(*) FILTER (WHERE event_type = 'product_view')::int AS views
            FROM analytics_events
            WHERE shop_id = CAST(:shop_id AS uuid)
              AND product_id IS NOT NULL
              AND event_type IN ('product_view', 'add_to_cart', 'checkout_started')
              AND created_at >= :since
            GROUP BY product_id
            HAVING COUNT(*) FILTER (WHERE event_type = 'add_to_cart') > 0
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
            "views": views,
            "add_to_cart": carts,
            "checkout_started": checkouts,
            "view_to_cart_rate": round(carts / views, 4) if views > 0 else None,
            "cart_to_checkout_rate": round(checkouts / carts, 4) if carts > 0 else None,
        })
    return results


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
