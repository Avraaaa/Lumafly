"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  ShoppingCart,
  Receipt,
  Calculator,
  Loader2,
  Plus,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { formatMoney } from "@/components/admin/store-format";
import {
  getFinanceSummary,
  getProductProfitability,
  getMonthlyReport,
  listExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
} from "@/lib/api/finance";
import type {
  FinanceSummary,
  ProductProfitability,
  MonthlyReportRow,
  Expense,
} from "@/lib/types";

const EXPENSE_CATEGORIES = [
  "rent",
  "salary",
  "utilities",
  "marketing",
  "supplies",
  "transport",
  "other",
];

type ProfitSortKey = "product" | "sku" | "units" | "revenue" | "cost" | "profit" | "margin";

function getProfitSortValue(row: ProductProfitability, key: ProfitSortKey): SortValue {
  const values: Record<ProfitSortKey, SortValue> = {
    product: row.product_name,
    sku: row.sku,
    units: row.units_sold,
    revenue: row.revenue,
    cost: row.estimated_cost,
    profit: row.gross_profit,
    margin: row.gross_margin_pct,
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
  variant?: "default" | "positive" | "negative" | "warning";
  loading?: boolean;
}) {
  const valueColor =
    variant === "positive"
      ? "text-green-600"
      : variant === "negative"
        ? "text-red-600"
        : variant === "warning"
          ? "text-amber-600"
          : "text-foreground";

  return (
    <div className="rounded-lg border bg-card p-4 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {label}
        </span>
        <span className="text-muted-foreground">{icon}</span>
      </div>
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <>
          <span className={`text-xl font-bold tabular-nums ${valueColor}`}>{value}</span>
          {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
        </>
      )}
    </div>
  );
}

function MarginBadge({ pct, hasCostData }: { pct: number; hasCostData: boolean }) {
  if (!hasCostData) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  const color =
    pct >= 20
      ? "text-green-700 bg-green-50"
      : pct >= 5
        ? "text-amber-700 bg-amber-50"
        : "text-red-700 bg-red-50";
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${color}`}>
      {pct.toFixed(1)}%
    </span>
  );
}

function titleize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function FinancePage() {
  const [periodDays, setPeriodDays] = useState(30);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [products, setProducts] = useState<ProductProfitability[]>([]);
  const [monthly, setMonthly] = useState<MonthlyReportRow[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  const [profitSort, setProfitSort] = useState<SortState<ProfitSortKey>>({
    key: "revenue",
    direction: "desc",
  });

  // Expense dialog state
  const [expenseDialog, setExpenseDialog] = useState<"create" | "edit" | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    description: "",
    amount: "",
    category: "",
    recorded_date: new Date().toISOString().slice(0, 10),
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [sum, prods, mon, exp] = await Promise.all([
          getFinanceSummary(periodDays),
          getProductProfitability(50),
          getMonthlyReport(6),
          listExpenses({ limit: 100 }),
        ]);
        setSummary(sum);
        setProducts(prods);
        setMonthly(mon);
        setExpenses(exp.items);
      } catch (e) {
        console.error("Finance load error", e);
      } finally {
        setLoading(false);
      }
    };
    queueMicrotask(load);
  }, [periodDays, revision]);

  const sortedProducts = useMemo(
    () => sortItems(products, profitSort, getProfitSortValue),
    [products, profitSort],
  );

  const currentMonth = new Date().toISOString().slice(0, 7);

  function openCreateDialog() {
    setExpenseForm({
      description: "",
      amount: "",
      category: "",
      recorded_date: new Date().toISOString().slice(0, 10),
    });
    setFormError(null);
    setEditingExpense(null);
    setExpenseDialog("create");
  }

  function openEditDialog(exp: Expense) {
    setExpenseForm({
      description: exp.description ?? "",
      amount: exp.amount,
      category: exp.category ?? "",
      recorded_date: exp.recorded_date,
    });
    setFormError(null);
    setEditingExpense(exp);
    setExpenseDialog("edit");
  }

  function handleSaveExpense() {
    const amount = parseFloat(expenseForm.amount);
    if (!expenseForm.amount || isNaN(amount) || amount < 0) {
      setFormError("Enter a valid amount (≥ 0).");
      return;
    }
    if (!expenseForm.recorded_date) {
      setFormError("Select a date.");
      return;
    }
    setFormError(null);
    startTransition(async () => {
      try {
        const payload = {
          description: expenseForm.description || null,
          amount,
          category: expenseForm.category || null,
          recorded_date: expenseForm.recorded_date,
        };
        if (expenseDialog === "create") {
          await createExpense(payload);
        } else if (editingExpense) {
          await updateExpense(editingExpense.id, payload);
        }
        setExpenseDialog(null);
        setRevision((v) => v + 1);
      } catch (e: unknown) {
        setFormError(e instanceof Error ? e.message : "Save failed.");
      }
    });
  }

  function handleDeleteExpense() {
    if (!deleteTarget) return;
    startTransition(async () => {
      try {
        await deleteExpense(deleteTarget.id);
        setDeleteTarget(null);
        setRevision((v) => v + 1);
      } catch (e: unknown) {
        console.error("Delete expense failed", e);
      }
    });
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-lg font-semibold">Finance</h1>
        <p className="text-sm text-muted-foreground">Revenue, costs, and profitability</p>
      </div>

      {/* Section A — Summary KPIs */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-medium">Overview</h2>
          <div className="flex gap-1 ml-auto">
            {[30, 60, 90].map((d) => (
              <Button
                key={d}
                size="sm"
                variant={periodDays === d ? "default" : "outline"}
                onClick={() => setPeriodDays(d)}
                className="h-7 px-2.5 text-xs"
              >
                {d}d
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <KpiCard
            label="Revenue"
            value={summary ? formatMoney(summary.revenue) : "—"}
            sub={`${periodDays} days`}
            icon={<TrendingUp className="h-4 w-4" />}
            variant="positive"
            loading={loading}
          />
          <KpiCard
            label="Est. Cost"
            value={summary ? formatMoney(summary.estimated_cost) : "—"}
            sub={summary?.estimated_cost === 0 ? "(no cost data)" : undefined}
            icon={<ShoppingCart className="h-4 w-4" />}
            loading={loading}
          />
          <KpiCard
            label="Gross Profit"
            value={summary ? formatMoney(summary.gross_profit) : "—"}
            sub={summary ? `${summary.gross_margin_pct.toFixed(1)}% margin` : undefined}
            icon={<DollarSign className="h-4 w-4" />}
            variant={summary && summary.gross_profit >= 0 ? "positive" : "negative"}
            loading={loading}
          />
          <KpiCard
            label="Expenses"
            value={summary ? formatMoney(summary.total_expenses) : "—"}
            sub="manual entries"
            icon={<Receipt className="h-4 w-4" />}
            variant="warning"
            loading={loading}
          />
          <KpiCard
            label="Net Profit"
            value={summary ? formatMoney(summary.net_profit) : "—"}
            sub="gross − expenses"
            icon={<TrendingDown className="h-4 w-4" />}
            variant={summary && summary.net_profit >= 0 ? "positive" : "negative"}
            loading={loading}
          />
          <KpiCard
            label="Est. VAT"
            value={summary ? formatMoney(summary.vat_estimate) : "—"}
            sub="15% BD VAT est."
            icon={<Calculator className="h-4 w-4" />}
            variant="warning"
            loading={loading}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          * Revenue from paid orders only. Cost estimated from product cost_price where set. VAT at 15% is an estimate — consult a tax advisor.
        </p>
      </section>

      {/* Section B — Product Profitability */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium">Product Profitability</h2>
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead label="Product" sortKey="product" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} />
                <SortableTableHead label="SKU" sortKey="sku" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} />
                <SortableTableHead label="Units Sold" sortKey="units" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
                <SortableTableHead label="Revenue" sortKey="revenue" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
                <SortableTableHead label="Est. Cost" sortKey="cost" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
                <SortableTableHead label="Gross Profit" sortKey="profit" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
                <SortableTableHead label="Margin %" sortKey="margin" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin inline-block" />
                  </TableCell>
                </TableRow>
              ) : sortedProducts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground text-sm">
                    No sales data yet.
                  </TableCell>
                </TableRow>
              ) : (
                sortedProducts.map((row) => (
                  <TableRow key={row.product_id}>
                    <TableCell className="font-medium text-sm">{row.product_name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.sku ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{row.units_sold}</TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{formatMoney(row.revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums text-sm">
                      {row.has_cost_data ? formatMoney(row.estimated_cost) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{formatMoney(row.gross_profit)}</TableCell>
                    <TableCell className="text-right">
                      <MarginBadge pct={row.gross_margin_pct} hasCostData={row.has_cost_data} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* Section C — Monthly P&L */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium">Monthly P&L</h2>
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Revenue</TableHead>
                <TableHead className="text-right">Est. Cost</TableHead>
                <TableHead className="text-right">Gross Profit</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">Net Profit</TableHead>
                <TableHead className="text-right">VAT Est.</TableHead>
                <TableHead className="text-right">Orders</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin inline-block" />
                  </TableCell>
                </TableRow>
              ) : monthly.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-muted-foreground text-sm">
                    No monthly data yet.
                  </TableCell>
                </TableRow>
              ) : (
                monthly.map((row) => (
                  <TableRow key={row.month} className={row.month === currentMonth ? "bg-muted/40" : undefined}>
                    <TableCell className="font-medium text-sm">
                      {row.month}
                      {row.month === currentMonth && (
                        <span className="ml-1.5 text-xs text-muted-foreground">(current)</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{formatMoney(row.revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{formatMoney(row.estimated_cost)}</TableCell>
                    <TableCell className={`text-right tabular-nums text-sm ${row.gross_profit >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {formatMoney(row.gross_profit)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{formatMoney(row.expenses)}</TableCell>
                    <TableCell className={`text-right tabular-nums text-sm font-medium ${row.net_profit >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {formatMoney(row.net_profit)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                      {formatMoney(row.vat_estimate)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-sm">{row.order_count}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* Section D — Manual Expenses */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Manual Expenses</h2>
          <Button size="sm" onClick={openCreateDialog} className="h-7 gap-1 text-xs">
            <Plus className="h-3.5 w-3.5" />
            Add Expense
          </Button>
        </div>

        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Description</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin inline-block" />
                  </TableCell>
                </TableRow>
              ) : expenses.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground text-sm">
                    No expenses recorded yet.
                  </TableCell>
                </TableRow>
              ) : (
                expenses.map((exp) => (
                  <TableRow key={exp.id}>
                    <TableCell className="text-sm">{exp.description ?? <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-sm">{exp.category ? titleize(exp.category) : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-sm">{exp.recorded_date}</TableCell>
                    <TableCell className="text-right tabular-nums text-sm font-medium">{formatMoney(exp.amount)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex gap-1 justify-end">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => openEditDialog(exp)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => setDeleteTarget(exp)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* Create / Edit Expense Dialog */}
      <Dialog open={expenseDialog !== null} onOpenChange={(open) => !open && setExpenseDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{expenseDialog === "create" ? "Add Expense" : "Edit Expense"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="exp-desc">Description</Label>
              <Input
                id="exp-desc"
                placeholder="e.g. Monthly rent"
                value={expenseForm.description}
                onChange={(e) => setExpenseForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-amount">Amount (BDT) *</Label>
              <Input
                id="exp-amount"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm((f) => ({ ...f, amount: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-cat">Category</Label>
              <Select
                value={expenseForm.category}
                onValueChange={(v) => setExpenseForm((f) => ({ ...f, category: v ?? "" }))}
              >
                <SelectTrigger id="exp-cat">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {titleize(cat)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-date">Date *</Label>
              <Input
                id="exp-date"
                type="date"
                value={expenseForm.recorded_date}
                onChange={(e) => setExpenseForm((f) => ({ ...f, recorded_date: e.target.value }))}
              />
            </div>
            {formError && <p className="text-xs text-destructive">{formError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExpenseDialog(null)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={handleSaveExpense} disabled={isPending}>
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Expense</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            Delete &ldquo;{deleteTarget?.description ?? "this expense"}&rdquo; ({deleteTarget ? formatMoney(deleteTarget.amount) : ""})?
            This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={isPending}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteExpense} disabled={isPending}>
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
