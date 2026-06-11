"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import { Bot, User, ShieldCheck, Loader2, ChevronLeft, Tag, CheckCircle, Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import { AdminPageHeader, AdminTableShell, AdminTabs } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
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
import {
  listAdminConversations,
  getAdminConversation,
  resolveConversation,
} from "@/lib/api/client";
import { translateConversationStatus } from "@/lib/i18n-labels";
import { toast } from "sonner";

interface ConversationSummary {
  id: string;
  session_id: string;
  status: string;
  derived_status: string;
  category: string | null;
  keywords: string[];
  message_count: number;
  last_message_at: string | null;
  created_at: string;
}

interface ChatMessage {
  id: string;
  role: "customer" | "ai" | "admin";
  content: string;
  created_at: string;
}

interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[];
}

type ConversationSortKey = "session" | "status" | "category" | "messages" | "started";

function getConversationSortValue(
  conversation: ConversationSummary,
  key: ConversationSortKey,
): SortValue {
  const values: Record<ConversationSortKey, SortValue> = {
    session: conversation.session_id || conversation.id,
    status: conversation.derived_status,
    category: conversation.category || "zzz",
    messages: conversation.message_count,
    started: new Date(conversation.created_at),
  };
  return values[key];
}

const STATUS_STYLES: Record<string, string> = {
  active: "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  resolved: "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
  escalated: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  stale: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
};

const CATEGORY_STYLES: Record<string, string> = {
  product_inquiry: "bg-[#E3EDF3] text-[#2A5A7A]",
  price_inquiry: "bg-[#E8E3EF] text-[#5A5070]",
  stock_availability: "bg-teal-50 text-teal-700",
  order_support: "bg-[#E3EDF3] text-[#2A5A7A]",
  complaint: "bg-[#F1DDE2] text-[#8A2F45]",
  recommendation_request: "bg-pink-50 text-pink-700",
  general_question: "bg-gray-50 text-gray-600",
};

const CATEGORY_T_KEY: Record<string, string> = {
  product_inquiry: "categoryProductInquiry",
  price_inquiry: "categoryPriceInquiry",
  stock_availability: "categoryStockAvailability",
  order_support: "categoryOrderSupport",
  complaint: "categoryComplaint",
  recommendation_request: "categoryRecommendationRequest",
  general_question: "categoryGeneralQuestion",
};

function roleIcon(role: string) {
  if (role === "customer") return <User className="h-4 w-4" />;
  if (role === "admin") return <ShieldCheck className="h-4 w-4" />;
  return <Bot className="h-4 w-4" />;
}

export default function ConversationsPage() {
  const t = useTranslations("adminConversations");
  const tLabels = useTranslations("labels");
  const tAdmin = useTranslations("admin");
  const pathname = usePathname();
  const router = useRouter();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [resolvingAll, setResolvingAll] = useState(false);
  const [sort, setSort] = useState<SortState<ConversationSortKey>>({
    key: "started",
    direction: "desc",
  });

  const sortedConversations = useMemo(
    () => sortItems(conversations, sort, getConversationSortValue),
    [conversations, sort],
  );

  function statusBadge(derivedStatus: string) {
    return (
      <span
        className={`inline-flex items-center rounded-full px-2.5 py-1 text-sm font-medium ring-1 ring-inset ${
          STATUS_STYLES[derivedStatus] ?? "bg-gray-50 text-gray-600 ring-gray-500/10"
        }`}
      >
        {translateConversationStatus(tLabels, derivedStatus)}
      </span>
    );
  }

  function categoryBadge(category: string | null) {
    if (!category) return null;
    const tKey = CATEGORY_T_KEY[category];
    const cls = CATEGORY_STYLES[category] ?? "bg-gray-50 text-gray-600";
    let label: string;
    try {
      label = tKey ? t(tKey as Parameters<typeof t>[0]) : category.replace(/_/g, " ");
    } catch {
      label = category.replace(/_/g, " ");
    }
    return (
      <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${cls}`}>
        <Tag className="h-3 w-3" />
        {label}
      </span>
    );
  }

  async function loadConversations() {
    setLoading(true);
    try {
      const data = await listAdminConversations();
      setConversations(data.items);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load conversations");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const data = await listAdminConversations();
        if (!cancelled) setConversations(data.items);
      } catch (err: unknown) {
        if (!cancelled) toast.error(err instanceof Error ? err.message : "Failed to load conversations");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  async function openConversation(id: string) {
    setDetailLoading(true);
    try {
      const data = await getAdminConversation(id);
      setSelected(data);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load conversation");
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleResolveAll() {
    const resolvable = conversations.filter(
      (c) => !["resolved", "escalated"].includes(c.derived_status),
    );
    if (resolvable.length === 0) return;
    setResolvingAll(true);
    const results = await Promise.allSettled(
      resolvable.map((c) => resolveConversation(c.id)),
    );
    const resolved = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.filter((r) => r.status === "rejected").length;
    if (failed === 0) {
      toast.success(t("resolveAllSuccess", { count: resolved }));
    } else {
      toast.warning(t("resolveAllPartial", { resolved, total: resolvable.length, failed }));
    }
    await loadConversations();
    setResolvingAll(false);
  }

  async function handleResolve(id: string) {
    setResolving(true);
    try {
      await resolveConversation(id);
      toast.success("Conversation marked as resolved");
      if (selected?.id === id) {
        setSelected((prev) => prev ? { ...prev, status: "resolved", derived_status: "resolved" } : null);
      }
      await loadConversations();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to resolve conversation");
    } finally {
      setResolving(false);
    }
  }

  // ---------- Detail view ----------
  if (selected) {
    const canResolve = !["resolved", "escalated"].includes(selected.derived_status);
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
              <ChevronLeft className="h-4 w-4 mr-1" /> {t("btnBack")}
            </Button>
            <div>
              <h2 className="text-xl font-semibold">{t("detailTitle")}</h2>
              <p className="text-sm text-muted-foreground">
                {new Date(selected.created_at).toLocaleString()} &bull;{" "}
                {statusBadge(selected.derived_status)}{" "}
                {categoryBadge(selected.category)}
              </p>
            </div>
          </div>
          {canResolve && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleResolve(selected.id)}
              disabled={resolving}
            >
              <CheckCircle className="h-4 w-4 mr-1" />
              {resolving ? t("btnResolving") : t("btnResolve")}
            </Button>
          )}
        </div>

        {selected.keywords.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selected.keywords.map((kw) => (
              <span
                key={kw}
                className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
              >
                {kw}
              </span>
            ))}
          </div>
        )}

        <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3 max-h-[calc(100vh-18rem)] overflow-y-auto">
          {selected.messages.length === 0 && (
            <p className="text-base text-muted-foreground text-center py-8">No messages yet.</p>
          )}
          {selected.messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-2 ${msg.role === "customer" ? "justify-end" : "justify-start"}`}
            >
              {msg.role !== "customer" && (
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                  {roleIcon(msg.role)}
                </div>
              )}
              <div
                className={`max-w-[75%] rounded-2xl px-4 py-3 text-base leading-relaxed ${
                  msg.role === "customer"
                    ? "bg-primary text-primary-foreground rounded-tr-sm"
                    : msg.role === "admin"
                    ? "bg-orange-50 border border-orange-200 rounded-tl-sm"
                    : "bg-background border border-border rounded-tl-sm"
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
                <p className="mt-0.5 text-sm opacity-50">
                  {new Date(msg.created_at).toLocaleTimeString()}
                </p>
              </div>
              {msg.role === "customer" && (
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground">
                  {roleIcon(msg.role)}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------- List view ----------
  const resolvableCount = conversations.filter(
    (c) => !["resolved", "escalated"].includes(c.derived_status),
  ).length;

  return (
    <div className="space-y-8 pb-12">
      <AdminPageHeader
        title="Customers"
        heroColor="#1a237e"
        description={t("subtitle")}
      />

      <AdminTabs
        active={pathname.startsWith("/admin/conversations") ? "conversations" : "customers"}
        onChange={(val) => router.push(val === "conversations" ? "/admin/conversations" : "/admin/customers")}
        items={[
          { value: "customers", label: tAdmin("nav.customers") },
          { value: "conversations", label: tAdmin("nav.conversations") },
        ]}
      />

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{t("title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        {resolvableCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleResolveAll}
            disabled={resolvingAll || loading}
            className="shrink-0"
          >
            {resolvingAll ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <CheckCircle className="h-4 w-4 mr-2" />
            )}
            {resolvingAll ? t("btnResolvingAll") : t("btnResolveAll")}
            <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium">
              {resolvableCount}
            </span>
          </Button>
        )}
      </div>

      <AdminTableShell>
        <Table style={{ tableLayout: "fixed" }}>
          <colgroup>
            <col style={{ width: "30%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "19%" }} />
            <col style={{ width: "12%" }} />
          </colgroup>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                label={t("colSession")}
                sortKey="session"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colStatus")}
                sortKey="status"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colCategory")}
                sortKey="category"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colMsgs")}
                sortKey="messages"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colStarted")}
                sortKey="started"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <TableHead className="text-right">{t("colActions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : conversations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              sortedConversations.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono text-xs break-all">
                    {c.session_id ?? c.id}
                  </TableCell>
                  <TableCell>{statusBadge(c.derived_status)}</TableCell>
                  <TableCell>{categoryBadge(c.category) ?? <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="text-sm text-muted-foreground text-center">
                    {c.message_count}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(c.created_at).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openConversation(c.id)}
                      disabled={detailLoading}
                      aria-label={t("btnView")}
                      title={t("btnView")}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </AdminTableShell>
    </div>
  );
}
