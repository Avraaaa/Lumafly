"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { RefreshCw, ShieldCheck, ShoppingCart, Star, Truck } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { cn } from "@/lib/utils";
import { useCart } from "@/components/shop/CartProvider";
import { initCampaignAttribution } from "@/lib/campaign-attribution";
import {
  formatDate,
  formatNumber,
  localizedCategoryName,
  localizedProductDescription,
  localizedProductName,
} from "@/lib/locale-utils";
import type { CatalogProduct } from "@/app/(public)/catalog-data";
import { formatPrice, getPublicImageUrl } from "@/app/(public)/catalog-data";

type Tab = "description" | "specs" | "reviews";
const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

function getImages(product: CatalogProduct) {
  return product.images
    .map((image) => ({
      id: image.id,
      alt: image.alt_text || product.name,
      url: getPublicImageUrl(image.storage_path),
    }))
    .filter((image): image is { id: string; alt: string; url: string } =>
      Boolean(image.url),
    );
}

function StoreBadge({
  children,
  variant = "accent",
}: {
  children: ReactNode;
  variant?: "accent" | "primary" | "default";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide",
        variant === "accent" && "bg-accent text-white",
        variant === "primary" && "bg-primary text-white",
        variant === "default" && "bg-surface-container text-content-secondary",
      )}
    >
      {children}
    </span>
  );
}

export function StoreProductDetail({
  product,
  campaignId,
}: {
  product: CatalogProduct;
  campaignId?: string | null;
}) {
  const router = useRouter();
  const t = useTranslations("product");
  const locale = useLocale();
  const { addItem } = useCart();
  const images = getImages(product);
  const [activeImage, setActiveImage] = useState(0);
  const [activeTab, setActiveTab] = useState<Tab>("description");
  const [quantity, setQuantity] = useState(1);
  const inStock = product.stock_qty > 0;
  const discount = product.discount_percentage
    ? Math.round(product.discount_percentage)
    : product.previous_price
    ? Math.round((1 - product.price / product.previous_price) * 100)
    : null;
  const displayName = localizedProductName(product, locale) || product.name;
  const categoryName = localizedCategoryName(product, locale);
  const rating = product.rating ?? 0;
  const selectedImage = images[activeImage];

  // Locale-aware description: show Bangla when available and locale=bn
  const description =
    localizedProductDescription(product, locale) ??
    t("detailsComingSoon");

  useEffect(() => {
    if (campaignId && SHOP_ID) {
      initCampaignAttribution(
        SHOP_ID,
        `/products/${product.id}`,
        `cc_campaign=${campaignId}`,
      );
    }
  }, [campaignId, product.id]);

  function addSelectedItem() {
    if (!inStock) return;
    addItem({
      product_id: product.id,
      name: displayName,
      unit_price: product.price,
      quantity,
      image_url: selectedImage?.url ?? null,
      sku: product.sku,
      stock_qty: product.stock_qty,
    });
  }

  function buyNow() {
    addSelectedItem();
    router.push(
      campaignId ? `/checkout?cc_campaign=${encodeURIComponent(campaignId)}` : "/checkout",
    );
  }

  return (
    <div className="grid grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-16">
      <div className="flex flex-col gap-4">
        <div className="relative aspect-square overflow-hidden rounded-2xl bg-surface-low">
          {selectedImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={selectedImage.url}
              alt={selectedImage.alt}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-surface-low text-sm text-content-muted">
              {displayName}
            </div>
          )}

          <div className="absolute left-4 top-4 flex flex-col gap-2">
            {discount && <StoreBadge variant="primary">-{discount}%</StoreBadge>}
            {!inStock && <StoreBadge variant="default">{t("outOfStock")}</StoreBadge>}
          </div>

        </div>

        {images.length > 1 && (
          <div className="flex gap-3">
            {images.map((image, index) => (
              <button
                key={image.id}
                type="button"
                onClick={() => setActiveImage(index)}
                className={cn(
                  "relative h-20 w-20 overflow-hidden rounded-xl border-2 bg-surface-low transition-all",
                  activeImage === index
                    ? "border-primary"
                    : "border-transparent hover:border-border-strong",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.url}
                  alt={image.alt}
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-2">
          {categoryName && (
            <span className="text-xs font-semibold uppercase tracking-widest text-accent">
              {categoryName}
            </span>
          )}
        {product.previous_price && <StoreBadge>{t("limitedOffer")}</StoreBadge>}
        {product.brand && <StoreBadge variant="default">{product.brand}</StoreBadge>}
      </div>

      <h1 className="font-heading text-3xl font-bold leading-tight tracking-tight text-content lg:text-4xl">
          {displayName}
        </h1>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                size={16}
                className={cn(
                  star <= Math.round(rating)
                    ? "fill-amber-400 text-amber-400"
                    : "text-content-muted",
                )}
              />
            ))}
          </div>
          <span className="text-sm font-semibold text-content">
            {rating ? formatNumber(rating.toFixed(1), locale) : t("newArrival")}
          </span>
          {product.review_count > 0 && (
            <span className="text-sm text-content-muted">
              ({formatNumber(product.review_count, locale)})
            </span>
          )}
          <span
            className={cn(
              "ml-2 text-xs font-semibold",
              inStock ? "text-green-600" : "text-red-500",
            )}
          >
            {inStock
              ? t("stockCount", { count: formatNumber(product.stock_qty, locale) })
              : t("outOfStock")}
          </span>
        </div>

        <div className="flex items-baseline gap-3">
          <span className="font-heading text-3xl font-bold text-content">
            {formatPrice(product.price, locale)}
          </span>
          {product.previous_price && (
            <span className="text-lg text-content-muted line-through">
              {formatPrice(product.previous_price, locale)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center overflow-hidden rounded-lg border border-border">
            <button
              type="button"
              onClick={() => setQuantity((current) => Math.max(1, current - 1))}
              className="flex h-12 w-10 items-center justify-center text-lg text-content-secondary transition-colors hover:bg-surface-low"
            >
              -
            </button>
            <span className="w-10 text-center text-sm font-semibold text-content">
              {formatNumber(quantity, locale)}
            </span>
            <button
              type="button"
              onClick={() =>
                setQuantity((current) =>
                  Math.min(product.stock_qty || 1, current + 1),
                )
              }
              className="flex h-12 w-10 items-center justify-center text-lg text-content-secondary transition-colors hover:bg-surface-low"
            >
              +
            </button>
          </div>

          <button
            type="button"
            onClick={addSelectedItem}
            disabled={!inStock}
            className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-8 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-accent-hover hover:shadow-overlay disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]"
          >
            <ShoppingCart size={18} />
            {t("addToCart")}
          </button>
        </div>

        <button
          type="button"
          disabled={!inStock}
          onClick={buyNow}
          className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-primary px-8 text-[15px] font-semibold text-white shadow-raised transition-all duration-200 hover:bg-primary/90 hover:shadow-overlay disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]"
        >
          {t("buyNow")}
        </button>

        <p className="flex items-center gap-1.5 text-xs text-content-muted">
          <Truck size={14} className="text-accent" />
          {t("deliveryNote")}
        </p>

        <div className="grid grid-cols-3 gap-3 border-t border-border pt-2">
          {[
            { label: t("fastDelivery"), sub: t("fastDeliverySub") },
            { label: t("secureOrder"), sub: t("secureOrderSub") },
            { label: t("stockChecked"), sub: t("stockCheckedSub") },
          ].map(({ label, sub }, i) => {
            const icons = [Truck, ShieldCheck, RefreshCw];
            const Icon = icons[i];
            return (
              <div key={label} className="flex flex-col items-center gap-1 text-center">
                <Icon size={18} className="text-accent" strokeWidth={1.5} />
                <p className="text-xs font-semibold text-content">{label}</p>
                <p className="text-[10px] text-content-muted">{sub}</p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-8 lg:col-span-2">
        <div className="mb-8 flex gap-8 border-b border-border">
          {(["description", "specs", "reviews"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={cn(
                "pb-3 text-sm font-semibold capitalize transition-colors",
                activeTab === tab
                  ? "border-b-2 border-primary text-primary"
                  : "text-content-muted hover:text-content-secondary",
              )}
            >
              {tab === "reviews"
                ? `${t("tabs.reviews")} (${formatNumber(product.review_count, locale)})`
                : tab === "description"
                ? t("tabs.description")
                : t("tabs.specs")}
            </button>
          ))}
        </div>

        {activeTab === "description" && (
          <div className="max-w-2xl">
            <p className="whitespace-pre-line leading-relaxed text-content-secondary">
              {description}
            </p>
            {product.sku && (
              <p className="mt-4 text-sm text-content-muted">
                {t("sku")}: <span className="font-semibold text-content">{product.sku}</span>
              </p>
            )}
            {product.tags && product.tags.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {product.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-surface-container px-3 py-1 text-xs capitalize text-content-secondary"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "specs" && (
          <div className="grid max-w-2xl gap-2 text-sm text-content-muted sm:grid-cols-2">
            <p>{t("unit")}: {product.unit || t("standardUnit")}</p>
            <p>{t("category")}: {categoryName || t("uncategorized")}</p>
            {product.brand && <p>{t("specBrand")}: {product.brand}</p>}
            {product.color && <p>{t("specColor")}: {product.color}</p>}
            {product.materials && <p>{t("specMaterials")}: {product.materials}</p>}
            {product.expiry_date && (
              <p>{t("specExpiry")}: {formatDate(product.expiry_date, locale)}</p>
            )}
            <p>{t("specSold")}: {formatNumber(product.sold_count, locale)}</p>
            <p>{t("specReviews")}: {formatNumber(product.review_count, locale)}</p>
          </div>
        )}

        {activeTab === "reviews" && (
          <div className="max-w-2xl">
            <p className="text-sm text-content-muted">
              {product.review_count > 0
                ? t("reviewSummary", {
                    count: formatNumber(product.review_count, locale),
                    rating: formatNumber(rating.toFixed(1), locale),
                  })
                : t("noReviews")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
