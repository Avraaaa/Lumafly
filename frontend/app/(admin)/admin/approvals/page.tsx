"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import {
  CheckCircle,
  ChevronDown,
  ChevronRight,
  XCircle,
  Loader2,
  MessageSquareText,
  Plus,
} from "lucide-react";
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
  critical: "bg-red-50 text-red-700 ring-red-600/20",
  high: "bg-orange-50 text-orange-700 ring-orange-600/20",
  normal: "bg-blue-50 text-blue-700 ring-blue-600/20",
  low: "bg-gray-50 text-gray-600 ring-gray-500/10",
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

function PriorityBadge({ priority }: { priority: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        PRIORITY_COLORS[priority] ?? PRIORITY_COLORS.normal
      }`}
    >
      {priority}
    </span>
  );
}

export default function ApprovalsPage() {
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

  useEffect(() => {
    async function run() {
      setLoading(true);
      try {
        const data = await listApprovals(statusFilter || undefined);
        setItems(data.items);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to load approvals");
      } finally {
        setLoading(false);
      }
    }
    queueMicrotask(run);
  }, [statusFilter, revision]);

  async function handleApprove(id: string) {
    setProcessing(id);
    try {
      await approveItem(id);
      toast.success("Item approved");
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to approve");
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
      toast.success("Item rejected");
      setRejectTarget(null);
      setRejectNotes("");
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to reject");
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
      toast.success(`Rejected ${pendingItems.length} items`);
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error("Failed to reject items");
    } finally {
      setProcessing(null);
    }
  }

  async function handleCreate() {
    let details: Record<string, unknown>;
    try {
      details = JSON.parse(createForm.details);
    } catch {
      toast.error("Details must be valid JSON");
      return;
    }
    try {
      await createApproval({ ...createForm, details });
      toast.success("Approval item created");
      setShowCreate(false);
      setCreateForm({ module: "general", action_type: "manual", summary: "", details: "{}", priority: "normal" });
      if (statusFilter === "pending") setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to create item");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Approval Queue</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Review and act on AI-generated recommendations
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowCreate((s) => !s)}>
          <Plus className="mr-2 h-4 w-4" /> Create Item
        </Button>
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="rounded-lg border border-border p-4 space-y-3 bg-muted/20">
          <h3 className="text-sm font-semibold">New Approval Item</h3>
          <div className="grid grid-cols-2 gap-3">
            <Input
              placeholder="Module (e.g. pricing)"
              value={createForm.module}
              onChange={(e) => setCreateForm((f) => ({ ...f, module: e.target.value }))}
            />
            <Input
              placeholder="Action type"
              value={createForm.action_type}
              onChange={(e) => setCreateForm((f) => ({ ...f, action_type: e.target.value }))}
            />
          </div>
          <Input
            placeholder="Summary"
            value={createForm.summary}
            onChange={(e) => setCreateForm((f) => ({ ...f, summary: e.target.value }))}
          />
          <Input
            placeholder='Details (JSON, e.g. {"note": "test"})'
            value={createForm.details}
            onChange={(e) => setCreateForm((f) => ({ ...f, details: e.target.value }))}
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleCreate} disabled={!createForm.summary}>
              Create
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex items-center justify-between">
        <div className="flex gap-2 text-sm">
        {["pending", "approved", "rejected"].map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-md capitalize transition-colors ${
              statusFilter === s
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {s}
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
            Reject All
          </Button>
        )}
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" />
              <SortableTableHead
                label="Summary"
                sortKey="summary"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Module"
                sortKey="module"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Priority"
                sortKey="priority"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Created"
                sortKey="created"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              {statusFilter !== "pending" && (
                <SortableTableHead
                  label="Decision"
                  sortKey="decision"
                  sort={sort}
                  onSort={(key) => setSort((current) => nextSort(current, key))}
                />
              )}
              {statusFilter === "pending" && (
                <TableHead className="text-right">Actions</TableHead>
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
                    ? "No pending items. The AI will add recommendations here as they're generated."
                    : `No ${statusFilter} items.`}
                </TableCell>
              </TableRow>
            ) : (
              sortedItems.map((item) => {
                const isExpanded = expandedIds.has(item.id);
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
                          aria-label={isExpanded ? "Collapse details" : "Expand details"}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <p className="font-medium text-sm truncate">{item.summary}</p>
                        <p className="text-xs text-muted-foreground">{item.action_type}</p>
                      </TableCell>
                      <TableCell className="text-sm">{item.module}</TableCell>
                      <TableCell>
                        <PriorityBadge priority={item.priority} />
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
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
                            <span className="text-muted-foreground">No reason provided</span>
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
                              title="Approve"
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
                              title="Reject"
                            >
                              <XCircle className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                    {isExpanded && (
                      <TableRow key={`${item.id}-details`} className="bg-muted/20">
                        <TableCell />
                        <TableCell colSpan={5}>
                          <div className="grid gap-4 py-3 lg:grid-cols-[0.8fr_1.2fr]">
                            <div className="space-y-3">
                              <div>
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                  Status
                                </p>
                                <p className="mt-1 text-sm capitalize">{item.status}</p>
                              </div>
                              {item.decision_notes ? (
                                <div>
                                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                    Decision Reason
                                  </p>
                                  <p className="mt-1 rounded-md border border-border bg-background p-3 text-sm">
                                    {item.decision_notes}
                                  </p>
                                </div>
                              ) : null}
                            </div>
                            <div>
                              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                Details
                              </p>
                              <pre className="mt-1 max-h-56 overflow-auto rounded-md border border-border bg-background p-3 text-xs text-muted-foreground">
                                {JSON.stringify(item.details, null, 2)}
                              </pre>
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
            <DialogTitle>Reject Recommendation</DialogTitle>
            <DialogDescription>
              Add a reason so this decision stays visible in the rejected list.
            </DialogDescription>
          </DialogHeader>
          {rejectTarget ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-sm font-medium">{rejectTarget.summary}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {rejectTarget.module} / {rejectTarget.action_type}
                </p>
              </div>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Reason
                </span>
                <textarea
                  value={rejectNotes}
                  onChange={(event) => setRejectNotes(event.target.value)}
                  rows={4}
                  placeholder="Why is this recommendation not right for now?"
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
              Cancel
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
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
