"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProductForm } from "@/components/admin/products/ProductForm";
import { getProduct } from "@/lib/api/client";
import { Product } from "@/lib/types";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { localizedProductName } from "@/lib/locale-utils";

function getRouteId(id: string | string[] | undefined): string | undefined {
  return Array.isArray(id) ? id[0] : id;
}

export default function EditProductPage() {
  const params = useParams();
  const productId = getRouteId(params.id);
  const t = useTranslations("adminProducts");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (productId) {
      getProduct(productId)
        .then(setProduct)
        .catch(() => toast.error(t("loadFailed")))
        .finally(() => setLoading(false));
    }
  }, [productId, t]);

  if (loading) return <div>{tCommon("loading")}</div>;
  if (!product) return <div>{t("notFound")}</div>;

  const displayName = localizedProductName(product, locale) || product.name;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("editTitle")}</h1>
        <p className="break-words text-muted-foreground">{t("editSubtitle", { name: displayName })}</p>
      </div>
      <ProductForm initialData={product} />
    </div>
  );
}
