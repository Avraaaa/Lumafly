"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import {
  CheckCircle,
  ChevronDown,
  ChevronRight,
  XCircle,
  Loader2,
  MessageSquareText,
  Plus,
} from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { AdminPageHeader, AdminTabs } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  listApprovals,
  approveItem,
  rejectItem,
  createApproval,
} from "@/lib/api/client";
import { toast } from "sonner";
import { localizeActionSummary, localizeActionType, localizePriority, localizeModule } from "@/lib/actionLocalize";
import { ApprovalDetailsRenderer } from "@/components/admin/ApprovalDetailsRenderer";
import type { ActionLocale } from "@/lib/actionLocalize";
import { translateApprovalStatus } from "@/lib/i18n-labels";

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

const PRIORITY_COLORS: Record<string, string> = {
  critical: "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
  high: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  normal: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  low: "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
};

const MODULE_COLORS: Record<string, string> = {
  pricing: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  marketing: "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  inventory: "bg-[#E6EEE7] text-[#2F6B4F] ring-[#2F6B4F]/20",
  finance: "bg-[#F2E7D2] text-[#8A5A1F] ring-[#8A5A1F]/20",
  orders: "bg-[#F1DDE2] text-[#8A2F45] ring-[#8A2F45]/20",
  customers: "bg-[#E3EDF3] text-[#2A5A7A] ring-[#2A5A7A]/20",
  general: "bg-[#ECEEF0] text-[#5F6670] ring-[#5F6670]/20",
};

const PRIORITY_RANK: Record<string, number> = {
  low: 1,
  normal: 2,
  high: 3,
  critical: 4,
};

type ApprovalSortKey = "summary" | "module" | "priority" | "created" | "decision";

function getApprovalSortValue(item: ApprovalItem, key: ApprovalSortKey): SortValue {
  const values: Record<ApprovalSortKey, SortValue> = {
    summary: item.summary,
    module: item.module,
    priority: PRIORITY_RANK[item.priority] ?? 0,
    created: new Date(item.created_at),
    decision: item.decision_notes || item.decided_at || "",
  };
  return values[key];
}

function PriorityBadge({ priority, label }: { priority: string; label: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        PRIORITY_COLORS[priority] ?? PRIORITY_COLORS.normal
      }`}
    >
      {label}
    </span>
  );
}

function ModuleBadge({ module, label }: { module: string; label: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        MODULE_COLORS[module] ?? MODULE_COLORS.general
      }`}
    >
      {label}
    </span>
  );
}

export default function ApprovalsPage() {
  const t = useTranslations("adminApprovals");
  const tCommon = useTranslations("common");
  const tLabels = useTranslations("labels");
  const tAdmin = useTranslations("admin");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const actionLocale = (locale === "bn" ? "bn" : "en") as ActionLocale;

  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [processing, setProcessing] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<ApprovalItem | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<SortState<ApprovalSortKey>>({
    key: "created",
    direction: "desc",
  });
  const [createForm, setCreateForm] = useState({
    module: "general",
    action_type: "manual",
    summary: "",
    details: "{}",
    priority: "normal",
  });
  const [revision, setRevision] = useState(0);

  const sortedItems = useMemo(
    () => sortItems(items, sort, getApprovalSortValue),
    [items, sort],
  );

  const STATUS_FILTERS = [
    { key: "pending", label: t("filterPending") },
    { key: "approved", label: t("filterApproved") },
    { key: "rejected", label: t("filterRejected") },
  ];

  useEffect(() => {
    async function run() {
      setLoading(true);
      try {
        const data = await listApprovals(statusFilter || undefined);
        setItems(data.items);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : tCommon("noResults"));
      } finally {
        setLoading(false);
      }
    }
    queueMicrotask(run);
  }, [statusFilter, revision, tCommon]);

  async function handleApprove(id: string) {
    setProcessing(id);
    try {
      await approveItem(id);
      toast.success(t("approveSuccess"));
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("approveFailed"));
    } finally {
      setProcessing(null);
    }
  }

  function openRejectDialog(item: ApprovalItem) {
    setRejectTarget(item);
    setRejectNotes("");
  }

  async function handleReject() {
    if (!rejectTarget) return;
    const id = rejectTarget.id;
    setProcessing(id);
    try {
      await rejectItem(id, rejectNotes.trim() || undefined);
      toast.success(t("rejectSuccess"));
      setRejectTarget(null);
      setRejectNotes("");
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("rejectFailed"));
    } finally {
      setProcessing(null);
    }
  }

  function toggleExpanded(id: string) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function handleRejectAll() {
    const pendingItems = items.filter(i => i.status === "pending");
    if (pendingItems.length === 0) return;

    setProcessing("all");
    try {
      await Promise.allSettled(pendingItems.map(i => rejectItem(i.id, "Bulk rejected")));
      toast.success(t("rejectAllSuccess", { count: pendingItems.length }));
      setRevision((v) => v + 1);
    } catch {
      toast.error(t("rejectAllFailed"));
    } finally {
      setProcessing(null);
    }
  }

  async function handleCreate() {
    let details: Record<string, unknown>;
    try {
      details = JSON.parse(createForm.details);
    } catch {
      toast.error(t("detailsInvalidJson"));
      return;
    }
    try {
      await createApproval({ ...createForm, details });
      toast.success(t("createSuccess"));
      setShowCreate(false);
      setCreateForm({ module: "general", action_type: "manual", summary: "", details: "{}", priority: "normal" });
      if (statusFilter === "pending") setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("createFailed"));
    }
  }

  return (
    <div className="space-y-7 pb-12">
      <AdminPageHeader
        title="Overview"
        heroColor="#1a237e"
        description={t("subtitle")}
        actions={
          <div className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-white backdrop-blur-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/65">
              {t("title")}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {loading ? "..." : items.length}
            </p>
          </div>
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

      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{t("title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowCreate((s) => !s)}>
          <Plus className="mr-2 h-4 w-4" /> {t("createItem")}
        </Button>
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="rounded-lg border border-border p-4 space-y-3 bg-muted/20">
          <h3 className="text-sm font-semibold">{t("newItemTitle")}</h3>
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder={t("modulePlaceholder")}
              value={createForm.module}
              onChange={(e) => setCreateForm((f) => ({ ...f, module: e.target.value }))}
            />
            <Input
              placeholder={t("actionTypePlaceholder")}
              value={createForm.action_type}
              onChange={(e) => setCreateForm((f) => ({ ...f, action_type: e.target.value }))}
            />
          </div>
          <Input
            placeholder={t("summaryPlaceholder")}
            value={createForm.summary}
            onChange={(e) => setCreateForm((f) => ({ ...f, summary: e.target.value }))}
          />
          <Input
            placeholder={t("detailsPlaceholder")}
            value={createForm.details}
            onChange={(e) => setCreateForm((f) => ({ ...f, details: e.target.value }))}
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleCreate} disabled={!createForm.summary}>
              {tCommon("create")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowCreate(false)}>
              {tCommon("cancel")}
            </Button>
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex items-center justify-between">
        <div className="flex gap-2 text-sm">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.key}
              onClick={() => setStatusFilter(s.key)}
              className={`px-3 py-1.5 rounded-md capitalize transition-colors ${
                statusFilter === s.key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        {statusFilter === "pending" && items.filter(i => i.status === "pending").length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleRejectAll}
            disabled={processing !== null}
            className="text-destructive hover:text-destructive hover:bg-destructive/10"
          >
            {processing === "all" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <XCircle className="mr-2 h-4 w-4" />
            )}
            {t("rejectAll")}
          </Button>
        )}
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" />
              <SortableTableHead
                label={t("colSummary")}
                sortKey="summary"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colModule")}
                sortKey="module"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colPriority")}
                sortKey="priority"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label={t("colCreated")}
                sortKey="created"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              {statusFilter !== "pending" && (
                <SortableTableHead
                  label={t("colDecision")}
                  sortKey="decision"
                  sort={sort}
                  onSort={(key) => setSort((current) => nextSort(current, key))}
                />
              )}
              {statusFilter === "pending" && (
                <TableHead className="text-right">{t("colActions")}</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  {statusFilter === "pending"
                    ? t("emptyPending")
                    : t("emptyFiltered", { status: translateApprovalStatus(tLabels, statusFilter) })}
                </TableCell>
              </TableRow>
            ) : (
              sortedItems.map((item) => {
                const isExpanded = expandedIds.has(item.id);
                const localizedSummary = localizeActionSummary(
                  item.module,
                  item.action_type,
                  item.summary,
                  item.details as Record<string, unknown> | null,
                  actionLocale,
                );
                return (
                  <Fragment key={item.id}>
                    <TableRow
                      className="cursor-default"
                      onDoubleClick={() => toggleExpanded(item.id)}
                    >
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => toggleExpanded(item.id)}
                          aria-label={isExpanded ? t("collapseDetails") : t("expandDetails")}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <p className="font-medium text-sm truncate">{localizedSummary}</p>
                        <p className="text-xs text-muted-foreground">{localizeActionType(item.action_type, actionLocale)}</p>
                      </TableCell>
                      <TableCell>
                        <ModuleBadge module={item.module} label={localizeModule(item.module, actionLocale)} />
                      </TableCell>
                      <TableCell>
                        <PriorityBadge priority={item.priority} label={localizePriority(item.priority, actionLocale)} />
                      </TableCell>
                      <TableCell className="text-sm font-medium tabular-nums text-[#172033]">
                        {new Date(item.created_at).toLocaleDateString()}
                      </TableCell>
                      {statusFilter !== "pending" && (
                        <TableCell className="max-w-sm text-sm">
                          {item.decision_notes ? (
                            <div className="flex items-start gap-2 rounded-md bg-muted/40 px-3 py-2 text-muted-foreground">
                              <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span className="line-clamp-2">{item.decision_notes}</span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">{t("noReasonProvided")}</span>
                          )}
                        </TableCell>
                      )}
                      {statusFilter === "pending" && (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleApprove(item.id)}
                              disabled={processing === item.id}
                              title={t("approveTitle")}
                            >
                              {processing === item.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <CheckCircle className="h-4 w-4 text-green-600" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openRejectDialog(item)}
                              disabled={processing === item.id}
                              title={t("rejectTitle")}
                            >
                              <XCircle className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                    {isExpanded && (
                      <TableRow key={`${item.id}-details`} className="bg-muted/20">
                        <TableCell colSpan={6} className="p-0">
                          <div className="w-full px-6 py-5">
                            <div className="w-full min-w-0 rounded-xl border bg-card p-5 shadow-sm space-y-5" style={{ maxWidth: "min(1100px, calc(100vw - 48px))" }}>
                              {/* Compact meta strip: status + decision notes */}
                              <div className="flex flex-wrap gap-6">
                                <div>
                                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                    {t("detailStatus")}
                                  </p>
                                  <p className="mt-1 text-sm capitalize">{translateApprovalStatus(tLabels, item.status)}</p>
                                </div>
                                {item.decision_notes && (
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                      {t("detailDecisionReason")}
                                    </p>
                                    <p className="mt-1 break-words text-sm text-foreground/80">{item.decision_notes}</p>
                                  </div>
                                )}
                              </div>
                              {/* Human-friendly details renderer */}
                              <ApprovalDetailsRenderer
                                module={item.module}
                                actionType={item.action_type}
                                details={item.details}
                              />
                            </div>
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

      <Dialog open={rejectTarget !== null} onOpenChange={(open) => {
        if (!open) {
          setRejectTarget(null);
          setRejectNotes("");
        }
      }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("rejectDialogTitle")}</DialogTitle>
            <DialogDescription>{t("rejectDialogDescription")}</DialogDescription>
          </DialogHeader>
          {rejectTarget ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-sm font-medium">{localizeActionSummary(rejectTarget.module, rejectTarget.action_type, rejectTarget.summary, rejectTarget.details as Record<string, unknown> | null, actionLocale)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {localizeModule(rejectTarget.module, actionLocale)} / {localizeActionType(rejectTarget.action_type, actionLocale)}
                </p>
              </div>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("rejectReasonLabel")}
                </span>
                <textarea
                  value={rejectNotes}
                  onChange={(event) => setRejectNotes(event.target.value)}
                  rows={4}
                  placeholder={t("rejectReasonPlaceholder")}
                  className="min-h-28 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-ring focus:ring-3 focus:ring-ring/50"
                />
              </label>
            </div>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRejectTarget(null);
                setRejectNotes("");
              }}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={!rejectTarget || processing === rejectTarget.id}
            >
              {rejectTarget && processing === rejectTarget.id ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <XCircle className="mr-1 h-4 w-4" />
              )}
              {t("rejectButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
