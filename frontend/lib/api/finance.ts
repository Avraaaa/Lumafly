import { fetchWithAuth } from "@/lib/api/client";
import type {
  Expense,
  ExpenseListResponse,
  FinanceSummary,
  MonthlyReportRow,
  ProductProfitability,
  TaxEstimate,
} from "@/lib/types";

export async function getFinanceSummary(periodDays?: number) {
  const q = periodDays !== undefined ? `?period_days=${periodDays}` : "";
  return fetchWithAuth<FinanceSummary>(`/finance/summary${q}`);
}

export async function getProductProfitability(limit?: number) {
  const q = limit !== undefined ? `?limit=${limit}` : "";
  return fetchWithAuth<ProductProfitability[]>(`/finance/products${q}`);
}

export async function getMonthlyReport(months?: number) {
  const q = months !== undefined ? `?months=${months}` : "";
  return fetchWithAuth<MonthlyReportRow[]>(`/finance/monthly${q}`);
}

export async function getTaxEstimate(yearMonth?: string) {
  const q = yearMonth ? `?year_month=${yearMonth}` : "";
  return fetchWithAuth<TaxEstimate>(`/finance/tax-estimate${q}`);
}

export async function listExpenses(params?: { limit?: number; offset?: number }) {
  const q = new URLSearchParams();
  if (params?.limit !== undefined) q.set("limit", params.limit.toString());
  if (params?.offset !== undefined) q.set("offset", params.offset.toString());
  const qs = q.toString();
  return fetchWithAuth<ExpenseListResponse>(`/finance/expenses${qs ? `?${qs}` : ""}`);
}

export async function createExpense(data: {
  description?: string | null;
  amount: number;
  category?: string | null;
  recorded_date: string;
}) {
  return fetchWithAuth<Expense>("/finance/expenses", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateExpense(
  id: string,
  data: Partial<{
    description: string | null;
    amount: number;
    category: string | null;
    recorded_date: string;
  }>,
) {
  return fetchWithAuth<Expense>(`/finance/expenses/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteExpense(id: string) {
  return fetchWithAuth<null>(`/finance/expenses/${id}`, { method: "DELETE" });
}

// ── Finance Calendar ───────────────────────────────────────────────────────────

export interface CalendarEvent {
  id: string;
  title: string;
  event_type: string;
  amount: string | null;
  due_date: string;
  is_recurring: boolean;
  recurrence_period: string | null;
  is_completed: boolean;
  notes: string | null;
  reference_type: string | null;
  reference_id: string | null;
  created_at: string;
}

export interface CashflowWeek {
  week_start: string;
  week_end: string;
  incoming: number;
  outgoing: number;
  net: number;
  sources: {
    revenue_paid: number;
    revenue_projected: number;
    expenses_recorded: number;
    calendar_obligations: number;
  };
}

export interface CampaignProfitability {
  campaign_id: string;
  name: string;
  type: string;
  status: string;
  budget: number | null;
  starts_at: string | null;
  ends_at: string | null;
  revenue: number;
  gross_profit: number;
  conversions: number;
  roas: number | null;
  roi: number | null;
}

export async function getFinanceCalendar(params?: {
  start_date?: string;
  end_date?: string;
  include_completed?: boolean;
}) {
  const q = new URLSearchParams();
  if (params?.start_date) q.set("start_date", params.start_date);
  if (params?.end_date) q.set("end_date", params.end_date);
  if (params?.include_completed) q.set("include_completed", "true");
  const qs = q.toString();
  return fetchWithAuth<{ items: CalendarEvent[]; count: number }>(`/finance/calendar${qs ? `?${qs}` : ""}`);
}

export async function createCalendarEvent(data: {
  title: string;
  event_type: string;
  amount?: number | null;
  due_date: string;
  is_recurring?: boolean;
  recurrence_period?: string | null;
  notes?: string | null;
}) {
  return fetchWithAuth<CalendarEvent>("/finance/calendar", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateCalendarEvent(
  id: string,
  data: Partial<{
    title: string;
    amount: number | null;
    due_date: string;
    is_recurring: boolean;
    recurrence_period: string | null;
    is_completed: boolean;
    notes: string | null;
  }>,
) {
  return fetchWithAuth<CalendarEvent>(`/finance/calendar/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteCalendarEvent(id: string) {
  return fetchWithAuth<null>(`/finance/calendar/${id}`, { method: "DELETE" });
}

export async function getCashflowTimeline(weeks?: number) {
  const q = weeks !== undefined ? `?weeks=${weeks}` : "";
  return fetchWithAuth<{ weeks: CashflowWeek[] }>(`/finance/cashflow${q}`);
}

export async function getCampaignProfitability() {
  return fetchWithAuth<{ items: CampaignProfitability[] }>("/finance/campaign-profitability");
}

export async function exportMonthlyReport(yearMonth: string): Promise<Blob> {
  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  const apiBase = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api").replace(/\/$/, "");
  const base = apiBase.endsWith("/api") ? apiBase : `${apiBase}/api`;
  const headers: Record<string, string> = {};
  if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
  const res = await fetch(`${base}/finance/export/monthly?year_month=${yearMonth}`, { headers });
  if (!res.ok) throw new Error(`Export failed: ${res.status}`);
  return res.blob();
}
