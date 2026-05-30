"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { 
  Package, 
  MessageSquare, 
  Clock, 
  Eye, 
  Search, 
  Loader2, 
  TrendingUp, 
  Users, 
  AlertTriangle, 
  Tag, 
  Megaphone,
  CheckCircle,
  ArrowRight
} from "lucide-react";
import { useTranslations } from "next-intl";
import { getDashboardSummary, DashboardSummary } from "@/lib/api/client";
import { Button } from "@/components/ui/button";

interface KpiCardProps {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  loading?: boolean;
  href?: string;
  isAlert?: boolean;
}

function KpiCard({ label, value, sub, icon, loading, href, isAlert }: KpiCardProps) {
  const CardContent = (
    <div className={`rounded-xl border ${isAlert ? 'border-destructive/50 bg-destructive/5' : 'border-border bg-card'} p-5 flex flex-col gap-3 transition-colors hover:border-primary/30 h-full`}>
      <div className="flex items-center justify-between">
        <span className={`text-xs uppercase tracking-wider font-medium ${isAlert ? 'text-destructive' : 'text-muted-foreground'}`}>{label}</span>
        <span className={isAlert ? 'text-destructive' : 'text-muted-foreground'}>{icon}</span>
      </div>
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <div className="flex flex-col gap-1">
          <span className={`text-2xl font-bold ${isAlert ? 'text-destructive' : 'text-card-foreground'}`}>{value}</span>
          {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
        </div>
      )}
    </div>
  );

  if (href) {
    return <Link href={href} className="block h-full">{CardContent}</Link>;
  }
  return CardContent;
}

export default function DashboardPage() {
  const t = useTranslations("dashboard");
  const tAdmin = useTranslations("admin");
  const [stats, setStats] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDashboardSummary()
      .then(setStats)
      .catch(() => {
        // Non-critical — stats just stay null
      })
      .finally(() => setLoading(false));
  }, []);

  // Generate an AI-like top summary
  let aiSummary = "";
  if (stats && !loading) {
    const alerts = [];
    if (stats.inventory_alerts && stats.inventory_alerts > 0) alerts.push(`${stats.inventory_alerts} inventory risks`);
    if (stats.pricing_signals > 0) alerts.push(`${stats.pricing_signals} pricing signals`);
    if (stats.pending_approvals > 0) alerts.push(`${stats.pending_approvals} actions pending`);
    
    if (alerts.length > 0) {
      aiSummary = `Store operations are running. You have ${alerts.join(", ")} that need your attention.`;
    } else {
      aiSummary = "All systems operational. No critical alerts or pending actions at this time.";
    }
  }

  return (
    <div className="space-y-8 pb-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-foreground">SME Command Center</h2>
          <p className="text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
        </div>
        {!loading && stats && (
          <div className="bg-primary/5 text-primary border border-primary/20 px-4 py-3 rounded-lg max-w-md flex gap-3 items-start">
            <CheckCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <p className="text-sm font-medium leading-relaxed">{aiSummary}</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={t("kpi.revenueMonth") || "Revenue (Month)"}
          value={stats ? (stats.revenue_month !== null ? `৳${stats.revenue_month.toLocaleString()}` : "Unavailable") : "—"}
          icon={<TrendingUp className="h-4 w-4" />}
          loading={loading}
          href="/admin/finance"
        />
        <KpiCard
          label={t("kpi.ordersToday") || "Orders (Today)"}
          value={stats?.orders_today ?? "—"}
          sub={stats ? `${stats.orders_month} orders this month` : undefined}
          icon={<Package className="h-4 w-4" />}
          loading={loading}
          href="/admin/orders"
        />
        <KpiCard
          label={t("kpi.totalCustomers") || "Customers"}
          value={stats?.total_customers ?? "—"}
          icon={<Users className="h-4 w-4" />}
          loading={loading}
          href="/admin/customers"
        />
        <KpiCard
          label={t("kpi.activeCampaigns") || "Active Campaigns"}
          value={stats?.active_campaigns ?? "—"}
          icon={<Megaphone className="h-4 w-4" />}
          loading={loading}
          href="/admin/marketing"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-semibold tracking-tight">AI Action Center</h3>
            <Link href="/admin/approvals" className="text-sm text-primary hover:underline flex items-center gap-1">
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          
          <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
            {loading ? (
              <div className="p-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : stats?.action_items && stats.action_items.length > 0 ? (
              <div className="divide-y divide-border">
                {stats.action_items.map(action => (
                  <div key={action.id} className="p-4 hover:bg-muted/30 flex items-start justify-between gap-4 transition-colors">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-semibold bg-primary/10 text-primary px-2 py-0.5 rounded-full uppercase">
                          {action.module}
                        </span>
                        <span className="text-xs text-muted-foreground font-medium">
                          {action.action_type.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-sm text-foreground">{action.summary}</p>
                    </div>
                    <Link href="/admin/approvals">
                      <Button variant="outline" size="sm">Review</Button>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
                <CheckCircle className="h-8 w-8 text-muted-foreground/50" />
                <p>No pending AI recommendations.</p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <h3 className="text-xl font-semibold tracking-tight">Operations</h3>
          <div className="grid grid-cols-1 gap-4">
            <KpiCard
              label={t("kpi.inventoryAlerts") || "Inventory Alerts"}
              value={stats ? (stats.inventory_alerts ?? "Unavailable") : "—"}
              sub={stats?.inventory_alerts && stats.inventory_alerts > 0 ? "Requires review" : "Healthy"}
              icon={<AlertTriangle className="h-4 w-4" />}
              loading={loading}
              isAlert={stats?.inventory_alerts ? stats.inventory_alerts > 0 : false}
              href="/admin/inventory"
            />
            <KpiCard
              label={t("kpi.pricingSignals") || "Pricing Signals"}
              value={stats?.pricing_signals ?? "—"}
              icon={<Tag className="h-4 w-4" />}
              loading={loading}
              href="/admin/pricing"
            />
            <KpiCard
              label={t("kpi.escalatedConversations")}
              value={stats?.escalated_conversations ?? "—"}
              sub={t("kpi.escalatedSub")}
              icon={<MessageSquare className="h-4 w-4" />}
              loading={loading}
              href="/admin/conversations"
            />
          </div>
        </div>
      </div>

      {!loading && stats?.total_products === 0 && (
        <div className="rounded-xl border border-dashed border-primary/30 bg-primary/5 p-8 text-center flex flex-col items-center gap-3">
          <Package className="h-10 w-10 text-primary/60" />
          <h3 className="text-lg font-semibold">Welcome to your new SME Platform</h3>
          <p className="text-sm text-muted-foreground max-w-md">
            No products yet. Go to <Link href="/admin/products" className="underline font-medium hover:text-foreground">{tAdmin("nav.products")}</Link> to add your first product, then use <Link href="/admin/assistant" className="underline font-medium hover:text-foreground">{tAdmin("nav.assistant")}</Link> to query them.
          </p>
        </div>
      )}
    </div>
  );
}
