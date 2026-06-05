"""Scraper Week 17: add scraped fields to competitor_products, add shop/query/category/triggered_by to scrape_jobs, add blocked status."""

from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision: str = "20260605_0008"
down_revision: Union[str, None] = "20260605_0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # competitor_products: add scraped structured fields
    op.add_column("competitor_products", sa.Column("brand", sa.String(200), nullable=True))
    op.add_column("competitor_products", sa.Column("category", sa.String(200), nullable=True))
    op.add_column("competitor_products", sa.Column("price", sa.Numeric(12, 2), nullable=True))
    op.add_column("competitor_products", sa.Column("original_price", sa.Numeric(12, 2), nullable=True))
    op.add_column("competitor_products", sa.Column("discount_percentage", sa.Numeric(5, 2), nullable=True))
    op.add_column("competitor_products", sa.Column("stock_status", sa.String(30), nullable=True))
    op.add_column("competitor_products", sa.Column("rating", sa.Numeric(3, 2), nullable=True))
    op.add_column("competitor_products", sa.Column("review_count", sa.Integer(), server_default="0", nullable=False))
    op.add_column("competitor_products", sa.Column("sold_count", sa.Integer(), nullable=True))
    op.add_column("competitor_products", sa.Column("image_url", sa.String(1000), nullable=True))
    op.add_column("competitor_products", sa.Column("scraped_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("competitor_products", sa.Column("raw_payload", JSONB(), nullable=True))

    # Upsert index: (platform_id, external_url)
    op.create_index(
        "idx_competitor_products_platform_url",
        "competitor_products",
        ["platform_id", "external_url"],
    )

    # scrape_jobs: add shop context, query/category, triggered_by
    op.add_column("scrape_jobs", sa.Column(
        "shop_id", UUID(as_uuid=True),
        sa.ForeignKey("shops.id", ondelete="SET NULL"),
        nullable=True,
    ))
    op.add_column("scrape_jobs", sa.Column(
        "triggered_by", UUID(as_uuid=True),
        sa.ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    ))
    op.add_column("scrape_jobs", sa.Column("query", sa.String(500), nullable=True))
    op.add_column("scrape_jobs", sa.Column("category", sa.String(200), nullable=True))

    # Widen the status CHECK to include 'blocked'.
    # The original constraint was created inline (no explicit name), so PostgreSQL
    # auto-named it (e.g. scrape_jobs_status_check). We find and drop it dynamically.
    op.execute("""
        DO $$
        DECLARE cname text;
        BEGIN
            SELECT conname INTO cname
            FROM pg_constraint
            WHERE conrelid = 'scrape_jobs'::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%status%';
            IF cname IS NOT NULL THEN
                EXECUTE 'ALTER TABLE scrape_jobs DROP CONSTRAINT ' || quote_ident(cname);
            END IF;
        END $$;
    """)
    op.create_check_constraint(
        "ck_scrape_jobs_status",
        "scrape_jobs",
        "status IN ('pending', 'running', 'completed', 'failed', 'blocked')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_scrape_jobs_status", "scrape_jobs", type_="check")
    op.create_check_constraint(
        "ck_scrape_jobs_status_v1",
        "scrape_jobs",
        "status IN ('pending', 'running', 'completed', 'failed')",
    )

    op.drop_column("scrape_jobs", "category")
    op.drop_column("scrape_jobs", "query")
    op.drop_column("scrape_jobs", "triggered_by")
    op.drop_column("scrape_jobs", "shop_id")

    op.drop_index("idx_competitor_products_platform_url", table_name="competitor_products")
    op.drop_column("competitor_products", "raw_payload")
    op.drop_column("competitor_products", "scraped_at")
    op.drop_column("competitor_products", "image_url")
    op.drop_column("competitor_products", "sold_count")
    op.drop_column("competitor_products", "review_count")
    op.drop_column("competitor_products", "rating")
    op.drop_column("competitor_products", "stock_status")
    op.drop_column("competitor_products", "discount_percentage")
    op.drop_column("competitor_products", "original_price")
    op.drop_column("competitor_products", "price")
    op.drop_column("competitor_products", "category")
    op.drop_column("competitor_products", "brand")
