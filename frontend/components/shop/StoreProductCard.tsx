"use client";

import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { AddToCartButton } from "@/components/shop/AddToCartButton";
import { TrackProductView } from "@/components/analytics/TrackProductView";
import type { CatalogProduct } from "@/app/(public)/catalog-data";
import { formatPrice, getPublicImageUrl } from "@/app/(public)/catalog-data";
import { localizedCategoryName, localizedProductName } from "@/lib/locale-utils";

const SHOP_ID = process.env.NEXT_PUBLIC_SHOP_ID;

function getPrimaryImage(product: CatalogProduct) {
  const image = product.images[0];
  if (!image) return null;
  return getPublicImageUrl(image.storage_path);
}

function campaignHref(path: string, campaignId?: string | null) {
  if (!campaignId) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}cc_campaign=${encodeURIComponent(campaignId)}`;
}

export function StoreProductCard({
  product,
  campaignId,
}: {
  product: CatalogProduct;
  campaignId?: string | null;
}) {
  const t = useTranslations("product");
  const locale = useLocale();
  const imageUrl = getPrimaryImage(product);
  const inStock = product.stock_qty > 0;
  const hasSale = Boolean(product.previous_price);
  const discount = product.discount_percentage ? Math.round(product.discount_percentage) : null;
  const displayName = localizedProductName(product, locale) || product.name;
  const categoryName = localizedCategoryName(product, locale);
  const productHref = campaignHref(`/products/${product.id}`, campaignId);

  return (
    <div className="group relative overflow-hidden rounded-xl bg-white shadow-raised transition-all duration-300 hover:shadow-overlay">
      {SHOP_ID && <TrackProductView shopId={SHOP_ID} productId={product.id} />}
      <Link
        href={productHref}
        className="relative block aspect-square overflow-hidden bg-surface-low"
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={product.images[0]?.alt_text || displayName}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-4 text-center text-xs text-content-muted">
            {displayName}
          </div>
        )}

        <div className="absolute left-3 top-3 flex flex-col gap-1.5">
          {hasSale && (
            <span className="rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
              {discount ? `-${discount}%` : t("sale")}
            </span>
          )}
          {!inStock && (
            <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-content">
              {t("soldOut")}
            </span>
          )}
        </div>
      </Link>

      <div className="p-4">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-content-muted">
          {product.brand || categoryName || t("brand")}
        </p>
        <Link
          href={productHref}
          className="line-clamp-1 font-heading text-sm font-semibold text-content transition-colors hover:text-primary"
        >
          {displayName}
        </Link>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-content">
                {formatPrice(product.price, locale)}
              </span>
              {product.previous_price && (
                <span className="text-xs text-content-muted line-through">
                  {formatPrice(product.previous_price, locale)}
                </span>
              )}
            </div>
            {product.sku && (
              <p className="mt-0.5 truncate text-[10px] text-content-muted">
                {t("sku")} {product.sku}
              </p>
            )}
          </div>

          <AddToCartButton
            item={{
              product_id: product.id,
              name: displayName,
              unit_price: product.price,
              quantity: 1,
              image_url: imageUrl,
              sku: product.sku,
              stock_qty: product.stock_qty,
            }}
            disabled={!inStock}
            compact
            ariaLabel={t("addToCartAria", { name: displayName })}
          >
            <ShoppingCart size={18} />
          </AddToCartButton>
        </div>
      </div>
    </div>
  );
}
