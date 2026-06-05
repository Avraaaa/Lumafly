"""
Daraz.com.bd Scraper — API edition
----------------------------------
Hits Daraz listing JSON endpoints directly where available.

Supports:
  1. Normal category URLs:
       https://www.daraz.com.bd/smartphones/

  2. Catalog search fallback URLs:
       https://www.daraz.com.bd/catalog/?q=skin+care

Usage:
  py scraper.py
  py scraper.py --all
  py scraper.py --all --max-pages 1
  py scraper.py --categories skin-care hair-care
  py scraper.py --categories smartphones laptops --max-pages 5
  py scraper.py --delay-min 1 --delay-max 2
  py scraper.py --output daraz_products.json

Install:
  pip install requests tqdm questionary
"""

import argparse
import json
import random
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

import requests

try:
    from tqdm import tqdm
    HAS_TQDM = True
except ImportError:
    HAS_TQDM = False

try:
    import questionary
    from questionary import Style
    HAS_QUESTIONARY = True
except ImportError:
    HAS_QUESTIONARY = False


# ── Config ────────────────────────────────────────────────────────────────────

CATEGORIES_FILE = Path("categories.json")
NON_JSON = object()

try:
    with CATEGORIES_FILE.open("r", encoding="utf-8") as f:
        CATEGORIES = json.load(f)
except FileNotFoundError:
    print("⚠ categories.json not found, using defaults.")
    CATEGORIES = {
        "smartphones": "https://www.daraz.com.bd/smartphones/",
        "laptops": "https://www.daraz.com.bd/laptops/",
        "mens-clothing": "https://www.daraz.com.bd/mens-clothing/",
        "panjabi": "https://www.daraz.com.bd/catalog/?q=panjabi",
        "skin-care": "https://www.daraz.com.bd/catalog/?q=skin+care",
    }


HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
    "Referer": "https://www.daraz.com.bd/",
    "Origin": "https://www.daraz.com.bd",
    "X-Requested-With": "XMLHttpRequest",
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Dest": "empty",
}

HTML_HEADERS = {
    **HEADERS,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Dest": "document",
}


MENU_STYLE = Style([
    ("qmark", "fg:#00bcd4 bold"),
    ("question", "fg:#ffffff bold"),
    ("answer", "fg:#00bcd4 bold"),
    ("pointer", "fg:#00bcd4 bold"),
    ("highlighted", "fg:#00bcd4 bold"),
    ("selected", "fg:#00e676"),
    ("separator", "fg:#444444"),
    ("instruction", "fg:#888888 italic"),
]) if HAS_QUESTIONARY else None


# ── Helpers ───────────────────────────────────────────────────────────────────

def log(message: str) -> None:
    if HAS_TQDM:
        tqdm.write(message)
    else:
        print(message)


def safe_filename(text: str, max_len: int = 90) -> str:
    text = re.sub(r"[^a-zA-Z0-9_-]+", "_", text)
    text = text.strip("_")
    return text[-max_len:] or "debug"


def build_api_url(base_url: str, page: int) -> str:
    """
    Build Daraz API URL safely.

    For catalog URLs, we force API params before q=...
    Example:
      base:
        https://www.daraz.com.bd/catalog/?q=skin+care

      output:
        https://www.daraz.com.bd/catalog/?ajax=true&isFirstRequest=true&page=1&q=skin+care
    """
    parts = urlsplit(base_url)

    existing_params = parse_qsl(parts.query, keep_blank_values=True)

    # Remove API params if already present
    existing_params = [
        (key, value)
        for key, value in existing_params
        if key not in {"ajax", "isFirstRequest", "page"}
    ]

    ordered_params = [
        ("ajax", "true"),
        ("isFirstRequest", "true"),
        ("page", str(page)),
    ] + existing_params

    return urlunsplit((
        parts.scheme,
        parts.netloc,
        parts.path,
        urlencode(ordered_params),
        parts.fragment,
    ))


def warm_up_session(session: requests.Session, base_url: str) -> None:
    """
    Some Daraz catalog searches return HTML unless the session first visits
    the normal page and receives cookies.
    """
    if "/catalog/" not in base_url:
        return

    try:
        session.get(
            base_url,
            headers={
                **HTML_HEADERS,
                "Referer": "https://www.daraz.com.bd/",
            },
            timeout=45,
        )
    except requests.exceptions.RequestException:
        pass


# ── Interactive picker ────────────────────────────────────────────────────────

def interactive_pick_categories() -> dict:
    if not HAS_QUESTIONARY:
        print("⚠ questionary not installed — falling back to all categories.\n")
        return CATEGORIES

    print()
    selected_names = questionary.checkbox(
        "Select categories to scrape  (↑↓ move, Space select, Enter confirm)",
        choices=list(CATEGORIES.keys()),
        style=MENU_STYLE,
    ).ask()

    if selected_names is None:
        raise SystemExit(0)

    if not selected_names:
        print("⚠ No categories selected — scraping all.")
        return CATEGORIES

    return {name: CATEGORIES[name] for name in selected_names}


def interactive_pick_pages(default: int = 3) -> int:
    if not HAS_QUESTIONARY:
        return default

    answer = questionary.text(
        f"How many pages per category?  (default: {default})",
        default=str(default),
        validate=lambda v: True if v.isdigit() and int(v) >= 1 else "Enter a whole number ≥ 1",
        style=MENU_STYLE,
    ).ask()

    if answer is None:
        raise SystemExit(0)

    return int(answer)


# ── Parser ────────────────────────────────────────────────────────────────────

def extract_product_id(url: str) -> str | None:
    m = re.search(r"-i(\d+)\.html", url or "")
    return m.group(1) if m else None


def parse_discount(discount_str) -> int | float | None:
    if discount_str is None:
        return None

    text = str(discount_str).strip()
    if not text:
        return None

    m = re.search(r"(\d+(?:\.\d+)?)", text)
    if not m:
        return None

    value = float(m.group(1))
    return int(value) if value.is_integer() else value


def parse_number(value) -> int | None:
    """
    Converts:
      '73' -> 73
      '1,234' -> 1234
      '1.2K' -> 1200
    """
    if value is None:
        return None

    text = str(value).strip().replace(",", "")
    if not text:
        return None

    multiplier = 1

    if text.lower().endswith("k"):
        multiplier = 1000
        text = text[:-1]

    try:
        return int(float(text) * multiplier)
    except ValueError:
        return None


def parse_float(value) -> float | None:
    if value is None:
        return None

    text = str(value).strip().replace(",", "")
    if not text:
        return None

    try:
        return float(text)
    except ValueError:
        return None


def parse_items(data: dict, category: str) -> list[dict]:
    """Extract products from Daraz JSON response."""
    items = data.get("mods", {}).get("listItems", [])
    products = []

    for item in items:
        if item.get("tItemType") and item.get("tItemType") != "nt_product":
            continue

        url = item.get("itemUrl", "")
        if url.startswith("//"):
            url = "https:" + url

        current_price = parse_float(item.get("price"))
        original_price = parse_float(item.get("originalPrice"))

        discount_pct = parse_discount(item.get("discount", ""))
        if discount_pct is None and original_price and current_price and original_price > 0:
            discount_pct = round((original_price - current_price) / original_price * 100, 1)

        rating = parse_float(item.get("ratingScore"))
        review_count = parse_number(item.get("review"))

        products.append({
            "product_id": item.get("itemId") or extract_product_id(url),
            "product_name": item.get("name") or None,
            "product_url": url or None,
            "category": category,
            "brand": item.get("brandName") or None,
            "seller": item.get("sellerName") or None,
            "location": item.get("location") or None,
            "current_price": current_price,
            "original_price": original_price,
            "discount_pct": discount_pct,
            "sold_count": None,
            "rating": rating,
            "review_count": review_count,
            "in_stock": item.get("inStock", True),
            "is_sponsored": item.get("isSponsored", False),
            "image_url": item.get("image") or None,
            "scraped_at": datetime.now(timezone.utc).isoformat(),
        })

    return products


# ── Persistence ───────────────────────────────────────────────────────────────

def dedupe_products(products: list[dict]) -> tuple[list[dict], int]:
    seen: set[str] = set()
    unique: list[dict] = []

    for product in products:
        key = str(product.get("product_id") or product.get("product_url") or "")

        if not key:
            unique.append(product)
            continue

        if key not in seen:
            seen.add(key)
            unique.append(product)

    dropped = len(products) - len(unique)
    return unique, dropped


def save_json(products: list[dict], output_file: str) -> int:
    unique, dropped = dedupe_products(products)

    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(unique, f, ensure_ascii=False, indent=2)

    return dropped


def save_failures(failures: list[dict], path: str = "failures.json") -> None:
    failure_path = Path(path)

    if failures:
        with failure_path.open("w", encoding="utf-8") as f:
            json.dump(failures, f, ensure_ascii=False, indent=2)
    else:
        if failure_path.exists():
            failure_path.unlink()


# ── Scraper ───────────────────────────────────────────────────────────────────

def fetch_page(
    session: requests.Session,
    base_url: str,
    page: int,
    debug_non_json: bool = True,
):
    """
    Fetch one Daraz listing API page.

    Returns:
      dict      -> success
      None      -> retryable failure
      NON_JSON  -> permanent non-JSON response, usually HTML
    """
    api_url = build_api_url(base_url, page)

    try:
        # Warm cookies for catalog search pages
        warm_up_session(session, base_url)

        headers = {
            **HEADERS,
            "Referer": base_url,
        }

        resp = session.get(api_url, headers=headers, timeout=45)
        resp.raise_for_status()

        content_type = resp.headers.get("content-type", "").lower()

        # Try JSON even if content-type is wrong
        try:
            return resp.json()
        except ValueError:
            pass

        log(f"    ⚠ Non-JSON response: {api_url}")
        log(f"      content-type: {content_type}")

        if debug_non_json:
            debug_dir = Path("debug_responses")
            debug_dir.mkdir(exist_ok=True)

            path_slug = urlsplit(base_url).path.strip("/").replace("/", "_") or "category"
            url_slug = safe_filename(base_url)

            debug_file = debug_dir / f"{path_slug}_{url_slug}_page_{page}.html"

            debug_file.write_text(
                resp.text[:100000],
                encoding="utf-8",
                errors="ignore",
            )

            log(f"      saved preview: {debug_file}")

        return NON_JSON

    except requests.exceptions.Timeout:
        log(f"    ⚠ Timeout: {api_url}")
    except requests.exceptions.HTTPError as e:
        status_code = e.response.status_code if e.response is not None else "unknown"
        log(f"    ⚠ HTTP {status_code}: {api_url}")
    except requests.exceptions.RequestException as e:
        log(f"    ⚠ Request error: {e}")

    return None


def scrape(
    categories: dict,
    max_pages: int,
    delay_min: float,
    delay_max: float,
    output_file: str,
    failures_file: str,
) -> tuple[list[dict], list[dict]]:
    all_products: list[dict] = []
    failures: list[dict] = []

    session = requests.Session()

    for cat_name, base_url in categories.items():
        print(f"\n📦 Category: {cat_name}")

        page_range = range(1, max_pages + 1)

        iterator = (
            tqdm(page_range, desc=f"  {cat_name}", unit="page", leave=True)
            if HAS_TQDM else page_range
        )

        for pg in iterator:
            if not HAS_TQDM:
                print(f"  → Page {pg}")

            data = fetch_page(session, base_url, pg)

            # Retry only retryable failures.
            # NON_JSON is deterministic enough to skip retries.
            for wait in (15, 30):
                if data is not None:
                    break

                log(f"    ↻ Retrying in {wait}s...")
                time.sleep(wait)
                data = fetch_page(session, base_url, pg)

            if data is NON_JSON:
                log(f"  ✗ Skipping page {pg}: category URL does not expose JSON API")
                failures.append({
                    "url": base_url,
                    "api_url": build_api_url(base_url, pg),
                    "category": cat_name,
                    "page": pg,
                    "reason": "non_json_response",
                })
                save_failures(failures, failures_file)
                continue

            if data is None:
                log(f"  ✗ Skipping page {pg} after retry")
                failures.append({
                    "url": base_url,
                    "api_url": build_api_url(base_url, pg),
                    "category": cat_name,
                    "page": pg,
                    "reason": "request_failed",
                })
                save_failures(failures, failures_file)
                continue

            products = parse_items(data, cat_name)
            all_products.extend(products)

            dropped = save_json(all_products, output_file)

            if products:
                log(f"  ✓ {len(products)} products (total: {len(all_products)}, {dropped} dupes dropped)")
            else:
                log(f"  ⚠ 0 products found on page {pg}")

            if pg != max_pages:
                time.sleep(random.uniform(delay_min, delay_max))

    save_json(all_products, output_file)
    save_failures(failures, failures_file)

    return all_products, failures


# ── Reporting ─────────────────────────────────────────────────────────────────

def print_field_coverage(products: list[dict]) -> None:
    fields = [
        "product_name",
        "current_price",
        "discount_pct",
        "rating",
        "review_count",
        "brand",
        "location",
    ]

    total = len(products)

    print("\n📊 Field coverage:")

    for field in fields:
        filled = sum(1 for p in products if p.get(field) not in (None, "", []))
        pct = round((filled / total) * 100) if total else 0
        bars = round(pct / 5)
        bar = "█" * bars + "░" * (20 - bars)

        print(f"   {field:<20} {bar} {pct:>3}%  ({filled}/{total})")


# ── CLI ───────────────────────────────────────────────────────────────────────

def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Daraz.com.bd API-mode scraper")

    parser.add_argument(
        "--categories",
        nargs="+",
        help="Category names from categories.json, e.g. smartphones laptops panjabi",
    )

    parser.add_argument(
        "--all",
        action="store_true",
        help="Scrape all categories from categories.json",
    )

    parser.add_argument(
        "--max-pages",
        type=int,
        default=None,
        help="Pages per category",
    )

    parser.add_argument(
        "--delay-min",
        type=float,
        default=1.5,
        help="Minimum delay between successful page requests",
    )

    parser.add_argument(
        "--delay-max",
        type=float,
        default=3.5,
        help="Maximum delay between successful page requests",
    )

    parser.add_argument(
        "--output",
        default="daraz_products.json",
        help="Output JSON file",
    )

    parser.add_argument(
        "--failures-output",
        default="failures.json",
        help="Failures JSON file",
    )

    return parser.parse_args()


def choose_categories(args: argparse.Namespace) -> dict:
    if args.all:
        return CATEGORIES

    if args.categories:
        selected = {}

        for name in args.categories:
            if name not in CATEGORIES:
                available = ", ".join(CATEGORIES.keys())
                raise SystemExit(
                    f"Unknown category: {name}\n\n"
                    f"Available categories:\n{available}"
                )

            selected[name] = CATEGORIES[name]

        return selected

    return interactive_pick_categories()


def main() -> None:
    args = parse_args()

    if args.delay_min < 0 or args.delay_max < 0:
        raise SystemExit("Delay values must be non-negative.")

    if args.delay_min > args.delay_max:
        raise SystemExit("--delay-min cannot be greater than --delay-max.")

    categories = choose_categories(args)
    max_pages = args.max_pages if args.max_pages is not None else interactive_pick_pages(default=3)

    if max_pages < 1:
        raise SystemExit("--max-pages must be at least 1.")

    print("\n🕷  Daraz Scraper  (API mode — no browser needed)")
    print(f"   Categories : {list(categories.keys())}")
    print(f"   Pages/cat  : {max_pages}")
    print(f"   Delay      : {args.delay_min}–{args.delay_max}s")
    print(f"   Output     : {args.output}")
    print()

    started = time.time()

    products, failures = scrape(
        categories=categories,
        max_pages=max_pages,
        delay_min=args.delay_min,
        delay_max=args.delay_max,
        output_file=args.output,
        failures_file=args.failures_output,
    )

    unique_products, dropped = dedupe_products(products)
    elapsed = time.time() - started

    print(f"\n✅ Done in {elapsed:.1f}s")
    print(f"   Products scraped : {len(unique_products)}")

    if dropped:
        print(f"   Dupes dropped    : {dropped}")

    print(f"   Saved to         : {args.output}")

    if failures:
        print(f"   ⚠ {len(failures)} page(s) failed → {args.failures_output}")

    print_field_coverage(unique_products)


if __name__ == "__main__":
    main()