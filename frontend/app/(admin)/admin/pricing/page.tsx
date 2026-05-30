"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle,
  Loader2,
  RefreshCw,
  Scale,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  loadPricingDemoData,
  simulatePriceChange,
  type CompetitorPriceItem,
  type PricingAnalysisItem,
  type PricingAnalysisSummary,
  type PricingSimulation,
  type PricingSuggestion,
  type PricingTier,
} from "@/lib/api/client";

const TIER_STYLES: Record<PricingTier, string> = {
  safe: "bg-green-50 text-green-700 ring-green-600/20",
  opportunity: "bg-amber-50 text-amber-700 ring-amber-600/20",
  critical: "bg-red-50 text-red-700 ring-red-600/20",
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: "border-red-200 bg-red-50 text-red-700",
  high: "border-orange-200 bg-orange-50 text-orange-700",
  normal: "border-blue-200 bg-blue-50 text-blue-700",
  low: "border-slate-200 bg-slate-50 text-slate-700",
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

function titleize(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getPricingErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 501) {
    return "The API URL is still serving an old placeholder pricing route. Use the refreshed backend port or stop the stale process on port 8000.";
  }
  return error instanceof Error ? error.message : "Pricing request failed";
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  loading,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  loading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="text-muted-foreground">{icon}</span>
      </div>
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <>
          <span className="text-2xl font-bold">{value}</span>
          {sub ? <span className="text-xs text-muted-foreground">{sub}</span> : null}
        </>
      )}
    </div>
  );
}

function TierBadge({ tier }: { tier: PricingTier }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset ${TIER_STYLES[tier]}`}
    >
      {titleize(tier)}
    </span>
  );
}

export default function PricingPage() {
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
  const [isPending, startTransition] = useTransition();
  const [varianceSort, setVarianceSort] = useState<SortState<VarianceSortKey>>({
    key: "gap",
    direction: "asc",
  });
  const [competitorSort, setCompetitorSort] = useState<SortState<CompetitorSortKey>>({
    key: "product",
    direction: "asc",
  });

  const selectedProduct = useMemo(
    () => items.find((item) => item.product_id === selectedProductId) ?? items[0],
    [items, selectedProductId],
  );
  const sortedVarianceItems = useMemo(
    () => sortItems(items, varianceSort, getVarianceSortValue),
    [items, varianceSort],
  );
  const sortedCompetitors = useMemo(
    () => sortItems(competitors, competitorSort, getCompetitorSortValue),
    [competitors, competitorSort],
  );

  function load() {
    setLoading(true);
    setError(null);
    Promise.all([
      getPricingAnalysis(),
      getCompetitorPrices(),
      getPricingSuggestions(),
    ])
      .then(([analysis, competitorData, suggestionData]) => {
        setSummary(analysis.summary);
        setItems(analysis.items);
        setCompetitors(competitorData.items);
        setSuggestions(suggestionData.items);
        if (!selectedProductId && analysis.items[0]) {
          setSelectedProductId(analysis.items[0].product_id);
          setProposedPrice(String(toNumber(analysis.items[0].market_avg_price || analysis.items[0].our_price)));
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

  function handleLoadDemoData() {
    startTransition(async () => {
      setMessage(null);
      setError(null);
      try {
        const result = await loadPricingDemoData();
        setMessage(
          `Loaded ${result.competitor_products} competitor listings, ${result.price_snapshots} price snapshots, and ${result.variance_scores} variance scores.`,
        );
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
    <div className="space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Pricing Intelligence</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Competitor variance, pricing suggestions, and margin impact simulation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading || isPending}>
            <RefreshCw className="mr-1 h-4 w-4" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={handleLoadDemoData} disabled={isPending}>
            {isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}
            Load Demo Data
          </Button>
          {suggestions.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleClearSuggestions}
              disabled={isPending || loading}
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="mr-1 h-4 w-4" />
              Clear Suggestions
            </Button>
          )}
          <Button size="sm" onClick={handleGenerateSuggestions} disabled={isPending || loading}>
            {isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Wand2 className="mr-1 h-4 w-4" />}
            Generate Suggestions
          </Button>
        </div>
      </div>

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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Tracked"
          value={summary?.tracked_products ?? "-"}
          sub={`${summary?.total_products ?? 0} active products`}
          icon={<Scale className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label="Safe"
          value={summary?.safe ?? "-"}
          icon={<CheckCircle className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label="Opportunity"
          value={summary?.opportunity ?? "-"}
          icon={<BarChart3 className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label="Critical"
          value={summary?.critical ?? "-"}
          icon={<ArrowDown className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label="Avg Gap"
          value={formatPct(summary?.avg_market_gap_pct)}
          sub={`${summary?.reduce_price_count ?? 0} reduce, ${summary?.increase_price_count ?? 0} increase`}
          icon={<ArrowUp className="h-4 w-4" />}
          loading={loading}
        />
      </div>

      <section className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold">Variance Scores</h3>
            <span className="text-xs text-muted-foreground">{items.length} products</span>
          </div>
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">
                    <SortButton
                      label="Product"
                      sortKey="product"
                      sort={varianceSort}
                      onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                    />
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    <SortButton
                      label="Our Price"
                      sortKey="ourPrice"
                      sort={varianceSort}
                      onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="hidden px-4 py-2.5 text-right font-medium md:table-cell">
                    <SortButton
                      label="Market Avg"
                      sortKey="marketAvg"
                      sort={varianceSort}
                      onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    <SortButton
                      label="Gap"
                      sortKey="gap"
                      sort={varianceSort}
                      onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-2.5 text-left font-medium">
                    <SortButton
                      label="Tier"
                      sortKey="tier"
                      sort={varianceSort}
                      onSort={(key) => setVarianceSort((current) => nextSort(current, key))}
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sortedVarianceItems.map((item) => (
                  <tr key={item.product_id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-medium">{item.product_name}</div>
                      <div className="text-xs text-muted-foreground">
                        {item.sku ?? "-"} - {item.competitor_count} competitors
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">{formatMoney(item.our_price)}</td>
                    <td className="hidden px-4 py-3 text-right md:table-cell">
                      {item.market_avg_price == null ? "-" : formatMoney(item.market_avg_price)}
                    </td>
                    <td className="px-4 py-3 text-right">{formatPct(item.our_vs_market_avg_pct)}</td>
                    <td className="px-4 py-3">
                      <TierBadge tier={item.variance_tier} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-base font-semibold">Price Impact Simulator</h3>
          <div className="space-y-4 rounded-lg border border-border p-5">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Product</span>
              <select
                value={selectedProduct?.product_id ?? ""}
                onChange={(event) => {
                  const item = items.find((entry) => entry.product_id === event.target.value);
                  setSelectedProductId(event.target.value);
                  setProposedPrice(String(toNumber(item?.market_avg_price || item?.our_price)));
                  setSimulation(null);
                }}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                {items.map((item) => (
                  <option key={item.product_id} value={item.product_id}>
                    {item.product_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Proposed Price</span>
              <Input
                inputMode="decimal"
                value={proposedPrice}
                onChange={(event) => setProposedPrice(event.target.value)}
                placeholder="BDT"
              />
            </label>
            <Button onClick={handleSimulate} disabled={!selectedProduct || isPending}>
              Simulate Impact
            </Button>
            {simulation ? (
              <div className="grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
                <Metric label="Estimated Units" value={simulation.estimated_units} />
                <Metric label="Revenue Delta" value={formatMoney(simulation.revenue_delta)} />
                <Metric label="Margin Delta" value={formatMoney(simulation.margin_delta)} />
                <Metric label="Projected Margin" value={formatPct(simulation.projected_margin_pct)} />
                {simulation.warnings.length > 0 ? (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700 sm:col-span-2">
                    {simulation.warnings.join(" ")}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">Pending Pricing Suggestions</h3>
          <span className="text-xs text-muted-foreground">{suggestions.length} pending</span>
        </div>
        {suggestions.length === 0 ? (
          <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
            No pending pricing suggestions. Generate suggestions after loading competitor data.
          </p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {suggestions.map((suggestion) => (
              <div
                key={suggestion.id}
                className={`rounded-lg border p-4 ${PRIORITY_COLORS[suggestion.priority] ?? PRIORITY_COLORS.normal}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium">{suggestion.summary}</p>
                  <span className="shrink-0 text-xs font-semibold uppercase">{suggestion.priority}</span>
                </div>
                <p className="mt-2 text-xs opacity-80">
                  {String(suggestion.details.reasoning ?? "Review in the approval queue before applying.")}
                </p>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Suggestions are queued in <a href="/admin/approvals" className="underline hover:text-foreground">Approvals</a>.
        </p>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">Competitor Price Feed</h3>
          <span className="text-xs text-muted-foreground">{competitors.length} listings</span>
        </div>
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">
                  <SortButton
                    label="Product"
                    sortKey="product"
                    sort={competitorSort}
                    onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                  />
                </th>
                <th className="px-4 py-2.5 text-left font-medium">
                  <SortButton
                    label="Competitor"
                    sortKey="competitor"
                    sort={competitorSort}
                    onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                  />
                </th>
                <th className="px-4 py-2.5 text-right font-medium">
                  <SortButton
                    label="Price"
                    sortKey="price"
                    sort={competitorSort}
                    onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                    align="right"
                  />
                </th>
                <th className="hidden px-4 py-2.5 text-right font-medium md:table-cell">
                  <SortButton
                    label="Gap"
                    sortKey="gap"
                    sort={competitorSort}
                    onSort={(key) => setCompetitorSort((current) => nextSort(current, key))}
                    align="right"
                  />
                </th>
                <th className="hidden px-4 py-2.5 text-left font-medium lg:table-cell">
                  <SortButton
                    label="Stock"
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
                    <div className="text-xs text-muted-foreground">{item.sku ?? "-"}</div>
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
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md bg-muted/40 p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold">{value}</p>
    </div>
  );
}
