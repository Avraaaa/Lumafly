"""Generate demo competitor pricing CSVs for 50 seed products.

Produces three files in the 'scraper demo' directory:
  demo_competitor_scraped_prices.csv   — current competitor listings
  demo_competitor_price_history.csv    — 4 weekly snapshots per competitor
  demo_competitor_product_summary.csv  — one-row-per-product market summary

Pricing tiers designed into the data:
  CRITICAL_OVERPRICED (6):  our price 56–81% above market median → clearance signals
  OVERPRICED        (11):  our price 17–21% above market median → raise confidence
  SAFE              (17):  our price within ±6% of market median
  UNDERPRICED        (8):  our price 18–21% below market median → margin recovery
  CRITICAL_UNDERPRICED (6): our price 36–41% below market median → strong raise signal
  LOW_CONFIDENCE     (2):  sparse data, match_score < 0.70 → no recommendation

Run from project root:
  python -m backend.scripts.generate_demo_competitor_data
"""

import csv
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CSV_DIR = PROJECT_ROOT / "scraper demo"

random.seed(42)

BASE_TIME = datetime(2026, 5, 28, 12, 0, 0, tzinfo=timezone.utc)

# ── Competitor metadata ────────────────────────────────────────────────────────

COMPETITOR_META = {
    "Daraz": {
        "prefix": "DARA",
        "seller": "Daraz Express",
        "seller_rating": 88.5,
        "delivery_fee": 90,
        "min_days": 1,
        "max_days": 3,
        "is_official": "False",
    },
    "Shajgoj": {
        "prefix": "SHAJ",
        "seller": "Shajgoj Seller Hub",
        "seller_rating": 97.2,
        "delivery_fee": 150,
        "min_days": 2,
        "max_days": 5,
        "is_official": "True",
    },
    "Othoba": {
        "prefix": "OTHO",
        "seller": "Othoba Seller Hub",
        "seller_rating": 82.3,
        "delivery_fee": 120,
        "min_days": 1,
        "max_days": 4,
        "is_official": "True",
    },
    "PriyoShop": {
        "prefix": "PRIY",
        "seller": "PriyoShop Express",
        "seller_rating": 85.8,
        "delivery_fee": 100,
        "min_days": 2,
        "max_days": 4,
        "is_official": "False",
    },
    "Chaldal": {
        "prefix": "CHAL",
        "seller": "Chaldal Delivery",
        "seller_rating": 94.1,
        "delivery_fee": 60,
        "min_days": 1,
        "max_days": 2,
        "is_official": "True",
    },
}

ALL_COMPS = list(COMPETITOR_META.keys())

# Match scores per competitor slot (highest confidence → lowest)
MATCH_SCORES = [0.95, 0.92, 0.88, 0.83, 0.79]

TIER_NOTES = {
    "critical_overpriced":  "DEMO_CASE: critical_overpriced; we are significantly above market — consider price reduction",
    "overpriced":           "DEMO_CASE: overpriced; price above market median — review pricing",
    "safe":                 "DEMO_CASE: safe; price is competitive with the market",
    "underpriced":          "DEMO_CASE: underpriced; opportunity to raise price for better margin",
    "critical_underpriced": "DEMO_CASE: critical_underpriced; significant margin recovery possible",
    "low_confidence":       "DEMO_CASE: low_confidence; insufficient match quality for reliable comparison",
}

TIER_ACTIONS = {
    "critical_overpriced":  "critical_overpriced_lower_now",
    "overpriced":           "overpriced_review_or_lower",
    "safe":                 "price_competitive",
    "underpriced":          "underpriced_raise_possible",
    "critical_underpriced": "significantly_underpriced_raise_now",
    "low_confidence":       "review_match_quality",
}

# ── Product specs ──────────────────────────────────────────────────────────────
# (sku, name, our_price, cost_price, stock_qty, category, target_median, tier)

PRODUCT_SPECS = [
    # GROCERY
    ("DEMO-GRO-001", "Premium Basmati Rice 5kg",           745,  540, 150, "Grocery & Staples",       775, "safe"),
    ("DEMO-GRO-002", "Cold Pressed Mustard Oil 1L",        280,  175,  90, "Grocery & Staples",       240, "overpriced"),
    ("DEMO-GRO-003", "Organic Red Lentils 1kg",            125,   82, 200, "Grocery & Staples",       195, "critical_underpriced"),
    ("DEMO-GRO-004", "Artisan Mango Pickle 400g",          195,  118,  75, "Grocery & Staples",       205, "safe"),
    ("DEMO-GRO-005", "Premium Green Tea 100g",             285,  190,  65, "Grocery & Staples",       360, "underpriced"),
    ("DEMO-GRO-006", "Pure Sidr Honey 500g",               750,  480, 280, "Grocery & Staples",       480, "critical_overpriced"),
    ("DEMO-GRO-007", "Organic Chia Seeds 200g",            380,  255, 110, "Grocery & Staples",       320, "overpriced"),
    # FASHION
    ("DEMO-FAS-001", "Minimal Cotton Kurti",              1250,  760,  45, "Fashion & Accessories",  1310, "safe"),
    ("DEMO-FAS-002", "Premium Leather Wallet",            1150,  680,  30, "Fashion & Accessories",  1900, "critical_underpriced"),
    ("DEMO-FAS-003", "Classic Canvas Sneakers",           2350, 1420,  38, "Fashion & Accessories",  2000, "overpriced"),
    ("DEMO-FAS-004", "Silk Blend Scarf",                   750,  440,  42, "Fashion & Accessories",   940, "underpriced"),
    ("DEMO-FAS-005", "Stainless Steel Watch",             3490, 2150,  18, "Fashion & Accessories",  3600, "safe"),
    ("DEMO-FAS-006", "Embroidered Canvas Tote",           2100, 1100, 320, "Fashion & Accessories",  1320, "critical_overpriced"),
    ("DEMO-FAS-007", "Linen Summer Dress",                1890, 1150,  55, "Fashion & Accessories",  1620, "overpriced"),
    # ELECTRONICS
    ("DEMO-ELE-001", "Wireless Bluetooth Earbuds",        3400, 1950, 240, "Electronics",            2150, "critical_overpriced"),
    ("DEMO-ELE-002", "Fast Charging Power Bank 10000mAh", 2190, 1360,  65, "Electronics",            2260, "safe"),
    ("DEMO-ELE-003", "Smart LED Desk Lamp",               1400,  850,  40, "Electronics",            1750, "underpriced"),
    ("DEMO-ELE-004", "Portable Bluetooth Speaker",        3100, 1900,  35, "Electronics",            2650, "overpriced"),
    ("DEMO-ELE-005", "USB-C Hub 6-in-1",                  2200, 1380,  58, "Electronics",            2180, "safe"),
    ("DEMO-ELE-006", "Smart WiFi Plug",                    490,  290, 120, "Electronics",             820, "critical_underpriced"),
    ("DEMO-ELE-007", "Wireless Charging Pad 15W",         1850, 1050,  85, "Electronics",            1560, "overpriced"),
    # HOME & LIVING
    ("DEMO-HOM-001", "Ceramic Dinner Plate Set",          1790, 1060,  32, "Home & Living",          1850, "safe"),
    ("DEMO-HOM-002", "Cotton Cushion Cover Pair",          580,  340,  88, "Home & Living",           710, "underpriced"),
    ("DEMO-HOM-003", "Bamboo Storage Basket",              950,  560,  45, "Home & Living",           990, "safe"),
    ("DEMO-HOM-004", "Scented Soy Candle",                 850,  420, 160, "Home & Living",           530, "critical_overpriced"),
    ("DEMO-HOM-005", "Minimal Wall Clock",                1290,  760,  28, "Home & Living",          1340, "safe"),
    ("DEMO-HOM-006", "Decorative Plant Pot Set",          1180,  710,  70, "Home & Living",           980, "overpriced"),
    ("DEMO-HOM-007", "Stainless Cookware Set 5pcs",       2850, 1850,  22, "Home & Living",          4500, "critical_underpriced"),
    # BEAUTY
    ("DEMO-BEA-001", "Aloe Vera Gel 250ml",                390,  230,  90, "Beauty & Personal Care",  215, "critical_overpriced"),
    ("DEMO-BEA-002", "Vitamin C Face Serum",              1150,  620,  68, "Beauty & Personal Care",  970, "overpriced"),
    ("DEMO-BEA-003", "Herbal Shampoo 300ml",               520,  315,  95, "Beauty & Personal Care",  545, "safe"),
    ("DEMO-BEA-004", "Matte Lip Color",                    380,  215, 105, "Beauty & Personal Care",  470, "underpriced"),
    ("DEMO-BEA-005", "Natural Handmade Soap Trio",         620,  370,  80, "Beauty & Personal Care",  645, "safe"),
    ("DEMO-BEA-006", "Retinol Night Cream",                750,  420,  45, "Beauty & Personal Care", 1250, "critical_underpriced"),
    ("DEMO-BEA-007", "Hair Growth Serum 60ml",             680,  380,  60, "Beauty & Personal Care",    0, "low_confidence"),
    # BABY & KIDS
    ("DEMO-KID-001", "Organic Baby Romper",                790,  460,  50, "Baby & Kids",             820, "safe"),
    ("DEMO-KID-002", "Wooden Shape Sorter",               1250,  710,  28, "Baby & Kids",            1060, "overpriced"),
    ("DEMO-KID-003", "Kids Insulated Water Bottle",        690,  410,  72, "Baby & Kids",             720, "safe"),
    ("DEMO-KID-004", "Soft Story Book Set",                890,  530,  35, "Baby & Kids",            1110, "underpriced"),
    ("DEMO-KID-005", "Ergonomic Baby Carrier",            3600, 2100, 180, "Baby & Kids",            2280, "critical_overpriced"),
    # SPORTS
    ("DEMO-SPT-001", "Yoga Mat 6mm Non-Slip",             1190,  700,  55, "Sports & Outdoors",      1250, "safe"),
    ("DEMO-SPT-002", "Stainless Sports Bottle 750ml",      620,  370, 105, "Sports & Outdoors",       780, "underpriced"),
    ("DEMO-SPT-003", "Resistance Band Set 5pcs",           890,  520,  68, "Sports & Outdoors",       930, "safe"),
    ("DEMO-SPT-004", "Compact Travel Backpack 25L",       2550, 1560,  30, "Sports & Outdoors",      2120, "overpriced"),
    ("DEMO-SPT-005", "Microfiber Gym Towel",               390,  220, 160, "Sports & Outdoors",       415, "safe"),
    ("DEMO-SPT-006", "Adjustable Jump Rope",               290,  165, 140, "Sports & Outdoors",       490, "critical_underpriced"),
    # OFFICE
    ("DEMO-OFF-001", "Premium Notebook A5",                420,  245, 130, "Office & Stationery",     450, "safe"),
    ("DEMO-OFF-002", "Gel Pen Set 10pcs",                  290,  170, 190, "Office & Stationery",     360, "underpriced"),
    ("DEMO-OFF-003", "Desk Organizer Tray",                990,  580,  55, "Office & Stationery",     820, "overpriced"),
    ("DEMO-OFF-004", "Aluminum Laptop Stand",             1850, 1150,  38, "Office & Stationery",       0, "low_confidence"),
]


def _rand_hex(n: int = 10) -> str:
    return "".join(random.choices("0123456789abcdef", k=n))


def _comp_prices_for_median(m: int) -> list[int]:
    """Return 5 competitor prices whose median equals m."""
    return [round(m * 0.90), round(m * 0.95), m, round(m * 1.07), round(m * 1.15)]


def _stock_status(qty: int) -> str:
    if qty > 10:
        return "in_stock"
    if qty > 0:
        return "low_stock"
    return "out_of_stock"


def _match_type(score: float) -> str:
    return "exact_or_near_exact" if score >= 0.88 else "similar_product"


def main() -> None:
    scraped_rows: list[dict] = []
    history_rows: list[dict] = []
    summary_rows: list[dict] = []

    for spec in PRODUCT_SPECS:
        sku, name, our_price, cost_price, stock_qty, category, target_median, tier = spec

        is_low_conf = tier == "low_confidence"

        if is_low_conf:
            comps = ALL_COMPS[:2]
            match_scores = [0.52, 0.58]
            comp_prices = [round(our_price * 1.12), round(our_price * 0.88)]
        else:
            comps = ALL_COMPS
            match_scores = MATCH_SCORES
            comp_prices = _comp_prices_for_median(target_median)

        # Stable per-product competitor SKUs (reproducible via seeded random)
        comp_skus = {c: f"{COMPETITOR_META[c]['prefix']}-{_rand_hex(10)}" for c in comps}

        # ── scraped prices rows ───────────────────────────────────────────────
        for i, comp in enumerate(comps):
            cp = comp_prices[i]
            orig = round(cp * random.uniform(1.10, 1.22))
            discount_pct = round((orig - cp) / orig * 100, 2)
            price_gap = our_price - cp
            price_gap_pct = round(price_gap / cp * 100, 2)
            ms = match_scores[i]
            avail = random.randint(5, 120)
            rating = round(random.uniform(3.4, 4.8), 1)
            reviews = random.randint(50, 2000)
            meta = COMPETITOR_META[comp]
            scraped_at = (BASE_TIME + timedelta(hours=random.randint(0, 20))).strftime(
                "%Y-%m-%dT%H:%M:%SZ"
            )
            is_sponsored = "True" if random.random() < 0.08 else "False"

            scraped_rows.append({
                "scrape_id": f"SCRAPE-{_rand_hex(10)}",
                "product_id": "00000000-0000-4000-8000-000000000000",
                "sku": sku,
                "product_name": name,
                "category": category,
                "our_price_bdt": f"{our_price:.2f}",
                "cost_price_bdt": f"{cost_price:.2f}",
                "our_stock_qty": stock_qty,
                "competitor": comp,
                "competitor_product_name": f"{_match_type(ms).replace('_', ' ').title()}: {name}",
                "competitor_sku": comp_skus[comp],
                "competitor_price_bdt": f"{cp:.2f}",
                "competitor_original_price_bdt": f"{orig:.2f}",
                "discount_pct": discount_pct,
                "price_gap_bdt": f"{price_gap:.2f}",
                "price_gap_pct": price_gap_pct,
                "match_score": ms,
                "match_type": _match_type(ms),
                "stock_status": _stock_status(avail),
                "available_qty": avail,
                "rating": rating,
                "review_count": reviews,
                "seller_name": meta["seller"],
                "seller_rating": meta["seller_rating"],
                "delivery_fee_bdt": meta["delivery_fee"],
                "delivery_min_days": meta["min_days"],
                "delivery_max_days": meta["max_days"],
                "is_sponsored": is_sponsored,
                "is_official_store": meta["is_official"],
                "scraped_at": scraped_at,
                "source_url": f"https://demo-scrape.local/{comp.lower()}/{sku.lower()}?sku={comp_skus[comp]}",
                "notes": TIER_NOTES[tier],
            })

        # ── price history rows (3 comps × 4 weekly snapshots) ────────────────
        history_comps = comps[:3] if len(comps) >= 3 else comps
        for comp in history_comps:
            i = comps.index(comp)
            base_price = comp_prices[i]
            for week in range(4, 0, -1):
                hist_dt = BASE_TIME - timedelta(days=7 * week)
                hist_price = round(base_price * random.uniform(0.93, 1.08))
                history_rows.append({
                    "product_id": "00000000-0000-4000-8000-000000000000",
                    "sku": sku,
                    "competitor": comp,
                    "competitor_sku": comp_skus[comp],
                    "observed_price_bdt": f"{hist_price:.2f}",
                    "stock_status": "in_stock",
                    "scraped_at": hist_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                })

        # ── summary row ───────────────────────────────────────────────────────
        if is_low_conf:
            market_min = market_avg = market_max = our_price
            cheapest = "Daraz"
            our_vs_avg = 0.0
        else:
            market_min = min(comp_prices)
            market_max = max(comp_prices)
            market_avg = sum(comp_prices) / len(comp_prices)
            cheapest_idx = comp_prices.index(market_min)
            cheapest = ALL_COMPS[cheapest_idx]
            our_vs_avg = round((our_price - market_avg) / market_avg * 100, 2)

        summary_rows.append({
            "product_id": "00000000-0000-4000-8000-000000000000",
            "sku": sku,
            "product_name": name,
            "category": category,
            "our_price_bdt": f"{our_price:.2f}",
            "competitor_count": len(comps),
            "market_min_price_bdt": f"{market_min:.2f}",
            "market_avg_price_bdt": f"{market_avg:.2f}",
            "market_max_price_bdt": f"{market_max:.2f}",
            "cheapest_competitor": cheapest,
            "our_vs_market_avg_pct": our_vs_avg,
            "suggested_action": TIER_ACTIONS[tier],
        })

    # ── write CSVs ─────────────────────────────────────────────────────────────
    CSV_DIR.mkdir(exist_ok=True)

    scraped_path = CSV_DIR / "demo_competitor_scraped_prices.csv"
    with open(scraped_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(scraped_rows[0].keys()))
        w.writeheader()
        w.writerows(scraped_rows)

    history_path = CSV_DIR / "demo_competitor_price_history.csv"
    with open(history_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(history_rows[0].keys()))
        w.writeheader()
        w.writerows(history_rows)

    summary_path = CSV_DIR / "demo_competitor_product_summary.csv"
    with open(summary_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(summary_rows[0].keys()))
        w.writeheader()
        w.writerows(summary_rows)

    print(f"Scraped prices: {len(scraped_rows)} rows -> {scraped_path.name}")
    print(f"Price history:  {len(history_rows)} rows -> {history_path.name}")
    print(f"Product summary:{len(summary_rows)} rows -> {summary_path.name}")
    print(f"Written to: {CSV_DIR}")


if __name__ == "__main__":
    main()
