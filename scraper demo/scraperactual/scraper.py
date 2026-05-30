"""
Daraz.com.bd Scraper
--------------------
Selectors locked from live DOM inspection on 2026-05-30.

Card root : [data-qa-locator="product-item"]
Name      : a[title] on the product link inside div.RfADt
Price     : span.ooOxS
Discount  : span.IcOsH
Sold      : first <span> inside span._1cEkb
Rating    : count of <i> with classes _9-ogB and Dy1nx (filled stars)
Reviews   : span.qzqFw  (text like "(64)")

Usage examples:
  py main.py                                          # interactive category picker
  py main.py --categories smartphones laptops         # skip picker, use specific categories
  py main.py --max-pages 5                            # 5 pages per category
  py main.py --all                                    # scrape all categories, no prompt
  py main.py --delay-min 1 --delay-max 3              # faster throttle
  py main.py --output results.json                    # custom output file
"""

import argparse, json, random, time, re, sys
from datetime import datetime, timezone
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout
from playwright_stealth import stealth_sync

try:
    import questionary
    from questionary import Style
    HAS_QUESTIONARY = True
except ImportError:
    HAS_QUESTIONARY = False

# ── Config ────────────────────────────────────────────────────────────────────

try:
    with open('categories.json', 'r', encoding='utf-8') as f:
        CATEGORIES = json.load(f)
except FileNotFoundError:
    print("⚠ categories.json not found, using default categories.")
    CATEGORIES = {
        "smartphones":   "https://www.daraz.com.bd/smartphones/",
        "mens-clothing": "https://www.daraz.com.bd/mens-clothing/",
        "laptops":       "https://www.daraz.com.bd/laptops/",
    }

CARD_SEL = '[data-qa-locator="product-item"]'

MENU_STYLE = Style([
    ("qmark",        "fg:#00bcd4 bold"),
    ("question",     "fg:#ffffff bold"),
    ("answer",       "fg:#00bcd4 bold"),
    ("pointer",      "fg:#00bcd4 bold"),
    ("highlighted",  "fg:#00bcd4 bold"),
    ("selected",     "fg:#00e676"),
    ("separator",    "fg:#444444"),
    ("instruction",  "fg:#888888 italic"),
])


# ── Interactive picker ────────────────────────────────────────────────────────

def interactive_pick_categories() -> dict:
    """Show a checkbox menu and return the selected {name: url} dict."""
    if not HAS_QUESTIONARY:
        print("⚠ questionary not installed. Run: pip install questionary")
        print("  Falling back to all categories.\n")
        return CATEGORIES

    choices = list(CATEGORIES.keys())

    print()
    selected_names = questionary.checkbox(
        "Select categories to scrape  (↑↓ move, Space select, Enter confirm)",
        choices=choices,
        style=MENU_STYLE,
    ).ask()

    if selected_names is None:  # user pressed Ctrl-C
        print("\nAborted.")
        raise SystemExit(0)

    if not selected_names:
        print("⚠ No categories selected — scraping all.")
        return CATEGORIES

    return {name: CATEGORIES[name] for name in selected_names}


def interactive_pick_pages(default: int = 2) -> int:
    """Ask the user how many pages to scrape per category."""
    if not HAS_QUESTIONARY:
        return default

    answer = questionary.text(
        f"How many pages per category?  (default: {default})",
        default=str(default),
        validate=lambda val: True if val.isdigit() and int(val) >= 1 else "Please enter a whole number ≥ 1",
        style=MENU_STYLE,
    ).ask()

    if answer is None:  # Ctrl-C
        print("\nAborted.")
        raise SystemExit(0)

    return int(answer)


# ── Helpers ───────────────────────────────────────────────────────────────────

def parse_sold_count(raw: str) -> int | None:
    if not raw:
        return None
    raw = raw.lower().replace(",", "").strip()
    m = re.search(r"([\d.]+)\s*k", raw)
    if m:
        return int(float(m.group(1)) * 1000)
    m = re.search(r"(\d+)", raw)
    return int(m.group(1)) if m else None


def extract_product_id(url: str) -> str | None:
    m = re.search(r"-i(\d+)\.html", url)
    return m.group(1) if m else None


def clean_price(text: str) -> float | None:
    digits = re.sub(r"[^\d.]", "", text)
    return float(digits) if digits else None


# ── Parser ────────────────────────────────────────────────────────────────────

def parse_cards(html: str, category: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    cards = soup.find_all("div", attrs={"data-qa-locator": "product-item"})
    print(f"  Found {len(cards)} cards")
    products = []

    for card in cards:
        try:
            # ── URL & product ID ─────────────────────────────────────────────
            link = card.find("a", href=re.compile(r"/products/"))
            url = link["href"] if link else None
            if url and url.startswith("//"):
                url = "https:" + url

            # ── Name  (title attr is most reliable) ──────────────────────────
            name_link = card.select_one("div.RfADt a")
            name = name_link["title"].strip() if name_link and name_link.get("title") else None
            if not name and name_link:
                name = name_link.get_text(strip=True)

            # ── Current price ─────────────────────────────────────────────────
            price_el = card.select_one("span.ooOxS")
            current_price = clean_price(price_el.get_text()) if price_el else None

            # ── Original price (may not be present if no discount) ────────────
            orig_el = card.find("del") or card.find("span", class_=re.compile(r"original|crossed|linethrough", re.I))
            original_price = clean_price(orig_el.get_text()) if orig_el else None

            # ── Discount % ───────────────────────────────────────────────────
            disc_el = card.select_one("span.IcOsH")
            discount_pct = None
            if disc_el:
                m = re.search(r"(\d+)\s*%", disc_el.get_text())
                discount_pct = int(m.group(1)) if m else None
            elif original_price and current_price and original_price > 0:
                discount_pct = round((original_price - current_price) / original_price * 100, 1)

            # ── Sold count ────────────────────────────────────────────────────
            sold_wrapper = card.select_one("span._1cEkb")
            sold_raw = None
            if sold_wrapper:
                first_span = sold_wrapper.find("span")
                if first_span:
                    text = first_span.get_text(strip=True)
                    if "sold" in text.lower() or re.search(r"\d", text):
                        sold_raw = text

            # ── Rating (count filled star icons) ─────────────────────────────
            filled_stars = card.find_all("i", class_=lambda c: c and "_9-ogB" in c and "Dy1nx" in c)
            rating = len(filled_stars) if filled_stars else None

            # ── Review count ─────────────────────────────────────────────────
            review_el = card.select_one("span.qzqFw")
            review_count = None
            if review_el:
                m = re.search(r"\((\d+)\)", review_el.get_text())
                review_count = int(m.group(1)) if m else None

            products.append({
                "product_id":     extract_product_id(url) if url else None,
                "product_name":   name,
                "product_url":    url,
                "category":       category,
                "current_price":  current_price,
                "original_price": original_price,
                "discount_pct":   discount_pct,
                "sold_count_raw": sold_raw,
                "sold_count":     parse_sold_count(sold_raw),
                "rating":         rating,
                "review_count":   review_count,
                "scraped_at":     datetime.now(timezone.utc).isoformat(),
            })

        except Exception as e:
            print(f"  ⚠ Card error: {e}")

    return products


# ── Scraper ───────────────────────────────────────────────────────────────────

def scrape(categories: dict, max_pages: int, delay_min: float, delay_max: float, output_file: str) -> list[dict]:
    all_products = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1280, "height": 800},
            locale="en-US",
        )
        page = context.new_page()
        stealth_sync(page)

        # Block images/fonts — faster, less bandwidth
        page.route(
            "**/*.{png,jpg,jpeg,gif,webp,svg,woff,woff2,ttf,eot}",
            lambda r: r.abort()
        )

        for cat_name, base_url in categories.items():
            print(f"\n📦 Category: {cat_name}")

            for pg in range(1, max_pages + 1):
                url = f"{base_url}?page={pg}"
                print(f"  → Page {pg}: {url}")

                for attempt in range(2):
                    try:
                        page.goto(url, timeout=30000, wait_until="domcontentloaded")
                        page.wait_for_selector(CARD_SEL, timeout=12000)
                        page.wait_for_timeout(1500)
                        break
                    except PWTimeout:
                        if attempt == 0:
                            print("  ⚠ Timeout, retrying...")
                            time.sleep(3)
                        else:
                            print("  ✗ Skipping page after 2 timeouts")
                            continue

                html = page.content()
                page_products = parse_cards(html, cat_name)
                all_products.extend(page_products)
                print(f"  ✓ {len(page_products)} products (total: {len(all_products)})")

                save_json(all_products, output_file)
                time.sleep(random.uniform(delay_min, delay_max))

        browser.close()

    return all_products


def save_json(products: list[dict], output_file: str = "daraz_products.json"):
    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(products, f, ensure_ascii=False, indent=2)


# ── Entry point ───────────────────────────────────────────────────────────────

def parse_args():
    parser = argparse.ArgumentParser(
        description="Daraz.com.bd Product Scraper",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Examples:\n"
            "  py main.py                                 interactive category picker\n"
            "  py main.py --all                           scrape all categories\n"
            "  py main.py --categories smartphones laptops\n"
            "  py main.py --max-pages 5 --output out.json\n"
        )
    )
    parser.add_argument(
        "--categories", "-c",
        nargs="+",
        metavar="CATEGORY",
        help="One or more category names (skips interactive picker)."
    )
    parser.add_argument(
        "--all", "-a",
        action="store_true",
        help="Scrape all categories without prompting."
    )
    parser.add_argument(
        "--max-pages", "-p",
        type=int,
        default=2,
        metavar="N",
        help="Number of pages to scrape per category (default: 2)."
    )
    parser.add_argument(
        "--delay-min",
        type=float,
        default=2.5,
        metavar="SECONDS",
        help="Minimum delay between page requests in seconds (default: 2.5)."
    )
    parser.add_argument(
        "--delay-max",
        type=float,
        default=5.0,
        metavar="SECONDS",
        help="Maximum delay between page requests in seconds (default: 5.0)."
    )
    parser.add_argument(
        "--output", "-o",
        default="daraz_products.json",
        metavar="FILE",
        help="Output JSON file path (default: daraz_products.json)."
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()

    # ── Resolve categories ────────────────────────────────────────────────────
    if args.all:
        selected = CATEGORIES

    elif args.categories:
        lookup = {k.lower(): (k, v) for k, v in CATEGORIES.items()}
        selected = {}
        for name in args.categories:
            match = lookup.get(name.lower())
            if match:
                selected[match[0]] = match[1]
            else:
                print(f"⚠ Unknown category '{name}' — skipping.")
        if not selected:
            print("✗ No valid categories selected. Exiting.")
            raise SystemExit(1)

    else:
        # No flags — launch interactive picker
        selected = interactive_pick_categories()
        args.max_pages = interactive_pick_pages(default=args.max_pages)

    # ── Print run config ──────────────────────────────────────────────────────
    print("\n🕷  Daraz Scraper")
    print(f"   Categories  : {list(selected.keys())}")
    print(f"   Pages/cat   : {args.max_pages}")
    print(f"   Delay       : {args.delay_min}–{args.delay_max}s")
    print(f"   Output      : {args.output}\n")

    start = time.time()
    products = scrape(
        categories=selected,
        max_pages=args.max_pages,
        delay_min=args.delay_min,
        delay_max=args.delay_max,
        output_file=args.output,
    )
    elapsed = round(time.time() - start, 1)

    print(f"\n✅ Done in {elapsed}s — {len(products)} products → {args.output}")

    fields = ["product_name", "current_price", "discount_pct", "sold_count", "rating", "review_count"]
    print("\n📊 Field coverage:")
    for field in fields:
        filled = sum(1 for p in products if p.get(field) is not None)
        pct = round(filled / len(products) * 100) if products else 0
        bar = "█" * (pct // 5) + "░" * (20 - pct // 5)
        print(f"   {field:<20} {bar} {pct:3d}%  ({filled}/{len(products)})")