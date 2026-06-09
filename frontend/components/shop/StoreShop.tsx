"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Filter, Search, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import { StoreProductCard } from "@/components/shop/StoreProductCard";
import {
  initCampaignAttribution,
  trackStorefrontEvent,
} from "@/lib/campaign-attribution";
import { formatNumber, localizedCategoryName } from "@/lib/locale-utils";
import type { CatalogCategory, CatalogProduct } from "@/app/(public)/catalog-data";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

const PAGE_SIZE = 24;

const SORT_OPTION_KEYS = [
  { value: "relevance", key: "sortRelevance" },
  { value: "newest", key: "sortNewest" },
  { value: "price-asc", key: "sortPriceLow" },
  { value: "price-desc", key: "sortPriceHigh" },
  { value: "best", key: "sortNameAz" },
] as const;

function categoryLabel(category: CatalogCategory, locale: string) {
  const name = localizedCategoryName(category, locale) ?? category.name;
  return category.active_product_count > 0
    ? `${name} (${formatNumber(category.active_product_count, locale)})`
    : name;
}

function getPages(current: number, totalPages: number): Array<number | "..."> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  if (current <= 3) return [1, 2, 3, "...", totalPages];
  if (current >= totalPages - 2) {
    return [1, "...", totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, "...", current, "...", totalPages];
}

function sortProducts(products: CatalogProduct[], sort: string) {
  const sorted = [...products];
  if (sort === "price-asc") {
    sorted.sort((left, right) => left.price - right.price);
  }
  if (sort === "price-desc") {
    sorted.sort((left, right) => right.price - left.price);
  }
  return sorted;
}

export function StoreShop({
  products,
  categories,
  total,
  page,
  heading,
  campaignId,
}: {
  products: CatalogProduct[];
  categories: CatalogCategory[];
  total: number;
  page: number;
  heading: string;
  campaignId?: string | null;
}) {
  const t = useTranslations("shop");
  const locale = useLocale();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const searchParams = useSearchParams();
  const sort = searchParams.get("sort") ?? "relevance";
  const visibleProducts = sortProducts(products, sort);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    if (campaignId && SHOP_ID) {
      initCampaignAttribution(SHOP_ID, "/shop", `cc_campaign=${campaignId}`);
    }
  }, [campaignId]);

  return (
    <div className="mx-auto max-w-container px-6 py-10">
      <nav className="mb-6 flex items-center gap-2 text-xs text-content-muted">
        <Link href="/" className="transition-colors hover:text-primary">
          {t("home")}
        </Link>
        <span>/</span>
        <Link href="/shop" className="transition-colors hover:text-primary">
          {t("title")}
        </Link>
      </nav>

      <div className="mb-8">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-content">
          {heading}
        </h1>
        <p className="mt-1 text-sm text-content-muted">
          {total === 0
            ? t("noProductsFound")
            : t("showing", {
                visible: formatNumber(Math.min(PAGE_SIZE, total), locale),
                total: formatNumber(total, locale),
              })}
        </p>
      </div>

      <div className="flex gap-10">
        <div className="hidden w-52 shrink-0 md:block">
          <ShopFilters categories={categories} />
        </div>

        <div className="min-w-0 flex-1">
          <ShopToolbar
            total={total}
            onMobileFilterToggle={() => setMobileFiltersOpen(true)}
          />
          <ProductGrid products={visibleProducts} campaignId={campaignId} />
          <Pagination totalPages={totalPages} current={page} />
        </div>
      </div>

      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label={t("closeFilters")}
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <div className="absolute bottom-0 right-0 top-0 w-72 overflow-y-auto bg-white p-6 shadow-floating">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="font-heading font-bold text-content">{t("filters")}</h2>
              <button
                type="button"
                aria-label={t("closeFilters")}
                onClick={() => setMobileFiltersOpen(false)}
                className="rounded-lg p-1.5 transition-colors hover:bg-surface-low"
              >
                <X size={20} className="text-content-secondary" />
              </button>
            </div>
            <ShopFilters categories={categories} />
          </div>
        </div>
      )}
    </div>
  );
}

function ShopFilters({ categories }: { categories: CatalogCategory[] }) {
  const t = useTranslations("shop");
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const category = params.get("category") ?? "";
  const query = params.get("q") ?? "";
  const hasFilters = Boolean(category || query);

  const update = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(params.toString());
      if (!value) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      next.delete("page");
      router.push(`/shop${next.toString() ? `?${next.toString()}` : ""}`);
    },
    [params, router],
  );

  return (
    <aside className="flex w-full flex-col gap-7">
      <div className="flex items-center justify-between">
        <h3 className="font-heading text-sm font-bold uppercase tracking-widest text-content">
          {t("filters")}
        </h3>
        {hasFilters && (
          <button
            type="button"
            onClick={() => router.push("/shop")}
            className="text-xs font-semibold text-accent transition-colors hover:text-accent-hover"
          >
            {t("clearAll")}
          </button>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const query = String(form.get("q") ?? "").trim();
          if (query && SHOP_ID) {
            trackStorefrontEvent(SHOP_ID, "search", { query, path: "/shop" });
          }
          update("q", query || null);
        }}
        className="flex flex-col gap-3"
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-content">
          {t("category")}
        </p>
        <div className="flex gap-2">
          <input
            name="q"
            defaultValue={query}
            placeholder={t("filterByCategory")}
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-surface-low px-3 py-2 text-sm outline-none transition-all focus:border-primary focus:bg-white"
          />
          <button
            type="submit"
            className="rounded-lg bg-primary px-3 py-2 text-white"
            aria-label={t("filterByCategory")}
          >
            <Search size={16} />
          </button>
        </div>
      </form>

      <div className="h-px bg-border" />

      <div className="flex flex-col gap-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-content">
          {t("filterByCategory")}
        </p>
        <ul className="flex flex-col gap-2">
          <li>
            <label className="group flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={category === ""}
                onChange={() => update("category", null)}
                className="h-4 w-4 rounded border-border-strong accent-primary"
              />
              <span
                className={cn(
                  "text-sm transition-colors",
                  category === ""
                    ? "font-semibold text-content"
                    : "text-content-secondary group-hover:text-content",
                )}
              >
                {t("allProducts")}
              </span>
            </label>
          </li>
          {categories.map((item) => (
            <li key={item.id}>
              <label className="group flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={category === item.id}
                  onChange={() =>
                    update("category", category === item.id ? null : item.id)
                  }
                  className="h-4 w-4 rounded border-border-strong accent-primary"
                />
                <span
                  className={cn(
                    "text-sm transition-colors",
                    category === item.id
                      ? "font-semibold text-content"
                      : "text-content-secondary group-hover:text-content",
                  )}
                >
                  {categoryLabel(item, locale)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

function ShopToolbar({
  total,
  onMobileFilterToggle,
}: {
  total: number;
  onMobileFilterToggle: () => void;
}) {
  const t = useTranslations("shop");
  const router = useRouter();
  const params = useSearchParams();
  const locale = useLocale();
  const sort = params.get("sort") ?? "relevance";

  function handleSort(value: string) {
    const next = new URLSearchParams(params.toString());
    next.set("sort", value);
    next.delete("page");
    router.push(`/shop?${next.toString()}`);
  }

  return (
    <div className="mb-6 flex items-center justify-between">
      <p className="text-sm text-content-muted">
        {t("showing", {
          visible: formatNumber(Math.min(PAGE_SIZE, total), locale),
          total: formatNumber(total, locale),
        })}
      </p>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMobileFilterToggle}
          className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-content-secondary transition-colors hover:bg-surface-low md:hidden"
        >
          <Filter size={15} /> {t("filters")}
        </button>

        <div className="flex items-center gap-2">
          <span className="hidden text-sm text-content-muted md:inline">
            {t("sortBy")}
          </span>
          <select
            value={sort}
            onChange={(event) => handleSort(event.target.value)}
            className="rounded-lg border border-border bg-white px-3 py-2 text-sm text-content outline-none focus:border-primary"
            title={t("sortBy")}
          >
            {SORT_OPTION_KEYS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.key)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

function ProductGrid({
  products,
  campaignId,
}: {
  products: CatalogProduct[];
  campaignId?: string | null;
}) {
  const t = useTranslations("shop");
  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container">
          <Search size={28} className="text-content-muted" strokeWidth={1.5} />
        </div>
        <h3 className="font-heading mb-1 text-lg font-semibold text-content">
          {t("noProductsFound")}
        </h3>
        <p className="text-sm text-content-muted">
          {t("noProductsFoundHint")}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-5 lg:grid-cols-3">
      {products.map((product) => (
        <StoreProductCard
          key={product.id}
          product={product}
          campaignId={campaignId}
        />
      ))}
    </div>
  );
}

function Pagination({
  totalPages,
  current,
}: {
  totalPages: number;
  current: number;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const locale = useLocale();

  if (totalPages <= 1) return null;

  function goTo(page: number) {
    const next = new URLSearchParams(params.toString());
    next.set("page", String(page));
    router.push(`/shop?${next.toString()}`);
  }

  return (
    <div className="mt-12 flex items-center justify-center gap-1.5">
      <button
        type="button"
        onClick={() => goTo(current - 1)}
        disabled={current === 1}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-content-secondary transition-colors hover:bg-surface-low disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ChevronLeft size={16} />
      </button>

      {getPages(current, totalPages).map((page, index) =>
        page === "..." ? (
          <span
            key={`ellipsis-${index}`}
            className="flex h-9 w-9 items-center justify-center text-sm text-content-muted"
          >
            ...
          </span>
        ) : (
          <button
            key={page}
            type="button"
            onClick={() => goTo(page)}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-lg text-sm font-semibold transition-colors",
              page === current
                ? "bg-primary text-white shadow-raised"
                : "border border-border text-content-secondary hover:bg-surface-low",
            )}
          >
            {formatNumber(page, locale)}
          </button>
        ),
      )}

      <button
        type="button"
        onClick={() => goTo(current + 1)}
        disabled={current === totalPages}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-border text-content-secondary transition-colors hover:bg-surface-low disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
