"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Package,
  Loader2,
  TrendingUp,
  Users,
  AlertTriangle,
  Tag,
  Megaphone,
  CheckCircle,
  ArrowRight,
  Search,
  ShoppingCart,
  Clock,
  Zap,
} from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { AdminPageHeader, AdminTabs, AdminKpiCardRich } from "@/components/admin/admin-ui";
import { getDashboardSummary, DashboardSummary } from "@/lib/api/client";
import { localizeActionSummary, localizeActionType, localizePriority, localizeModule } from "@/lib/actionLocalize";
import type { ActionLocale } from "@/lib/actionLocalize";

// ─── Module palette (muted enterprise, hex-based) ────────────────────────────
const MODULE_PALETTE: Record<string, {
  rail: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
}> = {
  pricing:       { rail: "#A46F2A", badgeBg: "#F2E7D2", badgeText: "#8A5A1F", badgeBorder: "rgba(164,111,42,0.30)" },
  marketing:     { rail: "#4F6F52", badgeBg: "#E6EEE7", badgeText: "#3F7A5B", badgeBorder: "rgba(79,111,82,0.30)" },
  inventory:     { rail: "#3F7A5B", badgeBg: "#E6EEE7", badgeText: "#2F6B4F", badgeBorder: "rgba(63,122,91,0.30)" },
  finance:       { rail: "#7A5A2E", badgeBg: "#F2E7D2", badgeText: "#8A5A1F", badgeBorder: "rgba(122,90,46,0.30)" },
  conversations: { rail: "#2A5A7A", badgeBg: "#E3EDF3", badgeText: "#2A5A7A", badgeBorder: "rgba(42,90,122,0.30)" },
};
function getModulePalette(module: string) {
  return MODULE_PALETTE[module.toLowerCase()] ?? MODULE_PALETTE.finance;
}

// ─── Priority palette ────────────────────────────────────────────────────────
const PRIORITY_PALETTE: Record<string, { bg: string; text: string }> = {
  critical: { bg: "#F1DDE2", text: "#8A2F45" },
  high:     { bg: "#F2E7D2", text: "#8A5A1F" },
  normal:   { bg: "#E3EDF3", text: "#2A5A7A" },
  low:      { bg: "#ECEEF0", text: "#5F6670" },
};
function getPriorityPalette(priority: string) {
  return PRIORITY_PALETTE[priority] ?? PRIORITY_PALETTE.normal;
}

// ─── Operations palette ───────────────────────────────────────────────────────
const OPS_PALETTE = {
  inventory: {
    rail: "#3F7A5B",
    cardBg: "#E6EEE7",
    iconBg: "rgba(63,122,91,0.14)",
    iconColor: "#2F6B4F",
    valueColor: "#172033",
    healthyBadge: { bg: "rgba(63,122,91,0.14)", text: "#2F6B4F" },
    alertBadge:   { bg: "#F2E7D2", text: "#8A5A1F" },
  },
  pricing: {
    rail: "#A46F2A",
    cardBg: "#F2E7D2",
    iconBg: "rgba(164,111,42,0.14)",
    iconColor: "#8A5A1F",
    valueColor: "#172033",
    activeBadge: { bg: "rgba(164,111,42,0.14)", text: "#8A5A1F" },
    clearBadge:  { bg: "#ECEEF0", text: "#5F6670" },
  },
  demand: {
    rail: "#4F6F52",
    cardBg: "#E6EEE7",
    iconBg: "rgba(79,111,82,0.14)",
    iconColor: "#3F7A5B",
    valueColor: "#172033",
    activeBadge: { bg: "rgba(79,111,82,0.14)", text: "#3F7A5B" },
    clearBadge:  { bg: "#ECEEF0", text: "#5F6670" },
  },
  approvals: {
    rail: "#D5A24B",
    cardBg: "#F2E7D2",
    iconBg: "rgba(213,162,75,0.18)",
    iconColor: "#8A5A1F",
    valueColor: "#172033",
    activeBadge: { bg: "rgba(213,162,75,0.18)", text: "#8A5A1F" },
    clearBadge:  { bg: "#ECEEF0", text: "#5F6670" },
  },
} as const;
type OpsPaletteEntry = (typeof OPS_PALETTE)[keyof typeof OPS_PALETTE];

// ─── Operations Widget ────────────────────────────────────────────────────────
interface OpsWidgetProps {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  loading?: boolean;
  href?: string;
  palette: OpsPaletteEntry;
  statusBadge?: { label: string; bg: string; text: string };
  chips?: string[];
}

function OpsWidget({ label, value, sub, icon, loading, href, palette, statusBadge, chips }: OpsWidgetProps) {
  const inner = (
    <div
      style={{
        background: "#FFFFFF",
        border: "1px solid #D8DED5",
        borderLeft: `3px solid ${palette.rail}`,
        borderRadius: "12px",
      }}
      className="px-4 py-4 flex items-center justify-between gap-3 shadow-sm transition-colors hover:border-[#C8D0C5] group"
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <span
          className="shrink-0 flex items-center justify-center w-10 h-10 rounded-[3px]"
          style={{ background: palette.iconBg, color: palette.iconColor }}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "#68727A" }}
            >
              {label}
            </span>
            {statusBadge && (
              <span
                className="text-[11px] font-medium px-1.5 py-0.5 rounded-[3px]"
                style={{ background: statusBadge.bg, color: statusBadge.text }}
              >
                {statusBadge.label}
              </span>
            )}
          </div>
          {!loading && chips && chips.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {chips.map((c) => (
                <span
                  key={c}
                  className="text-[11px] px-1.5 py-0.5 rounded-[3px]"
                  style={{ background: "#ECEEF0", color: "#5F6670" }}
                >
                  {c}
                </span>
              ))}
            </div>
          )}
          {!loading && sub && !chips?.length && (
            <span className="text-sm" style={{ color: "#68727A" }}>{sub}</span>
          )}
        </div>
      </div>
      <div className="shrink-0 flex items-center gap-2">
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin" style={{ color: "#68727A" }} />
        ) : (
          <span className="text-2xl font-bold tabular-nums" style={{ color: palette.valueColor }}>
            {value}
          </span>
        )}
        {href && (
          <ArrowRight
            className="h-3.5 w-3.5 opacity-30 group-hover:opacity-60 transition-opacity"
            style={{ color: palette.rail }}
          />
        )}
      </div>
    </div>
  );

  if (href) return <Link href={href} className="block">{inner}</Link>;
  return inner;
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const t = useTranslations("dashboard");
  const tAdmin = useTranslations("admin");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const actionLocale = (locale === "bn" ? "bn" : "en") as ActionLocale;

  const [stats, setStats] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDashboardSummary()
      .then(setStats)
      .catch(() => {/* dashboard stays null — handled below */})
      .finally(() => setLoading(false));
  }, []);

  // ── AI summary (rule-based, fast) ──────────────────────────────────────────
  const aiSummary = (() => {
    if (!stats) return null;
    const parts: string[] = [];
    if (stats.pending_approvals > 0) parts.push(t("pendingActions", { count: stats.pending_approvals }));
    if (stats.inventory_alerts && stats.inventory_alerts > 0) parts.push(t("inventoryAlertsPart", { count: stats.inventory_alerts }));
    if (stats.pricing_signals > 0) parts.push(t("pricingSignalsPart", { count: stats.pricing_signals }));
    if (parts.length === 0) return { text: t("allOperational"), isAlert: false };
    return { text: t("attentionNeeded", { parts: parts.join(" · ") }), isAlert: true };
  })();

  // ── Demand signals card data ───────────────────────────────────────────────
  const demandChips = stats?.conversations_summary
    ?.slice(0, 3)
    .map((c) => c.category) ?? [];
  const demandTotal =
    (stats?.conversations_summary?.reduce((s, c) => s + c.count, 0) ?? 0) +
    (stats?.searches_7d ?? 0);

  return (
    <div className="space-y-7 pb-12">

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <AdminPageHeader
        title="Overview"
        heroColor="#1E3A48"
        description={t("subtitle")}
        actions={
          !loading && aiSummary ? (
            <div
              className="flex items-start gap-2.5 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-medium max-w-sm text-white backdrop-blur-sm"
              style={{ boxShadow: "0 2px 12px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.12)" }}
            >
              {aiSummary.isAlert ? (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span className="leading-snug">{aiSummary.text}</span>
            </div>
          ) : undefined
        }
      />

      <AdminTabs
        active={pathname.startsWith("/admin/approvals") ? "approvals" : "dashboard"}
        onChange={(val) => router.push(val === "approvals" ? "/admin/approvals" : "/admin/dashboard")}
        items={[
          { value: "dashboard", label: tAdmin("nav.dashboard") },
          { value: "approvals", label: tAdmin("nav.approvals") },
        ]}
      />

      {/* ── KPI row ──────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AdminKpiCardRich
          variant="hero"
          label={t("kpi.revenueMonth")}
          value={
            stats && stats.revenue_month != null
              ? `৳${stats.revenue_month.toLocaleString()}`
              : "—"
          }
          subtitle={stats?.revenue_month != null ? t("subThisMonth") : t("subUnavailable")}
          loading={loading}
          href="/admin/finance"
        />
        <AdminKpiCardRich
          variant="revenue"
          label={t("kpi.ordersToday")}
          value={stats?.orders_today ?? "—"}
          subtitle={stats ? `${stats.orders_month} ${t("subThisMonth")}` : undefined}
          loading={loading}
          href="/admin/orders"
        />
        <AdminKpiCardRich
          variant="confidence"
          label={t("kpi.totalCustomers")}
          value={stats?.total_customers ?? "—"}
          subtitle={t("subRegisteredAccounts")}
          loading={loading}
          href="/admin/customers"
        />
        <AdminKpiCardRich
          variant="approved"
          label={t("kpi.activeCampaigns")}
          value={stats?.active_campaigns ?? "—"}
          subtitle={stats?.active_campaigns ? t("subRunningNow") : t("subNoneRunning")}
          badge={stats?.active_campaigns ? t("badgeActive") : undefined}
          loading={loading}
          href="/admin/marketing"
        />
      </div>

      {/* ── Main content: Action Center + Operations ─────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* AI Action Center — 2/3 */}
        <div className="lg:col-span-2">
          <div
            className="overflow-hidden"
            style={{
              background: "#FFFFFF",
              border: "1px solid #D8DED5",
              borderRadius: "12px",
            }}
          >
            {/* Card header */}
            <div
              className="flex items-center justify-between px-5 py-4"
              style={{ borderBottom: "1px solid #D8DED5" }}
            >
              <div className="flex items-center gap-3">
                <span
                  className="flex items-center justify-center w-7 h-7 rounded-[3px]"
                  style={{ background: "#F2E7D2", color: "#A46F2A" }}
                >
                  <Zap className="h-3.5 w-3.5" />
                </span>
                <h3
                  className="text-sm font-semibold tracking-tight"
                  style={{ color: "#172033" }}
                >
                  {t("aiActionCenter")}
                </h3>
                {!loading && stats?.pending_approvals ? (
                  <span
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                    style={{ background: "#F2E7D2", color: "#8A5A1F" }}
                  >
                    {stats.pending_approvals} {t("pendingBadge")}
                  </span>
                ) : null}
              </div>
              <Link
                href="/admin/approvals"
                className="text-[11px] flex items-center gap-1 transition-opacity hover:opacity-80"
                style={{ color: "#68727A" }}
              >
                {t("viewAll")} <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {/* Rows */}
            {loading ? (
              <div className="p-10 flex justify-center">
                <Loader2 className="h-5 w-5 animate-spin" style={{ color: "#68727A" }} />
              </div>
            ) : stats?.action_items && stats.action_items.length > 0 ? (
              <div>
                {stats.action_items.map((action) => {
                  const mp = getModulePalette(action.module);
                  const pp = getPriorityPalette(action.priority);
                  const localizedSummary = localizeActionSummary(
                    action.module,
                    action.action_type,
                    action.summary,
                    action.details as Record<string, unknown> | null,
                    actionLocale,
                  );
                  return (
                    <div
                      key={action.id}
                      className="flex items-start justify-between gap-3 px-5 py-3.5 hover:bg-black/[0.015] transition-colors"
                      style={{
                        borderLeft: `3px solid ${mp.rail}`,
                        borderBottom: "1px solid #D8DED5",
                      }}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded-[3px] uppercase tracking-wide"
                            style={{
                              background: mp.badgeBg,
                              color: mp.badgeText,
                              boxShadow: `inset 0 0 0 1px ${mp.badgeBorder}`,
                            }}
                          >
                            {localizeModule(action.module, actionLocale)}
                          </span>
                          <span
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[3px] uppercase"
                            style={{ background: pp.bg, color: pp.text }}
                          >
                            {localizePriority(action.priority, actionLocale)}
                          </span>
                          <span className="text-[10px]" style={{ color: "#68727A" }}>
                            {localizeActionType(action.action_type, actionLocale)}
                          </span>
                        </div>
                        <p
                          className="text-sm leading-snug line-clamp-2"
                          style={{ color: "#172033" }}
                        >
                          {localizedSummary}
                        </p>
                      </div>
                      <Link href="/admin/approvals" className="shrink-0 mt-0.5">
                        <span
                          className="text-[11px] font-medium px-2.5 py-1 rounded-[3px] transition-colors hover:bg-stone-50 whitespace-nowrap"
                          style={{
                            border: "1px solid #C8D0C5",
                            color: "#5F6670",
                            background: "rgba(255,255,255,0.7)",
                          }}
                        >
                          {t("kpi.review")}
                        </span>
                      </Link>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 flex flex-col items-center gap-2" style={{ color: "#68727A" }}>
                <CheckCircle className="h-7 w-7" style={{ color: "rgba(102,114,95,0.5)" }} />
                <p className="text-sm">{t("noRecommendations")}</p>
              </div>
            )}
          </div>
        </div>

        {/* Operations — 1/3 */}
        <div className="flex flex-col gap-3">
          <h3
            className="text-sm font-semibold tracking-tight"
            style={{ color: "#172033" }}
          >
            {t("operations")}
          </h3>

          <div className="flex flex-col gap-2.5">
            {/* Inventory Health */}
            <OpsWidget
              label={t("kpi.inventoryAlerts")}
              value={
                stats
                  ? stats.inventory_alerts !== null
                    ? stats.inventory_alerts
                    : "—"
                  : "—"
              }
              sub={
                stats?.inventory_alerts == null
                  ? t("subCouldNotLoad")
                  : stats.inventory_alerts > 0
                  ? t("subLowStockExpiring")
                  : t("subAllHealthy")
              }
              icon={<AlertTriangle className="h-4 w-4" />}
              loading={loading}
              href="/admin/inventory"
              palette={OPS_PALETTE.inventory}
              statusBadge={
                stats?.inventory_alerts && stats.inventory_alerts > 0
                  ? { label: t("badgeReview"),   ...OPS_PALETTE.inventory.alertBadge }
                  : { label: t("badgeHealthy"),  ...OPS_PALETTE.inventory.healthyBadge }
              }
            />

            {/* Pricing Signals */}
            <OpsWidget
              label={t("kpi.pricingSignals")}
              value={stats?.pricing_signals ?? "—"}
              sub={
                stats
                  ? stats.pricing_signals > 0
                    ? t("subPendingPricingActions")
                    : t("subNoPricingSignals")
                  : undefined
              }
              icon={<Tag className="h-4 w-4" />}
              loading={loading}
              href="/admin/pricing"
              palette={OPS_PALETTE.pricing}
              statusBadge={
                stats?.pricing_signals && stats.pricing_signals > 0
                  ? { label: t("badgeActionNeeded"), ...OPS_PALETTE.pricing.activeBadge }
                  : { label: t("badgeClear"),        ...OPS_PALETTE.pricing.clearBadge }
              }
            />

            {/* Customer Demand Signals */}
            <OpsWidget
              label={t("kpi.demandSignals")}
              value={demandTotal > 0 ? demandTotal : "—"}
              sub={demandTotal === 0 ? t("subNoDemandSignals") : t("subFromChatsSearches")}
              icon={<Search className="h-4 w-4" />}
              loading={loading}
              href="/admin/conversations"
              palette={OPS_PALETTE.demand}
              chips={demandChips.length > 0 ? demandChips : undefined}
              statusBadge={
                demandTotal > 0
                  ? { label: t("badgeActive"), ...OPS_PALETTE.demand.activeBadge }
                  : { label: t("badgeQuiet"),  ...OPS_PALETTE.demand.clearBadge }
              }
            />

            {/* Pending Actions */}
            <OpsWidget
              label={t("kpi.pendingApprovals")}
              value={stats?.pending_approvals ?? "—"}
              sub={t("subInApprovalQueue")}
              icon={<Clock className="h-4 w-4" />}
              loading={loading}
              href="/admin/approvals"
              palette={OPS_PALETTE.approvals}
              statusBadge={
                stats?.pending_approvals && stats.pending_approvals > 0
                  ? { label: t("badgeReview"), ...OPS_PALETTE.approvals.activeBadge }
                  : { label: t("badgeClear"),  ...OPS_PALETTE.approvals.clearBadge }
              }
            />
          </div>
        </div>
      </div>

      {/* ── Empty state ───────────────────────────────────────────────────── */}
      {!loading && stats?.total_products === 0 && (
        <div className="rounded-lg border border-dashed border-border p-8 text-center flex flex-col items-center gap-3">
          <Package className="h-8 w-8 text-muted-foreground/40" />
          <h3 className="text-base font-semibold">{t("emptyWelcomeTitle")}</h3>
          <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
            {t("emptyProducts")}
          </p>
          <p className="text-sm text-muted-foreground max-w-sm leading-relaxed -mt-2">
            <Link href="/admin/products" className="underline hover:text-foreground font-medium">
              {tAdmin("nav.products")}
            </Link>
            {" · "}
            <Link href="/admin/assistant" className="underline hover:text-foreground font-medium">
              {tAdmin("nav.assistant")}
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
