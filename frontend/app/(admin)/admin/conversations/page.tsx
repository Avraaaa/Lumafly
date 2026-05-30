"use client";

import { useEffect, useMemo, useState } from "react";
import { Bot, User, ShieldCheck, Loader2, ChevronLeft } from "lucide-react";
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
import { listAdminConversations, getAdminConversation } from "@/lib/api/client";
import { toast } from "sonner";

interface ConversationSummary {
  id: string;
  session_id: string;
  status: string;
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

type ConversationSortKey = "session" | "status" | "started";

function getConversationSortValue(
  conversation: ConversationSummary,
  key: ConversationSortKey,
): SortValue {
  const values: Record<ConversationSortKey, SortValue> = {
    session: conversation.session_id || conversation.id,
    status: conversation.status,
    started: new Date(conversation.created_at),
  };
  return values[key];
}

function statusBadge(status: string) {
  const map: Record<string, string> = {
    active: "bg-green-50 text-green-700 ring-green-600/20",
    resolved: "bg-gray-50 text-gray-600 ring-gray-500/10",
    escalated: "bg-orange-50 text-orange-700 ring-orange-600/20",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        map[status] ?? "bg-gray-50 text-gray-600 ring-gray-500/10"
      }`}
    >
      {status}
    </span>
  );
}

function roleIcon(role: string) {
  if (role === "customer") return <User className="h-3.5 w-3.5" />;
  if (role === "admin") return <ShieldCheck className="h-3.5 w-3.5" />;
  return <Bot className="h-3.5 w-3.5" />;
}

export default function ConversationsPage() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sort, setSort] = useState<SortState<ConversationSortKey>>({
    key: "started",
    direction: "desc",
  });

  const sortedConversations = useMemo(
    () => sortItems(conversations, sort, getConversationSortValue),
    [conversations, sort],
  );

  useEffect(() => {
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
    loadConversations();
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

  if (selected) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
            <ChevronLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <div>
            <h2 className="text-xl font-semibold">Conversation</h2>
            <p className="text-xs text-muted-foreground">
              {new Date(selected.created_at).toLocaleString()} &bull;{" "}
              {statusBadge(selected.status)}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3 max-h-[calc(100vh-14rem)] overflow-y-auto">
          {selected.messages.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No messages yet.</p>
          )}
          {selected.messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-2 ${msg.role === "customer" ? "justify-end" : "justify-start"}`}
            >
              {msg.role !== "customer" && (
                <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                  {roleIcon(msg.role)}
                </div>
              )}
              <div
                className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                  msg.role === "customer"
                    ? "bg-primary text-primary-foreground rounded-tr-sm"
                    : msg.role === "admin"
                    ? "bg-orange-50 border border-orange-200 rounded-tl-sm"
                    : "bg-background border border-border rounded-tl-sm"
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>
                <p className="mt-0.5 text-xs opacity-50">
                  {new Date(msg.created_at).toLocaleTimeString()}
                </p>
              </div>
              {msg.role === "customer" && (
                <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary flex items-center justify-center text-primary-foreground">
                  {roleIcon(msg.role)}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Customer Conversations</h2>
        <p className="text-sm text-muted-foreground mt-1">
          View all chat conversations from your public store
        </p>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead
                label="Session"
                sortKey="session"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Status"
                sortKey="status"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <SortableTableHead
                label="Started"
                sortKey="started"
                sort={sort}
                onSort={(key) => setSort((current) => nextSort(current, key))}
              />
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : conversations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  No conversations yet. The chat widget on your public store will create them.
                </TableCell>
              </TableRow>
            ) : (
              sortedConversations.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono text-xs">
                    {c.session_id?.slice(0, 8) ?? c.id.slice(0, 8)}…
                  </TableCell>
                  <TableCell>{statusBadge(c.status)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {new Date(c.created_at).toLocaleString()}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openConversation(c.id)}
                      disabled={detailLoading}
                    >
                      View
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
