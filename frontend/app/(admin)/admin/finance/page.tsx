"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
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
  Calendar,
  Download,
  CheckCircle2,
  Repeat,
  ArrowDownCircle,
  ArrowUpCircle,
  Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AdminPageHeader,
  AdminTabs,
  AdminKpiCard,
  AdminDataPanel,
  AdminTableShell,
  AdminStatusBadge,
} from "@/components/admin/admin-ui";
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
  getFinanceCalendar,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
  getCashflowTimeline,
  getCampaignProfitability,
  exportMonthlyReport,
  type CalendarEvent,
  type CashflowWeek,
  type CampaignProfitability,
} from "@/lib/api/finance";
import type {
  FinanceSummary,
  ProductProfitability,
  MonthlyReportRow,
  Expense,
} from "@/lib/types";

const EXPENSE_CATEGORY_KEYS = [
  "rent",
  "salary",
  "utilities",
  "marketing",
  "supplies",
  "transport",
  "other",
] as const;

type ExpenseCategory = typeof EXPENSE_CATEGORY_KEYS[number];

const EXPENSE_CATEGORY_T_KEY: Record<ExpenseCategory, string> = {
  rent: "expenseCategoryRent",
  salary: "expenseCategorySalary",
  utilities: "expenseCategoryUtilities",
  marketing: "expenseCategoryMarketing",
  supplies: "expenseCategorySupplies",
  transport: "expenseCategoryTransport",
  other: "expenseCategoryOther",
};

const CALENDAR_EVENT_TYPES = [
  "tax_vat", "rent", "payroll", "supplier_payment",
  "loan", "campaign_budget", "subscription", "other",
] as const;

const CALENDAR_EVENT_LABELS: Record<string, string> = {
  tax_vat: "Tax / VAT",
  rent: "Rent",
  payroll: "Payroll",
  supplier_payment: "Supplier Payment",
  loan: "Loan Payment",
  campaign_budget: "Campaign Budget",
  subscription: "Subscription",
  other: "Other",
};

type Tab = "overview" | "profitability" | "cashflow" | "expenses";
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

function getObligationUrgency(due_date: string): {
  label: string;
  tone: "danger" | "warn" | "accent" | "good";
} {
  const days = Math.floor((new Date(due_date).getTime() - Date.now()) / 86400000);
  if (days < 0) return { label: "Overdue", tone: "danger" };
  if (days <= 7) return { label: `${days}d`, tone: "warn" };
  if (days <= 30) return { label: `${days}d`, tone: "accent" };
  return { label: `${days}d`, tone: "good" };
}

function titleize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function FinancePage() {
  const t = useTranslations("adminFinance");
  const tCommon = useTranslations("common");

  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [periodDays, setPeriodDays] = useState(30);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [products, setProducts] = useState<ProductProfitability[]>([]);
  const [monthly, setMonthly] = useState<MonthlyReportRow[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [cashflow, setCashflow] = useState<CashflowWeek[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignProfitability[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const [calDialog, setCalDialog] = useState(false);
  const [calForm, setCalForm] = useState({
    title: "", event_type: "other", amount: "", due_date: new Date().toISOString().slice(0, 10),
    is_recurring: false, recurrence_period: "", notes: "",
  });
  const [calFormError, setCalFormError] = useState<string | null>(null);

  const [profitSort, setProfitSort] = useState<SortState<ProfitSortKey>>({
    key: "revenue",
    direction: "desc",
  });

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
      setLoadError(null);
      try {
        const [sum, prods, mon, exp, cal, cf, camp] = await Promise.allSettled([
          getFinanceSummary(periodDays),
          getProductProfitability(50),
          getMonthlyReport(6),
          listExpenses({ limit: 100 }),
          getFinanceCalendar(),
          getCashflowTimeline(12),
          getCampaignProfitability(),
        ]);
        if (sum.status === "fulfilled") setSummary(sum.value);
        if (prods.status === "fulfilled") setProducts(prods.value);
        if (mon.status === "fulfilled") setMonthly(mon.value);
        if (exp.status === "fulfilled") setExpenses(exp.value.items);
        if (cal.status === "fulfilled") setCalendarEvents(cal.value.items);
        if (cf.status === "fulfilled") setCashflow(cf.value.weeks);
        if (camp.status === "fulfilled") setCampaigns(camp.value.items);
        const firstError = [sum, prods, mon, exp, cal, cf, camp].find(
          (r) => r.status === "rejected",
        ) as PromiseRejectedResult | undefined;
        if (firstError)
          setLoadError(
            firstError.reason instanceof Error
              ? firstError.reason.message
              : "Some data failed to load",
          );
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Failed to load finance data");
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

  const cashflowTotals = useMemo(
    () => ({
      in: cashflow.reduce((s, w) => s + w.incoming, 0),
      out: cashflow.reduce((s, w) => s + w.outgoing, 0),
      net: cashflow.reduce((s, w) => s + w.net, 0),
    }),
    [cashflow],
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

  function openCalDialog() {
    setCalForm({
      title: "", event_type: "other", amount: "",
      due_date: new Date().toISOString().slice(0, 10),
      is_recurring: false, recurrence_period: "", notes: "",
    });
    setCalFormError(null);
    setCalDialog(true);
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

  function handleSaveCalendarEvent() {
    if (!calForm.title.trim()) { setCalFormError("Title is required."); return; }
    if (!calForm.due_date) { setCalFormError("Due date is required."); return; }
    setCalFormError(null);
    startTransition(async () => {
      try {
        const newEvent = await createCalendarEvent({
          title: calForm.title.trim(),
          event_type: calForm.event_type,
          amount: calForm.amount ? parseFloat(calForm.amount) : null,
          due_date: calForm.due_date,
          is_recurring: calForm.is_recurring,
          recurrence_period: calForm.recurrence_period || null,
          notes: calForm.notes || null,
        });
        setCalendarEvents((prev) =>
          [...prev, newEvent].sort((a, b) => a.due_date.localeCompare(b.due_date)),
        );
        setCalDialog(false);
        setRevision((v) => v + 1);
      } catch (e: unknown) {
        setCalFormError(e instanceof Error ? e.message : "Save failed.");
      }
    });
  }

  function handleMarkComplete(id: string) {
    startTransition(async () => {
      try {
        await updateCalendarEvent(id, { is_completed: true });
        setCalendarEvents((prev) => prev.filter((e) => e.id !== id));
      } catch {
        setRevision((v) => v + 1);
      }
    });
  }

  function handleDeleteCalEvent(id: string) {
    startTransition(async () => {
      try {
        await deleteCalendarEvent(id);
        setCalendarEvents((prev) => prev.filter((e) => e.id !== id));
      } catch {
        setRevision((v) => v + 1);
      }
    });
  }

  function handleExportCSV() {
    startTransition(async () => {
      try {
        const blob = await exportMonthlyReport(currentMonth);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `finance_${currentMonth}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (e) {
        console.error("Export failed", e);
      }
    });
  }

  const gpTone = summary && summary.gross_profit < 0 ? "danger" : "good";
  const npTone = summary && summary.net_profit < 0 ? "danger" : "good";

  return (
    <div className="space-y-7 pb-12">

      {/* ── Page Header ──────────────────────────────────────────────────── */}
      <AdminPageHeader
        eyebrow="Finance"
        title={t("title")}
        description={t("subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {([30, 60, 90] as const).map((d) => (
              <Button
                key={d}
                size="sm"
                variant={periodDays === d ? "default" : "outline"}
                onClick={() => setPeriodDays(d)}
                className="h-8 px-3 text-xs"
              >
                {t(`period${d}d` as "period30d" | "period60d" | "period90d")}
              </Button>
            ))}
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCSV}
              disabled={isPending}
              className="h-8 gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </div>
        }
      />

      {loadError && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive flex items-center justify-between gap-4">
          <span>{loadError}</span>
          <Button variant="ghost" size="sm" onClick={() => setRevision((v) => v + 1)}>
            Retry
          </Button>
        </div>
      )}

      {/* ── Tab Navigation ───────────────────────────────────────────────── */}
      <AdminTabs
        active={activeTab}
        onChange={(v) => setActiveTab(v as Tab)}
        items={[
          { value: "overview",      label: t("tabOverview") },
          { value: "profitability", label: t("tabProfitability") },
          { value: "cashflow",      label: t("tabCashFlow") },
          { value: "expenses",      label: t("tabExpenses") },
        ]}
      />

      {/* ── OVERVIEW TAB ─────────────────────────────────────────────────── */}
      {activeTab === "overview" && (
        <div className="space-y-7">

          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <AdminKpiCard
              label={t("kpiRevenue")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (summary ? formatMoney(summary.revenue) : "—")}
              sub={`${periodDays} days`}
              icon={<TrendingUp className="h-4 w-4" />}
              tone="good"
              size="sm"
            />
            <AdminKpiCard
              label={t("kpiEstCost")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (summary ? formatMoney(summary.estimated_cost) : "—")}
              sub={summary?.estimated_cost === 0 ? "(no cost data)" : undefined}
              icon={<ShoppingCart className="h-4 w-4" />}
              tone="default"
              size="sm"
            />
            <AdminKpiCard
              label={t("kpiGrossProfit")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (summary ? formatMoney(summary.gross_profit) : "—")}
              sub={summary ? `${summary.gross_margin_pct.toFixed(1)}% margin` : undefined}
              icon={<DollarSign className="h-4 w-4" />}
              tone={gpTone}
              size="sm"
            />
            <AdminKpiCard
              label={t("kpiExpenses")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (summary ? formatMoney(summary.total_expenses) : "—")}
              sub={t("kpiManualEntries")}
              icon={<Receipt className="h-4 w-4" />}
              tone="warn"
              size="sm"
            />
            <AdminKpiCard
              label={t("kpiNetProfit")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (summary ? formatMoney(summary.net_profit) : "—")}
              sub={t("kpiGrossMinusExpenses")}
              icon={<TrendingDown className="h-4 w-4" />}
              tone={npTone}
              size="sm"
            />
            <AdminKpiCard
              label={t("kpiEstVat")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (summary ? formatMoney(summary.vat_estimate) : "—")}
              sub={t("kpiVatNote")}
              icon={<Calculator className="h-4 w-4" />}
              tone="warn"
              size="sm"
            />
          </div>

          <p className="text-xs text-muted-foreground -mt-3">
            * Revenue from paid orders only. Cost estimated from product cost_price where set. VAT at 15% is an estimate — consult a tax advisor.
          </p>

          {/* Monthly P&L */}
          <AdminDataPanel
            title={t("monthlyPnlTitle")}
            actions={
              <Button size="sm" variant="outline" onClick={handleExportCSV} disabled={isPending} className="gap-1.5">
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            }
          >
            <AdminTableShell>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("colMonth")}</TableHead>
                    <TableHead className="text-right">{t("colRevenue")}</TableHead>
                    <TableHead className="text-right">{t("colEstCost")}</TableHead>
                    <TableHead className="text-right">{t("colGrossProfit")}</TableHead>
                    <TableHead className="text-right">{t("kpiExpenses")}</TableHead>
                    <TableHead className="text-right">{t("kpiNetProfit")}</TableHead>
                    <TableHead className="text-right">{t("kpiEstVat")}</TableHead>
                    <TableHead className="text-right">{t("colOrders")}</TableHead>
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
                        {t("noSalesData")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    monthly.map((row) => (
                      <TableRow key={row.month} className={row.month === currentMonth ? "bg-muted/40" : undefined}>
                        <TableCell className="font-medium text-sm">
                          {row.month}
                          {row.month === currentMonth && (
                            <span className="ml-1.5 text-xs text-muted-foreground">{t("colCurrent")}</span>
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
            </AdminTableShell>
          </AdminDataPanel>
        </div>
      )}

      {/* ── PROFITABILITY TAB ────────────────────────────────────────────── */}
      {activeTab === "profitability" && (
        <div className="space-y-7">

          {/* Product Profitability */}
          <AdminDataPanel title={t("productProfitTitle")}>
            <AdminTableShell>
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableTableHead label={t("colProduct")} sortKey="product" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} />
                    <SortableTableHead label={t("colSku")} sortKey="sku" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} />
                    <SortableTableHead label={t("colUnits")} sortKey="units" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
                    <SortableTableHead label={t("colRevenue")} sortKey="revenue" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
                    <SortableTableHead label={t("colEstCost")} sortKey="cost" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
                    <SortableTableHead label={t("colGrossProfit")} sortKey="profit" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
                    <SortableTableHead label={t("colMargin")} sortKey="margin" sort={profitSort} onSort={(k) => setProfitSort(nextSort(profitSort, k))} align="right" />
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
                        {t("noSalesData")}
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
                          {row.has_cost_data ? (
                            <AdminStatusBadge tone={row.gross_margin_pct >= 20 ? "good" : row.gross_margin_pct >= 5 ? "warn" : "danger"}>
                              {row.gross_margin_pct.toFixed(1)}%
                            </AdminStatusBadge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </AdminTableShell>
          </AdminDataPanel>

          {/* Campaign Profitability */}
          <AdminDataPanel title={t("campaignProfitTitle")}>
            <AdminTableShell>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Campaign</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Budget</TableHead>
                    <TableHead className="text-right">{t("colRevenue")}</TableHead>
                    <TableHead className="text-right">{t("colGrossProfit")}</TableHead>
                    <TableHead className="text-right">ROAS</TableHead>
                    <TableHead className="text-right">ROI</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin inline-block" />
                      </TableCell>
                    </TableRow>
                  ) : campaigns.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-muted-foreground text-sm">
                        {t("noCampaigns")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    campaigns.map((camp) => (
                      <TableRow key={camp.campaign_id}>
                        <TableCell className="font-medium text-sm">{camp.name}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{camp.type}</TableCell>
                        <TableCell>
                          <AdminStatusBadge
                            tone={camp.status === "active" ? "good" : camp.status === "completed" ? "neutral" : "neutral"}
                          >
                            {camp.status}
                          </AdminStatusBadge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm">
                          {camp.budget != null ? formatMoney(camp.budget) : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm">{formatMoney(camp.revenue)}</TableCell>
                        <TableCell className={`text-right tabular-nums text-sm ${camp.gross_profit >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {formatMoney(camp.gross_profit)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm">
                          {camp.roas != null ? `${camp.roas.toFixed(2)}x` : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm">
                          {camp.roi != null ? (
                            <span className={camp.roi >= 0 ? "text-green-600" : "text-red-600"}>
                              {camp.roi >= 0 ? "+" : ""}{camp.roi.toFixed(1)}%
                            </span>
                          ) : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </AdminTableShell>
          </AdminDataPanel>
        </div>
      )}

      {/* ── CASH FLOW TAB ────────────────────────────────────────────────── */}
      {activeTab === "cashflow" && (
        <div className="space-y-7">

          {/* Aggregate KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <AdminKpiCard
              label={t("kpiExpectedIn")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : formatMoney(cashflowTotals.in)}
              sub="12 week projection"
              icon={<ArrowDownCircle className="h-4 w-4" />}
              tone="good"
            />
            <AdminKpiCard
              label={t("kpiExpectedOut")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : formatMoney(cashflowTotals.out)}
              sub="expenses + obligations"
              icon={<ArrowUpCircle className="h-4 w-4" />}
              tone="danger"
            />
            <AdminKpiCard
              label={t("kpiNetCashFlow")}
              value={loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (
                <span className={cashflowTotals.net >= 0 ? "text-green-600" : "text-red-600"}>
                  {cashflowTotals.net >= 0 ? "+" : ""}{formatMoney(cashflowTotals.net)}
                </span>
              )}
              sub="in − out"
              icon={<Activity className="h-4 w-4" />}
              tone={cashflowTotals.net >= 0 ? "good" : "danger"}
            />
          </div>

          {/* Timeline Table */}
          <AdminDataPanel title={t("cashflowTitle")}>
            <AdminTableShell>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Week</TableHead>
                    <TableHead className="text-right">Expected In</TableHead>
                    <TableHead className="text-right">Expected Out</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                    <TableHead className="text-right">Expenses</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin inline-block" />
                      </TableCell>
                    </TableRow>
                  ) : cashflow.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-muted-foreground text-sm">
                        {t("noCashflow")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    cashflow.map((week) => (
                      <TableRow key={week.week_start}>
                        <TableCell className="text-sm font-medium">
                          {week.week_start} – {week.week_end.slice(5)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm text-green-600">
                          {formatMoney(week.incoming)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm text-red-600">
                          {formatMoney(week.outgoing)}
                        </TableCell>
                        <TableCell className={`text-right tabular-nums text-sm font-semibold ${week.net >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {week.net >= 0 ? "+" : ""}{formatMoney(week.net)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm">
                          <div className="text-foreground">{formatMoney(week.sources.revenue_paid)}</div>
                          <div className="text-xs text-muted-foreground">+{formatMoney(week.sources.revenue_projected)} proj.</div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm">
                          <div className="text-foreground">{formatMoney(week.sources.expenses_recorded)}</div>
                          <div className="text-xs text-muted-foreground">+{formatMoney(week.sources.calendar_obligations)} oblig.</div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </AdminTableShell>
          </AdminDataPanel>
        </div>
      )}

      {/* ── EXPENSES & OBLIGATIONS TAB ───────────────────────────────────── */}
      {activeTab === "expenses" && (
        <div className="space-y-7">

          {/* Upcoming Obligations */}
          <AdminDataPanel
            title={t("obligationsTitle")}
            actions={
              <Button size="sm" onClick={openCalDialog} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                {t("btnAddObligation")}
              </Button>
            }
          >
            <AdminTableShell>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Title</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Due Date</TableHead>
                    <TableHead className="text-right">{t("colAmount")}</TableHead>
                    <TableHead>Recurring</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin inline-block" />
                      </TableCell>
                    </TableRow>
                  ) : calendarEvents.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-muted-foreground text-sm">
                        {t("noObligations")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    calendarEvents.map((ev) => {
                      const urgency = getObligationUrgency(ev.due_date);
                      return (
                        <TableRow key={ev.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="text-sm font-medium">{ev.title}</span>
                              <AdminStatusBadge tone={urgency.tone}>{urgency.label}</AdminStatusBadge>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">{CALENDAR_EVENT_LABELS[ev.event_type] ?? ev.event_type}</TableCell>
                          <TableCell className="text-sm tabular-nums">{ev.due_date}</TableCell>
                          <TableCell className="text-right tabular-nums text-sm">
                            {ev.amount ? formatMoney(Number(ev.amount)) : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell>
                            {ev.is_recurring && (
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <Repeat className="h-3 w-3" />
                                {ev.recurrence_period ?? "recurring"}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex gap-1 justify-end">
                              {!ev.is_completed && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-green-700"
                                  title="Mark complete"
                                  onClick={() => handleMarkComplete(ev.id)}
                                  disabled={isPending}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-destructive hover:text-destructive"
                                onClick={() => handleDeleteCalEvent(ev.id)}
                                disabled={isPending}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </AdminTableShell>
          </AdminDataPanel>

          {/* Manual Expenses */}
          <AdminDataPanel
            title={t("expensesTitle")}
            actions={
              <Button size="sm" onClick={openCreateDialog} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                {t("btnAddExpense")}
              </Button>
            }
          >
            <AdminTableShell>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("colDescription")}</TableHead>
                    <TableHead>{t("colCategory")}</TableHead>
                    <TableHead>{t("colDate")}</TableHead>
                    <TableHead className="text-right">{t("colAmount")}</TableHead>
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
                        {t("noExpenses")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    expenses.map((exp) => (
                      <TableRow key={exp.id}>
                        <TableCell className="text-sm">{exp.description ?? <span className="text-muted-foreground">—</span>}</TableCell>
                        <TableCell className="text-sm">
                          {exp.category
                            ? (EXPENSE_CATEGORY_T_KEY[exp.category as ExpenseCategory]
                                ? t(EXPENSE_CATEGORY_T_KEY[exp.category as ExpenseCategory] as Parameters<typeof t>[0])
                                : titleize(exp.category))
                            : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="text-sm tabular-nums">{exp.recorded_date}</TableCell>
                        <TableCell className="text-right tabular-nums text-sm font-medium">{formatMoney(exp.amount)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex gap-1 justify-end">
                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEditDialog(exp)}>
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
            </AdminTableShell>
          </AdminDataPanel>
        </div>
      )}

      {/* ── Dialogs (unchanged) ──────────────────────────────────────────── */}

      {/* Create / Edit Expense */}
      <Dialog open={expenseDialog !== null} onOpenChange={(open) => !open && setExpenseDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{expenseDialog === "create" ? t("dialogAddTitle") : t("dialogEditTitle")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="exp-desc">{t("fieldDescription")}</Label>
              <Input
                id="exp-desc"
                placeholder="e.g. Monthly rent"
                value={expenseForm.description}
                onChange={(e) => setExpenseForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-amount">{t("fieldAmount")}</Label>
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
              <Label htmlFor="exp-cat">{t("fieldCategory")}</Label>
              <Select
                value={expenseForm.category}
                onValueChange={(v) => setExpenseForm((f) => ({ ...f, category: v ?? "" }))}
              >
                <SelectTrigger id="exp-cat">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORY_KEYS.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {t(EXPENSE_CATEGORY_T_KEY[cat] as Parameters<typeof t>[0])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-date">{t("fieldDate")}</Label>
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
              {tCommon("cancel")}
            </Button>
            <Button onClick={handleSaveExpense} disabled={isPending}>
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {tCommon("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Calendar Event */}
      <Dialog open={calDialog} onOpenChange={(open) => !open && setCalDialog(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Upcoming Obligation</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="cal-title">Title</Label>
              <Input
                id="cal-title"
                placeholder="e.g. Monthly VAT payment"
                value={calForm.title}
                onChange={(e) => setCalForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cal-type">Type</Label>
              <Select
                value={calForm.event_type}
                onValueChange={(v) => setCalForm((f) => ({ ...f, event_type: v ?? "other" }))}
              >
                <SelectTrigger id="cal-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CALENDAR_EVENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{CALENDAR_EVENT_LABELS[t] ?? t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cal-amount">Amount (optional)</Label>
              <Input
                id="cal-amount"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={calForm.amount}
                onChange={(e) => setCalForm((f) => ({ ...f, amount: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cal-date">Due Date</Label>
              <Input
                id="cal-date"
                type="date"
                value={calForm.due_date}
                onChange={(e) => setCalForm((f) => ({ ...f, due_date: e.target.value }))}
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                id="cal-recurring"
                type="checkbox"
                className="h-4 w-4 rounded border-gray-300"
                checked={calForm.is_recurring}
                onChange={(e) => setCalForm((f) => ({ ...f, is_recurring: e.target.checked }))}
              />
              <Label htmlFor="cal-recurring" className="font-normal">Recurring</Label>
              {calForm.is_recurring && (
                <Select
                  value={calForm.recurrence_period}
                  onValueChange={(v) => setCalForm((f) => ({ ...f, recurrence_period: v ?? "" }))}
                >
                  <SelectTrigger className="h-7 text-xs w-28 ml-1">
                    <SelectValue placeholder="Period" />
                  </SelectTrigger>
                  <SelectContent>
                    {["weekly", "monthly", "quarterly", "annually"].map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="cal-notes">Notes (optional)</Label>
              <Input
                id="cal-notes"
                placeholder="Any additional info"
                value={calForm.notes}
                onChange={(e) => setCalForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
            {calFormError && <p className="text-xs text-destructive">{calFormError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCalDialog(false)} disabled={isPending}>
              {tCommon("cancel")}
            </Button>
            <Button onClick={handleSaveCalendarEvent} disabled={isPending}>
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {tCommon("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <Dialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("dialogDeleteTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            Delete &ldquo;{deleteTarget?.description ?? "this expense"}&rdquo; ({deleteTarget ? formatMoney(deleteTarget.amount) : ""})?
            This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={isPending}>
              {tCommon("cancel")}
            </Button>
            <Button variant="destructive" onClick={handleDeleteExpense} disabled={isPending}>
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {tCommon("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
