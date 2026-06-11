"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  Loader2,
  Plus,
  Pencil,
  Trash2,
  Download,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AdminPageHeader,
  AdminTabs,
  AdminKpiCardRich,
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

type Tab = "overview" | "profitability" | "cashflow" | "calendar";
type CalendarFilter = "all" | typeof CALENDAR_EVENT_TYPES[number];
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

function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function formatMonthLabel(date: Date) {
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(date);
}

function formatKpiMoney(value: number) {
  return formatMoney(Math.abs(value));
}

function isWeekMeaningful(week: CashflowWeek): boolean {
  return (
    week.incoming !== 0 ||
    week.outgoing !== 0 ||
    week.net !== 0 ||
    week.sources.revenue_paid !== 0 ||
    week.sources.revenue_projected !== 0 ||
    week.sources.expenses_recorded !== 0 ||
    week.sources.calendar_obligations !== 0
  );
}

function buildCalendarDays(month: Date) {
  const start = startOfMonth(month);
  const firstGridDay = new Date(start);
  firstGridDay.setDate(start.getDate() - start.getDay());

  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(firstGridDay);
    day.setDate(firstGridDay.getDate() + index);
    return {
      date: day,
      key: toDateKey(day),
      inMonth: day.getMonth() === month.getMonth(),
      isToday: toDateKey(day) === toDateKey(new Date()),
    };
  });
}

const CAMPAIGN_TYPE_COLORS: Record<string, string> = {
  discount: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  bundle: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  seasonal: "bg-[#E8E3EF] text-[#5A5070] ring-[#5A5070]/20",
  loyalty: "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  flash_sale: "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
  general: "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
};

function CampaignTypeBadge({ type }: { type: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${CAMPAIGN_TYPE_COLORS[type] ?? CAMPAIGN_TYPE_COLORS.general}`}>
      {titleize(type.replace(/_/g, " "))}
    </span>
  );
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
  const [calendarMonth, setCalendarMonth] = useState(() => startOfMonth(new Date()));
  const [calendarTypeFilter, setCalendarTypeFilter] = useState<CalendarFilter>("all");
  const [calendarAssigneeFilter, setCalendarAssigneeFilter] = useState("anyone");
  const [calendarCreatorFilter, setCalendarCreatorFilter] = useState("anyone");
  const [calendarTagFilter, setCalendarTagFilter] = useState("all");
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(() => toDateKey(new Date()));

  const [profitSort, setProfitSort] = useState<SortState<ProfitSortKey>>({
    key: "revenue",
    direction: "desc",
  });

  const [showEmptyWeeks, setShowEmptyWeeks] = useState(false);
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

  const displayedCashflow = useMemo(
    () => (showEmptyWeeks ? cashflow : cashflow.filter(isWeekMeaningful)),
    [cashflow, showEmptyWeeks],
  );

  const currentMonth = new Date().toISOString().slice(0, 7);
  const calendarDays = useMemo(() => buildCalendarDays(calendarMonth), [calendarMonth]);
  const filteredCalendarEvents = useMemo(() => {
    return calendarEvents.filter((event) => (
      calendarTypeFilter === "all" || event.event_type === calendarTypeFilter
    ));
  }, [calendarEvents, calendarTypeFilter]);
  const calendarEventsByDate = useMemo(() => {
    return filteredCalendarEvents.reduce<Record<string, CalendarEvent[]>>((acc, event) => {
      acc[event.due_date] = [...(acc[event.due_date] ?? []), event];
      return acc;
    }, {});
  }, [filteredCalendarEvents]);
  const selectedDayEvents = calendarEventsByDate[selectedCalendarDate] ?? [];
  const upcomingCalendarEvents = filteredCalendarEvents
    .filter((event) => event.due_date >= toDateKey(new Date()))
    .slice(0, 6);
  const totalCalendarAmount = filteredCalendarEvents.reduce(
    (sum, event) => sum + (event.amount ? Number(event.amount) : 0),
    0,
  );
  const overdueCalendarCount = filteredCalendarEvents.filter(
    (event) => event.due_date < toDateKey(new Date()),
  ).length;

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
        title="Finance"
        heroColor="#7A5A2E"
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
          { value: "calendar",      label: t("tabCalendar") },
        ]}
      />

      {/* ── OVERVIEW TAB ─────────────────────────────────────────────────── */}
      {activeTab === "overview" && (
        <div className="space-y-7">

          {/* KPI Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <AdminKpiCardRich
              compact
              variant="revenue"
              label={t("kpiRevenue")}
              value={summary ? formatMoney(summary.revenue) : "—"}
              subtitle={`${periodDays} days`}
              loading={loading}
            />
            <AdminKpiCardRich
              compact
              variant="review"
              label={t("kpiEstCost")}
              value={summary ? formatMoney(summary.estimated_cost) : "—"}
              loading={loading}
            />
            <AdminKpiCardRich
              compact
              variant={gpTone === "good" ? "revenue" : "review"}
              label={t("kpiGrossProfit")}
              value={summary ? formatMoney(summary.gross_profit) : "—"}
              subtitle={summary ? `${summary.gross_margin_pct.toFixed(1)}% margin` : undefined}
              loading={loading}
            />
            <AdminKpiCardRich
              compact
              variant="review"
              label={t("kpiExpenses")}
              value={summary ? formatMoney(summary.total_expenses) : "—"}
              subtitle={t("kpiManualEntries")}
              loading={loading}
            />
            <AdminKpiCardRich
              compact
              variant={npTone === "good" ? "revenue" : "review"}
              label={t("kpiNetProfit")}
              value={summary ? formatKpiMoney(summary.net_profit) : "—"}
              subtitle={t("kpiGrossMinusExpenses")}
              loading={loading}
            />
            <AdminKpiCardRich
              compact
              variant="approved"
              label={t("kpiEstVat")}
              value={summary ? formatMoney(summary.vat_estimate) : "—"}
              subtitle={t("kpiVatNote")}
              loading={loading}
            />
          </div>

          <p className="text-xs text-muted-foreground -mt-3">
            * Revenue from paid orders only.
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
                        <TableCell>
                          <CampaignTypeBadge type={camp.type} />
                        </TableCell>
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
            <AdminKpiCardRich
              variant="revenue"
              label={t("kpiExpectedIn")}
              value={formatMoney(cashflowTotals.in)}
              subtitle="12 week projection"
              loading={loading}
            />
            <AdminKpiCardRich
              variant="review"
              label={t("kpiExpectedOut")}
              value={formatMoney(cashflowTotals.out)}
              subtitle="expenses + obligations"
              loading={loading}
            />
            <AdminKpiCardRich
              variant={cashflowTotals.net >= 0 ? "revenue" : "review"}
              label={t("kpiNetCashFlow")}
              value={`${cashflowTotals.net >= 0 ? "+" : ""}${formatMoney(cashflowTotals.net)}`}
              subtitle="in − out"
              loading={loading}
            />
          </div>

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
                              <Pencil className="h-3.5 w-3.5 text-[#A46F2A]" />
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

          {/* Timeline Table */}
          <AdminDataPanel
            title={t("cashflowTitle")}
            description="Expected inflows, outflows, and net movement for weeks with activity."
            actions={
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs text-muted-foreground"
                onClick={() => setShowEmptyWeeks((v) => !v)}
              >
                {showEmptyWeeks ? "Hide empty weeks" : "Show empty weeks"}
              </Button>
            }
          >
            <AdminTableShell>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Week</TableHead>
                    <TableHead className="text-right">{t("kpiExpectedIn")}</TableHead>
                    <TableHead className="text-right">{t("kpiExpectedOut")}</TableHead>
                    <TableHead className="text-right">{t("colNetExpected")}</TableHead>
                    <TableHead className="text-right">{t("colPaidRevenue")}</TableHead>
                    <TableHead className="text-right">{t("colProjectedRevenue")}</TableHead>
                    <TableHead className="text-right">Expenses</TableHead>
                    <TableHead className="text-right">Calendar</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin inline-block" />
                      </TableCell>
                    </TableRow>
                  ) : displayedCashflow.length === 0 && cashflow.length > 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-muted-foreground text-sm">
                        No upcoming cash movement yet. Add expenses or obligations to build a forecast.
                      </TableCell>
                    </TableRow>
                  ) : displayedCashflow.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-10 text-center text-muted-foreground text-sm">
                        {t("noCashflow")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    displayedCashflow.map((week) => (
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
                          {formatMoney(week.sources.revenue_paid)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                          {formatMoney(week.sources.revenue_projected)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm">
                          {formatMoney(week.sources.expenses_recorded)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                          {formatMoney(week.sources.calendar_obligations)}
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
      {activeTab === "calendar" && (
        <div className="space-y-7">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <AdminKpiCardRich
              variant="approved"
              label={t("calendarKpiEvents")}
              value={filteredCalendarEvents.length.toString()}
              subtitle={t("calendarKpiEventsSub")}
              loading={loading}
            />
            <AdminKpiCardRich
              variant={overdueCalendarCount > 0 ? "review" : "revenue"}
              label={t("calendarKpiOverdue")}
              value={overdueCalendarCount.toString()}
              subtitle={t("calendarKpiOverdueSub")}
              loading={loading}
            />
            <AdminKpiCardRich
              variant="review"
              label={t("calendarKpiPlanned")}
              value={formatMoney(totalCalendarAmount)}
              subtitle={t("calendarKpiPlannedSub")}
              loading={loading}
            />
          </div>

          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex flex-col gap-4 border-b border-border bg-muted/30 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-xl font-semibold text-foreground">{t("calendarTitle")}</h2>
                  <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t("calendarBadge")}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{t("calendarSubtitle")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setRevision((v) => v + 1)} disabled={isPending} className="h-8 gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t("btnRefresh")}
                </Button>
                <Button size="sm" onClick={openCalDialog} className="h-8 gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  {t("btnAddObligation")}
                </Button>
              </div>
            </div>

            <div className="grid min-h-[620px] grid-cols-1 lg:grid-cols-12">
              <aside className="border-b border-border bg-card p-4 lg:col-span-2 lg:border-b-0 lg:border-r">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t("calendarFilters")}</h3>
                  <button
                    type="button"
                    className="text-xs font-medium text-accent hover:text-accent-hover"
                    onClick={() => {
                      setCalendarTypeFilter("all");
                      setCalendarAssigneeFilter("anyone");
                      setCalendarCreatorFilter("anyone");
                      setCalendarTagFilter("all");
                    }}
                  >
                    {t("calendarClearFilters")}
                  </button>
                </div>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("calendarFilterType")}</Label>
                    <Select value={calendarTypeFilter} onValueChange={(value) => setCalendarTypeFilter(value as CalendarFilter)}>
                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t("calendarAllTypes")}</SelectItem>
                        {CALENDAR_EVENT_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>{CALENDAR_EVENT_LABELS[type]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("calendarFilterAssigned")}</Label>
                    <Select value={calendarAssigneeFilter} onValueChange={(value) => setCalendarAssigneeFilter(value ?? "anyone")}>
                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="anyone">{t("calendarAnyone")}</SelectItem>
                        <SelectItem value="me">{t("calendarMe")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("calendarFilterCreated")}</Label>
                    <Select value={calendarCreatorFilter} onValueChange={(value) => setCalendarCreatorFilter(value ?? "anyone")}>
                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="anyone">{t("calendarAnyone")}</SelectItem>
                        <SelectItem value="me">{t("calendarMe")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("calendarFilterTag")}</Label>
                    <Select value={calendarTagFilter} onValueChange={(value) => setCalendarTagFilter(value ?? "all")}>
                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{t("calendarAllTags")}</SelectItem>
                        <SelectItem value="urgent">{t("calendarUrgent")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </aside>

              <div className="flex flex-col border-b border-border bg-card lg:col-span-7 lg:border-b-0 lg:border-r">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3">
                  <div className="flex items-center gap-3">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setCalendarMonth((month) => addMonths(month, -1))}>
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setCalendarMonth((month) => addMonths(month, 1))}>
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                    <span className="text-sm font-bold text-foreground">{formatMonthLabel(calendarMonth)}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    onClick={() => {
                      const today = new Date();
                      setCalendarMonth(startOfMonth(today));
                      setSelectedCalendarDate(toDateKey(today));
                    }}
                  >
                    {t("calendarToday")}
                  </Button>
                </div>

                <div className="grid grid-cols-7 border-b border-border bg-muted/30">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                    <div key={day} className="border-r border-border p-2 text-center text-xs font-bold text-muted-foreground last:border-r-0">{day}</div>
                  ))}
                </div>

                <div className="grid flex-1 grid-cols-7">
                  {calendarDays.map((day, index) => {
                    const dayEvents = calendarEventsByDate[day.key] ?? [];
                    const isSelected = selectedCalendarDate === day.key;
                    return (
                      <button
                        type="button"
                        key={day.key}
                        onClick={() => setSelectedCalendarDate(day.key)}
                        className={`min-h-[88px] border-b border-r border-border p-2 text-left transition-colors hover:bg-muted/40 ${
                          index % 7 === 6 ? "border-r-0" : ""
                        } ${isSelected ? "bg-accent/10 ring-1 ring-inset ring-accent" : day.inMonth ? "bg-card" : "bg-muted/20"}`}
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className={`text-xs font-semibold ${day.inMonth ? "text-foreground" : "text-muted-foreground/60"}`}>{day.date.getDate()}</span>
                          {day.isToday && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                        </div>
                        <div className="space-y-1">
                          {dayEvents.slice(0, 2).map((event) => (
                            <div key={event.id} className="truncate rounded-[4px] border border-accent/20 bg-accent/10 px-1.5 py-1 text-[11px] font-medium text-foreground" title={event.title}>
                              {event.title}
                            </div>
                          ))}
                          {dayEvents.length > 2 && (
                            <div className="text-[11px] font-medium text-muted-foreground">+{dayEvents.length - 2} {t("calendarMore")}</div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <aside className="bg-card p-4 lg:col-span-3">
                <div className="mb-4">
                  <h3 className="font-heading text-lg font-semibold text-foreground">{t("calendarAgenda")}</h3>
                  <p className="text-sm text-muted-foreground">{selectedCalendarDate}</p>
                </div>
                <div className="space-y-3">
                  {selectedDayEvents.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 text-sm text-muted-foreground">{t("calendarNoDayEvents")}</div>
                  ) : (
                    selectedDayEvents.map((event) => {
                      const urgency = getObligationUrgency(event.due_date);
                      return (
                        <div key={event.id} className="rounded-lg border border-border bg-background p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-medium text-foreground">{event.title}</div>
                              <div className="mt-1 text-xs text-muted-foreground">{CALENDAR_EVENT_LABELS[event.event_type] ?? event.event_type}</div>
                            </div>
                            <AdminStatusBadge tone={urgency.tone}>{urgency.label}</AdminStatusBadge>
                          </div>
                          <div className="mt-3 flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">{event.is_recurring ? event.recurrence_period ?? "recurring" : t("calendarOneTime")}</span>
                            <span className="font-semibold tabular-nums">{event.amount ? formatMoney(Number(event.amount)) : "—"}</span>
                          </div>
                          {event.notes && <p className="mt-2 text-xs text-muted-foreground">{event.notes}</p>}
                          <div className="mt-3 flex justify-end gap-1">
                            {!event.is_completed && (
                              <Button size="sm" variant="outline" className="h-7 gap-1.5" onClick={() => handleMarkComplete(event.id)} disabled={isPending}>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {t("calendarComplete")}
                              </Button>
                            )}
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDeleteCalEvent(event.id)} disabled={isPending}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="mt-6 border-t border-border pt-4">
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">{t("calendarUpcoming")}</h3>
                  <div className="space-y-2">
                    {upcomingCalendarEvents.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("noObligations")}</p>
                    ) : (
                      upcomingCalendarEvents.map((event) => (
                        <button
                          key={event.id}
                          type="button"
                          onClick={() => {
                            setSelectedCalendarDate(event.due_date);
                            setCalendarMonth(startOfMonth(new Date(`${event.due_date}T00:00:00`)));
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] border border-border bg-card px-3 py-2 text-left hover:bg-muted/40"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-foreground">{event.title}</span>
                            <span className="block text-xs text-muted-foreground">{event.due_date}</span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums">{event.amount ? formatMoney(Number(event.amount)) : "—"}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </section>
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
