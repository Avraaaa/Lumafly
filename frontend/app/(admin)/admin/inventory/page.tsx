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
  type InventoryStatus,
  type LowStockProduct,
  type ExpiringProduct,
  type InventorySuggestion,
} from "@/lib/api/client";

const PRIORITY_COLORS: Record<string, string> = {
  critical: "text-red-600 bg-red-50 border-red-200",
  high: "text-orange-600 bg-orange-50 border-orange-200",
  normal: "text-blue-600 bg-blue-50 border-blue-200",
  low: "text-gray-500 bg-gray-50 border-gray-200",
};

type LowStockSortKey = "product" | "sku" | "stock" | "sales" | "price";
type ExpiringSortKey = "product" | "sku" | "expires" | "daysLeft" | "stock";

function getLowStockSortValue(product: LowStockProduct, key: LowStockSortKey): SortValue {
  const values: Record<LowStockSortKey, SortValue> = {
    product: product.name,
    sku: product.sku,
    stock: product.stock_qty,
    sales: product.sales_count,
    price: Number(product.price),
  };
  return values[key];
}

function getExpiringSortValue(product: ExpiringProduct, key: ExpiringSortKey): SortValue {
  const values: Record<ExpiringSortKey, SortValue> = {
    product: product.name,
    sku: product.sku,
    expires: new Date(product.expiry_date),
    daysLeft: product.days_until_expiry,
    stock: product.stock_qty,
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
  const [isPending, startTransition] = useTransition();
  const [lowStockSort, setLowStockSort] = useState<SortState<LowStockSortKey>>({
    key: "stock",
    direction: "asc",
  });
  const [expiringSort, setExpiringSort] = useState<SortState<ExpiringSortKey>>({
    key: "daysLeft",
    direction: "asc",
  });

  const sortedLowStock = useMemo(
    () => sortItems(lowStock, lowStockSort, getLowStockSortValue),
    [lowStock, lowStockSort],
  );
  const sortedExpiring = useMemo(
    () => sortItems(expiring, expiringSort, getExpiringSortValue),
    [expiring, expiringSort],
  );

  function load() {
    setLoading(true);
    Promise.all([
      getInventoryStatus(),
      getLowStockProducts(),
      getExpiringProducts(),
      getInventorySuggestions(),
    ])
      .then(([s, ls, exp, sug]) => {
        setStatus(s);
        setLowStock(ls.items);
        setExpiring(exp.items);
        setSuggestions(sug.items);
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
        <SectionHeader title="Low Stock Products" count={lowStock.length} />
        {lowStock.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center border border-dashed rounded-lg">
            All products are well-stocked.
          </p>
        ) : (
          <div className="rounded-lg border border-border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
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
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedLowStock.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-medium">{p.name}</span>
                      {p.category && (
                        <span className="ml-2 text-xs text-muted-foreground">{p.category}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">
                      {p.sku ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`font-semibold ${
                          p.is_out_of_stock ? "text-red-600" : "text-orange-500"
                        }`}
                      >
                        {p.is_out_of_stock ? "Out of stock" : p.stock_qty}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground hidden md:table-cell">
                      {p.sales_count}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      ৳{Number(p.price).toLocaleString()}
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
        <SectionHeader title="Expiring Soon" count={expiring.length} />
        {expiring.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center border border-dashed rounded-lg">
            No products expiring within the next 30 days.
          </p>
        ) : (
          <div className="rounded-lg border border-border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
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
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedExpiring.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 font-medium">{p.name}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">
                      {p.sku ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {new Date(p.expiry_date).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`font-semibold ${
                          p.days_until_expiry <= 7
                            ? "text-red-600"
                            : p.days_until_expiry <= 14
                              ? "text-orange-500"
                              : "text-yellow-600"
                        }`}
                      >
                        {p.days_until_expiry}d
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground hidden md:table-cell">
                      {p.stock_qty}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
