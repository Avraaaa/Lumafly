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
