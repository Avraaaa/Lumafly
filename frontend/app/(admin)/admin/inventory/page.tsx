"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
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
import { Button } from "@/components/ui/button";
import {
  nextSort,
  sortItems,
  SortButton,
  type SortState,
  type SortValue,
} from "@/components/admin/sortable-table";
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
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Inventory</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Stock levels, expiry alerts, and AI reorder suggestions
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-1" />
            Refresh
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
              Clear Suggestions
            </Button>
          )}
          <Button size="sm" onClick={handleGenerate} disabled={isPending || loading}>
            {isPending ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-1" />
            )}
            Generate AI Suggestions
          </Button>
        </div>
      </div>

      {genMsg && (
        <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 flex items-center gap-2">
          <CheckCircle className="h-4 w-4 shrink-0" />
          {genMsg}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <KpiCard
          label="Active Products"
          value={status?.total_active ?? "—"}
          icon={<Package className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label="Out of Stock"
          value={status?.out_of_stock ?? "—"}
          icon={<AlertTriangle className="h-4 w-4" />}
          variant={status && status.out_of_stock > 0 ? "danger" : "default"}
          loading={loading}
        />
        <KpiCard
          label="Low Stock"
          value={status?.low_stock ?? "—"}
          sub="≤ 10 units"
          icon={<TrendingDown className="h-4 w-4" />}
          variant={status && status.low_stock > 0 ? "warning" : "default"}
          loading={loading}
        />
        <KpiCard
          label="Expiring Soon"
          value={status?.expiring_soon ?? "—"}
          sub="within 30 days"
          icon={<Clock className="h-4 w-4" />}
          variant={status && status.expiring_soon > 0 ? "warning" : "default"}
          loading={loading}
        />
        <KpiCard
          label="Total Units"
          value={status?.total_units?.toLocaleString() ?? "—"}
          icon={<Package className="h-4 w-4" />}
          loading={loading}
        />
      </div>

      {/* AI Suggestions */}
      <section className="space-y-3">
        <SectionHeader title="AI Reorder Suggestions" count={suggestions.length} />
        {suggestions.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center border border-dashed rounded-lg">
            No pending suggestions. Click &quot;Generate AI Suggestions&quot; to analyse your inventory.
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
                    <span className="text-xs font-semibold uppercase">{s.priority}</span>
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

      {/* Low Stock Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <SectionHeader title="Low Stock Products" count={lowStock.length} />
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
            All products are well-stocked.
          </p>
        ) : (
          <div className={`rounded-lg border border-border ${isLowStockExpanded ? "overflow-hidden" : "max-h-[300px] overflow-y-auto"}`}>
            <table className="w-full text-sm relative">
              <thead className="bg-muted/95 backdrop-blur text-muted-foreground sticky top-0 z-10 shadow-[0_1px_0_0_hsl(var(--border))]">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">
                    <SortButton
                      label="Product"
                      sortKey="product"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium hidden sm:table-cell">
                    <SortButton
                      label="SKU"
                      sortKey="sku"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium">
                    <SortButton
                      label="Stock"
                      sortKey="stock"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium hidden md:table-cell">
                    <SortButton
                      label="Sales"
                      sortKey="sales"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium">
                    <SortButton
                      label="Price"
                      sortKey="price"
                      sort={lowStockSort}
                      onSort={(key) => setLowStockSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium hidden lg:table-cell">
                    <SortButton
                      label="Views (30d)"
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

      {/* Expiring Products Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <SectionHeader title="Expiring Soon" count={expiring.length} />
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
            No products expiring within the next 30 days.
          </p>
        ) : (
          <div className={`rounded-lg border border-border ${isExpiringExpanded ? "overflow-hidden" : "max-h-[300px] overflow-y-auto"}`}>
            <table className="w-full text-sm relative">
              <thead className="bg-muted/95 backdrop-blur text-muted-foreground sticky top-0 z-10 shadow-[0_1px_0_0_hsl(var(--border))]">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">
                    <SortButton
                      label="Product"
                      sortKey="product"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium hidden sm:table-cell">
                    <SortButton
                      label="SKU"
                      sortKey="sku"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium">
                    <SortButton
                      label="Expires"
                      sortKey="expires"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium">
                    <SortButton
                      label="Days Left"
                      sortKey="daysLeft"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium hidden md:table-cell">
                    <SortButton
                      label="Stock"
                      sortKey="stock"
                      sort={expiringSort}
                      onSort={(key) => setExpiringSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium hidden lg:table-cell">
                    <SortButton
                      label="Views (30d)"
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
                  const isCritical = daysLeft <= 14;
                  return (
                    <tr key={product.id} className="hover:bg-muted/50 transition-colors">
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
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                          isCritical ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20" : "bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20"
                        }`}>
                          {daysLeft} days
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
