"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Check, Mail, Monitor, Plus, Send, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  createNotificationContact,
  deleteNotificationContact,
  getEmailStatus,
  listNotificationContacts,
  listNotificationPreferences,
  type NotificationChannel,
  type NotificationContact,
  type NotificationEventType,
  type NotificationPreference,
  sendDailyBusinessSummary,
  upsertNotificationPreference,
} from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  translateNotificationChannel,
  translateNotificationEvent,
} from "@/lib/i18n-labels";
import { AdminPageHeader } from "@/components/admin/admin-ui";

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
  { key: "email", icon: <Mail className="h-4 w-4" /> },
];

export default function NotificationsSettingsPage() {
  const t = useTranslations("adminNotifications");
  const tLabels = useTranslations("labels");
  const [contacts, setContacts] = useState<NotificationContact[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreference[]>([]);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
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
      const [contactsData, preferencesData, emailStatusData] = await Promise.all([
        listNotificationContacts(),
        listNotificationPreferences(),
        getEmailStatus(),
      ]);
      setContacts(contactsData.items);
      setPreferences(preferencesData.items);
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
        contact_type: "email",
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

  async function removeContact(contact: NotificationContact) {
    setBusy(`contact:${contact.id}`);
    try {
      await deleteNotificationContact(contact.id);
      setContacts((current) => current.filter((item) => item.id !== contact.id));
      setMessage(t("contactDeleted"));
    } catch {
      setMessage(t("contactDeleteFailed"));
      await load();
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
        locale: current?.locale ?? "en",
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

  async function triggerDailySummary() {
    setBusy("daily");
    try {
      await sendDailyBusinessSummary();
      setMessage(t("dailyQueued"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={t("title")}
        heroColor="#1a237e"
        description={t("subtitle")}
      />

      <div className="flex flex-wrap justify-end gap-2 rounded-xl border border-border bg-white p-4 shadow-sm">
        <Button type="button" variant="outline" onClick={triggerDailySummary} disabled={busy === "daily"}>
          <Send className="h-4 w-4" />
          {t("dailySummary")}
        </Button>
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
            <div className="space-y-2">
              <Label htmlFor="contact-label">{t("label")}</Label>
              <Input id="contact-label" value={contactLabel} onChange={(event) => setContactLabel(event.target.value)} placeholder={t("labelPlaceholder")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact-value">{t("contact")}</Label>
              <Input id="contact-value" value={contactValue} onChange={(event) => setContactValue(event.target.value)} placeholder="owner@example.com" />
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
                <div className="flex shrink-0 items-center gap-2">
                  {contact.opt_out ? <Badge variant="secondary">{t("optedOut")}</Badge> : <Badge variant="outline">{t("active")}</Badge>}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive"
                    disabled={busy === `contact:${contact.id}`}
                    onClick={() => removeContact(contact)}
                    aria-label={t("deleteContactAria", { contact: contact.contact_value })}
                    title={t("deleteContact")}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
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

    </div>
  );
}

