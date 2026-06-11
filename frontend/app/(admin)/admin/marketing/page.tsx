"use client";

import { Fragment, useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  CheckCircle,
  ChevronDown,
  ChevronRight,
  Eye,
  ExternalLink,
  Loader2,
  Package,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import { AdminPageHeader, AdminTabs, AdminKpiCardRich } from "@/components/admin/admin-ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { toast } from "sonner";
import {
  listCampaigns,
  createCampaign,
  updateCampaign,
  updateCampaignStatus,
  deleteCampaign,
  generateSuggestions,
  clearSuggestions,
  generateCampaignCopy,
  getMarketingSummary,
  getCampaignLink,
} from "@/lib/api/marketing";
import { listApprovals, approveItem, rejectItem, listProducts } from "@/lib/api/client";
import { formatMoney } from "@/components/admin/store-format";
import { translateCampaignStatus, translateCampaignType } from "@/lib/i18n-labels";
import type {
  Campaign,
  CampaignLiftData,
  CampaignFinancials,
  CampaignLink,
  MarketingSummary,
  CampaignCopyVariant,
  PerformanceTier,
  Product,
} from "@/lib/types";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ApprovalItem {
  id: string;
  module: string;
  action_type: string;
  summary: string;
  details: Record<string, unknown>;
  priority: string;
  status: string;
  decided_at: string | null;
  decision_notes: string | null;
  created_at: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const CAMPAIGN_TYPES = [
  "discount", "bundle", "seasonal", "loyalty", "flash_sale",
  "facebook_ads", "whatsapp", "sms", "google_ads", "in_store", "general",
];

const STATUS_COLORS: Record<string, string> = {
  draft:     "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
  scheduled: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  active:    "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  paused:    "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  completed: "bg-[#E8E3EF] text-[#5A5070] ring-[#5A5070]/20",
  cancelled: "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
};

const TYPE_COLORS: Record<string, string> = {
  discount: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  bundle: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  seasonal: "bg-[#E8E3EF] text-[#5A5070] ring-[#5A5070]/20",
  loyalty: "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  flash_sale: "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
  facebook_ads: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  whatsapp: "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  sms: "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
  google_ads: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  in_store: "bg-[#E8E3EF] text-[#5A5070] ring-[#5A5070]/20",
  general: "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
  high:     "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  normal:   "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  low:      "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
};

const STATUS_TRANSITIONS: Record<string, string[]> = {
  draft:     ["scheduled", "active", "cancelled"],
  scheduled: ["active", "cancelled", "draft"],
  active:    ["paused", "completed", "cancelled"],
  paused:    ["active", "completed", "cancelled"],
  completed: [],
  cancelled: [],
};

// ── Lift helpers ──────────────────────────────────────────────────────────────

function fmtPct(v: number | null): string {
  if (v === null) return "—";
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(1)}%`;
}

function LiftTable({ lift }: { lift: NonNullable<CampaignLiftData["lift_30d"]> }) {
  const scopeLabel = lift.scope === "specific_products" ? "specific products" : "shop-wide";
  type LiftRow = { label: string; before: number; after: number; pct: number | null; money?: boolean };
  const rows: LiftRow[] = [
    { label: "Product Views", before: lift.views_before, after: lift.views_after, pct: lift.views_pct_change },
    { label: "Orders", before: lift.orders_before, after: lift.orders_after, pct: lift.orders_pct_change },
    { label: "Units Sold", before: lift.units_before, after: lift.units_after, pct: null },
    { label: "Revenue (৳)", before: lift.revenue_before, after: lift.revenue_after, pct: lift.revenue_pct_change, money: true },
  ];
  return (
    <>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] text-muted-foreground capitalize">{scopeLabel}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-muted-foreground">
              <th className="text-left py-1 pr-3 font-medium">Metric</th>
              <th className="text-right py-1 pr-3 font-medium">Before ({lift.baseline_days}d)</th>
              <th className="text-right py-1 pr-3 font-medium">During ({lift.campaign_days_elapsed}d)</th>
              <th className="text-right py-1 font-medium">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="py-1 pr-3 text-foreground/80">{r.label}</td>
                <td className="py-1 pr-3 text-right tabular-nums">
                  {r.money ? formatMoney(r.before) : r.before.toLocaleString()}
                </td>
                <td className="py-1 pr-3 text-right tabular-nums">
                  {r.money ? formatMoney(r.after) : r.after.toLocaleString()}
                </td>
                <td className={`py-1 text-right tabular-nums font-medium ${
                  r.pct === null ? "text-muted-foreground" :
                  r.pct > 0 ? "text-green-600" : r.pct < 0 ? "text-red-500" : "text-muted-foreground"
                }`}>
                  {fmtPct(r.pct)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lift.estimated_incremental_revenue !== 0 && (
        <p className="mt-2 text-xs">
          <span className="text-muted-foreground">Est. incremental revenue: </span>
          <span className={`font-semibold ${lift.estimated_incremental_revenue > 0 ? "text-green-600" : "text-red-500"}`}>
            {lift.estimated_incremental_revenue > 0 ? "+" : ""}
            {formatMoney(lift.estimated_incremental_revenue)}
          </span>
        </p>
      )}
      <p className="mt-1 text-[10px] text-muted-foreground italic">{lift.note}</p>
    </>
  );
}

function LiftPanel({ liftData }: { liftData: CampaignLiftData }) {
  const hasBoth = Boolean(liftData.lift_30d && liftData.lift_7d);
  const [window, setWindow] = useState<"30d" | "7d">("30d");
  const activeLift = window === "7d" ? liftData.lift_7d : liftData.lift_30d;
  if (!activeLift) return null;

  return (
    <div className="mt-3 rounded-md border border-border bg-muted/30 p-3">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Estimated Lift — Observed Change
        </p>
        {hasBoth && (
          <div className="flex gap-1">
            {(["7d", "30d"] as const).map((w) => (
              <button
                key={w}
                onClick={() => setWindow(w)}
                className={`text-[10px] px-2 py-0.5 rounded border transition-colors ${
                  window === w
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background text-muted-foreground border-border hover:border-primary/50"
                }`}
              >
                {w} baseline
              </button>
            ))}
          </div>
        )}
      </div>
      <LiftTable lift={activeLift} />
    </div>
  );
}

function FinancialsPanel({ financials }: { financials: CampaignFinancials | null | undefined }) {
  if (!financials || financials.campaign_cost === null) return null;

  const roasColor = financials.roas !== null
    ? financials.roas >= 2 ? "text-green-600" : financials.roas >= 1 ? "text-yellow-600" : "text-red-500"
    : "text-muted-foreground";

  return (
    <div className="mt-3 rounded-md border border-border bg-muted/30 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
        Financials
      </p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
        <div>
          <p className="text-muted-foreground">ROAS</p>
          <p className={`font-semibold tabular-nums ${roasColor}`}>
            {financials.roas !== null ? `${financials.roas}x` : "N/A"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">ROI</p>
          <p className={`font-semibold tabular-nums ${
            financials.roi !== null
              ? financials.roi >= 0 ? "text-green-600" : "text-red-500"
              : "text-muted-foreground"
          }`}>
            {financials.roi !== null ? `${(financials.roi * 100).toFixed(0)}%` : "N/A"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Gross Profit</p>
          <p className="font-semibold tabular-nums">
            {financials.gross_profit !== null ? formatMoney(financials.gross_profit) : "N/A"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Campaign Cost</p>
          <p className="font-semibold tabular-nums">{formatMoney(financials.campaign_cost)}</p>
        </div>
      </div>
      {!financials.has_cost_data && (
        <p className="mt-1.5 text-[10px] text-muted-foreground italic">
          Gross profit estimated (cost_price not set — using 60% of unit price as proxy)
        </p>
      )}
    </div>
  );
}

// ── Small components ──────────────────────────────────────────────────────────

function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_COLORS[status] ?? STATUS_COLORS.draft}`}>
      {label ?? status}
    </span>
  );
}

function TypeBadge({ type, label }: { type: string; label?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TYPE_COLORS[type] ?? TYPE_COLORS.general}`}>
      {label ?? type.replace(/_/g, " ")}
    </span>
  );
}

function PriorityBadge({ priority, label }: { priority: string; label?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${PRIORITY_COLORS[priority] ?? PRIORITY_COLORS.normal}`}>
      {label ?? priority}
    </span>
  );
}

const PERFORMANCE_TIER_STYLES: Record<PerformanceTier, string> = {
  no_data:  "bg-gray-50 text-gray-500 ring-gray-400/20",
  critical: "bg-red-50 text-red-700 ring-red-600/20",
  weak:     "bg-yellow-50 text-yellow-700 ring-yellow-600/20",
  healthy:  "bg-green-50 text-green-700 ring-green-600/20",
};

const PERFORMANCE_TIER_LABELS: Record<PerformanceTier, string> = {
  no_data:  "No data",
  critical: "Underperforming",
  weak:     "Below average",
  healthy:  "Healthy",
};

function PerformanceTierBadge({ tier }: { tier: PerformanceTier }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${PERFORMANCE_TIER_STYLES[tier]}`}>
      {PERFORMANCE_TIER_LABELS[tier]}
    </span>
  );
}

// ── Sort helpers ──────────────────────────────────────────────────────────────

type CampaignSortKey = "name" | "type" | "status" | "budget" | "starts_at" | "created";

function getCampaignSortValue(c: Campaign, key: CampaignSortKey): SortValue {
  const values: Record<CampaignSortKey, SortValue> = {
    name:     c.name,
    type:     c.type,
    status:   c.status,
    budget:   c.budget ? parseFloat(c.budget) : 0,
    starts_at: c.starts_at ? new Date(c.starts_at) : new Date(0),
    created:  new Date(c.created_at),
  };
  return values[key];
}

function optionalConfigValue(value: unknown) {
  return value == null || value === "" ? undefined : value;
}

// ── Campaign Detail View ───────────────────────────────────────────────────────

interface AffectedProduct { product_id: string; name: string; }

function CampaignDetailView({ suggestion }: { suggestion: ApprovalItem }) {
  const d = suggestion.details;
  const str = (v: unknown) => (v == null ? "" : String(v));
  const type = str(d.type);
  const platform = str(d.platform);
  const keyMessage = str(d.key_message);
  const audience = str(d.target_audience);
  const outcome = str(d.expected_outcome);
  const budget = d.suggested_budget_bdt;
  const steps = Array.isArray(d.execution_steps) ? (d.execution_steps as unknown[]) : [];
  const rawAffected = Array.isArray(d.affected_products) ? (d.affected_products as unknown[]) : [];
  const affectedProducts: AffectedProduct[] = rawAffected
    .filter((p): p is AffectedProduct =>
      typeof p === "object" && p !== null &&
      typeof (p as Record<string, unknown>).name === "string"
    )
    .map((p) => { const r = p as unknown as Record<string, unknown>; return { product_id: String(r.product_id ?? ""), name: String(r.name) }; });

  return (
    <div className="space-y-4 text-sm">
      {/* Badges */}
      <div className="flex flex-wrap gap-1.5">
        {type && (
          <TypeBadge type={type} />
        )}
        {platform && (
          <span className="rounded px-2 py-0.5 text-xs font-medium bg-primary/10 text-primary">
            {platform}
          </span>
        )}
      </div>

      {/* Key message */}
      {keyMessage && (
        <blockquote className="rounded-r-md border-l-2 border-primary/40 bg-primary/5 py-2 pl-3 pr-3 text-sm italic text-foreground/80">
          &ldquo;{keyMessage}&rdquo;
        </blockquote>
      )}

      {/* Meta grid */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {audience && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Audience</p>
            <p className="mt-0.5 text-sm">{audience}</p>
          </div>
        )}
        {budget != null && String(budget) !== "" && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Budget</p>
            <p className="mt-0.5 text-sm font-medium">{formatMoney(Number(budget))}</p>
          </div>
        )}
        {outcome && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Expected Outcome</p>
            <p className="mt-0.5 text-sm text-green-700">{outcome}</p>
          </div>
        )}
      </div>

      {/* Execution steps */}
      {steps.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">Execution Steps</p>
          <ol className="space-y-1.5">
            {steps.map((step, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                  {i + 1}
                </span>
                <span className="text-foreground/80">{String(step)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Affected products */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-2">
          Affected Products {affectedProducts.length > 0 && `(${affectedProducts.length})`}
        </p>
        {affectedProducts.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {affectedProducts.map((p, i) => {
              const chip = (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium hover:bg-muted transition-colors">
                  <Package className="h-3 w-3 shrink-0 text-muted-foreground" />
                  {p.name}
                  {p.product_id && <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />}
                </span>
              );
              return p.product_id ? (
                <Link key={i} href={`/admin/products/${p.product_id}`} target="_blank">
                  {chip}
                </Link>
              ) : (
                <span key={i}>{chip}</span>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Applies to all products — no specific product scope.</p>
        )}
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function MarketingPage() {
  const t = useTranslations("adminMarketing");
  const tLabels = useTranslations("labels");
  const tCommon = useTranslations("common");
  const tAdmin = useTranslations("admin");
  const pathname = usePathname();
  const router = useRouter();

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<MarketingSummary | null>(null);
  const [suggestions, setSuggestions] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [revision, setRevision] = useState(0);
  const [sort, setSort] = useState<SortState<CampaignSortKey>>({ key: "created", direction: "desc" });
  const [renderNow, setRenderNow] = useState<number | null>(null);

  // dialogs
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Campaign | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [copyTarget, setCopyTarget] = useState<Campaign | null>(null);
  const [copyResult, setCopyResult] = useState<CampaignCopyVariant[] | null>(null);
  const [copyLoading, setCopyLoading] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const [selectedSuggestion, setSelectedSuggestion] = useState<ApprovalItem | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    queueMicrotask(() => setRenderNow(Date.now()));
  }, []);
  const [campaignLinks, setCampaignLinks] = useState<Record<string, CampaignLink>>({});

  const [form, setForm] = useState({
    name: "",
    type: "general",
    budget: "",
    starts_at: "",
    ends_at: "",
    target_audience: "",
    product_focus: "",
    applies_to: "all" as "all" | "specific",
    product_ids: [] as string[],
  });

  // Product catalog for the scope picker
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [productsLoading, setProductsLoading] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = productSearch.toLowerCase();
    return allProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku ?? "").toLowerCase().includes(q),
    );
  }, [allProducts, productSearch]);

  const sortedCampaigns = useMemo(
    () => sortItems(campaigns, sort, getCampaignSortValue),
    [campaigns, sort],
  );

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [listRes, summaryRes, suggestionsRes] = await Promise.all([
          listCampaigns({ status: statusFilter === "all" ? undefined : statusFilter, limit: 50 }),
          getMarketingSummary(),
          listApprovals("pending"),
        ]);
        setCampaigns(listRes.items);
        setTotal(listRes.total);
        setSummary(summaryRes);
        setSuggestions(suggestionsRes.items.filter((i) => i.module === "marketing"));
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to load marketing data");
      } finally {
        setLoading(false);
      }
    }
    queueMicrotask(load);
  }, [statusFilter, revision]);

  function resetForm() {
    setForm({ name: "", type: "general", budget: "", starts_at: "", ends_at: "", target_audience: "", product_focus: "", applies_to: "all", product_ids: [] });
    setProductSearch("");
  }

  async function loadProducts() {
    if (allProducts.length > 0) return;
    setProductsLoading(true);
    try {
      const res = await listProducts({ limit: 100 });
      setAllProducts(res.items);
    } catch {
      // non-fatal
    } finally {
      setProductsLoading(false);
    }
  }

  function openEdit(c: Campaign) {
    setEditTarget(c);
    const ids = Array.isArray(c.config.product_ids) ? (c.config.product_ids as string[]) : [];
    setForm({
      name: c.name,
      type: c.type,
      budget: c.budget ?? "",
      starts_at: c.starts_at ? c.starts_at.slice(0, 10) : "",
      ends_at: c.ends_at ? c.ends_at.slice(0, 10) : "",
      target_audience: (c.config.target_audience as string) ?? "",
      product_focus: (c.config.product_focus as string) ?? "",
      applies_to: ids.length > 0 ? "specific" : "all",
      product_ids: ids,
    });
    loadProducts();
  }

  async function handleCreate() {
    if (!form.name.trim()) return;
    try {
      await createCampaign({
        name: form.name.trim(),
        type: form.type,
        budget: form.budget ? parseFloat(form.budget) : null,
        starts_at: form.starts_at || null,
        ends_at: form.ends_at || null,
        config: {
          ...(form.target_audience && { target_audience: form.target_audience }),
          ...(form.product_focus && { product_focus: form.product_focus }),
          applies_to: form.applies_to,
          ...(form.applies_to === "specific" && { product_ids: form.product_ids }),
        },
      });
      toast.success("Campaign created");
      setShowCreate(false);
      resetForm();
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to create campaign");
    }
  }

  async function handleUpdate() {
    if (!editTarget || !form.name.trim()) return;
    try {
      await updateCampaign(editTarget.id, {
        name: form.name.trim(),
        type: form.type,
        budget: form.budget ? parseFloat(form.budget) : null,
        starts_at: form.starts_at || null,
        ends_at: form.ends_at || null,
        config: {
          ...(form.target_audience && { target_audience: form.target_audience }),
          ...(form.product_focus && { product_focus: form.product_focus }),
          applies_to: form.applies_to,
          ...(form.applies_to === "specific" && { product_ids: form.product_ids }),
        },
      });
      toast.success("Campaign updated");
      setEditTarget(null);
      resetForm();
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update campaign");
    }
  }

  async function handleStatusChange(id: string, newStatus: string) {
    setProcessing(id);
    try {
      await updateCampaignStatus(id, newStatus);
      toast.success(`Campaign marked as ${newStatus}`);
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setProcessing(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setProcessing(deleteTarget.id);
    try {
      await deleteCampaign(deleteTarget.id);
      toast.success("Campaign deleted");
      setDeleteTarget(null);
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete campaign");
    } finally {
      setProcessing(null);
    }
  }

  function handleGenerateSuggestions() {
    startTransition(async () => {
      try {
        const result = await generateSuggestions();
        toast.success(result.message);
        setRevision((v) => v + 1);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to generate suggestions");
      }
    });
  }

  function handleClearSuggestions() {
    startTransition(async () => {
      try {
        await clearSuggestions();
        toast.success("Suggestions cleared");
        setRevision((v) => v + 1);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to clear suggestions");
      }
    });
  }

  async function handleGenerateCopy(campaign: Campaign) {
    setCopyTarget(campaign);
    setCopyResult(null);
    setCopyLoading(true);
    try {
      const result = await generateCampaignCopy(campaign.id, {
        target_audience: (campaign.config.target_audience as string) || undefined,
        product_focus: (campaign.config.product_focus as string) || undefined,
      });
      setCopyResult(result.variants);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to generate copy");
    } finally {
      setCopyLoading(false);
    }
  }

  async function handleApproveSuggestion(id: string, details: Record<string, unknown>) {
    setProcessing(id);
    try {
      // Create a draft campaign from the suggestion details
      await createCampaign({
        name: String(details.name ?? "New Campaign"),
        type: String(details.type ?? "general"),
        budget: details.suggested_budget_bdt ? Number(details.suggested_budget_bdt) : null,
        config: {
          platform: optionalConfigValue(details.platform),
          target_audience: optionalConfigValue(details.target_audience),
          key_message: optionalConfigValue(details.key_message),
          execution_steps: optionalConfigValue(details.execution_steps),
          expected_outcome: optionalConfigValue(details.expected_outcome),
        },
      });
      // Mark the approval queue item as approved
      await approveItem(id);
      toast.success("Campaign added to draft list");
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to approve suggestion");
    } finally {
      setProcessing(null);
    }
  }

  async function handleRejectSuggestion(id: string) {
    setProcessing(id);
    try {
      await rejectItem(id);
      toast.success("Suggestion dismissed");
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to reject");
    } finally {
      setProcessing(null);
    }
  }

  function toggleExpanded(id: string) {
    setExpandedIds((cur) => {
      const next = new Set(cur);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        // Lazily fetch the UTM link the first time a row is expanded
        if (!campaignLinks[id]) {
          getCampaignLink(id).then((link) => {
            setCampaignLinks((prev) => ({ ...prev, [id]: link }));
          }).catch(() => {});
        }
      }
      return next;
    });
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <AdminPageHeader
        title="Growth"
        heroColor="#964900"
        description="Optimize campaigns, pricing, copy, and market reach."
      />

      <AdminTabs
        active={pathname.startsWith("/admin/pricing") ? "pricing" : "marketing"}
        onChange={(val) => router.push(val === "pricing" ? "/admin/pricing" : "/admin/marketing")}
        items={[
          { value: "marketing", label: tAdmin("nav.marketing") },
          { value: "pricing", label: tAdmin("nav.pricing") },
        ]}
      />

      <div className="flex flex-wrap justify-end gap-2 rounded-xl border border-border bg-white p-4 shadow-sm">
        {suggestions.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleClearSuggestions}
            disabled={isPending}
            className="text-destructive hover:text-destructive hover:bg-destructive/10"
          >
            <Trash2 className="mr-2 h-4 w-4" />
            {t("btnClearSuggestions")}
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={handleGenerateSuggestions}
          disabled={isPending}
        >
          {isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="mr-2 h-4 w-4" />
          )}
          {t("btnGenerateSuggestions")}
        </Button>
        <Button size="sm" onClick={() => { resetForm(); setShowCreate(true); loadProducts(); }}>
          <Plus className="mr-2 h-4 w-4" /> {t("btnNewCampaign")}
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <AdminKpiCardRich
          variant="hero"
          label={t("kpiTotalCampaigns")}
          value={summary?.total ?? "—"}
          loading={loading}
        />
        <AdminKpiCardRich
          variant="revenue"
          label={t("kpiActive")}
          value={summary?.by_status.active ?? "—"}
          loading={loading}
        />
        <AdminKpiCardRich
          variant="approved"
          label={t("kpiDraft")}
          value={summary?.by_status.draft ?? "—"}
          loading={loading}
        />
        <AdminKpiCardRich
          variant="review"
          label={t("kpiBudget")}
          value={summary ? formatMoney(summary.active_budget) : "—"}
          subtitle="BDT"
          loading={loading}
        />
      </div>

      {/* AI Suggestions */}
      {(suggestions.length > 0 || isPending) && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold">{t("aiSuggestionsTitle")}</h3>
            <span className="text-xs text-muted-foreground">
              ({suggestions.length} pending)
            </span>
          </div>
          <div className="rounded-md border divide-y divide-border">
            {suggestions.map((s) => {
              const d = s.details as Record<string, unknown>;
              const steps = Array.isArray(d.execution_steps) ? (d.execution_steps as string[]) : [];
              return (
                <div key={s.id} className="p-4 space-y-2">
                  <div className="flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold">{s.summary}</p>
                        <PriorityBadge priority={s.priority} />
                        {Boolean(d.type) && (
                          <TypeBadge type={String(d.type)} label={translateCampaignType(tLabels, String(d.type))} />
                        )}
                      </div>
                      {Boolean(d.platform) && (
                        <p className="text-xs font-medium text-primary mt-0.5">
                          Platform: {String(d.platform)}
                        </p>
                      )}
                      {Boolean(d.target_audience) && (
                        <p className="text-xs text-muted-foreground">
                          Audience: {String(d.target_audience)}
                        </p>
                      )}
                      {Boolean(d.key_message) && (
                        <p className="text-xs text-muted-foreground italic mt-1">
                          &ldquo;{String(d.key_message)}&rdquo;
                        </p>
                      )}
                      {Boolean(d.suggested_budget_bdt) && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Budget: {formatMoney(Number(d.suggested_budget_bdt))}
                          {Boolean(d.expected_outcome) && ` · ${String(d.expected_outcome)}`}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="View campaign details"
                        onClick={() => setSelectedSuggestion(s)}
                      >
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Approve — creates a draft campaign"
                        disabled={processing === s.id}
                        onClick={() => handleApproveSuggestion(s.id, s.details)}
                      >
                        {processing === s.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle className="h-4 w-4 text-green-600" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Dismiss suggestion"
                        disabled={processing === s.id}
                        onClick={() => handleRejectSuggestion(s.id)}
                      >
                        <XCircle className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                  {steps.length > 0 && (
                    <ol className="ml-1 space-y-0.5">
                      {steps.map((step, i) => (
                        <li key={i} className="text-xs text-muted-foreground flex gap-2">
                          <span className="shrink-0 font-medium text-foreground/50">{i + 1}.</span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex items-center gap-2 text-sm flex-wrap">
        {["all", "draft", "active", "scheduled", "paused", "completed"].map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              statusFilter === s
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {s === "all" ? t("filterAll") : translateCampaignStatus(tLabels, s)}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">{total} total</span>
      </div>

      {/* Campaign Table */}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <SortableTableHead label={t("colName")} sortKey="name" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
              <SortableTableHead label={t("colType")} sortKey="type" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
              <SortableTableHead label={t("colStatus")} sortKey="status" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
              <SortableTableHead label={t("colBudget")} sortKey="budget" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
              <SortableTableHead label={t("colStarts")} sortKey="starts_at" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
              <TableHead className="text-right">{t("colActions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : sortedCampaigns.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  {t("noCampaigns")}
                </TableCell>
              </TableRow>
            ) : (
              sortedCampaigns.map((c) => {
                const isExpanded = expandedIds.has(c.id);
                const transitions = STATUS_TRANSITIONS[c.status] ?? [];
                return (
                  <Fragment key={c.id}>
                    <TableRow>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => toggleExpanded(c.id)}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <p className="truncate text-sm font-medium text-[#172033]">{c.name}</p>
                      </TableCell>
                      <TableCell>
                        <TypeBadge type={c.type} label={translateCampaignType(tLabels, c.type)} />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <StatusBadge status={c.status} label={translateCampaignStatus(tLabels, c.status)} />
                          {c.status === "active" &&
                            c.financials?.roas !== undefined &&
                            c.financials.roas !== null &&
                            c.financials.roas < 1.0 &&
                            c.starts_at &&
                            renderNow !== null &&
                            (renderNow - new Date(c.starts_at).getTime()) > 3 * 86400_000 && (
                            <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium bg-yellow-50 text-yellow-700 ring-1 ring-yellow-600/20">
                              ⚠ low ROAS
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] text-muted-foreground">
                            {c.performance.views}v / {c.performance.clicks}cl / {c.performance.conversions} conv
                          </span>
                          {c.performance.ctr > 0 && (
                            <span className="text-[10px] text-muted-foreground">
                              CTR {c.performance.ctr}%
                            </span>
                          )}
                          {c.performance.performance_tier && c.performance.performance_tier !== "no_data" && (
                            <PerformanceTierBadge tier={c.performance.performance_tier} />
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm font-medium tabular-nums text-[#172033]">
                        {c.budget ? formatMoney(c.budget) : "—"}
                      </TableCell>
                      <TableCell className="text-sm font-medium tabular-nums text-[#172033]">
                        {c.starts_at ? new Date(c.starts_at).toLocaleDateString() : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {/* Status transitions */}
                          {transitions.length > 0 && (
                            <select
                              className="text-xs border border-border rounded px-1.5 py-1 bg-background text-foreground cursor-pointer"
                              value=""
                              disabled={processing === c.id}
                              onChange={(e) => {
                                if (e.target.value) handleStatusChange(c.id, e.target.value);
                              }}
                            >
                              <option value="">{t("moveTo")}</option>
                              {transitions.map((status) => (
                                <option key={status} value={status}>
                                  {translateCampaignStatus(tLabels, status)}
                                </option>
                              ))}
                            </select>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openEdit(c)}
                            title={tCommon("edit")}
                          >
                            <Pencil className="h-4 w-4 text-[#A46F2A]" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleGenerateCopy(c)}
                            title={t("copyDialog")}
                          >
                            <span className="material-symbols-outlined text-[18px] text-[#172033]" aria-hidden="true">
                              content_copy
                            </span>
                          </Button>
                          {c.status === "draft" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteTarget(c)}
                              disabled={processing === c.id}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    {isExpanded && (
                      <TableRow className="bg-muted/20">
                        <TableCell />
                        <TableCell colSpan={6}>
                          <div className="grid gap-4 py-3 sm:grid-cols-2">
                            <div className="space-y-1.5 text-sm">
                              {c.ends_at && (
                                <p className="text-muted-foreground">
                                  {t("colEnds")}: {new Date(c.ends_at).toLocaleDateString()}
                                </p>
                              )}
                              {Boolean(c.config.platform) && (
                                <p className="text-muted-foreground">
                                  <span className="font-medium text-foreground">{t("colPlatform")}:</span>{" "}
                                  {String(c.config.platform)}
                                </p>
                              )}
                              {Boolean(c.config.target_audience) && (
                                <p className="text-muted-foreground">
                                  <span className="font-medium text-foreground">{t("colAudience")}:</span>{" "}
                                  {String(c.config.target_audience)}
                                </p>
                              )}
                              {Boolean(c.config.key_message) && (
                                <p className="text-muted-foreground italic">
                                  &ldquo;{String(c.config.key_message)}&rdquo;
                                </p>
                              )}
                              {Boolean(c.config.product_focus) && (
                                <p className="text-muted-foreground">
                                  <span className="font-medium text-foreground">{t("colFocus")}:</span>{" "}
                                  {String(c.config.product_focus)}
                                </p>
                              )}
                              <p className="text-muted-foreground flex items-center gap-1.5">
                                <Package className="h-3 w-3 shrink-0" />
                                <span className="font-medium text-foreground">{t("colScope")}:</span>{" "}
                                {Array.isArray(c.config.product_ids) && (c.config.product_ids as string[]).length > 0
                                  ? `${(c.config.product_ids as string[]).length} specific product${(c.config.product_ids as string[]).length > 1 ? "s" : ""}`
                                  : "All products"}
                              </p>
                              <div className="text-muted-foreground">
                                <span className="font-medium text-foreground">{t("colTrackingLink")}:</span>{" "}
                                {campaignLinks[c.id] ? (
                                  <span className="flex items-center gap-1 mt-0.5 flex-wrap">
                                    <a
                                      href={campaignLinks[c.id].full_url}
                                      className="text-primary underline underline-offset-2 break-all text-xs"
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      {campaignLinks[c.id].full_url}
                                    </a>
                                    <button
                                      title="Copy link"
                                      onClick={() => {
                                        navigator.clipboard.writeText(campaignLinks[c.id].full_url);
                                        toast.success("Link copied");
                                      }}
                                      className="shrink-0 rounded p-0.5 hover:bg-muted transition-colors"
                                    >
                                      <span className="material-symbols-outlined text-[16px] text-muted-foreground" aria-hidden="true">
                                        content_copy
                                      </span>
                                    </button>
                                  </span>
                                ) : (
                                  <span className="text-xs text-muted-foreground italic">Loading link…</span>
                                )}
                              </div>
                              {Array.isArray(c.config.execution_steps) && (c.config.execution_steps as string[]).length > 0 && (
                                <div>
                                  <p className="font-medium text-foreground">{t("colHowToRun")}:</p>
                                  <ol className="mt-1 space-y-0.5 ml-1">
                                    {(c.config.execution_steps as string[]).map((step, i) => (
                                      <li key={i} className="flex gap-2 text-xs text-muted-foreground">
                                        <span className="shrink-0 font-medium text-foreground/50">{i + 1}.</span>
                                        <span>{step}</span>
                                      </li>
                                    ))}
                                  </ol>
                                </div>
                              )}
                              {Boolean(c.config.expected_outcome) && (
                                <p className="text-xs text-muted-foreground">
                                  <span className="font-medium text-foreground">Expected:</span>{" "}
                                  {String(c.config.expected_outcome)}
                                </p>
                              )}
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1 gap-2 flex-wrap">
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("directAttribution")}</p>
                                {c.performance.performance_tier && (
                                  <PerformanceTierBadge tier={c.performance.performance_tier} />
                                )}
                              </div>
                              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                                <span>{t("colViews")}: {c.performance.views}</span>
                                <span>{t("colClicks")}: {c.performance.clicks}</span>
                                <span>CTR: {c.performance.ctr ?? 0}%</span>
                                <span>Add to cart: {c.performance.add_to_carts ?? 0}</span>
                                <span>Checkouts: {c.performance.checkouts ?? 0}</span>
                                <span>{t("colConversions")}: {c.performance.conversions}</span>
                                <span>{t("colRevenue")}: {formatMoney(c.performance.revenue)}</span>
                                <span>{t("colRate")}: {c.performance.conversion_rate}%</span>
                              </div>
                              {c.performance.corrective_action && c.performance.performance_tier !== "healthy" && c.performance.performance_tier !== "no_data" && (
                                <div className="mt-2 rounded-md bg-yellow-50 border border-yellow-200 px-3 py-2 text-xs text-yellow-800">
                                  <span className="font-semibold">Suggestion: </span>
                                  {c.performance.corrective_action}
                                </div>
                              )}
                              {c.lift && <LiftPanel liftData={c.lift} />}
                              <FinancialsPanel financials={c.financials} />
                            </div>
                            {Object.keys(c.results ?? {}).length > 0 && (
                              <div>
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-1">Manual / legacy results notes</p>
                                <pre className="text-xs bg-background border border-border rounded p-2 overflow-auto max-h-32">
                                  {JSON.stringify(c.results, null, 2)}
                                </pre>
                              </div>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* ── Create/Edit Dialog ── */}
      <Dialog
        open={showCreate || editTarget !== null}
        onOpenChange={(open) => {
          if (!open) { setShowCreate(false); setEditTarget(null); resetForm(); }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editTarget ? t("dialogEditTitle") : t("dialogNewTitle")}</DialogTitle>
            <DialogDescription>
              {editTarget ? "Update the campaign details below." : "Fill in the details to create a new campaign."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Name *</label>
              <Input
                placeholder="e.g. Summer Flash Sale"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Type</label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.type}
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
              >
                {CAMPAIGN_TYPES.map((t) => (
                  <option key={t} value={t} className="capitalize">{t.replace("_", " ")}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Start date</label>
                <Input
                  type="date"
                  value={form.starts_at}
                  onChange={(e) => setForm((f) => ({ ...f, starts_at: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">End date</label>
                <Input
                  type="date"
                  value={form.ends_at}
                  onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Budget (BDT)</label>
              <Input
                type="number"
                min="0"
                placeholder="e.g. 5000"
                value={form.budget}
                onChange={(e) => setForm((f) => ({ ...f, budget: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Target audience</label>
              <Input
                placeholder="e.g. repeat customers, new visitors"
                value={form.target_audience}
                onChange={(e) => setForm((f) => ({ ...f, target_audience: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Product focus</label>
              <Input
                placeholder="e.g. Rice, cooking oil"
                value={form.product_focus}
                onChange={(e) => setForm((f) => ({ ...f, product_focus: e.target.value }))}
              />
            </div>

            {/* ── Product Scope ─────────────────────────────────── */}
            <div className="space-y-2 rounded-md border border-border p-3 bg-muted/30">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Applies to</label>
              <div className="flex gap-3">
                {(["all", "specific"] as const).map((v) => (
                  <label key={v} className="flex items-center gap-1.5 cursor-pointer text-sm">
                    <input
                      type="radio"
                      name="applies_to"
                      value={v}
                      checked={form.applies_to === v}
                      onChange={() => setForm((f) => ({ ...f, applies_to: v, product_ids: v === "all" ? [] : f.product_ids }))}
                      className="accent-primary"
                    />
                    {v === "all" ? "All products" : "Specific products"}
                  </label>
                ))}
              </div>

              {form.applies_to === "specific" && (
                <div className="space-y-2">
                  <Input
                    placeholder="Search products..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="h-8 text-xs"
                  />
                  {productsLoading ? (
                    <div className="flex justify-center py-2"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-0.5">
                      {filteredProducts.length === 0 && (
                        <p className="text-xs text-muted-foreground text-center py-2">No products found</p>
                      )}
                      {filteredProducts.map((p) => {
                        const checked = form.product_ids.includes(p.id);
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center gap-2 px-2 py-1 rounded cursor-pointer text-xs hover:bg-background transition-colors ${
                              checked ? "bg-primary/10 text-primary font-medium" : ""
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="accent-primary"
                              checked={checked}
                              onChange={() =>
                                setForm((f) => ({
                                  ...f,
                                  product_ids: checked
                                    ? f.product_ids.filter((id) => id !== p.id)
                                    : [...f.product_ids, p.id],
                                }))
                              }
                            />
                            <Package className="h-3 w-3 shrink-0" />
                            <span className="truncate">{p.name}</span>
                            {p.sku && <span className="text-muted-foreground shrink-0">({p.sku})</span>}
                          </label>
                        );
                      })}
                    </div>
                  )}
                  {form.product_ids.length > 0 && (
                    <p className="text-xs text-primary font-medium">{form.product_ids.length} product{form.product_ids.length > 1 ? "s" : ""} selected</p>
                  )}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowCreate(false); setEditTarget(null); resetForm(); }}>
              {tCommon("cancel")}
            </Button>
            <Button onClick={editTarget ? handleUpdate : handleCreate} disabled={!form.name.trim()}>
              {editTarget ? tCommon("save") : tCommon("create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirmation ── */}
      <Dialog open={deleteTarget !== null} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("dialogDeleteTitle")}</DialogTitle>
            <DialogDescription>
              This will permanently delete <strong>{deleteTarget?.name}</strong>. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>{tCommon("cancel")}</Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={processing === deleteTarget?.id}
            >
              {processing === deleteTarget?.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Copy Generation Dialog ── */}
      <Dialog open={copyTarget !== null} onOpenChange={(open) => { if (!open) { setCopyTarget(null); setCopyResult(null); } }}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("copyDialog")} — {copyTarget?.name}</DialogTitle>
            <DialogDescription>
              AI-generated copy variants for this campaign. Click the copy icon to copy to clipboard.
            </DialogDescription>
          </DialogHeader>
          {copyLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : copyResult ? (
            <div className="space-y-3">
              {copyResult.map((variant, idx) => (
                <div key={idx} className="rounded-lg border border-border bg-muted/20 p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("copyVariant")} {idx + 1}</p>
                      <p className="font-semibold text-sm mt-1">{variant.headline}</p>
                      <p className="text-sm text-muted-foreground mt-1">{variant.body}</p>
                      <p className="text-xs font-medium text-primary mt-2">{variant.cta}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Copy to clipboard"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(`${variant.headline}\n\n${variant.body}\n\n${variant.cta}`);
                          toast.success("Copied to clipboard");
                        } catch {
                          toast.error("Could not copy to clipboard");
                        }
                      }}
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        content_copy
                      </span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-4 text-center">No copy generated yet.</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setCopyTarget(null); setCopyResult(null); }}>
              {tCommon("cancel")}
            </Button>
            {copyTarget && !copyLoading && (
              <Button variant="outline" onClick={() => handleGenerateCopy(copyTarget)}>
                Regenerate
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Campaign Detail Dialog ── */}
      <Dialog open={selectedSuggestion !== null} onOpenChange={(open) => { if (!open) setSelectedSuggestion(null); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="break-words pr-4">{selectedSuggestion?.summary}</DialogTitle>
          </DialogHeader>
          {selectedSuggestion && <CampaignDetailView suggestion={selectedSuggestion} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
