"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  CheckCircle,
  Eye,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  Wand2,
  ChevronDown,
  ChevronUp,
  XCircle,
  Download,
  Calculator,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import { AdminPageHeader, AdminTabs, AdminKpiCardRich, ADMIN_KPI_PALETTE } from "@/components/admin/admin-ui";
import { translatePricingTier, translatePriority } from "@/lib/i18n-labels";
import {
  nextSort,
  sortItems,
  SortButton,
  type SortState,
  type SortValue,
} from "@/components/admin/sortable-table";
import { formatMoney } from "@/components/admin/store-format";
import {
  ApiError,
  clearPricingSuggestions,
  generatePricingSuggestions,
  getCompetitorPrices,
  getPricingAnalysis,
  getPricingSuggestions,
  listCategories,
  simulatePriceChange,
  type CompetitorPriceItem,

  type PricingAnalysisItem,
  type PricingAnalysisSummary,
  type PricingInventoryVerdict,
  type PricingSimulation,
  type PricingSuggestion,
  type PricingTier,
  type PricingVerdictCategory,
  approveItem,
  rejectItem,
} from "@/lib/api/client";
import { triggerScrapeJob } from "@/lib/api/scraping";
import type { Category } from "@/lib/types";

const TIER_STYLES: Record<PricingTier, string> = {
  safe: "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  overpriced: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  critical_overpriced: "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
  underpriced: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  critical_underpriced: "bg-[#E8E3EF] text-[#5A5070] ring-[#5A5070]/20",
  low_confidence: "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
  weak_match: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
};

function getTierLabel(tier: PricingTier, tLabels: ReturnType<typeof useTranslations>): string {
  return translatePricingTier(tLabels, tier);
}

const PRIORITY_ORDER: Record<string, number> = { critical: 0, high: 1, normal: 2, low: 3 };

const ACTION_LABELS: Record<string, string> = {
  hold_price: "Hold",
  reduce_price: "↓ Reduce",
  increase_price: "↑ Raise",
  review_matches: "Review Data",
};

const PRIORITY_CARD_STYLES: Record<string, string> = {
  critical: "border-[#D9B8C1] bg-[#F1DDE2] text-[#8A2F45]",
  high: "border-[#DEC99E] bg-[#F2E7D2] text-[#8A5A1F]",
  normal: "border-[#B8CBD8] bg-[#E3EDF3] text-[#2A5A7A]",
  low: "border-[#D8DED5] bg-[#ECEEF0] text-[#5F6670]",
};

type VarianceSortKey = "product" | "ourPrice" | "marketAvg" | "gap" | "tier";
type CompetitorSortKey = "product" | "competitor" | "price" | "gap" | "stock";

function toNumber(value: string | number | null | undefined) {
  if (value === null || value === undefined) return 0;
  return typeof value === "number" ? value : Number.parseFloat(value);
}

function getVarianceSortValue(item: PricingAnalysisItem, key: VarianceSortKey): SortValue {
  const values: Record<VarianceSortKey, SortValue> = {
    product: item.product_name,
    ourPrice: toNumber(item.our_price),
    marketAvg: item.market_avg_price == null ? null : toNumber(item.market_avg_price),
    gap: item.our_vs_market_avg_pct == null ? null : toNumber(item.our_vs_market_avg_pct),
    tier: item.variance_tier,
  };
  return values[key];
}

function getCompetitorSortValue(item: CompetitorPriceItem, key: CompetitorSortKey): SortValue {
  const values: Record<CompetitorSortKey, SortValue> = {
    product: item.product_name,
    competitor: item.seller_name || item.competitor_name || item.platform,
    price: toNumber(item.competitor_price),
    gap: item.price_gap_pct == null ? null : toNumber(item.price_gap_pct),
    stock: item.in_stock,
  };
  return values[key];
}

function formatPct(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "-";
  const num = toNumber(value);
  return `${num > 0 ? "+" : ""}${num.toFixed(1)}%`;
}

function getMarketReference(item: PricingAnalysisItem) {
  if (item.market_median_price != null) return toNumber(item.market_median_price);
  if (item.market_avg_price != null) return toNumber(item.market_avg_price);
  return null;
}

function getMarketReferenceColor(item: PricingAnalysisItem) {
  const marketReference = getMarketReference(item);
  if (marketReference === null) return "text-muted-foreground";
  const ourPrice = toNumber(item.our_price);
  if (ourPrice > marketReference) return "text-red-600 font-semibold";
  if (ourPrice < marketReference) return "text-[#172033] font-semibold";
  return "text-foreground font-medium";
}

function getPricingErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 501) {
    return "The API URL is still serving an old placeholder pricing route. Use the refreshed backend port or stop the stale process on port 8000.";
  }
  return error instanceof Error ? error.message : "Pricing request failed";
}



const VERDICT_BANNER: Record<PricingVerdictCategory, string> = {
  good_for_profit:               "border-[#C6D7C9] bg-[#E6EEE7] text-[#2F6B4F]",
  good_for_clearance:            "border-[#B8CBD8] bg-[#E3EDF3] text-[#2A5A7A]",
  profit_positive_volume_risky:  "border-[#DEC99E] bg-[#F2E7D2] text-[#8A5A1F]",
  revenue_positive_margin_risky: "border-[#DEC99E] bg-[#F2E7D2] text-[#8A5A1F]",
  unsafe_low_margin:             "border-[#D9B8C1] bg-[#F1DDE2] text-[#8A2F45]",
  bad_for_overstock:             "border-[#DEC99E] bg-[#F2E7D2] text-[#8A5A1F]",
  bad_for_overstock_expiry:      "border-[#D9B8C1] bg-[#F1DDE2] text-[#8A2F45]",
  neutral_tradeoff:              "border-[#D8DED5] bg-[#ECEEF0] text-[#5F6670]",
};

function TierBadge({ tier, label }: { tier: PricingTier; label: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${TIER_STYLES[tier]}`}
    >
      {label}
    </span>
  );
}

function VerdictBanner({ inventory, label }: { inventory: PricingInventoryVerdict; label: string }) {
  const bannerClass = VERDICT_BANNER[inventory.verdict] ?? VERDICT_BANNER.neutral_tradeoff;
  return (
    <div className={`w-full max-w-full min-w-0 rounded-md border p-3 text-xs sm:col-span-2 ${bannerClass}`}>
      <p className="font-semibold mb-1">{label}</p>
      <p className="leading-relaxed">{inventory.verdict_explanation}</p>
    </div>
  );
}

function InventoryMetrics({ inventory }: { inventory: PricingInventoryVerdict }) {
  return (
    <div className="w-full max-w-full min-w-0 rounded-md bg-muted/30 p-3 text-xs space-y-1.5 sm:col-span-2">
      <p className="font-medium text-muted-foreground uppercase tracking-wide mb-2">Inventory Context</p>
      <div className="grid w-full max-w-full min-w-0 grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
        <span className="text-muted-foreground">Current Stock</span>
        <span className={`font-medium ${inventory.is_low_stock ? "text-amber-700" : inventory.is_high_stock ? "text-orange-700" : ""}`}>
          {inventory.stock_qty} units
          {inventory.is_low_stock ? " (low)" : inventory.is_high_stock ? " (overstock)" : ""}
        </span>

        <span className="text-muted-foreground">Units vs Baseline</span>
        <span className={`font-medium ${inventory.unit_delta < 0 ? "text-orange-700" : inventory.unit_delta > 0 ? "text-green-700" : ""}`}>
          {inventory.unit_delta > 0 ? "+" : ""}{inventory.unit_delta} units ({Number(inventory.unit_change_pct) > 0 ? "+" : ""}{Number(inventory.unit_change_pct).toFixed(0)}%)
        </span>

        {inventory.unit_delta < 0 ? (
          <>
            <span className="text-muted-foreground">Extra Unsold Units</span>
            <span className="font-medium text-orange-700">{inventory.unsold_increase} units left vs baseline</span>
          </>
        ) : null}

        {inventory.days_to_clear_current != null || inventory.days_to_clear_projected != null ? (
          <>
            <span className="text-muted-foreground">Days to Clear Stock</span>
            <span className="font-medium">
              {inventory.days_to_clear_current ?? "—"} → {inventory.days_to_clear_projected ?? "—"} days
            </span>
          </>
        ) : null}

        {inventory.expiry_date ? (
          <>
            <span className={`text-muted-foreground ${inventory.expiry_risk ? "text-red-700" : ""}`}>
              Expiry Date
            </span>
            <span className={`font-medium ${inventory.expiry_risk ? "text-red-700" : ""}`}>
              {inventory.expiry_date}
              {inventory.days_until_expiry != null ? ` (${inventory.days_until_expiry}d)` : ""}
              {inventory.expiry_risk ? " ⚠ Urgent" : ""}
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}

function getVerdictLabel(verdict: PricingVerdictCategory, t: ReturnType<typeof useTranslations>): string {
  const keyMap: Record<PricingVerdictCategory, string> = {
    good_for_profit: "verdictGoodProfit",
    good_for_clearance: "verdictGoodClearance",
    profit_positive_volume_risky: "verdictProfitPositive",
    revenue_positive_margin_risky: "verdictRevenuePositive",
    unsafe_low_margin: "verdictUnsafeLowMargin",
    bad_for_overstock: "verdictNotRecommendedOverstock",
    bad_for_overstock_expiry: "verdictNotRecommendedExpiry",
    neutral_tradeoff: "verdictMixedImpact",
  };
  const key = keyMap[verdict];
  if (!key) return verdict;
  try { return t(key as Parameters<typeof t>[0]); } catch { return verdict; }
}

export default function PricingPage() {
  const t = useTranslations("adminPricing");
  const tLabels = useTranslations("labels");
  const tAdmin = useTranslations("admin");
  const pathname = usePathname();
  const router = useRouter();
  const [summary, setSummary] = useState<PricingAnalysisSummary | null>(null);
  const [items, setItems] = useState<PricingAnalysisItem[]>([]);
  const [competitors, setCompetitors] = useState<CompetitorPriceItem[]>([]);
  const [suggestions, setSuggestions] = useState<PricingSuggestion[]>([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [proposedPrice, setProposedPrice] = useState("");
  const [simulation, setSimulation] = useState<PricingSimulation | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isVarianceExpanded, setIsVarianceExpanded] = useState(false);
  const [isCompetitorsExpanded, setIsCompetitorsExpanded] = useState(false);
  const [reviewProductId, setReviewProductId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [scrapeDialogOpen, setScrapeDialogOpen] = useState(false);
  const [scrapePlatform, setScrapePlatform] = useState<"daraz" | "pickaboo">("daraz");
  const [scrapeCategoryMode, setScrapeCategoryMode] = useState<"existing" | "custom">("existing");
  const [scrapeCategoryId, setScrapeCategoryId] = useState("");
  const [scrapeCustomCategory, setScrapeCustomCategory] = useState("");
  const [scrapePages, setScrapePages] = useState("1");
  const [varianceSort, setVarianceSort] = useState<SortState<VarianceSortKey>>({
    key: "gap",
    direction: "asc",
  });
  const [competitorSort, setCompetitorSort] = useState<SortState<CompetitorSortKey>>({
    key: "product",
    direction: "asc",
  });
  const [approvedCount, setApprovedCount] = useState(0);

  const selectedProduct = useMemo(
    () => items.find((item) => item.product_id === selectedProductId) ?? null,
    [items, selectedProductId],
  );

  const lastScrapedAt = useMemo(() => {
    if (competitors.length === 0) return null;
    return competitors.reduce((max, c) => (c.scraped_at > max ? c.scraped_at : max), competitors[0].scraped_at);
  }, [competitors]);

  const sortedSuggestions = useMemo(
    () => [...suggestions].sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9)),
    [suggestions],
  );

  const selectedProductSuggestion = useMemo(
    () => suggestions.find((s) => String(s.details?.product_id) === (selectedProduct?.product_id ?? "")),
    [suggestions, selectedProduct],
  );
  const sortedVarianceItems = useMemo(
    () => sortItems(items, varianceSort, getVarianceSortValue),
    [items, varianceSort],
  );
  const sortedCompetitors = useMemo(
    () => sortItems(
      reviewProductId
        ? competitors.filter((item) => item.product_id === reviewProductId)
        : competitors,
      competitorSort,
      getCompetitorSortValue,
    ),
    [competitors, competitorSort, reviewProductId],
  );

  const kpiMetrics = useMemo(() => {
    const total = suggestions.length;
    const highConf = suggestions.filter((s) => s.details?.confidence === "high").length;
    const medConf = suggestions.filter((s) => s.details?.confidence === "medium").length;
    const critical = suggestions.filter((s) => s.priority === "critical").length;
    const high = suggestions.filter((s) => s.priority === "high").length;
    const low = suggestions.filter((s) => s.priority === "low").length;
    const revenueSum = suggestions.reduce((acc, s) => {
      const v = toNumber(s.details?.expected_revenue_delta);
      return acc + (Number.isFinite(v) ? v : 0);
    }, 0);
    const confPct = total > 0 ? Math.round((highConf / total) * 100) : null;
    return { total, highConf, medConf, critical, high, low, revenueSum, confPct };
  }, [suggestions]);

  const reviewProduct = useMemo(
    () => items.find((item) => item.product_id === reviewProductId) ?? null,
    [items, reviewProductId],
  );

  function load() {
    setLoading(true);
    setError(null);
    Promise.all([
      getPricingAnalysis(),
      getCompetitorPrices(),
      getPricingSuggestions(),
      listCategories({ limit: 100 }),
    ])
      .then(([analysis, competitorData, suggestionData, categoryData]) => {
        setSummary(analysis.summary);
        setItems(analysis.items);
        setCompetitors(competitorData.items);
        setSuggestions(suggestionData.items);
        setCategories(categoryData);
        if (!scrapeCategoryId && categoryData[0]) {
          setScrapeCategoryId(categoryData[0].id);
        }
      })
      .catch((err: unknown) => {
        setError(getPricingErrorMessage(err));
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    queueMicrotask(load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleRunScraping() {
    startTransition(async () => {
      setMessage(null);
      setError(null);
      try {
        const selectedCategory = categories.find((category) => category.id === scrapeCategoryId);
        const category =
          scrapeCategoryMode === "existing"
            ? selectedCategory?.slug || selectedCategory?.name || ""
            : scrapeCustomCategory.trim();
        if (!category) {
          setError("Choose an existing category or enter a new category.");
          return;
        }
        const maxPages = Number.parseInt(scrapePages, 10);
        const job = await triggerScrapeJob({
          platform: scrapePlatform,
          category,
          max_pages: Number.isFinite(maxPages) ? Math.min(Math.max(maxPages, 1), 5) : 1,
        });
        setScrapeDialogOpen(false);
        setMessage(`Scraping started for ${scrapePlatform}. Job status: ${job.status}. Matching will run automatically after new products are saved.`);
        load();
      } catch (err: unknown) {
        setError(getPricingErrorMessage(err));
      }
    });
  }

  function handleGenerateSuggestions() {
    startTransition(async () => {
      setMessage(null);
      setError(null);
      try {
        const result = await generatePricingSuggestions();
        setMessage(result.message);
        const suggestionData = await getPricingSuggestions();
        setSuggestions(suggestionData.items);
      } catch (err: unknown) {
        setError(getPricingErrorMessage(err));
      }
    });
  }

  function handleClearSuggestions() {
    startTransition(async () => {
      setMessage(null);
      setError(null);
      try {
        await clearPricingSuggestions();
        setSuggestions([]);
        setMessage("All pricing suggestions cleared.");
      } catch (err: unknown) {
        setError(getPricingErrorMessage(err));
      }
    });
  }

  async function handleApproveSuggestion(id: string) {
    setProcessing(id);
    try {
      await approveItem(id);
      setSuggestions(s => s.filter(i => i.id !== id));
      setApprovedCount((n) => n + 1);
      setMessage("Pricing suggestion approved and applied.");
    } catch (err: unknown) {
      setError(getPricingErrorMessage(err));
    } finally {
      setProcessing(null);
    }
  }

  async function handleRejectSuggestion(id: string) {
    setProcessing(id);
    try {
      await rejectItem(id, "Rejected from Pricing dashboard");
      setSuggestions(s => s.filter(i => i.id !== id));
      setMessage("Pricing suggestion rejected.");
    } catch (err: unknown) {
      setError(getPricingErrorMessage(err));
    } finally {
      setProcessing(null);
    }
  }

  function handleExportCSV() {
    if (suggestions.length === 0) {
      setError("No suggestions to export.");
      return;
    }

    const headers = [
      "ID",
      "Product ID",
      "Summary",
      "Priority",
      "Action Type",
      "Recommended Price",
      "Expected Revenue Delta",
      "Expected Profit Delta",
      "Expected Units Delta",
      "Reasoning"
    ];

    const rows = suggestions.map((s) => {
      const d = s.details;
      return [
        s.id,
        String(d.product_id ?? ""),
        `"${(s.summary || "").replace(/"/g, '""')}"`,
        s.priority,
        s.action_type,
        String(d.recommended_price ?? ""),
        String(d.expected_revenue_delta ?? ""),
        String(d.expected_gross_profit_delta ?? ""),
        String(d.expected_units_delta ?? ""),
        `"${String(d.reasoning ?? "").replace(/"/g, '""')}"`
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `pricing_suggestions_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleJumpToSimulation(suggestion: PricingSuggestion) {
    const d = suggestion.details;
    if (!d?.product_id) return;
    const productId = String(d.product_id);
    const item = items.find((i) => i.product_id === productId);
    const price = d.recommended_price
      ? toNumber(d.recommended_price as string | number)
      : toNumber(item?.our_price);
    setSelectedProductId(productId);
    setProposedPrice(String(price));
    setSimulation(null);
    setTimeout(() => {
      document.getElementById("simulator-section")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
    if (price > 0 && productId) {
      startTransition(async () => {
        setError(null);
        try {
          const result = await simulatePriceChange(productId, price);
          setSimulation(result);
        } catch {
          // user can still click Simulate manually
        }
      });
    }
  }

  function handleJumpToSuggestion(productId: string) {
    const cardId = `suggestion-card-${productId}`;
    const el = document.getElementById(cardId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-blue-400");
      setTimeout(() => el.classList.remove("ring-2", "ring-blue-400"), 1500);
    } else {
      document.getElementById("pending-suggestions-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function handleSimulate() {
    if (!selectedProduct) return;
    const parsedPrice = Number.parseFloat(proposedPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError("Enter a valid proposed price.");
      return;
    }
    startTransition(async () => {
      setError(null);
      try {
        const result = await simulatePriceChange(selectedProduct.product_id, parsedPrice);
        setSimulation(result);
      } catch (err: unknown) {
        setError(getPricingErrorMessage(err));
      }
    });
  }

  return (
    <div className="w-full max-w-full min-w-0 space-y-8 overflow-x-hidden pb-12">
      <div className="flex flex-col gap-4">
        <AdminPageHeader
          title="Growth"
          heroColor="#fc820c"
          description={t("subtitle")}
        />
      </div>

      <AdminTabs
        active={pathname.startsWith("/admin/pricing") ? "pricing" : "marketing"}
        onChange={(val) => router.push(val === "pricing" ? "/admin/pricing" : "/admin/marketing")}
        items={[
          { value: "marketing", label: tAdmin("nav.marketing") },
          { value: "pricing", label: tAdmin("nav.pricing") },
        ]}
      />

      <div className="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-border bg-white p-4 shadow-sm">
        <Button variant="outline" size="sm" onClick={load} disabled={loading || isPending}>
          <RefreshCw className="mr-1 h-4 w-4" />
          {t("btnRefresh")}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setScrapeDialogOpen(true)} disabled={isPending}>
          <Play className="mr-1 h-4 w-4" />
          {t("btnRunScraping")}
        </Button>
        {lastScrapedAt && (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            Last scraped {new Date(lastScrapedAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
        <Button size="sm" onClick={handleGenerateSuggestions} disabled={isPending || loading}>
          {isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Wand2 className="mr-1 h-4 w-4" />}
          {t("btnGenerateSuggestions")}
        </Button>
        {suggestions.length > 0 && (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={handleClearSuggestions}
              disabled={isPending || loading}
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="mr-1 h-4 w-4" />
              {t("btnClearSuggestions")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              disabled={isPending || loading}
            >
              <Download className="mr-1 h-4 w-4" />
              {t("btnExportCsv")}
            </Button>
          </>
        )}
      </div>

      <Dialog open={scrapeDialogOpen} onOpenChange={setScrapeDialogOpen}>
        <DialogContent className="w-full max-w-[calc(100vw-2rem)] box-border sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("scrapeDialogTitle")}</DialogTitle>
            <DialogDescription>{t("scrapeDialogDescription")}</DialogDescription>
          </DialogHeader>
          <div className="grid w-full max-w-full min-w-0 gap-4">
            <div className="grid w-full max-w-full min-w-0 gap-2">
              <Label htmlFor="scrape-platform">{t("scrapeStore")}</Label>
              <select
                id="scrape-platform"
                value={scrapePlatform}
                onChange={(event) => setScrapePlatform(event.target.value as "daraz" | "pickaboo")}
                className="h-10 w-full max-w-full min-w-0 box-border truncate rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="daraz">Daraz</option>
                <option value="pickaboo">Pickaboo</option>
              </select>
            </div>
            <div className="grid w-full max-w-full min-w-0 gap-2">
              <Label>{t("scrapeCategorySource")}</Label>
              <div className="flex w-full max-w-full min-w-0 flex-wrap gap-2">
                <Button
                  type="button"
                  variant={scrapeCategoryMode === "existing" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setScrapeCategoryMode("existing")}
                >
                  {t("scrapeExistingCategory")}
                </Button>
                <Button
                  type="button"
                  variant={scrapeCategoryMode === "custom" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setScrapeCategoryMode("custom")}
                >
                  {t("scrapeNewCategory")}
                </Button>
              </div>
            </div>
            {scrapeCategoryMode === "existing" ? (
              <div className="grid w-full max-w-full min-w-0 gap-2">
                <Label htmlFor="scrape-category">{t("scrapeCategory")}</Label>
                <select
                  id="scrape-category"
                  value={scrapeCategoryId}
                  onChange={(event) => setScrapeCategoryId(event.target.value)}
                  className="h-10 w-full max-w-full min-w-0 box-border truncate rounded-md border border-input bg-background px-3 text-sm"
                >
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid w-full max-w-full min-w-0 gap-2">
                <Label htmlFor="scrape-custom-category">{t("scrapeCategory")}</Label>
                <Input
                  id="scrape-custom-category"
                  value={scrapeCustomCategory}
                  onChange={(event) => setScrapeCustomCategory(event.target.value)}
                  placeholder={t("scrapeCategoryPlaceholder")}
                  className="w-full max-w-full min-w-0 box-border"
                />
              </div>
            )}
            <div className="grid w-full max-w-full min-w-0 gap-2">
              <Label htmlFor="scrape-pages">{t("scrapePages")}</Label>
              <Input
                id="scrape-pages"
                inputMode="numeric"
                value={scrapePages}
                onChange={(event) => setScrapePages(event.target.value)}
                className="w-full max-w-full min-w-0 box-border"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setScrapeDialogOpen(false)}>
              {t("scrapeCancel")}
            </Button>
            <Button type="button" onClick={handleRunScraping} disabled={isPending}>
              {isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
              {t("btnRunScraping")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {message ? (
        <div className="flex items-center gap-2 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          <CheckCircle className="h-4 w-4 shrink-0" />
          {message}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <AdminKpiCardRich
          variant="hero"
          label="Suggestions Generated"
          value={kpiMetrics.total}
          subtitle={kpiMetrics.total === 0 ? "Run AI generation to populate" : `${kpiMetrics.highConf} high-confidence`}
          badge="AI"
          loading={loading}
          footer={kpiMetrics.total > 0 ? (
            <div className="flex flex-col gap-1.5 text-[11px]" style={{ color: ADMIN_KPI_PALETTE.hero.footerLabel }}>
              <div className="flex justify-between">
                <span>High priority</span>
                <span className="font-semibold tabular-nums" style={{ color: ADMIN_KPI_PALETTE.hero.footerValue }}>{kpiMetrics.high}</span>
              </div>
              <div className="flex justify-between">
                <span>Critical</span>
                <span className="font-semibold tabular-nums" style={{ color: ADMIN_KPI_PALETTE.hero.footerAccent }}>{kpiMetrics.critical}</span>
              </div>
              <div className="flex justify-between">
                <span>Low risk</span>
                <span className="font-semibold tabular-nums" style={{ color: ADMIN_KPI_PALETTE.hero.footerValue }}>{kpiMetrics.low}</span>
              </div>
            </div>
          ) : undefined}
        />
        <AdminKpiCardRich
          variant="confidence"
          label="AI Confidence"
          value={kpiMetrics.confPct !== null ? `${kpiMetrics.confPct}%` : "—"}
          subtitle={kpiMetrics.total > 0 ? `${kpiMetrics.highConf} high · ${kpiMetrics.medConf} medium` : "No suggestions yet"}
          badge="LIVE"
          loading={loading}
        />
        <AdminKpiCardRich
          variant="revenue"
          label="Revenue Opportunity"
          value={kpiMetrics.revenueSum !== 0 ? formatMoney(kpiMetrics.revenueSum) : "—"}
          subtitle="Estimated across all suggestions"
          loading={loading}
        />
        <AdminKpiCardRich
          variant="review"
          label="Needs Review"
          value={kpiMetrics.critical + kpiMetrics.high}
          subtitle={kpiMetrics.critical + kpiMetrics.high > 0
            ? `${kpiMetrics.critical} critical · ${kpiMetrics.high} high`
            : "All clear"}
          delta={kpiMetrics.critical > 0 ? `${kpiMetrics.critical} urgent` : undefined}
          deltaTone={kpiMetrics.critical > 0 ? "down" : "neutral"}
          loading={loading}
        />
        <AdminKpiCardRich
          variant="approved"
          label="Approved"
          value={approvedCount}
          subtitle="This session"
          delta={approvedCount > 0 ? `+${approvedCount}` : undefined}
          deltaTone="up"
          loading={loading}
        />
      </div>

      <section className="grid w-full max-w-full min-w-0 gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold">{t("varianceScoresTitle")}</h3>
              <span className="text-xs text-muted-foreground">{items.length} products</span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsVarianceExpanded(!isVarianceExpanded)}
              className="text-muted-foreground hover:text-foreground"
            >
              {isVarianceExpanded ? (
                <><ChevronUp className="mr-2 h-4 w-4" /> Collapse</>
              ) : (
                <><ChevronDown className="mr-2 h-4 w-4" /> Expand</>
              )}
            </Button>
          </div>
          <div className={`w-full max-w-full min-w-0 rounded-lg border border-border ${isVarianceExpanded ? "overflow-x-auto" : "max-h-[300px] overflow-auto"}`}>
            <table className="w-full min-w-[760px] text-sm relative">
              <thead className="bg-muted/95 backdrop-blur text-muted-foreground sticky top-0 z-10 shadow-[0_1px_0_0_hsl(var(--border))]">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium">
                      <SortButton
                        label={t("colProduct")}
                        sortKey="product"
                        sort={varianceSort}
                        onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                      />
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      <SortButton
                        label={t("colOurPrice")}
                        sortKey="ourPrice"
                        sort={varianceSort}
                        onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                        align="right"
                      />
                    </th>
                    <th className="hidden px-4 py-2.5 text-right font-medium md:table-cell">
                      <SortButton
                        label={t("colMarketMedian")}
                        sortKey="marketAvg"
                        sort={varianceSort}
                        onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                        align="right"
                      />
                    </th>
                    <th className="px-4 py-2.5 text-right font-medium">
                      <SortButton
                        label={t("colGap")}
                        sortKey="gap"
                        sort={varianceSort}
                        onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                        align="right"
                      />
                    </th>
                    <th className="px-4 py-2.5 text-left font-medium">
                      <SortButton
                        label={t("colTier")}
                        sortKey="tier"
                        sort={varianceSort}
                        onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                      />
                    </th>
                    <th className="hidden px-4 py-2.5 text-left font-medium lg:table-cell">{t("colAction")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sortedVarianceItems.map((item) => {
                    const gap = toNumber(item.our_vs_market_avg_pct);
                    const gapColor =
                      item.our_vs_market_avg_pct == null
                        ? "text-muted-foreground"
                        : gap > 10
                        ? "text-red-600 font-medium"
                        : gap < -10
                        ? "text-blue-600 font-medium"
                        : "text-green-700";
                    return (
                      <tr key={item.product_id} className="hover:bg-muted/30">
                        <td className="px-4 py-3">
                          <div className="font-medium">{item.product_name}</div>
                          <div className="text-xs text-muted-foreground">
                            {item.sku ?? "-"} · {item.valid_competitor_count ?? item.competitor_count} {t("colCompetitors")}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">{formatMoney(item.our_price)}</td>
                        <td className={`hidden px-4 py-3 text-right md:table-cell ${getMarketReferenceColor(item)}`}>
                          {item.market_median_price != null
                            ? formatMoney(item.market_median_price)
                            : item.market_avg_price == null
                            ? "-"
                            : formatMoney(item.market_avg_price)}
                        </td>
                        <td className={`px-4 py-3 text-right ${gapColor}`}>
                          {formatPct(item.our_vs_market_avg_pct)}
                        </td>
                        <td className="px-4 py-3">
                          <TierBadge tier={item.variance_tier} label={getTierLabel(item.variance_tier, tLabels)} />
                        </td>
                        <td className="hidden px-4 py-3 text-xs text-muted-foreground lg:table-cell">
                          <div className="flex items-center gap-1">
                            <span>{ACTION_LABELS[item.suggested_action] ?? item.suggested_action}</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleJumpToSuggestion(item.product_id)}
                              title={t("btnReviewCompetitors")}
                              className="h-6 w-6 p-0 text-muted-foreground hover:text-blue-700 hover:bg-blue-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
        </div>

        <div className="w-full max-w-full min-w-0 space-y-3 box-border" id="simulator-section">
          <h3 className="text-base font-semibold">{t("simulatorTitle")}</h3>
          <div className="w-full max-w-full min-w-0 space-y-4 rounded-lg border border-border p-5 box-border">
            <label className="flex w-full max-w-full min-w-0 flex-col gap-1.5 text-sm box-border">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Product</span>
              <select
                value={selectedProductId}
                onChange={(event) => {
                  const item = items.find((entry) => entry.product_id === event.target.value);
                  setSelectedProductId(event.target.value);
                  const sugg = suggestions.find((s) => String(s.details?.product_id) === event.target.value);
                  const prefill = sugg
                    ? String(toNumber(sugg.details?.recommended_price as string | undefined))
                    : String(toNumber(item?.our_price));
                  setProposedPrice(prefill);
                  setSimulation(null);
                }}
                className="h-10 w-full max-w-full min-w-0 box-border truncate rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">— Choose a product —</option>
                {items.map((item) => (
                  <option key={item.product_id} value={item.product_id}>
                    {item.product_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex w-full max-w-full min-w-0 flex-col gap-1.5 text-sm box-border">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("simulatorProposedPrice")}</span>
              <Input
                inputMode="decimal"
                value={proposedPrice}
                onChange={(event) => setProposedPrice(event.target.value)}
                placeholder="BDT"
                className="w-full max-w-full min-w-0 box-border"
              />
            </label>
            <Button className="w-full max-w-full sm:w-auto" onClick={handleSimulate} disabled={!selectedProduct || isPending}>
              {t("simulatorSimulate")}
            </Button>
            {selectedProduct ? (
              <div className="w-full max-w-full min-w-0 rounded-md bg-muted/30 p-3 text-xs text-muted-foreground space-y-0.5 box-border">
                <div className="flex min-w-0 flex-wrap justify-between gap-2">
                  <span>{t("simulatorCurrentPrice")}</span>
                  <span className="font-medium text-foreground">{formatMoney(selectedProduct.our_price)}</span>
                </div>
                {selectedProduct.cost_price != null ? (
                  <div className="flex min-w-0 flex-wrap justify-between gap-2">
                    <span>{t("simulatorCostPrice")}</span>
                    <span className="font-medium text-foreground">{formatMoney(selectedProduct.cost_price)}</span>
                  </div>
                ) : null}
                {selectedProduct.market_median_price != null ? (
                  <div className="flex min-w-0 flex-wrap justify-between gap-2">
                    <span>{t("simulatorMarketMedian")}</span>
                    <span className="font-medium text-foreground">{formatMoney(selectedProduct.market_median_price)}</span>
                  </div>
                ) : null}
                {selectedProductSuggestion ? (
                  <div className="flex min-w-0 flex-wrap justify-between gap-2 text-blue-600">
                    <span>{t("simulatorSuggestedTarget")}</span>
                    <span className="font-medium">{formatMoney(String(selectedProductSuggestion.details?.recommended_price ?? ""))}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
            {simulation ? (
              <div className="grid w-full max-w-full min-w-0 gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
                <Metric
                  label="Projected Units"
                  value={`${simulation.baseline_units} → ${simulation.estimated_units}`}
                  sub={`demand impact: ${Number(simulation.demand_change_pct) >= 0 ? "+" : ""}${Number(simulation.demand_change_pct).toFixed(1)}%`}
                />
                <Metric label="Projected Margin %" value={formatPct(simulation.projected_margin_pct)} />
                <Metric
                  label="Revenue"
                  value={`${formatMoney(simulation.current_revenue)} → ${formatMoney(simulation.projected_revenue)}`}
                />
                <Metric
                  label="Revenue Δ"
                  value={`${formatMoney(simulation.revenue_delta)} (${Number(simulation.revenue_delta_pct) >= 0 ? "+" : ""}${formatPct(simulation.revenue_delta_pct)})`}
                />
                <Metric
                  label="Gross Profit"
                  value={`${formatMoney(simulation.current_margin)} → ${formatMoney(simulation.projected_margin)}`}
                />
                <Metric
                  label="Gross Profit Δ"
                  value={`${formatMoney(simulation.margin_delta)} (${Number(simulation.margin_delta_pct) >= 0 ? "+" : ""}${formatPct(simulation.margin_delta_pct)})`}
                />
                {simulation.cost_price == null ? (
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    No cost price on file — gross profit is estimated from price alone.
                  </p>
                ) : null}
                {simulation.warnings.filter((w) => !w.toLowerCase().includes("elasticity")).length > 0 ? (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700 sm:col-span-2 space-y-1">
                    {simulation.warnings.filter((w) => !w.toLowerCase().includes("elasticity")).map((w, i) => <p key={i}>{w}</p>)}
                  </div>
                ) : null}
                <InventoryMetrics inventory={simulation.inventory} />
                <VerdictBanner inventory={simulation.inventory} label={getVerdictLabel(simulation.inventory.verdict, t)} />
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="space-y-3" id="pending-suggestions-section">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">{t("pendingSuggestionsTitle")}</h3>
          <span className="text-xs text-muted-foreground">{suggestions.length} pending</span>
        </div>
        {suggestions.length === 0 ? (
          <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
            {t("pendingSuggestionsEmpty")}
          </p>
        ) : (
          <div className="grid w-full max-w-full min-w-0 gap-3 lg:grid-cols-2">
            {sortedSuggestions.map((suggestion) => {
              const d = suggestion.details;
              const confidenceColors: Record<string, string> = {
                high: "bg-green-100 text-green-700",
                medium: "bg-amber-100 text-amber-700",
                low: "bg-slate-100 text-slate-600",
              };
              return (
                <div
                  key={suggestion.id}
                  id={`suggestion-card-${d.product_id}`}
                  className={`w-full max-w-full min-w-0 rounded-xl border p-5 shadow-sm transition-all hover:shadow-md box-border ${PRIORITY_CARD_STYLES[suggestion.priority] ?? PRIORITY_CARD_STYLES.normal}`}
                >
                  <div className="mb-3 flex min-w-0 flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="min-w-0 text-sm font-semibold leading-snug break-words text-foreground">{d.product_name ?? suggestion.summary}</p>
                      <p className="text-xs text-foreground/70">{translatePriority(tLabels, suggestion.priority)}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      {d.variance_tier ? (
                        <TierBadge tier={d.variance_tier as PricingTier} label={getTierLabel(d.variance_tier as PricingTier, tLabels)} />
                      ) : null}
                      {d.confidence ? (
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${confidenceColors[d.confidence] ?? confidenceColors.low}`}>
                          {d.confidence} confidence
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="rounded-lg border border-white/40 bg-white/60 p-3 backdrop-blur-sm">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-foreground/60">Diagnosis</p>
                    <p className="text-xs leading-relaxed text-foreground/90">{d.diagnosis ?? d.reasoning}</p>
                  </div>

                  {/* Proposed action + impact (only for actionable recommendations) */}
                  {d.proposed_action ? (
                    <>
                      <div className="mt-2.5 rounded-lg border border-white/40 bg-white/60 p-3 backdrop-blur-sm">
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-foreground/60">Proposed Action</p>
                        <p className="text-xs font-medium text-foreground/90">{d.proposed_action}</p>
                        {d.objective ? (
                          <p className="mt-1 text-xs text-foreground/70">{d.objective}</p>
                        ) : null}
                      </div>

                      {(d.expected_revenue_delta != null || d.expected_gross_profit_delta != null || d.expected_units_delta != null) ? (
                        <div className="mt-2.5 grid grid-cols-3 gap-2">
                          {d.expected_revenue_delta != null ? (
                            <div className="rounded-lg border border-white/40 bg-white/70 p-2 text-center backdrop-blur-sm">
                              <p className="text-[10px] uppercase tracking-wide text-foreground/60">Revenue Δ</p>
                              <p className={`text-xs font-semibold ${Number(d.expected_revenue_delta) >= 0 ? "text-green-700" : "text-red-700"}`}>
                                {Number(d.expected_revenue_delta) >= 0 ? "+" : ""}{Number(d.expected_revenue_delta).toFixed(0)} ৳
                              </p>
                              {d.expected_revenue_delta_pct != null ? (
                                <p className="text-[10px] text-foreground/60">{formatPct(d.expected_revenue_delta_pct)}</p>
                              ) : null}
                            </div>
                          ) : null}
                          {d.expected_gross_profit_delta != null ? (
                            <div className="rounded-lg border border-white/40 bg-white/70 p-2 text-center backdrop-blur-sm">
                              <p className="text-[10px] uppercase tracking-wide text-foreground/60">Profit Δ</p>
                              <p className={`text-xs font-semibold ${Number(d.expected_gross_profit_delta) >= 0 ? "text-green-700" : "text-red-700"}`}>
                                {Number(d.expected_gross_profit_delta) >= 0 ? "+" : ""}{Number(d.expected_gross_profit_delta).toFixed(0)} ৳
                              </p>
                              {d.expected_gross_profit_delta_pct != null ? (
                                <p className="text-[10px] text-foreground/60">{formatPct(d.expected_gross_profit_delta_pct)}</p>
                              ) : null}
                            </div>
                          ) : null}
                          {d.expected_units_delta != null ? (
                            <div className="rounded-lg border border-white/40 bg-white/70 p-2 text-center backdrop-blur-sm">
                              <p className="text-[10px] uppercase tracking-wide text-foreground/60">Units Δ</p>
                              <p className={`text-xs font-semibold ${d.expected_units_delta >= 0 ? "text-green-700" : "text-orange-700"}`}>
                                {d.expected_units_delta >= 0 ? "+" : ""}{d.expected_units_delta}
                              </p>
                              <p className="text-[10px] text-foreground/60">/ 30-day</p>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </>
                  ) : null}

                  {/* Tradeoffs */}
                  {d.tradeoffs && d.tradeoffs.length > 0 ? (
                    <div className="mt-2.5 space-y-1 rounded-lg border border-white/40 bg-white/50 p-3 backdrop-blur-sm">
                      {d.tradeoffs.map((t, i) => (
                        <p key={i} className="text-xs leading-snug text-foreground/75">&#8226; {t}</p>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-white/50 pt-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleJumpToSimulation(suggestion)}
                      className="h-7 text-xs text-blue-700 hover:text-blue-800 hover:bg-blue-100/50 mr-auto"
                    >
                      <Calculator className="mr-1 h-3 w-3" />
                      Simulate
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleApproveSuggestion(suggestion.id)}
                      disabled={processing === suggestion.id}
                      className="h-7 text-xs text-green-700 hover:text-green-800 hover:bg-green-100/50"
                    >
                      {processing === suggestion.id ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <CheckCircle className="mr-1 h-3 w-3" />
                      )}
                      Approve
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRejectSuggestion(suggestion.id)}
                      disabled={processing === suggestion.id}
                      className="h-7 text-xs text-red-700 hover:text-red-800 hover:bg-red-100/50"
                    >
                      {processing === suggestion.id ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <XCircle className="mr-1 h-3 w-3" />
                      )}
                      Reject
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Suggestions are queued in <a href="/admin/approvals" className="underline hover:text-foreground">Approvals</a>.
        </p>
      </section>

      {false && <section className="w-full max-w-full min-w-0 space-y-3" id="competitor-feed-section">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{t("competitorFeedTitle")}</h3>
            <span className="text-xs text-muted-foreground">
              {sortedCompetitors.length} of {competitors.length} listings
            </span>
            {reviewProduct ? (
              <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                Reviewing {reviewProduct?.product_name}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {reviewProductId ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setReviewProductId(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                {t("btnClearReview")}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsCompetitorsExpanded(!isCompetitorsExpanded)}
              className="text-muted-foreground hover:text-foreground"
            >
              {isCompetitorsExpanded ? (
                <><ChevronUp className="mr-2 h-4 w-4" /> Collapse</>
              ) : (
                <><ChevronDown className="mr-2 h-4 w-4" /> Expand</>
              )}
            </Button>
          </div>
        </div>
        <div className={`w-full max-w-full min-w-0 rounded-lg border border-border ${isCompetitorsExpanded ? "overflow-x-auto" : "max-h-[300px] overflow-auto"}`}>
          <table className="w-full min-w-[760px] text-sm relative">
            <thead className="bg-muted/95 backdrop-blur text-muted-foreground sticky top-0 z-10 shadow-[0_1px_0_0_hsl(var(--border))]">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">
                    <SortButton
                      label={t("colProduct")}
                      sortKey="product"
                      sort={competitorSort}
                      onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="px-4 py-2.5 text-left font-medium">
                    <SortButton
                      label={t("colCompetitor")}
                      sortKey="competitor"
                      sort={competitorSort}
                      onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    <SortButton
                      label={t("colPrice")}
                      sortKey="price"
                      sort={competitorSort}
                      onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="hidden px-4 py-2.5 text-right font-medium md:table-cell">
                    <SortButton
                      label={t("colGap")}
                      sortKey="gap"
                      sort={competitorSort}
                      onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="hidden px-4 py-2.5 text-left font-medium lg:table-cell">
                    <SortButton
                      label={t("colStock")}
                      sortKey="stock"
                      sort={competitorSort}
                      onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedCompetitors.slice(0, 80).map((item) => (
                  <tr key={`${item.product_id}-${item.platform}-${item.source_url}`} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-medium">{item.product_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{item.platform}</div>
                      <div className="text-xs text-muted-foreground">{item.seller_name ?? item.competitor_name ?? "-"}</div>
                    </td>
                    <td className="px-4 py-3 text-right">{formatMoney(item.competitor_price)}</td>
                    <td className="hidden px-4 py-3 text-right md:table-cell">
                      {formatPct(item.price_gap_pct)}
                    </td>
                    <td className="hidden px-4 py-3 lg:table-cell">
                      <span className={item.in_stock ? "text-green-700" : "text-red-700"}>
                        {item.in_stock ? "In stock" : "Out"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
      </section>}
    </div>
  );
}

function Metric({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="w-full max-w-full min-w-0 rounded-md bg-muted/40 p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-semibold">{value}</p>
      {sub ? <p className="mt-0.5 text-[10px] text-muted-foreground">{sub}</p> : null}
    </div>
  );
}
