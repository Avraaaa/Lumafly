"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Archive, Pencil } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  nextSort,
  sortItems,
  SortableTableHead,
  type SortState,
  type SortValue,
} from "@/components/admin/sortable-table";
import { listProducts, archiveProduct } from "@/lib/api/client";
import { Product } from "@/lib/types";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { ImportDialog } from "@/components/admin/products/ImportDialog";
import { AdminPageHeader, AdminTableShell } from "@/components/admin/admin-ui";
import { formatCurrency, formatNumber, localizedProductName } from "@/lib/locale-utils";

type ProductSortKey = "name" | "sku" | "price" | "stock" | "status";

function getProductSortValue(product: Product, key: ProductSortKey): SortValue {
  const values: Record<ProductSortKey, SortValue> = {
    name: product.name,
    sku: product.sku,
    price: product.price,
    stock: product.stock_qty,
    status: product.is_active,
  };
  return values[key];
}

function ProductsPageContent() {
  const t = useTranslations("adminProducts");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const [activeHighlight, setActiveHighlight] = useState<string | null>(highlightId);
  const [sort, setSort] = useState<SortState<ProductSortKey>>({
    key: "name",
    direction: "asc",
  });
  const highlightRowRef = useRef<HTMLTableRowElement | null>(null);

  const sortedProducts = useMemo(
    () => sortItems(products, sort, getProductSortValue),
    [products, sort],
  );

  useEffect(() => {
    async function run() {
      setLoading(true);
      try {
        const data = await listProducts({ search });
        setProducts(data.items);
      } catch {
        toast.error(t("loadFailed"));
      } finally {
        setLoading(false);
      }
    }
    run();
  }, [search, revision, t]);

  // Scroll to highlighted row once products load, then clear highlight after 3 s
  useEffect(() => {
    if (!activeHighlight || loading) return;
    const timer = setTimeout(() => setActiveHighlight(null), 3000);
    if (highlightRowRef.current) {
      highlightRowRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return () => clearTimeout(timer);
  }, [activeHighlight, loading]);

  async function handleArchive(id: string) {
    if (!confirm(t("archiveConfirm"))) return;

    try {
      await archiveProduct(id);
      toast.success(t("archiveSuccess"));
      setRevision((v) => v + 1);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : t("archiveFailed"));
    }
  }

  return (
    <div className="space-y-8 pb-12">
      <AdminPageHeader
        eyebrow="Catalog"
        title={t("title")}
        description="Manage your product listings, pricing, stock, and storefront visibility."
        actions={
          <>
          <ImportDialog onSuccess={() => setRevision((v) => v + 1)} />
          <Link href="/admin/products/new" className={buttonVariants()}>
            <Plus className="mr-2 h-4 w-4" /> {t("addProduct")}
          </Link>
          </>
        }
      />

      <div className="flex items-center">
        <Input
          placeholder={t("filterPlaceholder")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>

      <AdminTableShell>
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                label={t("colName")}
                sortKey="name"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colSku")}
                sortKey="sku"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colPrice")}
                sortKey="price"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colStock")}
                sortKey="stock"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colStatus")}
                sortKey="status"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <TableHead className="text-right">{t("colActions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">{tCommon("loading")}</TableCell>
              </TableRow>
            ) : products.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">{t("noProducts")}</TableCell>
              </TableRow>
            ) : (
              sortedProducts.map((product) => {
                const isHighlighted = activeHighlight === product.id;
                const displayName = localizedProductName(product, locale) || product.name;
                return (
                  <TableRow
                    key={product.id}
                    ref={isHighlighted ? highlightRowRef : undefined}
                    className={
                      isHighlighted
                        ? "bg-amber-50 ring-1 ring-amber-300 transition-colors duration-1000"
                        : "transition-colors duration-1000"
                    }
                  >
                    <TableCell className="font-medium">
                      <Link href={`/admin/products/${product.id}`} className="break-words hover:underline">
                        {displayName}
                      </Link>
                    </TableCell>
                    <TableCell>{product.sku || "-"}</TableCell>
                    <TableCell>{formatCurrency(product.price, locale)}</TableCell>
                    <TableCell>{formatNumber(product.stock_qty, locale)}</TableCell>
                    <TableCell>
                      {product.is_active ? (
                        <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-green-50 text-green-700 ring-green-600/20">{t("statusActive")}</span>
                      ) : (
                        <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-gray-50 text-gray-600 ring-gray-500/10">{t("statusArchived")}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link href={`/admin/products/${product.id}/edit`} className={buttonVariants({ variant: "ghost", size: "icon" })}>
                        <Pencil className="h-4 w-4" />
                      </Link>
                      <Button variant="ghost" size="icon" onClick={() => handleArchive(product.id)} disabled={!product.is_active}>
                        <Archive className="h-4 w-4 text-orange-500" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </AdminTableShell>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense>
      <ProductsPageContent />
    </Suspense>
  );
}
