from __future__ import annotations

import asyncio
import json
from pathlib import Path

import asyncpg


SKU = "DARAZ-529639153"


def load_env() -> dict[str, str]:
    values: dict[str, str] = {}
    for line in Path("backend/.env").read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


async def main() -> None:
    dsn = load_env()["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")
    conn = await asyncpg.connect(dsn)
    try:
        before = await conn.fetch(
            """
            SELECT
                m.id::text AS id,
                COALESCE(
                    m.metadata->'context'->>'context_sku',
                    m.metadata->'context'->>'primary_sku'
                ) AS sku,
                m.metadata->'features'->'feature_topics' AS topics,
                m.metadata->'features'->'mentioned_skus' AS mentioned_skus,
                left(m.content, 120) AS content
            FROM chat_conversations c
            JOIN chat_messages m ON m.conversation_id = c.id
            WHERE m.role = 'customer'
              AND m.metadata->'features'->'feature_topics' ? 'color'
              AND COALESCE(
                    m.metadata->'context'->>'context_sku',
                    m.metadata->'context'->>'primary_sku'
                  ) IS NULL
            ORDER BY m.created_at DESC
            LIMIT 20
            """
        )
        print("BEFORE", json.dumps([dict(row) for row in before], default=str))

        updated = await conn.fetch(
            """
            UPDATE chat_messages AS m
            SET metadata =
                jsonb_set(
                    jsonb_set(
                        COALESCE(m.metadata, '{}'::jsonb),
                        '{context,context_sku}',
                        to_jsonb($1::text),
                        true
                    ),
                    '{features,mentioned_skus}',
                    CASE
                        WHEN COALESCE(m.metadata->'features'->'mentioned_skus', '[]'::jsonb) ? $1
                            THEN COALESCE(m.metadata->'features'->'mentioned_skus', '[]'::jsonb)
                        ELSE COALESCE(m.metadata->'features'->'mentioned_skus', '[]'::jsonb) || to_jsonb(ARRAY[$1::text])
                    END,
                    true
                )
            FROM chat_conversations AS c
            WHERE m.conversation_id = c.id
              AND m.role = 'customer'
              AND m.metadata->'features'->'feature_topics' ? 'color'
              AND COALESCE(
                    m.metadata->'context'->>'context_sku',
                    m.metadata->'context'->>'primary_sku'
                  ) IS NULL
            RETURNING m.id::text AS id,
                      m.metadata->'context'->>'context_sku' AS context_sku,
                      m.metadata->'features'->'mentioned_skus' AS mentioned_skus
            """,
            SKU,
        )
        print("UPDATED", json.dumps([dict(row) for row in updated], default=str))
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
