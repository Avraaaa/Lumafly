import asyncio
import json
import os
import re
import sys
import uuid
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from pathlib import Path

from sqlalchemy import delete, func, select, text as _sql_text, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from backend.config import get_settings
from backend.models.product import Category, Product, ProductImage
from backend.models.shop import Shop
from backend.services.products.normalization import normalize_product_values, normalize_text


FRONTEND_ENV = Path(__file__).resolve().parents[2] / "frontend" / ".env.local"
MULTIMART_PRODUCTS_JSON = Path(__file__).resolve().parents[2] / "multimart_sme_products_final.json"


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
    sales_count: int = 0
    expiry_date: date | None = None
    shelf_life_days: int | None = None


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

_I = "https://images.unsplash.com"

PRODUCTS = [
    # ── GROCERY & STAPLES ─────────────────────────────────────────────────────
    # GRO-001  SAFE  our=745 comp_median≈775
    DemoProduct("grocery-staples", "DEMO-GRO-001", "Premium Basmati Rice 5kg",
                "745", "820", "540", 150,
                "Long-grain aromatic basmati rice, slow-cooked for everyday family meals.",
                "bag", "5.00", ["rice", "staple", "grocery"],
                f"{_I}/photo-1586201375761-83865001e31c?w=1000&auto=format&fit=crop&q=80",
                sales_count=480),

    # GRO-002  OVERPRICED +17%  our=280 comp_median≈240
    DemoProduct("grocery-staples", "DEMO-GRO-002", "Cold Pressed Mustard Oil 1L",
                "280", "310", "175", 90,
                "Bold pure mustard oil pressed from finest yellow mustard seeds.",
                "bottle", "1.00", ["oil", "cooking", "grocery"],
                f"{_I}/photo-1474979266404-7eaacbcd87c5?w=1000&auto=format&fit=crop&q=80",
                sales_count=360),

    # GRO-003  CRITICAL_UNDERPRICED  our=125 comp_median≈195
    DemoProduct("grocery-staples", "DEMO-GRO-003", "Organic Red Lentils 1kg",
                "125", None, "82", 200,
                "Clean masoor dal with fast cooking texture and rich plant-based protein.",
                "packet", "1.00", ["lentils", "protein", "organic"],
                f"{_I}/photo-1515543904379-3d757afe72e4?w=1000&auto=format&fit=crop&q=80",
                sales_count=540),

    # GRO-004  SAFE  our=195 comp_median≈205
    DemoProduct("grocery-staples", "DEMO-GRO-004", "Artisan Mango Pickle 400g",
                "195", "230", "118", 75,
                "Small-batch mango pickle with mustard, chili, and aromatic spices.",
                "jar", "0.40", ["pickle", "condiment", "artisan"],
                f"{_I}/photo-1604909052743-94e838986d24?w=1000&auto=format&fit=crop&q=80",
                sales_count=180),

    # GRO-005  UNDERPRICED -21%  our=285 comp_median≈360
    DemoProduct("grocery-staples", "DEMO-GRO-005", "Premium Green Tea 100g",
                "285", None, "190", 65,
                "Whole-leaf green tea with a smooth, grassy finish and natural antioxidants.",
                "box", "0.10", ["tea", "beverage", "wellness"],
                f"{_I}/photo-1564890369478-c89ca6d9cde9?w=1000&auto=format&fit=crop&q=80",
                sales_count=150),

    # GRO-006  CRITICAL_OVERPRICED +56%  our=750 comp_median≈480  HIGH STOCK=280
    DemoProduct("grocery-staples", "DEMO-GRO-006", "Pure Sidr Honey 500g",
                "750", "900", "480", 280,
                "Raw, unfiltered sidr honey from natural hives — rich in enzymes and minerals.",
                "jar", "0.50", ["honey", "natural", "superfood"],
                f"{_I}/photo-1558642452-9d2a7deb7f62?w=1000&auto=format&fit=crop&q=80",
                sales_count=120),

    # GRO-007  OVERPRICED +19%  our=380 comp_median≈320
    DemoProduct("grocery-staples", "DEMO-GRO-007", "Organic Chia Seeds 200g",
                "380", "440", "255", 110,
                "Premium organic chia seeds — high in omega-3, fibre, and plant protein.",
                "packet", "0.20", ["chia", "superfood", "organic"],
                f"{_I}/photo-1519735777090-ec97162dc266?w=1000&auto=format&fit=crop&q=80",
                sales_count=240),

    # ── FASHION & ACCESSORIES ─────────────────────────────────────────────────
    # FAS-001  SAFE  our=1250 comp_median≈1310
    DemoProduct("fashion-accessories", "DEMO-FAS-001", "Minimal Cotton Kurti",
                "1250", "1490", "760", 45,
                "Breathable cotton kurti with a clean modern silhouette for everyday wear.",
                "piece", None, ["fashion", "cotton", "kurti"],
                f"{_I}/photo-1496747611176-843222e1e57c?w=1000&auto=format&fit=crop&q=80",
                sales_count=140),

    # FAS-002  CRITICAL_UNDERPRICED  our=1150 comp_median≈1900
    DemoProduct("fashion-accessories", "DEMO-FAS-002", "Premium Leather Wallet",
                "1150", None, "680", 30,
                "Slim full-grain leather wallet with RFID protection and multiple card slots.",
                "piece", None, ["wallet", "leather", "accessory"],
                f"{_I}/photo-1627123424574-724758594e93?w=1000&auto=format&fit=crop&q=80",
                sales_count=80),

    # FAS-003  OVERPRICED +18%  our=2350 comp_median≈2000
    DemoProduct("fashion-accessories", "DEMO-FAS-003", "Classic Canvas Sneakers",
                "2350", "2750", "1420", 38,
                "Lightweight canvas sneakers with a clean low-top silhouette for city movement.",
                "pair", None, ["sneakers", "footwear", "casual"],
                f"{_I}/photo-1549298916-b41d501d3772?w=1000&auto=format&fit=crop&q=80",
                sales_count=95),

    # FAS-004  UNDERPRICED -20%  our=750 comp_median≈940
    DemoProduct("fashion-accessories", "DEMO-FAS-004", "Silk Blend Scarf",
                "750", None, "440", 42,
                "Soft silk blend scarf with a polished seasonal print and silky hand-feel.",
                "piece", None, ["scarf", "silk", "accessory"],
                f"{_I}/photo-1601924994987-69e26d50dc26?w=1000&auto=format&fit=crop&q=80",
                sales_count=110),

    # FAS-005  SAFE  our=3490 comp_median≈3600
    DemoProduct("fashion-accessories", "DEMO-FAS-005", "Stainless Steel Watch",
                "3490", "3990", "2150", 18,
                "Slim stainless steel watch with a clean analog dial and scratch-resistant glass.",
                "piece", None, ["watch", "accessory", "premium"],
                f"{_I}/photo-1523275335684-37898b6baf30?w=1000&auto=format&fit=crop&q=80",
                sales_count=60),

    # FAS-006  CRITICAL_OVERPRICED +59%  our=2100 comp_median≈1320  HIGH STOCK=320
    DemoProduct("fashion-accessories", "DEMO-FAS-006", "Embroidered Canvas Tote",
                "2100", "2500", "1100", 320,
                "Large canvas tote with hand-embroidered floral pattern and reinforced handles.",
                "piece", None, ["tote", "bag", "embroidered"],
                f"{_I}/photo-1548036328-c9fa89d128fa?w=1000&auto=format&fit=crop&q=80",
                sales_count=85),

    # FAS-007  OVERPRICED +17%  our=1890 comp_median≈1620
    DemoProduct("fashion-accessories", "DEMO-FAS-007", "Linen Summer Dress",
                "1890", "2200", "1150", 55,
                "Relaxed linen dress with subtle texture and a flattering A-line cut.",
                "piece", None, ["dress", "linen", "fashion"],
                f"{_I}/photo-1515886657613-9f3515b0c78f?w=1000&auto=format&fit=crop&q=80",
                sales_count=120),

    # ── ELECTRONICS ───────────────────────────────────────────────────────────
    # ELE-001  CRITICAL_OVERPRICED +58%  our=3400 comp_median≈2150  HIGH STOCK=240
    DemoProduct("electronics", "DEMO-ELE-001", "Wireless Bluetooth Earbuds",
                "3400", "3990", "1950", 240,
                "Compact TWS earbuds with deep bass, touch controls, and 28-hour total battery.",
                "set", None, ["audio", "wireless", "electronics"],
                f"{_I}/photo-1606220945770-b5b6c2c55bf1?w=1000&auto=format&fit=crop&q=80",
                sales_count=210),

    # ELE-002  SAFE  our=2190 comp_median≈2260
    DemoProduct("electronics", "DEMO-ELE-002", "Fast Charging Power Bank 10000mAh",
                "2190", "2550", "1360", 65,
                "Slim power bank with 22.5W USB-C input and dual-port fast charging output.",
                "piece", None, ["power-bank", "charging", "mobile"],
                f"{_I}/photo-1609091839311-d5365f9ff1c5?w=1000&auto=format&fit=crop&q=80",
                sales_count=195),

    # ELE-003  UNDERPRICED -20%  our=1400 comp_median≈1750
    DemoProduct("electronics", "DEMO-ELE-003", "Smart LED Desk Lamp",
                "1400", None, "850", 40,
                "Dimmable LED lamp with 5-colour modes, USB charging port, and touch control.",
                "piece", None, ["lamp", "smart", "workspace"],
                f"{_I}/photo-1507473885765-e6ed057f782c?w=1000&auto=format&fit=crop&q=80",
                sales_count=120),

    # ELE-004  OVERPRICED +17%  our=3100 comp_median≈2650
    DemoProduct("electronics", "DEMO-ELE-004", "Portable Bluetooth Speaker",
                "3100", "3600", "1900", 35,
                "IPX6 water-resistant speaker with 360° stereo sound and 20-hour battery.",
                "piece", None, ["speaker", "bluetooth", "audio"],
                f"{_I}/photo-1545454675-3531b543be5d?w=1000&auto=format&fit=crop&q=80",
                sales_count=155),

    # ELE-005  SAFE  our=2200 comp_median≈2180
    DemoProduct("electronics", "DEMO-ELE-005", "USB-C Hub 6-in-1",
                "2200", "2650", "1380", 58,
                "Multiport hub with 4K HDMI, 3× USB-A, SD card reader, and 100W PD pass-through.",
                "piece", None, ["usb-c", "hub", "accessory"],
                f"{_I}/photo-1625842268584-8f3296236761?w=1000&auto=format&fit=crop&q=80",
                sales_count=175),

    # ELE-006  CRITICAL_UNDERPRICED  our=490 comp_median≈820
    DemoProduct("electronics", "DEMO-ELE-006", "Smart WiFi Plug",
                "490", None, "290", 120,
                "App-controlled smart plug with energy monitoring and voice assistant support.",
                "piece", None, ["smart-home", "wifi", "automation"],
                f"{_I}/photo-1558618666-fcd25c85cd64?w=1000&auto=format&fit=crop&q=80",
                sales_count=270),

    # ELE-007  OVERPRICED +19%  our=1850 comp_median≈1560
    DemoProduct("electronics", "DEMO-ELE-007", "Wireless Charging Pad 15W",
                "1850", "2200", "1050", 85,
                "15W Qi2 wireless charger with multi-device coil and LED status indicator.",
                "piece", None, ["charging", "wireless", "electronics"],
                f"{_I}/photo-1583394838336-acd977736f90?w=1000&auto=format&fit=crop&q=80",
                sales_count=215),

    # ── HOME & LIVING ─────────────────────────────────────────────────────────
    # HOM-001  SAFE  our=1790 comp_median≈1850
    DemoProduct("home-living", "DEMO-HOM-001", "Ceramic Dinner Plate Set",
                "1790", "2150", "1060", 32,
                "Four-piece ceramic plate set with a warm stone glaze and dishwasher-safe finish.",
                "set", None, ["kitchen", "ceramic", "dining"],
                f"{_I}/photo-1603199506016-b9a594b593c0?w=1000&auto=format&fit=crop&q=80",
                sales_count=95),

    # HOM-002  UNDERPRICED -18%  our=580 comp_median≈710
    DemoProduct("home-living", "DEMO-HOM-002", "Cotton Cushion Cover Pair",
                "580", None, "340", 88,
                "Soft woven cotton cushion covers with hidden zipper for easy washing.",
                "pair", None, ["home", "cushion", "decor"],
                f"{_I}/photo-1583847268964-b28dc8f51f92?w=1000&auto=format&fit=crop&q=80",
                sales_count=220),

    # HOM-003  SAFE  our=950 comp_median≈990
    DemoProduct("home-living", "DEMO-HOM-003", "Bamboo Storage Basket",
                "950", "1150", "560", 45,
                "Handwoven bamboo basket for laundry, pantry, or bedroom organisation.",
                "piece", None, ["basket", "storage", "bamboo"],
                f"{_I}/photo-1616486338812-3dadae4b4ace?w=1000&auto=format&fit=crop&q=80",
                sales_count=150),

    # HOM-004  CRITICAL_OVERPRICED +60%  our=850 comp_median≈530  HIGH STOCK=160
    DemoProduct("home-living", "DEMO-HOM-004", "Scented Soy Candle",
                "850", "1000", "420", 160,
                "Clean-burning soy candle in amber vanilla fragrance, 50-hour burn time.",
                "jar", "0.25", ["candle", "decor", "fragrance"],
                f"{_I}/photo-1602874801006-e26fcf5e1d13?w=1000&auto=format&fit=crop&q=80",
                sales_count=180,
                expiry_date=date(2027, 9, 30),
                shelf_life_days=730),

    # HOM-005  SAFE  our=1290 comp_median≈1340
    DemoProduct("home-living", "DEMO-HOM-005", "Minimal Wall Clock",
                "1290", "1500", "760", 28,
                "Silent quartz wall clock with a clean typographic face and walnut detail.",
                "piece", None, ["clock", "decor", "minimal"],
                f"{_I}/photo-1563861826100-9cb868fdbe1c?w=1000&auto=format&fit=crop&q=80",
                sales_count=85),

    # HOM-006  OVERPRICED +20%  our=1180 comp_median≈980
    DemoProduct("home-living", "DEMO-HOM-006", "Decorative Plant Pot Set",
                "1180", "1400", "710", 70,
                "Set of 3 ceramic plant pots with drainage holes and matching saucers.",
                "set", None, ["plants", "ceramic", "decor"],
                f"{_I}/photo-1485955900006-10f4d324d411?w=1000&auto=format&fit=crop&q=80",
                sales_count=165),

    # HOM-007  CRITICAL_UNDERPRICED  our=2850 comp_median≈4500
    DemoProduct("home-living", "DEMO-HOM-007", "Stainless Cookware Set 5pcs",
                "2850", None, "1850", 22,
                "5-piece induction-compatible stainless steel cookware with encapsulated base.",
                "set", None, ["cookware", "kitchen", "stainless"],
                f"{_I}/photo-1585515320310-259814833e62?w=1000&auto=format&fit=crop&q=80",
                sales_count=45),

    # ── BEAUTY & PERSONAL CARE ────────────────────────────────────────────────
    # BEA-001  CRITICAL_OVERPRICED +81%  our=390 comp_median≈215
    DemoProduct("beauty-personal-care", "DEMO-BEA-001", "Aloe Vera Gel 250ml",
                "390", "460", "230", 90,
                "Cooling aloe gel for face, body, and after-sun relief — absorbs instantly.",
                "tube", "0.25", ["skincare", "aloe", "beauty"],
                f"{_I}/photo-1596755389378-c31d21fd1273?w=1000&auto=format&fit=crop&q=80",
                sales_count=380,
                expiry_date=date(2027, 6, 30),
                shelf_life_days=730),

    # BEA-002  OVERPRICED +19%  our=1150 comp_median≈970
    DemoProduct("beauty-personal-care", "DEMO-BEA-002", "Vitamin C Face Serum",
                "1150", "1350", "620", 68,
                "10% L-ascorbic acid serum with niacinamide for brightening and evening skin tone.",
                "bottle", "0.03", ["serum", "skincare", "vitamin-c"],
                f"{_I}/photo-1620916566398-39f1143ab7be?w=1000&auto=format&fit=crop&q=80",
                sales_count=240),

    # BEA-003  SAFE  our=520 comp_median≈545
    DemoProduct("beauty-personal-care", "DEMO-BEA-003", "Herbal Shampoo 300ml",
                "520", "620", "315", 95,
                "Gentle herbal shampoo with bhringraj and amla for stronger, shinier hair.",
                "bottle", "0.30", ["haircare", "shampoo", "herbal"],
                f"{_I}/photo-1522338242992-e1a54906a8da?w=1000&auto=format&fit=crop&q=80",
                sales_count=420),

    # BEA-004  UNDERPRICED -19%  our=380 comp_median≈470
    DemoProduct("beauty-personal-care", "DEMO-BEA-004", "Matte Lip Color",
                "380", None, "215", 105,
                "Long-wear matte lip colour with a creamy formula that doesn't dry out lips.",
                "piece", None, ["makeup", "lipstick", "beauty"],
                f"{_I}/photo-1586495777744-4413f21062fa?w=1000&auto=format&fit=crop&q=80",
                sales_count=320),

    # BEA-005  SAFE  our=620 comp_median≈645
    DemoProduct("beauty-personal-care", "DEMO-BEA-005", "Natural Handmade Soap Trio",
                "620", "720", "370", 80,
                "Three gentle handmade soaps with nourishing botanical oils and natural fragrance.",
                "set", None, ["soap", "natural", "self-care"],
                f"{_I}/photo-1607006483224-6a5601878f54?w=1000&auto=format&fit=crop&q=80",
                sales_count=280),

    # BEA-006  CRITICAL_UNDERPRICED  our=750 comp_median≈1250
    DemoProduct("beauty-personal-care", "DEMO-BEA-006", "Retinol Night Cream",
                "750", None, "420", 45,
                "0.3% retinol night cream with peptides and hyaluronic acid for skin renewal.",
                "jar", "0.05", ["skincare", "retinol", "anti-aging"],
                f"{_I}/photo-1556228841-a3c527ebefe5?w=1000&auto=format&fit=crop&q=80",
                sales_count=120,
                expiry_date=date(2027, 3, 31),
                shelf_life_days=365),

    # BEA-007  LOW_CONFIDENCE  our=680 (sparse competitor data)
    DemoProduct("beauty-personal-care", "DEMO-BEA-007", "Hair Growth Serum 60ml",
                "680", "800", "380", 60,
                "Biotin and caffeine hair serum that targets follicles to reduce shedding.",
                "bottle", "0.06", ["haircare", "serum", "growth"],
                f"{_I}/photo-1608248597279-f99d160bfcbc?w=1000&auto=format&fit=crop&q=80",
                sales_count=95),

    # ── BABY & KIDS ───────────────────────────────────────────────────────────
    # KID-001  SAFE  our=790 comp_median≈820
    DemoProduct("baby-kids", "DEMO-KID-001", "Organic Baby Romper",
                "790", "940", "460", 50,
                "GOTS-certified organic cotton romper with snap closures and envelope neckline.",
                "piece", None, ["baby", "cotton", "kids"],
                f"{_I}/photo-1522771930-78848d9293e8?w=1000&auto=format&fit=crop&q=80",
                sales_count=135),

    # KID-002  OVERPRICED +18%  our=1250 comp_median≈1060
    DemoProduct("baby-kids", "DEMO-KID-002", "Wooden Shape Sorter",
                "1250", "1490", "710", 28,
                "Colourful beechwood shape sorter with 8 shapes for fine motor skill development.",
                "piece", None, ["toy", "wooden", "learning"],
                f"{_I}/photo-1566576912321-d58ddd7a6088?w=1000&auto=format&fit=crop&q=80",
                sales_count=80),

    # KID-003  SAFE  our=690 comp_median≈720
    DemoProduct("baby-kids", "DEMO-KID-003", "Kids Insulated Water Bottle",
                "690", "820", "410", 72,
                "Triple-insulated stainless bottle with leak-proof lid for school and trips.",
                "piece", None, ["kids", "bottle", "school"],
                f"{_I}/photo-1602143407151-7111542de6e8?w=1000&auto=format&fit=crop&q=80",
                sales_count=175),

    # KID-004  UNDERPRICED -20%  our=890 comp_median≈1110
    DemoProduct("baby-kids", "DEMO-KID-004", "Soft Story Book Set",
                "890", None, "530", 35,
                "Set of 3 tactile board books with bold illustrations for sensory storytime.",
                "set", None, ["book", "baby", "learning"],
                f"{_I}/photo-1512820790803-83ca734da794?w=1000&auto=format&fit=crop&q=80",
                sales_count=90),

    # KID-005  CRITICAL_OVERPRICED +58%  our=3600 comp_median≈2280  HIGH STOCK=180
    DemoProduct("baby-kids", "DEMO-KID-005", "Ergonomic Baby Carrier",
                "3600", "4200", "2100", 180,
                "Structured ergonomic carrier with lumbar support and 4 carry positions.",
                "piece", None, ["carrier", "baby", "ergonomic"],
                f"{_I}/photo-1515488042361-ee00e0ddd4e4?w=1000&auto=format&fit=crop&q=80",
                sales_count=65),

    # ── SPORTS & OUTDOORS ─────────────────────────────────────────────────────
    # SPT-001  SAFE  our=1190 comp_median≈1250
    DemoProduct("sports-outdoors", "DEMO-SPT-001", "Yoga Mat 6mm Non-Slip",
                "1190", "1450", "700", 55,
                "Extra-thick 6mm yoga mat with alignment lines and non-slip microfibre top.",
                "piece", None, ["yoga", "fitness", "mat"],
                f"{_I}/photo-1592432678016-e910b452f9a2?w=1000&auto=format&fit=crop&q=80",
                sales_count=195),

    # SPT-002  UNDERPRICED -21%  our=620 comp_median≈780
    DemoProduct("sports-outdoors", "DEMO-SPT-002", "Stainless Sports Bottle 750ml",
                "620", None, "370", 105,
                "Double-walled stainless bottle, keeps cold 24h and hot 12h, BPA-free cap.",
                "piece", "0.75", ["bottle", "sports", "outdoor"],
                f"{_I}/photo-1523362628745-0c100150b504?w=1000&auto=format&fit=crop&q=80",
                sales_count=285),

    # SPT-003  SAFE  our=890 comp_median≈930
    DemoProduct("sports-outdoors", "DEMO-SPT-003", "Resistance Band Set 5pcs",
                "890", "1050", "520", 68,
                "Five progressive-resistance bands with handles, door anchor, and carry bag.",
                "set", None, ["fitness", "resistance", "training"],
                f"{_I}/photo-1599058917212-d750089bc07e?w=1000&auto=format&fit=crop&q=80",
                sales_count=210),

    # SPT-004  OVERPRICED +20%  our=2550 comp_median≈2120
    DemoProduct("sports-outdoors", "DEMO-SPT-004", "Compact Travel Backpack 25L",
                "2550", "3000", "1560", 30,
                "25L daypack with laptop sleeve, hidden security pocket, and rain cover.",
                "piece", None, ["backpack", "travel", "outdoor"],
                f"{_I}/photo-1553062407-98eeb64c6a62?w=1000&auto=format&fit=crop&q=80",
                sales_count=95),

    # SPT-005  SAFE  our=390 comp_median≈415
    DemoProduct("sports-outdoors", "DEMO-SPT-005", "Microfiber Gym Towel",
                "390", "470", "220", 160,
                "Fast-drying microfibre towel with hanging loop, ideal for gym and travel.",
                "piece", None, ["towel", "gym", "microfiber"],
                f"{_I}/photo-1518611012118-696072aa579a?w=1000&auto=format&fit=crop&q=80",
                sales_count=380),

    # SPT-006  CRITICAL_UNDERPRICED  our=290 comp_median≈490
    DemoProduct("sports-outdoors", "DEMO-SPT-006", "Adjustable Jump Rope",
                "290", None, "165", 140,
                "Ball-bearing speed rope with adjustable length, aluminium handles.",
                "piece", None, ["jump-rope", "fitness", "cardio"],
                f"{_I}/photo-1598289431512-b97b0917affc?w=1000&auto=format&fit=crop&q=80",
                sales_count=320),

    # ── OFFICE & STATIONERY ───────────────────────────────────────────────────
    # OFF-001  SAFE  our=420 comp_median≈450
    DemoProduct("office-stationery", "DEMO-OFF-001", "Premium Notebook A5",
                "420", "520", "245", 130,
                "Hardcover A5 notebook with 200 pages of 100gsm smooth dotted paper.",
                "piece", None, ["notebook", "office", "stationery"],
                f"{_I}/photo-1517842645767-c639042777db?w=1000&auto=format&fit=crop&q=80",
                sales_count=480),

    # OFF-002  UNDERPRICED -19%  our=290 comp_median≈360
    DemoProduct("office-stationery", "DEMO-OFF-002", "Gel Pen Set 10pcs",
                "290", None, "170", 190,
                "Smooth-flow gel pens in 10 professional ink colours, 0.5mm tip.",
                "set", None, ["pen", "stationery", "writing"],
                f"{_I}/photo-1583485088034-697b5bc54ccd?w=1000&auto=format&fit=crop&q=80",
                sales_count=560),

    # OFF-003  OVERPRICED +21%  our=990 comp_median≈820
    DemoProduct("office-stationery", "DEMO-OFF-003", "Desk Organizer Tray",
                "990", "1200", "580", 55,
                "Modular desk tray for pens, notes, phone, and small accessories.",
                "piece", None, ["desk", "organizer", "office"],
                f"{_I}/photo-1497366754035-f200968a6e72?w=1000&auto=format&fit=crop&q=80",
                sales_count=175),

    # OFF-004  LOW_CONFIDENCE  our=1850 (sparse competitor data)
    DemoProduct("office-stationery", "DEMO-OFF-004", "Aluminum Laptop Stand",
                "1850", "2200", "1150", 38,
                "Foldable aluminium laptop stand with 6-angle adjustment for desk ergonomics.",
                "piece", None, ["laptop", "stand", "workspace"],
                f"{_I}/photo-1611532736597-de2d4265fba3?w=1000&auto=format&fit=crop&q=80",
                sales_count=85),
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


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "uncategorized"


def load_multimart_products() -> list[dict]:
    if not MULTIMART_PRODUCTS_JSON.exists():
        raise RuntimeError(f"Missing product dataset: {MULTIMART_PRODUCTS_JSON}")
    payload = json.loads(MULTIMART_PRODUCTS_JSON.read_text(encoding="utf-8"))
    products = payload.get("products")
    if not isinstance(products, list):
        raise RuntimeError("multimart_sme_products_final.json must contain a products array.")
    return [product for product in products if isinstance(product, dict)]


def primary_category_name(item: dict) -> str:
    categories = item.get("categories")
    if isinstance(categories, list) and categories:
        category = normalize_text(categories[0])
        if category:
            return category
    return "Uncategorized"


def secondary_tags(item: dict) -> list[str]:
    tags: list[str] = []
    categories = item.get("categories")
    if isinstance(categories, list):
        tags.extend(str(category).strip() for category in categories[1:] if normalize_text(category))
    for key in ("seller", "brand", "color", "materials"):
        value = normalize_text(item.get(key))
        if value:
            tags.append(value)
    return list(dict.fromkeys(tags))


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

        source_products = load_multimart_products()

        existing_products = await session.scalar(
            select(func.count()).select_from(Product).where(Product.shop_id == shop_id)
        )
        existing_categories = await session.scalar(
            select(func.count()).select_from(Category).where(Category.shop_id == shop_id)
        )

        # Null out both product_id and variance_score_id — neither has ON DELETE CASCADE
        await session.execute(
            _sql_text(
                "UPDATE recommendations "
                "SET product_id = NULL, variance_score_id = NULL "
                "WHERE shop_id = :sid"
            ),
            {"sid": str(shop_id)},
        )
        await session.execute(delete(Product).where(Product.shop_id == shop_id))
        await session.execute(delete(Category).where(Category.shop_id == shop_id))
        await session.flush()

        category_names = sorted({primary_category_name(item) for item in source_products})
        categories_by_slug: dict[str, Category] = {}
        for sort_order, name in enumerate(category_names, start=1):
            slug = slugify(name)
            category = Category(
                shop_id=shop_id,
                name=name,
                slug=slug,
                sort_order=sort_order * 10,
            )
            session.add(category)
            categories_by_slug[slug] = category

        await session.flush()

        for index, item in enumerate(source_products):
            category_name = primary_category_name(item)
            category = categories_by_slug[slugify(category_name)]
            product_values = normalize_product_values(
                {
                    "sku": item.get("product_id") or item.get("sku_number"),
                    "name": item.get("name"),
                    "description": item.get("product_description"),
                    "brand": item.get("brand") or item.get("seller"),
                    "color": item.get("color"),
                    "materials": item.get("materials"),
                    "category": category.name,
                    "price": item.get("price"),
                    "previous_price": item.get("original_price"),
                    "stock_qty": item.get("stock_qty"),
                    "sales_count": item.get("sold_count") or 0,
                    "recent_sales_7d": 0,
                    "recent_sales_30d": item.get("sold_count") or 0,
                    "view_count": item.get("view") or 0,
                    "review_count": item.get("review_count") or 0,
                    "rating": item.get("rating"),
                    "expiry_date": item.get("expire_date"),
                    "tags": secondary_tags(item),
                    "is_active": True,
                }
            )
            product = Product(shop_id=shop_id, category_id=category.id, **product_values)
            session.add(product)
            await session.flush()
            image_url = normalize_text(item.get("image_url"))
            if image_url:
                session.add(
                    ProductImage(
                        product_id=product.id,
                        storage_path=image_url,
                        alt_text=product.name,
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
        f"{len(category_names)} categories and {len(source_products)} products from multimart_sme_products_final.json. "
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
