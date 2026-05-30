import asyncio
import os
import sys
import uuid
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from backend.config import get_settings
from backend.models.product import Category, Product, ProductImage
from backend.models.shop import Shop


FRONTEND_ENV = Path(__file__).resolve().parents[2] / "frontend" / ".env.local"


@dataclass(frozen=True)
class DemoCategory:
    name: str
    slug: str
    sort_order: int


@dataclass(frozen=True)
class DemoProduct:
    category_slug: str
    sku: str
    name: str
    price: str
    previous_price: str | None
    cost_price: str
    stock_qty: int
    description: str
    unit: str
    weight: str | None
    tags: list[str]
    image_url: str


CATEGORIES = [
    DemoCategory("Grocery & Staples", "grocery-staples", 10),
    DemoCategory("Fashion & Accessories", "fashion-accessories", 20),
    DemoCategory("Electronics", "electronics", 30),
    DemoCategory("Home & Living", "home-living", 40),
    DemoCategory("Beauty & Personal Care", "beauty-personal-care", 50),
    DemoCategory("Baby & Kids", "baby-kids", 60),
    DemoCategory("Sports & Outdoors", "sports-outdoors", 70),
    DemoCategory("Office & Stationery", "office-stationery", 80),
]


PRODUCTS = [
    DemoProduct("grocery-staples", "DEMO-GRO-001", "Premium Basmati Rice 5kg", "745", "820", "540", 80, "Long-grain aromatic basmati rice for everyday family meals.", "bag", "5.00", ["rice", "staple", "grocery"], "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("grocery-staples", "DEMO-GRO-002", "Cold Pressed Mustard Oil 1L", "230", "260", "160", 72, "Bold, pure mustard oil for traditional Bangladeshi cooking.", "bottle", "1.00", ["oil", "cooking", "grocery"], "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("grocery-staples", "DEMO-GRO-003", "Organic Red Lentils 1kg", "145", "170", "98", 125, "Clean masoor dal with fast cooking texture and rich protein.", "packet", "1.00", ["lentils", "protein", "organic"], "https://images.unsplash.com/photo-1515543904379-3d757afe72e4?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("grocery-staples", "DEMO-GRO-004", "Artisan Mango Pickle 400g", "180", "220", "112", 45, "Small-batch mango pickle with mustard, chili, and aromatic spices.", "jar", "0.40", ["pickle", "condiment", "artisan"], "https://images.unsplash.com/photo-1604909052743-94e838986d24?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("grocery-staples", "DEMO-GRO-005", "Premium Green Tea 100g", "310", "350", "205", 60, "Whole-leaf green tea with a smooth, fresh finish.", "box", "0.10", ["tea", "beverage", "wellness"], "https://images.unsplash.com/photo-1564890369478-c89ca6d9cde9?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("fashion-accessories", "DEMO-FAS-001", "Minimal Cotton Kurti", "1250", "1490", "760", 34, "Breathable cotton kurti with a clean modern silhouette.", "piece", None, ["fashion", "cotton", "kurti"], "https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("fashion-accessories", "DEMO-FAS-002", "Leather Crossbody Bag", "2390", "2850", "1480", 28, "Structured everyday crossbody bag with premium metal hardware.", "piece", None, ["bag", "leather", "accessory"], "https://images.unsplash.com/photo-1594223274512-ad4803739b7c?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("fashion-accessories", "DEMO-FAS-003", "Classic Canvas Sneakers", "1890", "2200", "1160", 52, "Lightweight canvas sneakers made for daily city movement.", "pair", None, ["sneakers", "footwear", "casual"], "https://images.unsplash.com/photo-1549298916-b41d501d3772?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("fashion-accessories", "DEMO-FAS-004", "Silk Blend Scarf", "890", "1050", "520", 40, "Soft silk blend scarf with a polished seasonal print.", "piece", None, ["scarf", "silk", "accessory"], "https://images.unsplash.com/photo-1601924994987-69e26d50dc26?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("fashion-accessories", "DEMO-FAS-005", "Stainless Steel Watch", "3490", "3990", "2200", 22, "Slim stainless steel watch with a clean analog dial.", "piece", None, ["watch", "accessory", "premium"], "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("electronics", "DEMO-ELE-001", "Wireless Bluetooth Earbuds", "2990", "3490", "1850", 44, "Compact earbuds with deep bass, touch controls, and charging case.", "set", None, ["audio", "wireless", "electronics"], "https://images.unsplash.com/photo-1606220945770-b5b6c2c55bf1?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("electronics", "DEMO-ELE-002", "Fast Charging Power Bank 10000mAh", "2190", "2550", "1360", 58, "Slim power bank with USB-C input and dual-output charging.", "piece", None, ["power-bank", "charging", "mobile"], "https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("electronics", "DEMO-ELE-003", "Smart LED Desk Lamp", "1650", "1900", "980", 36, "Dimmable LED lamp with touch controls for work and reading.", "piece", None, ["lamp", "smart", "workspace"], "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("electronics", "DEMO-ELE-004", "Portable Bluetooth Speaker", "2790", "3200", "1750", 31, "Water-resistant speaker with rich sound and all-day battery life.", "piece", None, ["speaker", "bluetooth", "audio"], "https://images.unsplash.com/photo-1545454675-3531b543be5d?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("electronics", "DEMO-ELE-005", "USB-C Hub 6-in-1", "2450", "2850", "1500", 47, "Multiport hub with HDMI, USB, card reader, and fast data transfer.", "piece", None, ["usb-c", "hub", "accessory"], "https://images.unsplash.com/photo-1625842268584-8f3296236761?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("home-living", "DEMO-HOM-001", "Ceramic Dinner Plate Set", "1790", "2150", "1060", 26, "Four-piece ceramic plate set with a warm matte glaze.", "set", None, ["kitchen", "ceramic", "dining"], "https://images.unsplash.com/photo-1603199506016-b9a594b593c0?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("home-living", "DEMO-HOM-002", "Cotton Cushion Cover Pair", "690", "820", "390", 65, "Soft woven cushion covers for a refreshed living room look.", "pair", None, ["home", "cushion", "decor"], "https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("home-living", "DEMO-HOM-003", "Bamboo Storage Basket", "950", "1150", "560", 39, "Handwoven bamboo basket for laundry, toys, or pantry storage.", "piece", None, ["basket", "storage", "bamboo"], "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("home-living", "DEMO-HOM-004", "Scented Soy Candle", "640", "780", "360", 70, "Clean-burning soy candle with a soft amber vanilla fragrance.", "jar", "0.25", ["candle", "decor", "fragrance"], "https://images.unsplash.com/photo-1602874801006-e26fcf5e1d13?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("home-living", "DEMO-HOM-005", "Minimal Wall Clock", "1290", "1500", "760", 33, "Quiet wall clock with a simple modern face and wood detail.", "piece", None, ["clock", "decor", "minimal"], "https://images.unsplash.com/photo-1563861826100-9cb868fdbe1c?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("beauty-personal-care", "DEMO-BEA-001", "Aloe Vera Gel 250ml", "390", "460", "230", 90, "Cooling aloe gel for face, body, and post-sun care.", "tube", "0.25", ["skincare", "aloe", "beauty"], "https://images.unsplash.com/photo-1596755389378-c31d21fd1273?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("beauty-personal-care", "DEMO-BEA-002", "Vitamin C Face Serum", "890", "1050", "520", 56, "Daily brightening serum with lightweight hydration.", "bottle", "0.03", ["serum", "skincare", "vitamin-c"], "https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("beauty-personal-care", "DEMO-BEA-003", "Herbal Shampoo 300ml", "520", "620", "315", 75, "Gentle herbal shampoo for soft, manageable hair.", "bottle", "0.30", ["haircare", "shampoo", "herbal"], "https://images.unsplash.com/photo-1522338242992-e1a54906a8da?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("beauty-personal-care", "DEMO-BEA-004", "Matte Lip Color", "450", "540", "260", 82, "Velvety matte lip color in a flattering everyday shade.", "piece", None, ["makeup", "lipstick", "beauty"], "https://images.unsplash.com/photo-1586495777744-4413f21062fa?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("beauty-personal-care", "DEMO-BEA-005", "Natural Handmade Soap Trio", "620", "720", "370", 64, "Three gentle handmade soaps with nourishing botanical oils.", "set", None, ["soap", "natural", "self-care"], "https://images.unsplash.com/photo-1607006483224-6a5601878f54?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("baby-kids", "DEMO-KID-001", "Organic Baby Romper", "790", "940", "460", 42, "Soft organic cotton romper for comfortable all-day wear.", "piece", None, ["baby", "cotton", "kids"], "https://images.unsplash.com/photo-1522771930-78848d9293e8?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("baby-kids", "DEMO-KID-002", "Wooden Shape Sorter", "980", "1180", "590", 37, "Colorful wooden shape sorter for early learning play.", "piece", None, ["toy", "wooden", "learning"], "https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("baby-kids", "DEMO-KID-003", "Kids Insulated Water Bottle", "690", "820", "410", 55, "Leak-resistant insulated bottle for school and travel.", "piece", None, ["kids", "bottle", "school"], "https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("baby-kids", "DEMO-KID-004", "Soft Story Book Set", "1150", "1350", "690", 30, "Three soft picture books for sensory reading time.", "set", None, ["book", "baby", "learning"], "https://images.unsplash.com/photo-1512820790803-83ca734da794?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("baby-kids", "DEMO-KID-005", "Toddler Snack Box", "490", "590", "280", 68, "Compartment snack box sized for school and day trips.", "piece", None, ["lunch", "kids", "snack"], "https://images.unsplash.com/photo-1606787366850-de6330128bfc?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("sports-outdoors", "DEMO-SPT-001", "Yoga Mat 6mm", "1190", "1450", "700", 48, "Non-slip yoga mat with cushioned support for home workouts.", "piece", None, ["yoga", "fitness", "mat"], "https://images.unsplash.com/photo-1592432678016-e910b452f9a2?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("sports-outdoors", "DEMO-SPT-002", "Stainless Sports Bottle", "740", "880", "430", 77, "Durable stainless bottle for gym, commute, and outdoor use.", "piece", "0.75", ["bottle", "sports", "outdoor"], "https://images.unsplash.com/photo-1523362628745-0c100150b504?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("sports-outdoors", "DEMO-SPT-003", "Resistance Band Set", "890", "1050", "520", 59, "Five-band resistance set for strength training anywhere.", "set", None, ["fitness", "resistance", "training"], "https://images.unsplash.com/photo-1599058917212-d750089bc07e?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("sports-outdoors", "DEMO-SPT-004", "Compact Travel Backpack", "1990", "2390", "1240", 35, "Lightweight backpack with compartments for quick day trips.", "piece", None, ["backpack", "travel", "outdoor"], "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("sports-outdoors", "DEMO-SPT-005", "Microfiber Gym Towel", "390", "470", "220", 96, "Quick-dry microfiber towel for gym bags and travel kits.", "piece", None, ["towel", "gym", "microfiber"], "https://images.unsplash.com/photo-1518611012118-696072aa579a?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("office-stationery", "DEMO-OFF-001", "Premium Notebook A5", "420", "520", "245", 110, "Hardcover A5 notebook with smooth dotted paper.", "piece", None, ["notebook", "office", "stationery"], "https://images.unsplash.com/photo-1517842645767-c639042777db?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("office-stationery", "DEMO-OFF-002", "Gel Pen Set 10pcs", "360", "430", "210", 140, "Smooth-writing gel pens in assorted professional colors.", "set", None, ["pen", "stationery", "writing"], "https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("office-stationery", "DEMO-OFF-003", "Desk Organizer Tray", "780", "930", "465", 62, "Minimal organizer for stationery, notes, and daily desk tools.", "piece", None, ["desk", "organizer", "office"], "https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("office-stationery", "DEMO-OFF-004", "Laptop Stand Aluminum", "1850", "2200", "1140", 41, "Foldable aluminum laptop stand for better desk ergonomics.", "piece", None, ["laptop", "stand", "workspace"], "https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=1000&auto=format&fit=crop&q=80"),
    DemoProduct("office-stationery", "DEMO-OFF-005", "Weekly Planner Pad", "320", "390", "185", 100, "Tear-off weekly planner for tasks, meetings, and priorities.", "pad", None, ["planner", "office", "productivity"], "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?w=1000&auto=format&fit=crop&q=80"),
]


def read_frontend_shop_id() -> str | None:
    if not FRONTEND_ENV.exists():
        return None
    for line in FRONTEND_ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith("NEXT_PUBLIC_SHOP_ID="):
            return line.split("=", 1)[1].strip().strip('"')
    return None


def resolve_shop_id() -> uuid.UUID:
    raw_shop_id = os.getenv("SHOP_ID") or read_frontend_shop_id()
    if not raw_shop_id:
        raise RuntimeError("Set SHOP_ID or NEXT_PUBLIC_SHOP_ID before seeding.")
    return uuid.UUID(raw_shop_id)


def money(value: str | None) -> Decimal | None:
    return Decimal(value) if value is not None else None


async def seed() -> None:
    settings = get_settings()
    shop_id = resolve_shop_id()
    seed_engine = create_async_engine(
        settings.database_url,
        echo=False,
        connect_args={"statement_cache_size": 0},
    )
    seed_session = async_sessionmaker(
        seed_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async with seed_session() as session:
        shop = await session.get(Shop, shop_id)
        if shop is None:
            raise RuntimeError(f"Shop {shop_id} was not found.")

        existing_products = await session.scalar(
            select(func.count()).select_from(Product).where(Product.shop_id == shop_id)
        )
        existing_categories = await session.scalar(
            select(func.count()).select_from(Category).where(Category.shop_id == shop_id)
        )

        await session.execute(delete(Product).where(Product.shop_id == shop_id))
        await session.execute(delete(Category).where(Category.shop_id == shop_id))
        await session.flush()

        categories_by_slug: dict[str, Category] = {}
        for item in CATEGORIES:
            category = Category(
                shop_id=shop_id,
                name=item.name,
                slug=item.slug,
                sort_order=item.sort_order,
            )
            session.add(category)
            categories_by_slug[item.slug] = category

        await session.flush()

        for index, item in enumerate(PRODUCTS):
            category = categories_by_slug[item.category_slug]
            product = Product(
                shop_id=shop_id,
                category_id=category.id,
                sku=item.sku,
                name=item.name,
                description=item.description,
                category=category.name,
                price=money(item.price),
                previous_price=money(item.previous_price),
                cost_price=money(item.cost_price),
                stock_qty=item.stock_qty,
                weight=money(item.weight),
                unit=item.unit,
                tags=item.tags,
                is_active=True,
            )
            session.add(product)
            await session.flush()
            session.add(
                ProductImage(
                    product_id=product.id,
                    storage_path=item.image_url,
                    alt_text=item.name,
                    sort_order=0,
                    is_primary=True,
                )
            )

            if index % 10 == 0:
                await session.flush()

        await session.commit()

        final_categories = await session.scalar(
            select(func.count()).select_from(Category).where(Category.shop_id == shop_id)
        )
        final_products = await session.scalar(
            select(func.count()).select_from(Product).where(Product.shop_id == shop_id)
        )
        final_active = await session.scalar(
            select(func.count())
            .select_from(Product)
            .where(Product.shop_id == shop_id, Product.is_active.is_(True))
        )
        final_images = await session.scalar(
            select(func.count())
            .select_from(ProductImage)
            .join(Product)
            .where(Product.shop_id == shop_id)
        )

    await seed_engine.dispose()
    print(
        f"Seeded shop {shop_id}: deleted {existing_products or 0} products "
        f"and {existing_categories or 0} categories; inserted "
        f"{len(CATEGORIES)} categories and {len(PRODUCTS)} products. "
        f"Verified categories={final_categories or 0}, "
        f"products={final_products or 0}, active={final_active or 0}, "
        f"images={final_images or 0}."
    )


async def verify() -> None:
    settings = get_settings()
    shop_id = resolve_shop_id()
    seed_engine = create_async_engine(
        settings.database_url,
        echo=False,
        connect_args={"statement_cache_size": 0},
    )
    seed_session = async_sessionmaker(
        seed_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async with seed_session() as session:
        final_categories = await session.scalar(
            select(func.count()).select_from(Category).where(Category.shop_id == shop_id)
        )
        final_products = await session.scalar(
            select(func.count()).select_from(Product).where(Product.shop_id == shop_id)
        )
        final_active = await session.scalar(
            select(func.count())
            .select_from(Product)
            .where(Product.shop_id == shop_id, Product.is_active.is_(True))
        )
        final_images = await session.scalar(
            select(func.count())
            .select_from(ProductImage)
            .join(Product)
            .where(Product.shop_id == shop_id)
        )

    await seed_engine.dispose()
    print(
        f"Verified shop {shop_id}: categories={final_categories or 0}, "
        f"products={final_products or 0}, active={final_active or 0}, "
        f"images={final_images or 0}."
    )


if __name__ == "__main__":
    if "--verify" in sys.argv:
        asyncio.run(verify())
    else:
        asyncio.run(seed())
