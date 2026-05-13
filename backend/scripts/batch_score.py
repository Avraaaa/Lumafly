#!/usr/bin/env python
"""
Batch scoring + recommendation generation script.

Run:
    cd backend
    python scripts/batch_score.py [--shop-email EMAIL]

Scores all active products for a shop and fans out to the decision engine.
Can be triggered manually or via cron.
"""
import asyncio
import logging
import argparse
import os
import sys

# Allow running from /backend dir
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker
from sqlalchemy import select

from services.ingest.models import User, Product, Shop
from services.scoring.elasticity import score_product
from services.decision.engine import route

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("batch_score")


async def run_batch(shop_email: str | None = None):
    db_url = os.getenv("DATABASE_URL", "")
    engine = create_async_engine(db_url, echo=False)
    async_session = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with async_session() as db:
        # Fetch shops
        if shop_email:
            stmt = select(Shop).join(User, User.shop_id == Shop.id).where(User.email == shop_email)
        else:
            stmt = select(Shop)

        result = await db.execute(stmt)
        shops = result.scalars().all()

        if not shops:
            logger.warning("No shops found. Exiting.")
            return

        total_gen = 0
        total_skip = 0
        total_err = 0

        for shop in shops:
            logger.info(f"Processing shop: {shop.name} ({shop.id})")

            p_stmt = select(Product).where(
                Product.shop_id == shop.id,
                Product.is_active == True,
            )
            p_result = await db.execute(p_stmt)
            products = p_result.scalars().all()

            logger.info(f"  Found {len(products)} active products")

            for product in products:
                try:
                    score_result = score_product(
                        product_name=product.name,
                        sme_price=float(product.price),
                        category=product.category,
                    )
                    score_result["product_name"] = product.name
                    score_result["sme_price"] = float(product.price)
                    score_result["category"] = product.category

                    tier = score_result.get("tier", "safe")
                    logger.info(
                        f"  [{tier.upper()}] {product.name} | "
                        f"variance: {score_result.get('variance_pct', 0):+.1f}%"
                    )

                    rec = await route(
                        score_result=score_result,
                        product_id=str(product.id),
                        shop_id=str(shop.id),
                        db=db,
                    )

                    if rec:
                        logger.info(f"    → Generated {rec['type']} recommendation")
                        total_gen += 1
                    else:
                        total_skip += 1

                except Exception as e:
                    logger.error(f"    ✗ Failed for {product.name}: {e}")
                    total_err += 1

        logger.info(
            f"\nBatch complete — "
            f"Generated: {total_gen} | Skipped (safe): {total_skip} | Errors: {total_err}"
        )

    await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Batch score all shop products and generate recommendations")
    parser.add_argument("--shop-email", help="Limit to a specific shop by owner email", default=None)
    args = parser.parse_args()

    # Load .env
    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))

    asyncio.run(run_batch(shop_email=args.shop_email))
