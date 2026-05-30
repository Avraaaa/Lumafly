"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Package, MessageSquare, Clock, Eye, Search, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { getDashboardSummary } from "@/lib/api/client";

interface DashboardStats {
  total_products: number;
  escalated_conversations: number;
  pending_approvals: number;
  product_views_7d: number;
  product_views_30d: number;
  searches_7d: number;
}

interface KpiCardProps {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  loading?: boolean;
}

function KpiCard({ label, value, sub, icon, loading }: KpiCardProps) {
  return (
    <div className="rounded-lg border border-border bg-card p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground uppercase tracking-wide">{label}</span>
        <span className="text-muted-foreground">{icon}</span>
      </div>
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <>
          <span className="text-2xl font-bold text-card-foreground">{value}</span>
          {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
        </>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const t = useTranslations("dashboard");
  const tAdmin = useTranslations("admin");
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDashboardSummary()
      .then(setStats)
      .catch(() => {
        // Non-critical — stats just stay null
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{t("title")}</h2>
        <p className="text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <KpiCard
          label={t("kpi.totalProducts")}
          value={stats?.total_products ?? "—"}
          icon={<Package className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label={t("kpi.productViews7d")}
          value={stats?.product_views_7d ?? "—"}
          sub={stats ? t("kpi.productViews30dSub", { count: stats.product_views_30d }) : undefined}
          icon={<Eye className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label={t("kpi.searches7d")}
          value={stats?.searches_7d ?? "—"}
          icon={<Search className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label={t("kpi.escalatedConversations")}
          value={stats?.escalated_conversations ?? "—"}
          sub={t("kpi.escalatedSub")}
          icon={<MessageSquare className="h-4 w-4" />}
          loading={loading}
        />
        <KpiCard
          label={t("kpi.pendingApprovals")}
          value={stats?.pending_approvals ?? "—"}
          sub={t("kpi.pendingSub")}
          icon={<Clock className="h-4 w-4" />}
          loading={loading}
        />
      </div>

      {!loading && stats?.total_products === 0 && (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          {/* TODO: translate with interpolated links — using hardcoded English for now */}
          No products yet. Go to{" "}
          <Link href="/admin/products" className="underline hover:text-foreground">
            {tAdmin("nav.products")}
          </Link>{" "}
          to add your first product, then use{" "}
          <Link href="/admin/assistant" className="underline hover:text-foreground">
            {tAdmin("nav.assistant")}
          </Link>{" "}
          to index and query them.
        </div>
      )}
    </div>
  );
}
