"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { BellRing, Check, ExternalLink, Mail, MessageCircle, Monitor, Plus, Send, Smartphone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  createNotificationContact,
  getEmailStatus,
  getVapidPublicKey,
  listNotificationContacts,
  listNotificationDeliveries,
  listNotificationPreferences,
  type NotificationChannel,
  type NotificationContact,
  type NotificationDelivery,
  type NotificationEventType,
  type NotificationPreference,
  sendDailyBusinessSummary,
  sendTestNotification,
  subscribeBrowserPush,
  upsertNotificationPreference,
} from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  translateDeliveryStatus,
  translateNotificationChannel,
  translateNotificationEvent,
} from "@/lib/i18n-labels";
import { formatDateTime } from "@/lib/locale-utils";

const EVENTS: NotificationEventType[] = [
  "low_stock",
  "out_of_stock",
  "expiry_alert",
  "campaign_underperforming",
  "pricing_suggestion_ready",
  "inventory_suggestion_ready",
  "approval_pending",
  "order_paid",
  "customer_escalation",
  "daily_business_summary",
];

const CHANNELS: Array<{ key: NotificationChannel; icon: ReactNode }> = [
  { key: "websocket", icon: <Monitor className="h-4 w-4" /> },
  { key: "browser_push", icon: <BellRing className="h-4 w-4" /> },
  { key: "email", icon: <Mail className="h-4 w-4" /> },
  { key: "whatsapp_manual", icon: <MessageCircle className="h-4 w-4" /> },
];

export default function NotificationsSettingsPage() {
  const t = useTranslations("adminNotifications");
  const tLabels = useTranslations("labels");
  const locale = useLocale();
  const [contacts, setContacts] = useState<NotificationContact[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreference[]>([]);
  const [deliveries, setDeliveries] = useState<NotificationDelivery[]>([]);
  const [vapidKey, setVapidKey] = useState<string | null>(null);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [contactType, setContactType] = useState<"email" | "phone">("email");
  const [contactValue, setContactValue] = useState("");
  const [contactLabel, setContactLabel] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const preferenceMap = useMemo(() => {
    const map = new Map<string, NotificationPreference>();
    for (const pref of preferences) {
      map.set(`${pref.event_type}:${pref.channel}`, pref);
    }
    return map;
  }, [preferences]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [contactsData, preferencesData, deliveriesData, vapidData, emailStatusData] = await Promise.all([
        listNotificationContacts(),
        listNotificationPreferences(),
        listNotificationDeliveries(),
        getVapidPublicKey(),
        getEmailStatus(),
      ]);
      setContacts(contactsData.items);
      setPreferences(preferencesData.items);
      setDeliveries(deliveriesData.items);
      setVapidKey(vapidData.public_key);
      setEmailConfigured(emailStatusData.configured);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function addContact() {
    if (!contactValue.trim()) return;
    setBusy("contact");
    try {
      const created = await createNotificationContact({
        contact_type: contactType,
        contact_value: contactValue.trim(),
        label: contactLabel.trim() || null,
      });
      setContacts((current) => [created, ...current]);
      setContactValue("");
      setContactLabel("");
      setMessage(t("contactSaved"));
    } finally {
      setBusy(null);
    }
  }

  async function togglePreference(eventType: NotificationEventType, channel: NotificationChannel) {
    const key = `${eventType}:${channel}`;
    const current = preferenceMap.get(key);
    const nextEnabled = !(current?.enabled ?? true);
    setBusy(key);
    try {
      const saved = await upsertNotificationPreference({
        event_type: eventType,
        channel,
        enabled: nextEnabled,
        quiet_hours_start: current?.quiet_hours_start ?? null,
        quiet_hours_end: current?.quiet_hours_end ?? null,
        locale: current?.locale ?? locale,
      });
      setPreferences((items) => {
        const filtered = items.filter((item) => item.id !== saved.id && `${item.event_type}:${item.channel}` !== key);
        return [...filtered, saved];
      });
    } catch {
      setMessage(t("toggleFailed"));
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function enablePush() {
    setBusy("push");
    try {
      if (!vapidKey) {
        setMessage(t("vapidMissing"));
        return;
      }
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setMessage(t("pushUnsupported"));
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage(t("pushPermissionDenied"));
        return;
      }
      const registration = await navigator.serviceWorker.register("/cloudcamp-push-sw.js");
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      await subscribeBrowserPush(subscription);
      setMessage(t("pushEnabled"));
    } finally {
      setBusy(null);
    }
  }

  async function triggerTest() {
    setBusy("test");
    try {
      await sendTestNotification();
      const data = await listNotificationDeliveries();
      setDeliveries(data.items);
      setMessage(t("testQueued"));
    } finally {
      setBusy(null);
    }
  }

  async function triggerDailySummary() {
    setBusy("daily");
    try {
      await sendDailyBusinessSummary();
      const data = await listNotificationDeliveries();
      setDeliveries(data.items);
      setMessage(t("dailyQueued"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-normal">{t("title")}</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            {t("subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={enablePush} disabled={busy === "push"}>
            <Smartphone className="h-4 w-4" />
            {t("enablePush")}
          </Button>
          <Button type="button" variant="outline" onClick={triggerDailySummary} disabled={busy === "daily"}>
            <Send className="h-4 w-4" />
            {t("dailySummary")}
          </Button>
          <Button type="button" onClick={triggerTest} disabled={busy === "test"}>
            <BellRing className="h-4 w-4" />
            {t("test")}
          </Button>
        </div>
      </div>

      {emailConfigured === false && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          {t("emailNotConfigured")}
        </div>
      )}

      {message && (
        <div className="rounded-md border border-border bg-muted px-4 py-3 text-sm text-foreground">
          {message}
        </div>
      )}

      <section className="grid gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="rounded-md border border-border bg-background p-4">
          <h2 className="text-base font-semibold">{t("contacts")}</h2>
          <div className="mt-4 grid gap-3">
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant={contactType === "email" ? "default" : "outline"} onClick={() => setContactType("email")}>
                <Mail className="h-4 w-4" />
                {t("email")}
              </Button>
              <Button type="button" variant={contactType === "phone" ? "default" : "outline"} onClick={() => setContactType("phone")}>
                <MessageCircle className="h-4 w-4" />
                {t("phone")}
              </Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact-label">{t("label")}</Label>
              <Input id="contact-label" value={contactLabel} onChange={(event) => setContactLabel(event.target.value)} placeholder={t("labelPlaceholder")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact-value">{t("contact")}</Label>
              <Input id="contact-value" value={contactValue} onChange={(event) => setContactValue(event.target.value)} placeholder={contactType === "email" ? "owner@example.com" : "+8801..."} />
            </div>
            <Button type="button" onClick={addContact} disabled={busy === "contact"}>
              <Plus className="h-4 w-4" />
              {t("addContact")}
            </Button>
          </div>

          <div className="mt-5 space-y-2">
            {contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noContacts")}</p>
            ) : contacts.map((contact) => (
              <div key={contact.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{contact.contact_value}</p>
                  <p className="text-xs text-muted-foreground">{contact.label || contact.contact_type}</p>
                </div>
                {contact.opt_out ? <Badge variant="secondary">{t("optedOut")}</Badge> : <Badge variant="outline">{t("active")}</Badge>}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-md border border-border bg-background p-4">
          <h2 className="text-base font-semibold">{t("eventPreferences")}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">{t("event")}</th>
                  {CHANNELS.map((channel) => (
                    <th key={channel.key} className="px-2 py-2 font-medium">
                      <span className="inline-flex items-center gap-2">{channel.icon}{translateNotificationChannel(tLabels, channel.key)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {EVENTS.map((eventType) => (
                  <tr key={eventType} className="border-b border-border last:border-0">
                    <td className="py-2 pr-4 font-medium">{translateNotificationEvent(tLabels, eventType)}</td>
                    {CHANNELS.map((channel) => {
                      const pref = preferenceMap.get(`${eventType}:${channel.key}`);
                      const enabled = pref?.enabled ?? true;
                      const channelLabel = translateNotificationChannel(tLabels, channel.key);
                      const eventLabel = translateNotificationEvent(tLabels, eventType);
                      return (
                        <td key={channel.key} className="px-2 py-2">
                          <Button
                            type="button"
                            variant={enabled ? "default" : "outline"}
                            size="sm"
                            className="h-8 w-10 px-0"
                            aria-label={t(enabled ? "disablePreference" : "enablePreference", {
                              channel: channelLabel,
                              event: eventLabel,
                            })}
                            disabled={busy === `${eventType}:${channel.key}`}
                            onClick={() => togglePreference(eventType, channel.key)}
                          >
                            {enabled ? <Check className="h-4 w-4" /> : <span className="h-4 w-4" />}
                          </Button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="rounded-md border border-border bg-background p-4">
        <h2 className="text-base font-semibold">{t("recentDeliveries")}</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-4 font-medium">{t("time")}</th>
                <th className="px-2 py-2 font-medium">{t("channel")}</th>
                <th className="px-2 py-2 font-medium">{t("status")}</th>
                <th className="px-2 py-2 font-medium">{t("contact")}</th>
                <th className="px-2 py-2 font-medium">{t("reason")}</th>
                <th className="px-2 py-2 font-medium">{t("action")}</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-muted-foreground">
                    {loading ? t("loadingDeliveries") : t("noDeliveries")}
                  </td>
                </tr>
              ) : deliveries.map((delivery) => (
                <tr key={delivery.id} className="border-b border-border last:border-0">
                  <td className="py-2 pr-4 text-muted-foreground">{formatDateTime(delivery.created_at, locale)}</td>
                  <td className="px-2 py-2">{translateNotificationChannel(tLabels, delivery.channel)}</td>
                  <td className="px-2 py-2"><DeliveryBadge status={delivery.status} /></td>
                  <td className="max-w-[220px] truncate px-2 py-2">{delivery.contact_value || t("dashboardUser")}</td>
                  <td className="max-w-[320px] truncate px-2 py-2 text-muted-foreground">{delivery.failure_reason || t("done")}</td>
                  <td className="px-2 py-2">
                    {delivery.manual_url ? (
                      <a href={delivery.manual_url} target="_blank" rel="noreferrer">
                        <Button type="button" size="sm" variant="outline">
                          <ExternalLink className="h-4 w-4" />
                          {t("sendWhatsApp")}
                        </Button>
                      </a>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function DeliveryBadge({ status }: { status: NotificationDelivery["status"] }) {
  const tLabels = useTranslations("labels");
  const label = translateDeliveryStatus(tLabels, status);
  if (status === "sent") return <Badge>{label}</Badge>;
  if (status === "manual_action_required") return <Badge variant="secondary">{label}</Badge>;
  if (status === "failed") return <Badge variant="destructive">{label}</Badge>;
  return <Badge variant="outline">{label}</Badge>;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
