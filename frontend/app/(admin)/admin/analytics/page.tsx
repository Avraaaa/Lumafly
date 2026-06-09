"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { fetchWithAuth } from "@/lib/api/client";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ProductSignal {
  product_id: string;
  name?: string;
  price?: number;
  sales_count?: number;
  rating?: number;
  views: number;
}

interface CartConversionRow {
  product_id: string;
  views: number;
  add_to_cart: number;
  checkout_started: number;
  view_to_cart_rate: number | null;
  cart_to_checkout_rate: number | null;
}

interface SearchTerm {
  query: string;
  count: number;
}

interface ChatFeatureTopic {
  topic: string;
  count: number;
}

interface FrequentlyBought {
  product_id: string;
  name?: string;
  price?: number;
  sku?: string | null;
  units_sold: number;
  order_count: number;
}

interface RecentSalesRow {
  product_id: string;
  name?: string;
  sku?: string | null;
  sales_7d: number;
  sales_30d: number;
}

interface BehaviorData {
  days: number;
  high_view_low_sale: ProductSignal[];
  low_view_high_rating: ProductSignal[];
  cart_conversion: CartConversionRow[];
  frequently_bought: FrequentlyBought[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function pct(rate: number | null | undefined): string {
  if (rate == null) return "—";
  return `${(rate * 100).toFixed(1)}%`;
}

// ---------------------------------------------------------------------------
// Tab component
// ---------------------------------------------------------------------------
type Tab = "behavior" | "sales" | "search" | "chat" | "funnels";

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
        active
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:text-foreground hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Inner page (uses useSearchParams)
// ---------------------------------------------------------------------------
function AnalyticsPageContent() {
  const t = useTranslations("adminAnalytics");
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = (searchParams.get("tab") as Tab) ?? "behavior";

  const [behaviorData, setBehaviorData] = useState<BehaviorData | null>(null);
  const [searchTerms, setSearchTerms] = useState<SearchTerm[]>([]);
  const [chatFeatures, setChatFeatures] = useState<ChatFeatureTopic[]>([]);
  const [recentSales, setRecentSales] = useState<RecentSalesRow[]>([]);
  const [skuFilter, setSkuFilter] = useState("");
  const [loading, setLoading] = useState(false);

  function setTab(tab: Tab) {
    router.push(`/admin/analytics?tab=${tab}`, { scroll: false });
  }

  // Fetch behavior data once
  useEffect(() => {
    if (behaviorData) return;
    queueMicrotask(() => {
      setLoading(true);
      fetchWithAuth<BehaviorData>("/analytics/behavior")
        .then(setBehaviorData)
        .catch(() => toast.error(t("loadFailed")))
        .finally(() => setLoading(false));
    });
  }, [behaviorData, t]);

  // Fetch search terms when tab is active
  useEffect(() => {
    if (activeTab !== "search" || searchTerms.length > 0) return;
    fetchWithAuth<{ items: SearchTerm[] }>("/analytics/search-terms")
      .then((data) => setSearchTerms(data.items))
      .catch(() => toast.error(t("loadFailed")));
  }, [activeTab, searchTerms.length, t]);

  // Fetch recent sales when tab is active
  useEffect(() => {
    if (activeTab !== "sales" || recentSales.length > 0) return;
    fetchWithAuth<{ items: RecentSalesRow[] }>("/analytics/sales")
      .then((data) => setRecentSales(data.items))
      .catch(() => toast.error(t("loadFailed")));
  }, [activeTab, recentSales.length, t]);

  // Fetch chat features when tab is active or SKU filter changes
  useEffect(() => {
    if (activeTab !== "chat") return;
    const url = skuFilter
      ? `/analytics/chat-features?sku=${encodeURIComponent(skuFilter)}`
      : "/analytics/chat-features";
    fetchWithAuth<{ items: ChatFeatureTopic[] }>(url)
      .then((data) => setChatFeatures(data.items))
      .catch(() => toast.error(t("loadFailed")));
  }, [activeTab, skuFilter, t]);

  return (
    <div className="space-y-8 pb-12">
      <AdminPageHeader
        eyebrow="Reports"
        title="Reports"
        description={t("daysLabel", { days: 30 })}
      />

      {/* Tabs */}
      <div className="flex gap-2 flex-wrap">
        <TabButton active={activeTab === "behavior"} onClick={() => setTab("behavior")}>
          {t("tabBehavior")}
        </TabButton>
        <TabButton active={activeTab === "sales"} onClick={() => setTab("sales")}>
          {t("tabSales")}
        </TabButton>
        <TabButton active={activeTab === "search"} onClick={() => setTab("search")}>
          {t("tabSearchTerms")}
        </TabButton>
        <TabButton active={activeTab === "chat"} onClick={() => setTab("chat")}>
          {t("tabChatFeatures")}
        </TabButton>
        <TabButton active={activeTab === "funnels"} onClick={() => setTab("funnels")}>
          {t("tabFunnels")}
        </TabButton>
      </div>

      {/* Behavior tab */}
      {activeTab === "behavior" && (
        <div className="space-y-8">
          {/* High view, low sale */}
          <section>
            <h2 className="text-lg font-semibold mb-3">{t("sectionHighViewLowSale")}</h2>
            <div className="rounded-md border overflow-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left px-4 py-2 font-medium">{t("colProduct")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colViews")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colSales")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colRating")}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={4} className="text-center py-6 text-muted-foreground">{t("refreshing")}</td></tr>
                  ) : (behaviorData?.high_view_low_sale ?? []).length === 0 ? (
                    <tr><td colSpan={4} className="text-center py-6 text-muted-foreground">{t("noData")}</td></tr>
                  ) : behaviorData?.high_view_low_sale.map((row) => (
                    <tr key={row.product_id} className="border-t hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium max-w-xs truncate">{row.name ?? row.product_id.slice(0, 8)}</td>
                      <td className="px-4 py-2 text-right">{row.views}</td>
                      <td className="px-4 py-2 text-right">{row.sales_count ?? 0}</td>
                      <td className="px-4 py-2 text-right">{row.rating != null ? row.rating.toFixed(1) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Low view, high rating */}
          <section>
            <h2 className="text-lg font-semibold mb-3">{t("sectionLowViewHighRating")}</h2>
            <div className="rounded-md border overflow-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left px-4 py-2 font-medium">{t("colProduct")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colViews")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colRating")}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={3} className="text-center py-6 text-muted-foreground">{t("refreshing")}</td></tr>
                  ) : (behaviorData?.low_view_high_rating ?? []).length === 0 ? (
                    <tr><td colSpan={3} className="text-center py-6 text-muted-foreground">{t("noData")}</td></tr>
                  ) : behaviorData?.low_view_high_rating.map((row) => (
                    <tr key={row.product_id} className="border-t hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium max-w-xs truncate">{row.name ?? row.product_id.slice(0, 8)}</td>
                      <td className="px-4 py-2 text-right">{row.views}</td>
                      <td className="px-4 py-2 text-right text-amber-600 font-semibold">
                        {row.rating != null ? `★ ${row.rating.toFixed(1)}` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Sales tab — frequently bought + recent sales window */}
      {activeTab === "sales" && (
        <div className="space-y-8">
          {/* Frequently bought */}
          <section>
            <h2 className="text-lg font-semibold mb-3">{t("sectionFrequentlyBought")}</h2>
            <div className="rounded-md border overflow-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left px-4 py-2 font-medium">{t("colProduct")}</th>
                    <th className="text-left px-4 py-2 font-medium">{t("colSku")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colUnitsSold")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colOrderCount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={4} className="text-center py-6 text-muted-foreground">{t("refreshing")}</td></tr>
                  ) : (behaviorData?.frequently_bought ?? []).length === 0 ? (
                    <tr><td colSpan={4} className="text-center py-6 text-muted-foreground">{t("noData")}</td></tr>
                  ) : behaviorData?.frequently_bought.map((row) => (
                    <tr key={row.product_id} className="border-t hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium max-w-xs truncate">{row.name ?? row.product_id.slice(0, 8)}</td>
                      <td className="px-4 py-2 text-muted-foreground">{row.sku ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-semibold">{row.units_sold}</td>
                      <td className="px-4 py-2 text-right">{row.order_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Recent sales 7d / 30d */}
          <section>
            <h2 className="text-lg font-semibold mb-3">{t("sectionRecentSales")}</h2>
            <div className="rounded-md border overflow-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left px-4 py-2 font-medium">{t("colProduct")}</th>
                    <th className="text-left px-4 py-2 font-medium">{t("colSku")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colSales7d")}</th>
                    <th className="text-right px-4 py-2 font-medium">{t("colSales30d")}</th>
                  </tr>
                </thead>
                <tbody>
                  {recentSales.length === 0 ? (
                    <tr><td colSpan={4} className="text-center py-6 text-muted-foreground">{t("noData")}</td></tr>
                  ) : recentSales.map((row) => (
                    <tr key={row.product_id} className="border-t hover:bg-muted/20">
                      <td className="px-4 py-2 font-medium max-w-xs truncate">{row.name ?? row.product_id.slice(0, 8)}</td>
                      <td className="px-4 py-2 text-muted-foreground">{row.sku ?? "—"}</td>
                      <td className="px-4 py-2 text-right font-semibold">{row.sales_7d ?? 0}</td>
                      <td className="px-4 py-2 text-right">{row.sales_30d ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Search terms tab */}
      {activeTab === "search" && (
        <section>
          <h2 className="text-lg font-semibold mb-3">{t("tabSearchTerms")}</h2>
          <div className="rounded-md border overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">{t("colQuery")}</th>
                  <th className="text-right px-4 py-2 font-medium">{t("colCount")}</th>
                </tr>
              </thead>
              <tbody>
                {searchTerms.length === 0 ? (
                  <tr><td colSpan={2} className="text-center py-6 text-muted-foreground">{t("noData")}</td></tr>
                ) : searchTerms.map((row, i) => (
                  <tr key={i} className="border-t hover:bg-muted/20">
                    <td className="px-4 py-2">{row.query}</td>
                    <td className="px-4 py-2 text-right font-semibold">{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Chat features tab */}
      {activeTab === "chat" && (
        <section className="space-y-4">
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-semibold">{t("tabChatFeatures")}</h2>
            <Input
              placeholder={t("skuFilterPlaceholder")}
              value={skuFilter}
              onChange={(e) => setSkuFilter(e.target.value.toUpperCase())}
              className="max-w-xs"
            />
          </div>
          <div className="rounded-md border overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">{t("colTopic")}</th>
                  <th className="text-right px-4 py-2 font-medium">{t("colCount")}</th>
                </tr>
              </thead>
              <tbody>
                {chatFeatures.length === 0 ? (
                  <tr><td colSpan={2} className="text-center py-6 text-muted-foreground">{t("noData")}</td></tr>
                ) : chatFeatures.map((row, i) => (
                  <tr key={i} className="border-t hover:bg-muted/20">
                    <td className="px-4 py-2 capitalize">{row.topic.replace(/_/g, " ")}</td>
                    <td className="px-4 py-2 text-right font-semibold">{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Funnels tab */}
      {activeTab === "funnels" && (
        <section>
          <h2 className="text-lg font-semibold mb-3">{t("sectionCartConversion")}</h2>
          <div className="rounded-md border overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">{t("colProduct")}</th>
                  <th className="text-right px-4 py-2 font-medium">{t("colViews")}</th>
                  <th className="text-right px-4 py-2 font-medium">{t("colCarts")}</th>
                  <th className="text-right px-4 py-2 font-medium">{t("colCheckouts")}</th>
                  <th className="text-right px-4 py-2 font-medium">{t("colViewToCart")}</th>
                  <th className="text-right px-4 py-2 font-medium">{t("colCartToCheckout")}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="text-center py-6 text-muted-foreground">{t("refreshing")}</td></tr>
                ) : (behaviorData?.cart_conversion ?? []).length === 0 ? (
                  <tr><td colSpan={6} className="text-center py-6 text-muted-foreground">{t("noData")}</td></tr>
                ) : behaviorData?.cart_conversion.map((row) => (
                  <tr key={row.product_id} className="border-t hover:bg-muted/20">
                    <td className="px-4 py-2 text-xs text-muted-foreground font-mono">{row.product_id.slice(0, 8)}…</td>
                    <td className="px-4 py-2 text-right">{row.views}</td>
                    <td className="px-4 py-2 text-right">{row.add_to_cart}</td>
                    <td className="px-4 py-2 text-right">{row.checkout_started}</td>
                    <td className="px-4 py-2 text-right">{pct(row.view_to_cart_rate)}</td>
                    <td className="px-4 py-2 text-right">{pct(row.cart_to_checkout_rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense>
      <AnalyticsPageContent />
    </Suspense>
  );
}
