"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle,
  XCircle,
  Loader2,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  const [createForm, setCreateForm] = useState({
    module: "general",
    action_type: "manual",
    summary: "",
    details: "{}",
    priority: "normal",
  });
  const [revision, setRevision] = useState(0);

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
    run();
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

  async function handleReject(id: string) {
    const notes = prompt("Rejection reason (optional):");
    setProcessing(id);
    try {
      await rejectItem(id, notes ?? undefined);
      toast.success("Item rejected");
      setRevision((v) => v + 1);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to reject");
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

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Summary</TableHead>
              <TableHead>Module</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Created</TableHead>
              {statusFilter === "pending" && (
                <TableHead className="text-right">Actions</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  {statusFilter === "pending"
                    ? "No pending items. The AI will add recommendations here as they're generated."
                    : `No ${statusFilter} items.`}
                </TableCell>
              </TableRow>
            ) : (
              items.map((item) => (
                <TableRow key={item.id}>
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
                          onClick={() => handleReject(item.id)}
                          disabled={processing === item.id}
                          title="Reject"
                        >
                          <XCircle className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
