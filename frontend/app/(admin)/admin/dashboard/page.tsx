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
import { AdminTabs } from "@/components/admin/admin-ui";
import { getDashboardSummary, DashboardSummary } from "@/lib/api/client";
import { localizeActionSummary, localizeActionType, localizePriority, localizeModule } from "@/lib/actionLocalize";
import type { ActionLocale } from "@/lib/actionLocalize";

// ─── Semantic color map ────────────────────────────────────────────────────────
const MODULE_COLORS: Record<string, { border: string; badge: string; text: string; icon: string }> = {
  marketing: {
    border: "border-l-violet-500",
    badge: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
    text: "text-violet-700 dark:text-violet-300",
    icon: "bg-violet-100 text-violet-600 dark:bg-violet-900/40",
  },
  pricing: {
    border: "border-l-purple-500",
    badge: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
    text: "text-purple-700 dark:text-purple-300",
    icon: "bg-purple-100 text-purple-600 dark:bg-purple-900/40",
  },
  inventory: {
    border: "border-l-amber-500",
    badge: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
    text: "text-amber-700 dark:text-amber-300",
    icon: "bg-amber-100 text-amber-600 dark:bg-amber-900/40",
  },
  finance: {
    border: "border-l-green-500",
    badge: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
    text: "text-green-700 dark:text-green-300",
    icon: "bg-green-100 text-green-600 dark:bg-green-900/40",
  },
  conversations: {
    border: "border-l-teal-500",
    badge: "bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300",
    text: "text-teal-700 dark:text-teal-300",
    icon: "bg-teal-100 text-teal-600 dark:bg-teal-900/40",
  },
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  high: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
  normal: "bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300",
  low: "bg-muted text-muted-foreground",
};

function getModuleColor(module: string) {
  return MODULE_COLORS[module.toLowerCase()] ?? MODULE_COLORS.finance;
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────
interface KpiCardProps {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  loading?: boolean;
  href?: string;
  accentClass?: string;
  valueClass?: string;
  badge?: { label: string; cls: string };
}

function KpiCard({ label, value, sub, icon, loading, href, accentClass, valueClass, badge }: KpiCardProps) {
  const inner = (
    <div
      className={`relative bg-card border border-border rounded-lg border-l-4 ${accentClass ?? "border-l-border"} p-4 flex flex-col gap-2 h-full transition-all hover:shadow-sm hover:border-r-border group`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground leading-none">
            {label}
          </span>
          {badge && (
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-sm w-fit ${badge.cls}`}>
              {badge.label}
            </span>
          )}
        </div>
        <span className="text-muted-foreground shrink-0 group-hover:text-foreground transition-colors">
          {icon}
        </span>
      </div>

      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : (
        <div className="flex flex-col gap-0.5">
          <span className={`text-2xl font-bold tracking-tight ${valueClass ?? "text-foreground"}`}>
            {value}
          </span>
          {sub && (
            <span className="text-xs text-muted-foreground leading-tight">{sub}</span>
          )}
        </div>
      )}

      {href && (
        <ArrowRight className="absolute bottom-3.5 right-3.5 h-3.5 w-3.5 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors" />
      )}
    </div>
  );

  if (href) return <Link href={href} className="block h-full">{inner}</Link>;
  return inner;
}

// ─── Operations Widget ────────────────────────────────────────────────────────
interface OpsWidgetProps {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  loading?: boolean;
  href?: string;
  borderCls: string;
  valueCls?: string;
  statusBadge?: { label: string; cls: string };
  chips?: string[];
}

function OpsWidget({ label, value, sub, icon, loading, href, borderCls, valueCls, statusBadge, chips }: OpsWidgetProps) {
  const inner = (
    <div
      className={`bg-card border border-border rounded-lg border-l-4 ${borderCls} px-4 py-3 flex items-center justify-between gap-3 transition-all hover:shadow-sm group`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="shrink-0 text-muted-foreground group-hover:text-foreground transition-colors">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {label}
            </span>
            {statusBadge && (
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-sm ${statusBadge.cls}`}>
                {statusBadge.label}
              </span>
            )}
          </div>
          {!loading && chips && chips.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {chips.map((c) => (
                <span key={c} className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded-sm">
                  {c}
                </span>
              ))}
            </div>
          )}
          {!loading && sub && !chips?.length && (
            <span className="text-xs text-muted-foreground">{sub}</span>
          )}
        </div>
      </div>
      <div className="shrink-0 flex items-center gap-2">
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : (
          <span className={`text-xl font-bold tabular-nums ${valueCls ?? "text-foreground"}`}>
            {value}
          </span>
        )}
        {href && <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors" />}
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
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b border-border pb-5">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            {t("smeCommandCenter")}
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">{t("subtitle")}</p>
        </div>

        {/* AI pulse banner */}
        {!loading && aiSummary && (
          <div
            className={`flex items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-sm font-medium max-w-sm ${
              aiSummary.isAlert
                ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                : "border-green-300 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300"
            }`}
          >
            {aiSummary.isAlert ? (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span className="leading-snug">{aiSummary.text}</span>
          </div>
        )}
      </div>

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
        <KpiCard
          label={t("kpi.revenueMonth")}
          value={
            stats && stats.revenue_month != null
                ? `৳${stats.revenue_month.toLocaleString()}`
                : "—"
          }
          sub={stats?.revenue_month != null ? t("subThisMonth") : t("subUnavailable")}
          icon={<TrendingUp className="h-4 w-4" />}
          loading={loading}
          href="/admin/finance"
          accentClass="border-l-green-500"
          valueClass="text-green-700 dark:text-green-400"
        />
        <KpiCard
          label={t("kpi.ordersToday")}
          value={stats?.orders_today ?? "—"}
          sub={stats ? `${stats.orders_month} ${t("subThisMonth")}` : undefined}
          icon={<ShoppingCart className="h-4 w-4" />}
          loading={loading}
          href="/admin/orders"
          accentClass="border-l-blue-500"
        />
        <KpiCard
          label={t("kpi.totalCustomers")}
          value={stats?.total_customers ?? "—"}
          sub={t("subRegisteredAccounts")}
          icon={<Users className="h-4 w-4" />}
          loading={loading}
          href="/admin/customers"
          accentClass="border-l-teal-500"
        />
        <KpiCard
          label={t("kpi.activeCampaigns")}
          value={stats?.active_campaigns ?? "—"}
          sub={stats?.active_campaigns ? t("subRunningNow") : t("subNoneRunning")}
          icon={<Megaphone className="h-4 w-4" />}
          loading={loading}
          href="/admin/marketing"
          accentClass="border-l-violet-500"
          badge={
            stats?.active_campaigns
              ? { label: t("badgeActive"), cls: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300" }
              : undefined
          }
        />
      </div>

      {/* ── Main content: Action Center + Operations ─────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* AI Action Center — 2/3 */}
        <div className="lg:col-span-2 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-500" />
              <h3 className="text-base font-semibold tracking-tight">{t("aiActionCenter")}</h3>
              {!loading && stats?.pending_approvals ? (
                <span className="text-[11px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 px-1.5 py-0.5 rounded-sm">
                  {stats.pending_approvals} {t("pendingBadge")}
                </span>
              ) : null}
            </div>
            <Link
              href="/admin/approvals"
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
            >
              {t("viewAll")} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="bg-card rounded-lg border border-border overflow-hidden">
            {loading ? (
              <div className="p-10 flex justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : stats?.action_items && stats.action_items.length > 0 ? (
              <div className="divide-y divide-border">
                {stats.action_items.map((action) => {
                  const mc = getModuleColor(action.module);
                  const pc = PRIORITY_COLORS[action.priority] ?? PRIORITY_COLORS.normal;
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
                      className={`flex items-start justify-between gap-3 px-4 py-3 hover:bg-muted/30 transition-colors border-l-2 ${mc.border}`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm uppercase tracking-wide ${mc.badge}`}>
                            {localizeModule(action.module, actionLocale)}
                          </span>
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-sm uppercase ${pc}`}>
                            {localizePriority(action.priority, actionLocale)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {localizeActionType(action.action_type, actionLocale)}
                          </span>
                        </div>
                        <p className="text-sm text-foreground leading-snug line-clamp-2">
                          {localizedSummary}
                        </p>
                      </div>
                      <Link href="/admin/approvals" className="shrink-0">
                        <span className="text-xs font-medium border border-border rounded px-2.5 py-1 text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors whitespace-nowrap">
                          {t("kpi.review")}
                        </span>
                      </Link>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 flex flex-col items-center gap-2 text-muted-foreground">
                <CheckCircle className="h-7 w-7 text-green-500/60" />
                <p className="text-sm">{t("noRecommendations")}</p>
              </div>
            )}
          </div>
        </div>

        {/* Operations — 1/3 */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold tracking-tight">{t("operations")}</h3>
          </div>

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
              borderCls={
                stats?.inventory_alerts && stats.inventory_alerts > 0
                  ? "border-l-amber-500"
                  : "border-l-green-400"
              }
              valueCls={
                stats?.inventory_alerts && stats.inventory_alerts > 0
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-green-600 dark:text-green-400"
              }
              statusBadge={
                stats?.inventory_alerts && stats.inventory_alerts > 0
                  ? { label: t("badgeReview"), cls: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" }
                  : { label: t("badgeHealthy"), cls: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" }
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
              borderCls={
                stats?.pricing_signals && stats.pricing_signals > 0
                  ? "border-l-purple-500"
                  : "border-l-muted"
              }
              valueCls={
                stats?.pricing_signals && stats.pricing_signals > 0
                  ? "text-purple-600 dark:text-purple-400"
                  : undefined
              }
              statusBadge={
                stats?.pricing_signals && stats.pricing_signals > 0
                  ? { label: t("badgeActionNeeded"), cls: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" }
                  : { label: t("badgeClear"), cls: "bg-muted text-muted-foreground" }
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
              borderCls="border-l-teal-500"
              valueCls="text-teal-600 dark:text-teal-400"
              chips={demandChips.length > 0 ? demandChips : undefined}
              statusBadge={
                demandTotal > 0
                  ? { label: t("badgeActive"), cls: "bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300" }
                  : { label: t("badgeQuiet"), cls: "bg-muted text-muted-foreground" }
              }
            />

            {/* Pending Actions compact row */}
            <OpsWidget
              label={t("kpi.pendingApprovals")}
              value={stats?.pending_approvals ?? "—"}
              sub={t("subInApprovalQueue")}
              icon={<Clock className="h-4 w-4" />}
              loading={loading}
              href="/admin/approvals"
              borderCls={
                stats?.pending_approvals && stats.pending_approvals > 0
                  ? "border-l-amber-500"
                  : "border-l-muted"
              }
              valueCls={
                stats?.pending_approvals && stats.pending_approvals > 0
                  ? "text-amber-600 dark:text-amber-400"
                  : undefined
              }
              statusBadge={
                stats?.pending_approvals && stats.pending_approvals > 0
                  ? { label: t("badgeReview"), cls: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" }
                  : { label: t("badgeClear"), cls: "bg-muted text-muted-foreground" }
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
