"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { listNotifications, markAllRead, markNotificationRead, getWsUrl } from "@/lib/api/client";

interface Notification {
  id: string;
  title: string | null;
  body: string | null;
  is_read: boolean;
  created_at: string;
}

export function NotificationBell() {
  const t = useTranslations("notifications");
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadNotifications() {
      try {
        const data = await listNotifications();
        setNotifications(data.items);
        setUnreadCount(data.unread_count);
      } catch {
        // notifications are non-critical
      }
    }

    async function connectWs() {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;

      const url = getWsUrl(session.access_token);
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "initial" || msg.type === "new") {
            setNotifications((prev) => {
              const incoming: Notification[] = msg.notifications ?? (msg.notification ? [msg.notification] : []);
              const ids = new Set(prev.map((n) => n.id));
              const merged = [...incoming.filter((n) => !ids.has(n.id)), ...prev];
              return merged;
            });
            setUnreadCount(msg.unread_count ?? 0);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => ws.close();
      ws.onclose = () => {
        // Reconnect after 5s if connection drops
        setTimeout(() => connectWs(), 5000);
      };
    }

    function handleClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    loadNotifications();
    connectWs();
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      wsRef.current?.close();
    };
  }, []);

  async function handleMarkAll() {
    setLoading(true);
    try {
      await markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  async function handleMarkOne(id: string) {
    try {
      await markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative flex items-center justify-center w-9 h-9 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        aria-label={t("ariaLabel")}
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-80 rounded-xl border border-border bg-background shadow-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="text-sm font-semibold">{t("title")}</span>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAll}
                disabled={loading}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                {t("markAllRead")}
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground text-center">
                {t("empty")}
              </p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 border-b border-border last:border-0 cursor-pointer hover:bg-muted/50 transition-colors ${
                    !n.is_read ? "bg-primary/5" : ""
                  }`}
                  onClick={() => !n.is_read && handleMarkOne(n.id)}
                >
                  <div className="flex items-start gap-2">
                    {!n.is_read && (
                      <span className="mt-1.5 flex-shrink-0 w-2 h-2 rounded-full bg-primary" />
                    )}
                    <div className={!n.is_read ? "" : "pl-4"}>
                      {n.title && (
                        <p className="text-sm font-medium leading-snug">{n.title}</p>
                      )}
                      {n.body && (
                        <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                          {n.body}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground/60 mt-1">
                        {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
