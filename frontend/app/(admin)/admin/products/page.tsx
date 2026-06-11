"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Archive, Pencil } from "lucide-react";
import Link from "next/link";
import { useSearchParams, usePathname, useRouter } from "next/navigation";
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
import { AdminPageHeader, AdminTableShell, AdminTabs } from "@/components/admin/admin-ui";
import { formatCurrency, formatNumber, localizedProductName } from "@/lib/locale-utils";

const PAGE_SIZE = 10;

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
  const tAdmin = useTranslations("admin");
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);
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

  const totalPages = Math.max(1, Math.ceil(sortedProducts.length / PAGE_SIZE));

  const pagedProducts = useMemo(
    () => sortedProducts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [sortedProducts, page],
  );

  useEffect(() => {
    async function run() {
      setLoading(true);
      try {
        const BATCH = 100;
        const first = await listProducts({ search, limit: BATCH, offset: 0 });
        let allItems = first.items;
        if (first.total > BATCH) {
          const extraPages = Math.ceil((first.total - BATCH) / BATCH);
          const rest = await Promise.all(
            Array.from({ length: extraPages }, (_, i) =>
              listProducts({ search, limit: BATCH, offset: (i + 1) * BATCH }),
            ),
          );
          allItems = [...allItems, ...rest.flatMap((r) => r.items)];
        }
        setProducts(allItems);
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

  // Jump to the page containing the highlighted product
  useEffect(() => {
    if (!activeHighlight || loading || sortedProducts.length === 0) return;
    const idx = sortedProducts.findIndex((p) => p.id === activeHighlight);
    if (idx !== -1) {
      queueMicrotask(() => setPage(Math.floor(idx / PAGE_SIZE) + 1));
    }
  }, [activeHighlight, loading, sortedProducts]);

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
        title="Catalog"
        heroColor="#263238"
        description="Manage your product listings, pricing, stock, and storefront visibility."
      />

      <AdminTabs
        active={
          pathname.startsWith("/admin/categories") ? "categories" :
          pathname.startsWith("/admin/inventory") ? "inventory" : "products"
        }
        onChange={(val) => router.push(`/admin/${val}`)}
        items={[
          { value: "products",   label: tAdmin("nav.products") },
          { value: "categories", label: tAdmin("nav.categories") },
          { value: "inventory",  label: tAdmin("nav.inventory") },
        ]}
      />

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <Input
          placeholder={t("filterPlaceholder")}
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="max-w-sm"
        />
        <div className="flex flex-wrap gap-2">
          <ImportDialog onSuccess={() => setRevision((v) => v + 1)} />
          <Link href="/admin/products/new" className={buttonVariants()}>
            <Plus className="mr-2 h-4 w-4" /> {t("addProduct")}
          </Link>
        </div>
      </div>

      <AdminTableShell>
        <Table>
          <colgroup>
            <col style={{ width: "30%" }} />
            <col style={{ width: "17%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "16%" }} />
            <col style={{ width: "14%" }} />
          </colgroup>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                label={t("colName")}
                sortKey="name"
                sort={sort}
                onSort={(key) => { setSort((current) => nextSort(current, key)); setPage(1); }}
              />
              <SortableTableHead
                label={t("colSku")}
                sortKey="sku"
                sort={sort}
                onSort={(key) => { setSort((current) => nextSort(current, key)); setPage(1); }}
              />
              <SortableTableHead
                label={t("colPrice")}
                sortKey="price"
                sort={sort}
                onSort={(key) => { setSort((current) => nextSort(current, key)); setPage(1); }}
              />
              <SortableTableHead
                label={t("colStock")}
                sortKey="stock"
                sort={sort}
                onSort={(key) => { setSort((current) => nextSort(current, key)); setPage(1); }}
              />
              <SortableTableHead
                label={t("colStatus")}
                sortKey="status"
                sort={sort}
                onSort={(key) => { setSort((current) => nextSort(current, key)); setPage(1); }}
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
              pagedProducts.map((product) => {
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
                      <Link href={`/admin/products/${product.id}`} className="break-words text-[#172033] hover:underline">
                        {displayName}
                      </Link>
                    </TableCell>
                    <TableCell>{product.sku || "-"}</TableCell>
                    <TableCell>{formatCurrency(product.price, locale)}</TableCell>
                    <TableCell>
                      <span className={`font-semibold tabular-nums ${product.stock_qty <= 5 ? "text-red-600" : "text-[#172033]"}`}>
                        {formatNumber(product.stock_qty, locale)}
                      </span>
                    </TableCell>
                    <TableCell>
                      {product.is_active ? (
                        <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-green-50 text-green-700 ring-green-600/20">{t("statusActive")}</span>
                      ) : (
                        <span className="inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset bg-gray-50 text-gray-600 ring-gray-500/10">{t("statusArchived")}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link href={`/admin/products/${product.id}/edit`} className={buttonVariants({ variant: "ghost", size: "icon" })}>
                        <Pencil className="h-4 w-4 text-[#A46F2A]" />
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

        {!loading && sortedProducts.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <p className="text-sm text-muted-foreground">
              {t("pageShowing", {
                from: (page - 1) * PAGE_SIZE + 1,
                to: Math.min(page * PAGE_SIZE, sortedProducts.length),
                total: sortedProducts.length,
              })}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => p - 1)}
                disabled={page === 1}
              >
                {t("pagePrev")}
              </Button>
              <span className="text-sm text-muted-foreground">
                {t("pageOf", { page, total: totalPages })}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => p + 1)}
                disabled={page === totalPages}
              >
                {t("pageNext")}
              </Button>
            </div>
          </div>
        )}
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
