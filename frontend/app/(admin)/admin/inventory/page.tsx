"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Package,
  AlertTriangle,
  Clock,
  TrendingDown,
  Loader2,
  RefreshCw,
  CheckCircle,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { AdminPageHeader, AdminTabs } from "@/components/admin/admin-ui";
import {
  nextSort,
  sortItems,
  SortButton,
  type SortState,
  type SortValue,
} from "@/components/admin/sortable-table";
import { translatePriority } from "@/lib/i18n-labels";
import {
  getInventoryStatus,
  getLowStockProducts,
  getExpiringProducts,
  getInventorySuggestions,
  generateInventorySuggestions,
  clearInventorySuggestions,
  getProductPerformance,
  type InventoryStatus,
  type LowStockProduct,
  type ExpiringProduct,
  type InventorySuggestion,
  type ProductPerformance,
} from "@/lib/api/client";

const PRIORITY_COLORS: Record<string, string> = {
  critical: "text-red-600 bg-red-50 border-red-200",
  high: "text-orange-600 bg-orange-50 border-orange-200",
  normal: "text-blue-600 bg-blue-50 border-blue-200",
  low: "text-gray-500 bg-gray-50 border-gray-200",
};

type LowStockSortKey = "product" | "sku" | "stock" | "sales" | "price" | "views";
type ExpiringSortKey = "product" | "sku" | "expires" | "daysLeft" | "stock" | "views";

function getLowStockSortValue(product: LowStockProduct, key: LowStockSortKey, viewsMap: Record<string, number>): SortValue {
  const values: Record<LowStockSortKey, SortValue> = {
    product: product.name,
    sku: product.sku,
    stock: product.stock_qty,
    sales: product.sales_count,
    price: Number(product.price),
    views: viewsMap[product.id] ?? 0,
  };
  return values[key];
}

function getExpiringSortValue(product: ExpiringProduct, key: ExpiringSortKey, viewsMap: Record<string, number>): SortValue {
  const values: Record<ExpiringSortKey, SortValue> = {
    product: product.name,
    sku: product.sku,
    expires: new Date(product.expiry_date),
    daysLeft: product.days_until_expiry,
    stock: product.stock_qty,
    views: viewsMap[product.id] ?? 0,
  };
  return values[key];
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  variant = "default",
  loading,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  variant?: "default" | "warning" | "danger";
  loading?: boolean;
}) {
  const valueColor =
    variant === "danger"
      ? "text-red-600"
      : variant === "warning"
        ? "text-orange-500"
        : "text-card-foreground";

  return (
    <div className="rounded-lg border border-border bg-card p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground uppercase tracking-wide">{label}</span>
        <span className="text-muted-foreground">{icon}</span>
      </div>
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <>
          <span className={`text-2xl font-bold ${valueColor}`}>{value}</span>
          {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
        </>
      )}
    </div>
  );
}

function SectionHeader({ title, count }: { title: string; count?: number }) {
  return (
    <div className="flex items-center gap-2">
      <h3 className="text-base font-semibold">{title}</h3>
      {count !== undefined && (
        <span className="text-xs bg-muted text-muted-foreground rounded-full px-2 py-0.5">{count}</span>
      )}
    </div>
  );
}

export default function InventoryPage() {
  const t = useTranslations("adminInventory");
  const tLabels = useTranslations("labels");
  const tAdmin = useTranslations("admin");
  const pathname = usePathname();
  const router = useRouter();

  const [status, setStatus] = useState<InventoryStatus | null>(null);
  const [lowStock, setLowStock] = useState<LowStockProduct[]>([]);
  const [expiring, setExpiring] = useState<ExpiringProduct[]>([]);
  const [suggestions, setSuggestions] = useState<InventorySuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [genMsg, setGenMsg] = useState<string | null>(null);
  const [viewsMap, setViewsMap] = useState<Record<string, number>>({});
  const [isPending, startTransition] = useTransition();

  const [isLowStockExpanded, setIsLowStockExpanded] = useState(false);
  const [isExpiringExpanded, setIsExpiringExpanded] = useState(false);

  const [lowStockSort, setLowStockSort] = useState<SortState<LowStockSortKey>>({
    key: "stock",
    direction: "asc",
  });
  const [expiringSort, setExpiringSort] = useState<SortState<ExpiringSortKey>>({
    key: "daysLeft",
    direction: "asc",
  });

  const sortedLowStock = useMemo(
    () => sortItems(lowStock, lowStockSort, (p, k) => getLowStockSortValue(p, k, viewsMap)),
    [lowStock, lowStockSort, viewsMap],
  );
  const sortedExpiring = useMemo(
    () => sortItems(expiring, expiringSort, (p, k) => getExpiringSortValue(p, k, viewsMap)),
    [expiring, expiringSort, viewsMap],
  );

  function load() {
    setLoading(true);
    Promise.all([
      getInventoryStatus(),
      getLowStockProducts(),
      getExpiringProducts(),
      getInventorySuggestions(),
      getProductPerformance(50).catch(() => ({ items: [] })),
    ])
      .then(([s, ls, exp, sug, perf]) => {
        setStatus(s);
        setLowStock(ls.items);
        setExpiring(exp.items);
        setSuggestions(sug.items);
        const vMap: Record<string, number> = {};
        for (const p of perf.items) {
          vMap[p.product_id] = p.views_30d;
        }
        setViewsMap(vMap);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }

  useEffect(() => { queueMicrotask(load); }, []);

  function handleGenerate() {
    startTransition(async () => {
      setGenMsg(null);
      try {
        const res = await generateInventorySuggestions();
        setGenMsg(res.message);
        const sug = await getInventorySuggestions();
        setSuggestions(sug.items);
        const st = await getInventoryStatus();
        setStatus(st);
      } catch {
        setGenMsg("Failed to generate suggestions. Try again.");
      }
    });
  }

  function handleClear() {
    startTransition(async () => {
      setGenMsg(null);
      try {
        await clearInventorySuggestions();
        setSuggestions([]);
        setGenMsg("All suggestions cleared.");
      } catch {
        setGenMsg("Failed to clear suggestions. Try again.");
      }
    });
  }

  return (
    <div className="space-y-8 pb-12">
      <AdminPageHeader
        eyebrow="Catalog"
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-1" />
            {t("btnRefresh")}
          </Button>
          {suggestions.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleClear}
              disabled={isPending || loading}
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="h-4 w-4 mr-1" />
              {t("btnClearSuggestions")}
            </Button>
          )}
          <Button size="sm" onClick={handleGenerate} disabled={isPending || loading}>
            {isPending ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-1" />
            )}
            {t("btnGenerateSuggestions")}
          </Button>
          </>
        }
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

      {genMsg && (
        <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 flex items-center gap-2">
          <CheckCircle className="h-4 w-4 shrink-0" />
          {genMsg}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
        <KpiCard
          label={t("kpiActive")}
          value={status?.total_active ?? "—"}
          icon={<Package className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label={t("kpiOutOfStock")}
          value={status?.out_of_stock ?? "—"}
          icon={<AlertTriangle className="h-4 w-4" />}
          variant={status && status.out_of_stock > 0 ? "danger" : "default"}
          loading={loading}
        />
        <KpiCard
          label={t("kpiLowStock")}
          value={status?.low_stock ?? "—"}
          sub={t("kpiLowStockSub")}
          icon={<TrendingDown className="h-4 w-4" />}
          variant={status && status.low_stock > 0 ? "warning" : "default"}
          loading={loading}
        />
        <KpiCard
          label="Expired"
          value={status?.expired ?? "—"}
          sub="past expiry date"
          icon={<AlertTriangle className="h-4 w-4" />}
          variant={status && status.expired > 0 ? "danger" : "default"}
          loading={loading}
        />
        <KpiCard
          label="Critical (≤7d)"
          value={status?.critical_expiry ?? "—"}
          sub="expires this week"
          icon={<Clock className="h-4 w-4" />}
          variant={status && status.critical_expiry > 0 ? "danger" : "default"}
          loading={loading}
        />
        <KpiCard
          label={t("kpiExpiringSoon")}
          value={status?.expiring_soon ?? "—"}
          sub="8–30 days"
          icon={<Clock className="h-4 w-4" />}
          variant={status && status.expiring_soon > 0 ? "warning" : "default"}
          loading={loading}
        />
        <KpiCard
          label="Watch (31–60d)"
          value={status?.watch ?? "—"}
          sub="monitor closely"
          icon={<Clock className="h-4 w-4" />}
          variant={status && status.watch > 0 ? "warning" : "default"}
          loading={loading}
        />
      </div>

      <section className="space-y-3">
        <SectionHeader title={t("aiSuggestionsTitle")} count={suggestions.length} />
        {suggestions.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center border border-dashed rounded-lg">
            {t("aiSuggestionsEmpty")}
          </p>
        ) : (
          <div className="space-y-2">
            {suggestions.map((s) => (
              <div
                key={s.id}
                className={`rounded-lg border p-4 ${PRIORITY_COLORS[s.priority] ?? PRIORITY_COLORS.normal}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-medium">{s.summary}</p>
                    {s.details.reasoning ? (
                      <p className="text-xs opacity-80">{String(s.details.reasoning)}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-xs font-semibold uppercase">
                      {translatePriority(tLabels, s.priority)}
                    </span>
                    <span className="text-xs opacity-70">
                      {s.action_type.replace(/_/g, " ")}
                    </span>
                  </div>
                </div>
                {s.details.recommended_qty != null ? (
                  <p className="text-xs mt-2 font-medium">
                    Recommended order: {String(s.details.recommended_qty)} units
                  </p>
                ) : null}
                {s.details.discount_pct != null ? (
                  <p className="text-xs mt-2 font-medium">
                    Suggested discount: {String(s.details.discount_pct)}%
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Review and approve suggestions in the{" "}
          <a href="/admin/approvals" className="underline hover:text-foreground">
            Approvals
          </a>{" "}
          queue.
        </p>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <SectionHeader title={t("lowStockTitle")} count={lowStock.length} />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsLowStockExpanded(!isLowStockExpanded)}
            className="text-muted-foreground hover:text-foreground"
          >
            {isLowStockExpanded ? (
              <><ChevronUp className="mr-2 h-4 w-4" /> Collapse</>
            ) : (
              <><ChevronDown className="mr-2 h-4 w-4" /> Expand</>
            )}
          </Button>
        </div>
        {lowStock.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center border border-dashed rounded-lg">
            {t("lowStockEmpty")}
          </p>
        ) : (
          <div className={`rounded-lg border border-border ${isLowStockExpanded ? "overflow-hidden" : "max-h-[300px] overflow-y-auto"}`}>
            <table className="w-full text-sm relative">
              <thead className="bg-muted/95 backdrop-blur text-muted-foreground sticky top-0 z-10 shadow-[0_1px_0_0_hsl(var(--border))]">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">
                    <SortButton
                      label={t("colProduct")}
                      sortKey="product"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium hidden sm:table-cell">
                    <SortButton
                      label={t("colSku")}
                      sortKey="sku"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium">
                    <SortButton
                      label={t("colStock")}
                      sortKey="stock"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium hidden md:table-cell">
                    <SortButton
                      label={t("colSales")}
                      sortKey="sales"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium">
                    <SortButton
                      label={t("colPrice")}
                      sortKey="price"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium hidden lg:table-cell">
                    <SortButton
                      label={t("colViews30d")}
                      sortKey="views"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedLowStock.map((product) => (
                  <tr key={product.id} className="hover:bg-muted/50 transition-colors">
                    <td className="px-4 py-3 min-w-[200px]">
                      <a href={`/admin/products/${product.id}`} className="font-medium hover:underline flex items-center gap-2">
                        {product.name}
                      </a>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell text-muted-foreground whitespace-nowrap">
                      {product.sku || "-"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="font-semibold text-orange-600">{product.stock_qty}</span>
                    </td>
                    <td className="px-4 py-3 text-right hidden md:table-cell whitespace-nowrap">
                      {product.sales_count}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      ৳ {product.price}
                    </td>
                    <td className="px-4 py-3 text-right hidden lg:table-cell whitespace-nowrap text-muted-foreground">
                      {viewsMap[product.id] ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <SectionHeader title={t("expiringTitle")} count={expiring.length} />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsExpiringExpanded(!isExpiringExpanded)}
            className="text-muted-foreground hover:text-foreground"
          >
            {isExpiringExpanded ? (
              <><ChevronUp className="mr-2 h-4 w-4" /> Collapse</>
            ) : (
              <><ChevronDown className="mr-2 h-4 w-4" /> Expand</>
            )}
          </Button>
        </div>
        {expiring.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center border border-dashed rounded-lg">
            {t("expiringEmpty")}
          </p>
        ) : (
          <div className={`rounded-lg border border-border ${isExpiringExpanded ? "overflow-hidden" : "max-h-[300px] overflow-y-auto"}`}>
            <table className="w-full text-sm relative">
              <thead className="bg-muted/95 backdrop-blur text-muted-foreground sticky top-0 z-10 shadow-[0_1px_0_0_hsl(var(--border))]">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">
                    <SortButton
                      label={t("colProduct")}
                      sortKey="product"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium hidden sm:table-cell">
                    <SortButton
                      label={t("colSku")}
                      sortKey="sku"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium">
                    <SortButton
                      label={t("colExpires")}
                      sortKey="expires"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium">
                    <SortButton
                      label={t("colDaysLeft")}
                      sortKey="daysLeft"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium hidden md:table-cell">
                    <SortButton
                      label={t("colStock")}
                      sortKey="stock"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium hidden lg:table-cell">
                    <SortButton
                      label={t("colViews30d")}
                      sortKey="views"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedExpiring.map((product) => {
                  const daysLeft = product.days_until_expiry;
                  const es = product.expiry_status;
                  const badgeClass =
                    es === "expired" ? "bg-red-100 text-red-800 ring-1 ring-inset ring-red-600/20" :
                    es === "critical_expiry" ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-500/20" :
                    es === "expiring_soon" ? "bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20" :
                    "bg-yellow-50 text-yellow-700 ring-1 ring-inset ring-yellow-600/20";
                  const rowClass = es === "expired" ? "bg-red-50/40" : es === "critical_expiry" ? "bg-orange-50/20" : "";
                  const daysLabel = es === "expired" ? `${Math.abs(daysLeft)}d ago` : `${daysLeft}d`;
                  return (
                    <tr key={product.id} className={`hover:bg-muted/50 transition-colors ${rowClass}`}>
                      <td className="px-4 py-3 min-w-[200px]">
                        <a href={`/admin/products/${product.id}`} className="font-medium hover:underline flex items-center gap-2">
                          {product.name}
                        </a>
                      </td>
                      <td className="px-4 py-3 hidden sm:table-cell text-muted-foreground whitespace-nowrap">
                        {product.sku || "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap hidden md:table-cell">
                        {new Date(product.expiry_date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${badgeClass}`}>
                          {daysLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-muted-foreground">
                        {product.stock_qty}
                      </td>
                      <td className="px-4 py-3 text-right hidden lg:table-cell whitespace-nowrap text-muted-foreground">
                        {viewsMap[product.id] ?? 0}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
