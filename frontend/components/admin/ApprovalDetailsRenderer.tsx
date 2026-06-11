"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, DollarSign, ExternalLink, Megaphone, Package } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { formatMoneyLocale } from "@/components/admin/store-format";
import { DIAGNOSIS_LABELS } from "@/lib/actionLocalize";

// ── Helpers ───────────────────────────────────────────────────────────────────

function str(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

function safeNum(v: unknown): number | null {
  const n = parseFloat(str(v));
  return isNaN(n) ? null : n;
}

function formatDateShort(v: unknown): string {
  if (!v) return "";
  const d = new Date(str(v));
  if (isNaN(d.getTime())) return str(v);
  return d.toLocaleDateString("en-BD", { day: "numeric", month: "short", year: "numeric" });
}

function titleize(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Shared primitives ─────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
      {children}
    </p>
  );
}

function InlineBadge({ label, colorClass }: { label: string; colorClass?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        colorClass ?? "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20"
      }`}
    >
      {label}
    </span>
  );
}

function BodyText({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1 w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-6 text-foreground/80">
      {children}
    </p>
  );
}

function ReasoningSection({ text }: { text: string }) {
  return (
    <section className="rounded-lg border bg-muted/30 p-4">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        AI Reasoning
      </h4>
      <p className="w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-6 text-foreground/80">
        {text}
      </p>
    </section>
  );
}

// A compact metric card used in grids
function MetricCard({
  label,
  value,
  sub,
  highlight,
  urgent,
}: {
  label: string;
  value: string;
  sub?: string;
  highlight?: boolean;
  urgent?: boolean;
}) {
  const base = "min-w-0 rounded-md border px-3 py-2";
  const style = urgent
    ? `${base} border-red-200 bg-red-50`
    : highlight
      ? `${base} border-primary/20 bg-primary/5`
      : `${base} border-border bg-background`;

  return (
    <div className={style}>
      <SectionLabel>{label}</SectionLabel>
      <p
        className={`mt-1 break-words whitespace-normal text-base font-semibold tabular-nums ${
          highlight ? "text-primary" : urgent ? "text-red-700" : ""
        }`}
      >
        {value}
      </p>
      {sub && <p className="text-[10px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

// ── Color maps ────────────────────────────────────────────────────────────────

const PLATFORM_COLORS: Record<string, string> = {
  whatsapp:     "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  facebook:     "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  facebook_ads: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  google_ads:   "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  sms:          "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
  email:        "bg-[#E8E3EF] text-[#5A5070] ring-[#5A5070]/20",
  in_store:     "bg-[#E8E3EF] text-[#5A5070] ring-[#5A5070]/20",
  website:      "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
};

const TIER_COLORS: Record<string, string> = {
  overpriced:           "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  critical_overpriced:  "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
  underpriced:          "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  critical_underpriced: "bg-[#E8E3EF] text-[#5A5070] ring-[#5A5070]/20",
  safe:                 "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  monitor:              "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
};

// ── Marketing Panel ───────────────────────────────────────────────────────────

function MarketingPanel({ details }: { details: Record<string, unknown> }) {
  const locale = useLocale();
  const [affectedOpen, setAffectedOpen] = useState(false);

  const name        = str(details.name || details.campaign_name);
  const type        = str(details.type);
  const platform    = str(details.platform);
  const keyMessage  = str(details.key_message);
  const audience    = str(details.target_audience);
  const outcome     = str(details.expected_outcome);
  const budget      = details.suggested_budget_bdt;
  const startDate   = str(details.start_date);
  const endDate     = str(details.end_date);
  const discount    = details.discount ?? details.discount_pct;
  const steps       = Array.isArray(details.execution_steps) ? (details.execution_steps as unknown[]) : [];
  const products    = Array.isArray(details.recommended_products) ? (details.recommended_products as unknown[]) : [];
  const affectedRaw = Array.isArray(details.affected_products) ? (details.affected_products as unknown[]) : [];
  const affectedProducts = affectedRaw
    .filter((p): p is { name: string; product_id?: string } =>
      typeof p === "object" && p !== null && typeof (p as Record<string, unknown>).name === "string"
    )
    .map((p) => p as { name: string; product_id?: string });
  const platformKey = platform.toLowerCase().replace(/\s+/g, "_");

  return (
    <div className="min-w-0 space-y-4">
      {/* Header */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Megaphone className="h-4 w-4 shrink-0 text-muted-foreground" />
        {name && (
          <span className="min-w-0 break-words text-sm font-semibold">{name}</span>
        )}
        {platform && (
          <InlineBadge
            label={titleize(platform)}
            colorClass={PLATFORM_COLORS[platformKey] ?? "bg-gray-50 text-gray-600 ring-gray-500/10"}
          />
        )}
        {type && <InlineBadge label={titleize(type)} />}
        {discount != null && str(discount) !== "" && (
          <InlineBadge
            label={`${discount}% off`}
            colorClass="bg-amber-50 text-amber-700 ring-amber-600/20"
          />
        )}
      </div>

      {/* Key message */}
      {keyMessage && (
        <div className="min-w-0">
          <SectionLabel>Key Message</SectionLabel>
          <blockquote className="mt-1 min-w-0 break-words rounded-r-md border-l-2 border-primary/40 bg-primary/5 py-2 pl-3 pr-3 text-sm italic text-foreground/80">
            &ldquo;{keyMessage}&rdquo;
          </blockquote>
        </div>
      )}

      {/* Meta grid */}
      {(audience || budget != null || startDate || endDate) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {audience && (
            <div className="min-w-0">
              <SectionLabel>Target Audience</SectionLabel>
              <BodyText>{audience}</BodyText>
            </div>
          )}
          {budget != null && str(budget) !== "" && (
            <div className="min-w-0">
              <SectionLabel>Budget</SectionLabel>
              <p className="mt-1 text-sm font-medium">{formatMoneyLocale(Number(budget), locale)}</p>
            </div>
          )}
          {(startDate || endDate) && (
            <div className="min-w-0">
              <SectionLabel>Dates</SectionLabel>
              <p className="mt-1 text-sm">
                {startDate ? formatDateShort(startDate) : "—"}
                {endDate ? ` → ${formatDateShort(endDate)}` : ""}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Execution steps */}
      {steps.length > 0 && (
        <div className="min-w-0">
          <SectionLabel>Execution Steps</SectionLabel>
          <ol className="mt-2 space-y-1.5">
            {steps.map((step, i) => (
              <li key={i} className="flex min-w-0 gap-3 text-sm">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                  {i + 1}
                </span>
                <span className="min-w-0 break-words text-foreground/80">{str(step)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Recommended products (legacy string array) */}
      {products.length > 0 && affectedProducts.length === 0 && (
        <div className="min-w-0">
          <SectionLabel>Recommended Products</SectionLabel>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {products.map((p, i) => (
              <span
                key={i}
                className="rounded-md border border-border bg-background px-2 py-0.5 text-xs break-words"
              >
                {str(p)}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Affected products — collapsible */}
      {affectedProducts.length > 0 ? (
        <div className="min-w-0 rounded-md border border-border">
          <button
            type="button"
            onClick={() => setAffectedOpen((o) => !o)}
            className="flex w-full items-center gap-2 px-3 py-2 text-left"
          >
            {affectedOpen
              ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            }
            <Package className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="text-xs font-medium">
              {affectedProducts.length} affected product{affectedProducts.length !== 1 ? "s" : ""}
            </span>
          </button>
          {affectedOpen && (
            <div className="border-t border-border px-3 py-2">
              <div className="flex flex-wrap gap-1.5">
                {affectedProducts.map((p, i) => {
                  const chip = (
                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs hover:bg-muted transition-colors">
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
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Applies to all products (no specific product scope).
        </p>
      )}

      {/* Expected outcome */}
      {outcome && (
        <div className="min-w-0 rounded-md border border-green-100 bg-green-50 px-3 py-2.5">
          <SectionLabel>Expected Outcome</SectionLabel>
          <p className="mt-1 break-words text-sm text-green-800">{outcome}</p>
        </div>
      )}
    </div>
  );
}

// ── Pricing Panel ─────────────────────────────────────────────────────────────

function PricingPanel({
  details,
  actionType,
}: {
  details: Record<string, unknown>;
  actionType: string;
}) {
  const t = useTranslations("adminPricing");
  const locale = useLocale();

  const productName      = str(details.product_name);
  const currentPrice     = details.current_price;
  const recommendedPrice = details.recommended_price;
  const competitorPrice  = details.competitor_price;
  const competitorAvg    = details.competitor_average ?? details.market_median;
  const varianceScore    = safeNum(details.variance_score);
  const varianceTier     = str(details.variance_tier);
  const revDelta         = details.expected_revenue_delta;
  const profDelta        = details.expected_profit_delta;
  const reasoning        = str(details.reasoning);
  const riskLevel        = str(details.risk_level);

  const diagKey   = varianceTier.replace(/-/g, "_").toLowerCase();
  const diagLabel = DIAGNOSIS_LABELS[diagKey]?.["en"] ?? titleize(varianceTier || riskLevel || actionType);
  const tierColor = TIER_COLORS[diagKey] ?? "bg-amber-50 text-amber-700 ring-amber-600/20";

  // Only include price cards that have values
  const priceCards: { label: string; value: string; highlight?: boolean }[] = [];
  if (currentPrice != null)     priceCards.push({ label: t("labelCurrentPrice"),      value: formatMoneyLocale(Number(currentPrice), locale) });
  if (recommendedPrice != null) priceCards.push({ label: t("labelSuggestedPrice"),    value: formatMoneyLocale(Number(recommendedPrice), locale), highlight: true });
  if (competitorAvg != null)    priceCards.push({ label: t("labelCompetitorAverage"), value: formatMoneyLocale(Number(competitorAvg), locale) });
  if (competitorPrice != null)  priceCards.push({ label: t("labelCompetitorPrice"),   value: formatMoneyLocale(Number(competitorPrice), locale) });

  return (
    <div className="min-w-0 space-y-4">
      {/* Header */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <DollarSign className="h-4 w-4 shrink-0 text-muted-foreground" />
        {productName && (
          <span className="min-w-0 break-words text-sm font-semibold">{productName}</span>
        )}
        {(varianceTier || riskLevel) && (
          <InlineBadge label={diagLabel} colorClass={tierColor} />
        )}
        {varianceScore !== null && (
          <InlineBadge
            label={`${varianceScore > 0 ? "+" : ""}${varianceScore.toFixed(1)}% vs market`}
            colorClass={
              varianceScore > 0
                ? "bg-red-50 text-red-700 ring-red-600/20"
                : "bg-green-50 text-green-700 ring-green-600/20"
            }
          />
        )}
      </div>

      {/* Price comparison — card grid, no table */}
      {priceCards.length > 0 && (
        <div
          className={`grid gap-2 ${
            priceCards.length <= 2
              ? "grid-cols-2"
              : "grid-cols-2 sm:grid-cols-4"
          }`}
        >
          {priceCards.map((card) => (
            <MetricCard
              key={card.label}
              label={card.label}
              value={card.value}
              highlight={card.highlight}
            />
          ))}
        </div>
      )}

      {/* Revenue / profit impact */}
      {(revDelta != null || profDelta != null) && (
        <div className="grid grid-cols-2 gap-2">
          {revDelta != null && (
            <div className="min-w-0 rounded-md border border-blue-100 bg-blue-50 px-3 py-2">
              <SectionLabel>{t("labelRevenueImpact")}</SectionLabel>
              <p className="mt-1 text-sm font-semibold text-blue-800">
                {formatMoneyLocale(Number(revDelta), locale)}
              </p>
            </div>
          )}
          {profDelta != null && (
            <div className="min-w-0 rounded-md border border-green-100 bg-green-50 px-3 py-2">
              <SectionLabel>{t("labelProfitImpact")}</SectionLabel>
              <p className="mt-1 text-sm font-semibold text-green-800">
                {formatMoneyLocale(Number(profDelta), locale)}
              </p>
            </div>
          )}
        </div>
      )}

      {reasoning && <ReasoningSection text={reasoning} />}
    </div>
  );
}

// ── Inventory Panel ───────────────────────────────────────────────────────────

function InventoryPanel({
  details,
  actionType,
}: {
  details: Record<string, unknown>;
  actionType: string;
}) {
  const productName       = str(details.product_name);
  const currentStock      = details.current_stock;
  const predictedDemand   = details.predicted_demand;
  const daysUntilStockout = details.days_until_stockout;
  const reorderQty        = details.recommended_qty ?? details.reorder_quantity;
  const daysUntilExpiry   = details.days_until_expiry;
  const discountPct       = details.discount_pct;
  const slowMoving        = details.slow_moving;
  const recommendation    = str(details.recommendation);
  const reasoning         = str(details.reasoning);

  const isExpiring  = actionType === "discount_expiring" || daysUntilExpiry != null;
  const expiryDays  = safeNum(daysUntilExpiry);
  const stockoutNum = safeNum(daysUntilStockout);

  const hasMetrics =
    currentStock != null ||
    predictedDemand != null ||
    daysUntilStockout != null ||
    reorderQty != null;

  return (
    <div className="min-w-0 space-y-4">
      {/* Header */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
        {productName && (
          <span className="min-w-0 break-words text-sm font-semibold">{productName}</span>
        )}
        {isExpiring && expiryDays !== null && (
          <InlineBadge
            label={`Expires in ${expiryDays} days`}
            colorClass={
              expiryDays <= 7
                ? "bg-red-50 text-red-700 ring-red-600/20"
                : "bg-amber-50 text-amber-700 ring-amber-600/20"
            }
          />
        )}
        {Boolean(slowMoving) && (
          <InlineBadge
            label="Slow moving"
            colorClass="bg-gray-50 text-gray-600 ring-gray-500/10"
          />
        )}
        {discountPct != null && str(discountPct) !== "" && (
          <InlineBadge
            label={`${discountPct}% discount suggested`}
            colorClass="bg-orange-50 text-orange-700 ring-orange-600/20"
          />
        )}
      </div>

      {/* Metric boxes */}
      {hasMetrics && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {currentStock != null && (
            <MetricCard label="Current Stock" value={str(currentStock)} sub="units" />
          )}
          {predictedDemand != null && (
            <MetricCard label="Predicted Demand" value={str(predictedDemand)} sub="units" />
          )}
          {daysUntilStockout != null && (
            <MetricCard
              label="Stockout In"
              value={str(daysUntilStockout)}
              sub="days"
              urgent={stockoutNum !== null && stockoutNum <= 7}
            />
          )}
          {reorderQty != null && (
            <MetricCard label="Reorder Qty" value={str(reorderQty)} sub="units" highlight />
          )}
        </div>
      )}

      {/* Recommendation */}
      {recommendation && (
        <div className="min-w-0 rounded-md border border-blue-100 bg-blue-50 px-3 py-2.5">
          <SectionLabel>Recommendation</SectionLabel>
          <p className="mt-1 break-words text-sm text-blue-800">{recommendation}</p>
        </div>
      )}

      {reasoning && <ReasoningSection text={reasoning} />}
    </div>
  );
}

// ── Generic Fallback Panel ────────────────────────────────────────────────────

function GenericPanel({ details }: { details: Record<string, unknown> }) {
  const primitives: [string, string][] = [];
  const arrays: [string, unknown[]][] = [];
  const objects: [string, Record<string, unknown>][] = [];

  for (const [key, value] of Object.entries(details)) {
    if (value === null || value === undefined || value === "") continue;
    if (Array.isArray(value)) {
      arrays.push([key, value]);
    } else if (typeof value === "object") {
      objects.push([key, value as Record<string, unknown>]);
    } else {
      primitives.push([key, String(value)]);
    }
  }

  if (primitives.length === 0 && arrays.length === 0 && objects.length === 0) {
    return <p className="text-sm text-muted-foreground">No additional details.</p>;
  }

  return (
    <div className="min-w-0 space-y-4">
      {primitives.length > 0 && (
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {primitives.map(([key, value]) => (
            <div key={key} className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                {titleize(key)}
              </dt>
              <dd className="mt-0.5 break-words text-sm text-foreground/80">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {arrays.map(([key, items]) => (
        <div key={key} className="min-w-0">
          <SectionLabel>{titleize(key)}</SectionLabel>
          <ul className="mt-1 space-y-1">
            {items.map((item, i) => (
              <li key={i} className="flex min-w-0 gap-2 text-sm">
                <span className="shrink-0 text-muted-foreground">•</span>
                <span className="min-w-0 break-words text-foreground/80">
                  {typeof item === "object" ? JSON.stringify(item) : String(item)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {objects.map(([key, obj]) => (
        <div key={key} className="min-w-0">
          <SectionLabel>{titleize(key)}</SectionLabel>
          <dl className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(obj).map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                  {titleize(k)}
                </dt>
                <dd className="mt-0.5 break-words text-xs text-foreground/80">
                  {v === null || v === undefined ? "—" : String(v)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

// ── Raw JSON Toggle ───────────────────────────────────────────────────────────

function RawJsonToggle({ details }: { details: Record<string, unknown> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 min-w-0 border-t border-border/50 pt-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-[10px] text-muted-foreground transition-colors hover:text-foreground"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        View raw JSON
      </button>
      {open && (
        <div className="mt-2 max-w-full overflow-x-auto">
          <pre className="w-full rounded-md border border-border bg-muted/30 p-3 text-[10px] text-muted-foreground whitespace-pre-wrap break-all [overflow-wrap:anywhere]">
            {JSON.stringify(details, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

// ── Main Export ───────────────────────────────────────────────────────────────

export function ApprovalDetailsRenderer({
  module,
  actionType,
  details,
}: {
  module: string;
  actionType: string;
  details: Record<string, unknown>;
}) {
  if (!details || Object.keys(details).length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No additional details available.</p>
    );
  }

  const mod = module.toLowerCase();

  return (
    <div className="w-full min-w-0">
      {mod === "marketing" && <MarketingPanel details={details} />}
      {mod === "pricing" && <PricingPanel details={details} actionType={actionType} />}
      {mod === "inventory" && <InventoryPanel details={details} actionType={actionType} />}
      {mod !== "marketing" && mod !== "pricing" && mod !== "inventory" && (
        <GenericPanel details={details} />
      )}
      <RawJsonToggle details={details} />
    </div>
  );
}
