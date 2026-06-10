"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Archive, Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { getProduct, archiveProduct, getImageUrl, listCategories } from "@/lib/api/client";
import { Category, Product } from "@/lib/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "sonner";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  localizedCategoryName,
  localizedProductDescription,
  localizedProductName,
} from "@/lib/locale-utils";

function getRouteId(id: string | string[] | undefined): string | undefined {
  return Array.isArray(id) ? id[0] : id;
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{value}</dd>
    </div>
  );
}

export default function ProductDetailPage() {
  const params = useParams();
  const productId = getRouteId(params.id);
  const router = useRouter();
  const t = useTranslations("adminProducts");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [product, setProduct] = useState<Product | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [loading, setLoading] = useState(true);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    if (!productId) return;
    Promise.all([getProduct(productId), listCategories({ limit: 100 })])
      .then(([prod, cats]) => {
        setProduct(prod);
        if (prod.category_id) {
          const match = (cats as Category[]).find((item) => item.id === prod.category_id);
          setCategory(match ?? null);
        }
      })
      .catch(() => toast.error(t("loadFailed")))
      .finally(() => setLoading(false));
  }, [productId, t]);

  async function handleArchive() {
    if (!product) return;
    const displayName = localizedProductName(product, locale) || product.name;
    if (!confirm(t("archiveConfirmNamed", { name: displayName }))) return;
    setArchiving(true);
    try {
      await archiveProduct(product.id);
      toast.success(t("archiveSuccess"));
      router.push("/admin/products");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : t("archiveFailed"));
      setArchiving(false);
    }
  }

  if (loading) {
    return <div className="py-12 text-center text-muted-foreground">{tCommon("loading")}</div>;
  }
  if (!product) {
    return <div className="py-12 text-center text-muted-foreground">{t("notFound")}</div>;
  }

  const displayName = localizedProductName(product, locale) || product.name;
  const description = localizedProductDescription(product, locale);
  const displayCategory = localizedCategoryName(category, locale) ?? product.category;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <Link href="/admin/products" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> {t("title")}
          </Link>
          <h1 className="break-words text-2xl font-bold tracking-tight">{displayName}</h1>
          <div>
            {product.is_active ? (
              <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-green-50 text-green-700 ring-green-600/20">{t("statusActive")}</span>
            ) : (
              <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-gray-50 text-gray-600 ring-gray-500/10">{t("statusArchived")}</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link href={`/admin/products/${product.id}/edit`} className={buttonVariants({ variant: "outline" })}>
            <Pencil className="mr-2 h-4 w-4 text-[#954a00]" /> {tCommon("edit")}
          </Link>
          {product.is_active && (
            <Button variant="outline" onClick={handleArchive} disabled={archiving}>
              <Archive className="mr-2 h-4 w-4 text-orange-500" />
              {archiving ? t("archiving") : t("archive")}
            </Button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 rounded-lg border p-4 sm:grid-cols-3">
        <Field label={t("fieldSku")} value={product.sku} />
        <Field label={t("fieldCategory")} value={displayCategory} />
        <Field label={t("fieldPrice")} value={formatCurrency(product.price, locale)} />
        <Field label={t("fieldPreviousPrice")} value={product.previous_price ? formatCurrency(product.previous_price, locale) : null} />
        <Field label={t("fieldCostPrice")} value={product.cost_price ? formatCurrency(product.cost_price, locale) : null} />
        <Field label={t("fieldStock")} value={formatNumber(product.stock_qty, locale)} />
        <Field label={t("fieldWeight")} value={product.weight ? `${formatNumber(product.weight, locale)} ${product.unit || ""}`.trim() : null} />
        <Field label={t("fieldShelfLife")} value={product.shelf_life_days ? t("daysValue", { count: formatNumber(product.shelf_life_days, locale) }) : null} />
        <Field label={t("fieldExpiryDate")} value={product.expiry_date ? formatDate(product.expiry_date, locale) : null} />
        {product.tags && product.tags.length > 0 && (
          <div className="col-span-full min-w-0">
            <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t("fieldTags")}</dt>
            <dd className="mt-1 flex flex-wrap gap-1">
              {product.tags.map((tag: string) => (
                <span key={tag} className="inline-flex max-w-full items-center break-words rounded-full bg-muted px-2 py-0.5 text-xs">{tag}</span>
              ))}
            </dd>
          </div>
        )}
      </dl>

      {description && (
        <div className="space-y-3 rounded-lg border p-4">
          <p className="mb-1 text-xs font-medium text-muted-foreground uppercase tracking-wide">{t("fieldDescription")}</p>
          <p className="whitespace-pre-wrap break-words text-sm">{description}</p>
        </div>
      )}

      {product.images && product.images.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold">{t("fieldImages")}</h2>
          <div className="grid grid-cols-4 gap-3">
            {product.images.map((img) => (
              <div key={img.id} className="relative aspect-square overflow-hidden rounded-md border bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={getImageUrl(img.storage_path)}
                  alt={img.alt_text || displayName}
                  className="h-full w-full object-cover"
                />
                {img.is_primary && (
                  <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 py-0.5 text-[10px] text-white">{t("primaryImage")}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
