import Link from "next/link";
import { ArrowRight, Headphones, RefreshCw, ShieldCheck, Truck } from "lucide-react";
import { StoreNewsletter } from "@/components/shop/StoreNewsletter";
import { StoreProductCard } from "@/components/shop/StoreProductCard";
import type { CatalogCategory, CatalogProduct } from "@/app/(public)/catalog-data";
import { catalogHref } from "@/app/(public)/catalog-data";

const CATEGORY_IMAGES = [
  "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=900",
  "https://images.unsplash.com/photo-1518770660439-4636190af475?w=900",
  "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=900",
  "https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=900",
];

const FALLBACK_CATEGORIES = [
  { id: "fashion", name: "Fashion", description: "Premium Apparel" },
  { id: "electronics", name: "Electronics", description: "Shop Tech" },
  { id: "living", name: "Living", description: "Home Essentials" },
  { id: "beauty", name: "Beauty", description: "Self Care" },
];

const TRUST_BADGES = [
  {
    icon: Truck,
    title: "Fast Delivery",
    description: "Reliable local fulfillment",
  },
  {
    icon: ShieldCheck,
    title: "Secure Checkout",
    description: "Server-verified orders",
  },
  {
    icon: RefreshCw,
    title: "Easy Updates",
    description: "Stock checked at checkout",
  },
  {
    icon: Headphones,
    title: "Seller Support",
    description: "Assisted by CloudCamp AI",
  },
];

type DisplayCategory = {
  id: string;
  name: string;
  description: string;
  href: string;
  image: string;
};

function getDisplayCategories(categories: CatalogCategory[]): DisplayCategory[] {
  const source =
    categories.length > 0
      ? categories.slice(0, 4).map((category) => ({
          id: category.id,
          name: category.name,
          description:
            category.active_product_count > 0
              ? `${category.active_product_count} active products`
              : "Discover",
          href: catalogHref({ categoryId: category.id }),
        }))
      : FALLBACK_CATEGORIES.map((category) => ({
          ...category,
          href: "/shop",
        }));

  return source.map((category, index) => ({
    ...category,
    image: CATEGORY_IMAGES[index % CATEGORY_IMAGES.length],
  }));
}

export function StoreHero() {
  return (
    <section className="relative isolate flex min-h-[580px] items-center overflow-hidden">
      <div className="absolute inset-0 -z-10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1600"
          alt="Luxe Retail storefront interior"
          className="h-full w-full object-cover object-center blur-[2px] scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-900/85 via-slate-900/70 to-slate-900/40 sm:via-slate-900/60" />
      </div>

      <div className="mx-auto w-full max-w-container px-6 py-24">
        <div className="flex max-w-lg flex-col gap-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-300">
            Welcome to Luxe Retail
          </p>
          <h1 className="font-heading text-5xl font-bold leading-[1.15] tracking-tight text-slate-100 lg:text-6xl">
            Modern Elegance,
            <br />
            Curated For
            <br />
            Your Lifestyle
          </h1>
          <p className="text-lg leading-relaxed text-slate-300">
            Explore our exclusive collection of premium apparel and accessories.
            Handpicked designs that blend contemporary fashion with timeless quality,
            bringing you the best in modern retail.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link
              href="/shop"
              className="rounded-lg bg-accent px-8 py-3.5 text-sm font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover hover:shadow-overlay active:scale-[0.98]"
            >
              Shop Now
            </Link>
            <Link
              href="/shop?sort=newest"
              className="rounded-lg border-2 border-white/60 bg-white/10 px-8 py-3 text-sm font-bold text-white transition-all duration-200 hover:bg-white/20 hover:border-white active:scale-[0.98]"
            >
              Explore Trends
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function StoreTrustBadges() {
  return (
    <section className="border-y border-border bg-white">
      <div className="mx-auto max-w-container px-6">
        <div className="grid grid-cols-2 divide-x divide-border md:grid-cols-4">
          {TRUST_BADGES.map(({ icon: Icon, title, description }) => (
            <div key={title} className="flex items-center gap-3 px-6 py-5">
              <Icon
                size={20}
                className="shrink-0 text-accent"
                strokeWidth={1.8}
              />
              <div>
                <p className="text-xs font-semibold text-content">{title}</p>
                <p className="mt-0.5 text-xs text-content-muted">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function StoreCategoryGrid({
  categories,
}: {
  categories: CatalogCategory[];
}) {
  const [first, second, third, fourth] = getDisplayCategories(categories);

  if (!first || !second || !third || !fourth) return null;

  return (
    <section id="categories" className="mx-auto max-w-container px-6 py-20">
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h2 className="font-heading text-3xl font-bold tracking-tight text-content">
            Shop by Category
          </h2>
          <p className="mt-1 text-sm text-content-muted">
            Find exactly what you&apos;re looking for
          </p>
        </div>
        <Link
          href="/shop"
          className="flex items-center gap-1.5 text-sm font-semibold text-accent transition-colors hover:text-accent-hover"
        >
          View All <ArrowRight size={16} />
        </Link>
      </div>

      <div className="grid h-[480px] grid-cols-2 gap-4 md:grid-cols-3">
        <CategoryTile category={first} large />
        <CategoryTile category={second} wide />
        <CategoryTile category={third} />
        <CategoryTile category={fourth} />
      </div>
    </section>
  );
}

function CategoryTile({
  category,
  large = false,
  wide = false,
}: {
  category: DisplayCategory;
  large?: boolean;
  wide?: boolean;
}) {
  return (
    <Link
      href={category.href}
      className={`group relative overflow-hidden rounded-2xl ${
        large ? "row-span-2" : ""
      } ${wide ? "col-span-1 md:col-span-2" : ""}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={category.image}
        alt={category.name}
        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
      <div className="absolute bottom-0 left-0 z-10 p-6">
        <p className="font-heading text-xl font-bold text-white">
          {category.name}
        </p>
        <p className="mb-3 text-xs text-white/75">{category.description}</p>
        {large && (
          <span className="inline-flex items-center rounded-lg bg-white px-4 py-2 text-xs font-semibold uppercase tracking-wide text-content transition-colors group-hover:bg-surface-low">
            Explore
          </span>
        )}
      </div>
    </Link>
  );
}

export function StoreNewArrivals({ products }: { products: CatalogProduct[] }) {
  return (
    <section id="new-arrivals" className="mx-auto max-w-container px-6 py-16">
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h2 className="font-heading text-3xl font-bold tracking-tight text-content">
            New Arrivals
          </h2>
          <p className="mt-1 text-sm text-content-muted">
            The latest additions to the collection
          </p>
        </div>
        <Link
          href="/shop?sort=newest"
          className="flex items-center gap-1.5 text-sm font-semibold text-accent transition-colors hover:text-accent-hover"
        >
          View All <ArrowRight size={16} />
        </Link>
      </div>

      {products.length === 0 ? (
        <p className="text-sm text-content-muted">No products yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
          {products.map((product) => (
            <StoreProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </section>
  );
}

export function StoreHome({
  products,
  categories,
}: {
  products: CatalogProduct[];
  categories: CatalogCategory[];
}) {
  return (
    <>
      <StoreHero />
      <StoreTrustBadges />
      <StoreCategoryGrid categories={categories} />
      <StoreNewArrivals products={products} />
      <StoreNewsletter />
    </>
  );
}
