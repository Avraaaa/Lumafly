"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { ExternalLink, Plus, Trash2, Loader2 } from "lucide-react";
import Link from "next/link";
import { AdminPageHeader, AdminTabs, AdminDataPanel } from "@/components/admin/admin-ui";
import {
  getDocsSectionAction,
  updateDocsSettingsAction,
  updateDocsSectionAction,
} from "./actions";
import type { DocsSettings } from "@/lib/docs-access";
import type { TeamMember } from "@/components/docs/sections/TeamSection";

type Tab = "access" | "pitch" | "team" | "tech";

const PITCH_FIELDS: { key: string; label: string; rows: number }[] = [
  { key: "problem", label: "Problem", rows: 5 },
  { key: "solution", label: "Solution", rows: 5 },
  { key: "why_now", label: "Why Now", rows: 4 },
  { key: "market", label: "Market Opportunity", rows: 4 },
  { key: "business_model", label: "Business Model", rows: 4 },
  { key: "traction", label: "Traction", rows: 4 },
  { key: "competition", label: "Competition", rows: 4 },
  { key: "advantage", label: "Unique Advantages", rows: 5 },
  { key: "gtm", label: "Go-To-Market", rows: 4 },
  { key: "vision", label: "Vision", rows: 3 },
];

const TECH_FIELDS: { key: string; label: string; rows: number }[] = [
  { key: "overview", label: "Overview", rows: 4 },
  { key: "frontend", label: "Frontend Stack", rows: 3 },
  { key: "backend", label: "Backend Stack", rows: 3 },
  { key: "database", label: "Database", rows: 3 },
  { key: "ai", label: "AI / ML Layer", rows: 3 },
  { key: "infrastructure", label: "Infrastructure", rows: 3 },
  { key: "architecture", label: "Architecture Description", rows: 4 },
  { key: "api_endpoints", label: "API Endpoints Summary", rows: 5 },
];

function FieldTextarea({
  label,
  value,
  onChange,
  rows,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows: number;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold uppercase tracking-wider text-[#68727A]">
        {label}
      </label>
      <textarea
        className="w-full resize-none rounded-lg border border-[#D8DED5] bg-white px-4 py-3 text-sm leading-6 text-[#172033] outline-none transition-colors focus:border-[#2A5A7A] focus:ring-2 focus:ring-[#2A5A7A]/10"
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

// ── Access Control Tab ────────────────────────────────────────────────────────

function AccessTab() {
  const [settings, setSettings] = useState<DocsSettings>({
    is_public: true,
    start_at: "2026-06-10T00:00",
    end_at: "2026-06-14T23:59",
  });
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getDocsSectionAction("settings").then((s) => {
      if (s) {
        const v = s as DocsSettings;
        setSettings({
          is_public: v.is_public,
          start_at: v.start_at.slice(0, 16),
          end_at: v.end_at.slice(0, 16),
        });
      }
    });
  }, []);

  const save = () => {
    startTransition(async () => {
      try {
        await updateDocsSettingsAction({
          is_public: settings.is_public,
          start_at: new Date(settings.start_at).toISOString(),
          end_at: new Date(settings.end_at).toISOString(),
        });
        toast.success("Access settings saved");
      } catch {
        toast.error("Failed to save settings");
      }
    });
  };

  return (
    <div className="space-y-6 max-w-xl">
      <AdminDataPanel title="Visibility" description="Control whether /docs is publicly accessible">
        <div className="px-5 py-5 space-y-4">
          <label className="flex items-center gap-4 cursor-pointer">
            <div className="relative">
              <input
                type="checkbox"
                className="sr-only"
                checked={settings.is_public}
                onChange={(e) => setSettings((s) => ({ ...s, is_public: e.target.checked }))}
              />
              <div
                className={`h-6 w-11 rounded-full transition-colors ${
                  settings.is_public ? "bg-[#3F7A5B]" : "bg-[#C8D0C5]"
                }`}
              />
              <div
                className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  settings.is_public ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </div>
            <span className="text-sm font-medium text-[#172033]">
              {settings.is_public ? "Publicly accessible" : "Hidden (shows unavailable page)"}
            </span>
          </label>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#68727A]">
                Start Date & Time
              </label>
              <input
                type="datetime-local"
                className="w-full rounded-lg border border-[#D8DED5] bg-white px-4 py-2.5 text-sm text-[#172033] outline-none focus:border-[#2A5A7A]"
                value={settings.start_at}
                onChange={(e) => setSettings((s) => ({ ...s, start_at: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#68727A]">
                End Date & Time
              </label>
              <input
                type="datetime-local"
                className="w-full rounded-lg border border-[#D8DED5] bg-white px-4 py-2.5 text-sm text-[#172033] outline-none focus:border-[#2A5A7A]"
                value={settings.end_at}
                onChange={(e) => setSettings((s) => ({ ...s, end_at: e.target.value }))}
              />
            </div>
          </div>

          <p className="text-xs text-[#68727A]">
            /docs is only accessible when both visibility is ON <em>and</em> the current time falls within the date window.
          </p>
        </div>
      </AdminDataPanel>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={save}
          disabled={isPending}
          className="flex items-center gap-2 rounded-lg bg-[#172033] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#243352] disabled:opacity-60"
        >
          {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save Settings
        </button>

        <Link
          href="/docs"
          target="_blank"
          className="flex items-center gap-1.5 text-sm text-[#2A5A7A] hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Preview /docs
        </Link>
      </div>
    </div>
  );
}

// ── Pitch Deck Tab ────────────────────────────────────────────────────────────

function PitchTab() {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getDocsSectionAction("pitch").then((p) => {
      if (p) setFields(p as Record<string, string>);
    });
  }, []);

  const save = () => {
    startTransition(async () => {
      try {
        await updateDocsSectionAction("pitch", fields);
        toast.success("Pitch deck saved");
      } catch {
        toast.error("Failed to save pitch deck");
      }
    });
  };

  return (
    <div className="space-y-5 max-w-2xl">
      {PITCH_FIELDS.map(({ key, label, rows }) => (
        <FieldTextarea
          key={key}
          label={label}
          value={fields[key] ?? ""}
          onChange={(v) => setFields((f) => ({ ...f, [key]: v }))}
          rows={rows}
        />
      ))}

      <button
        type="button"
        onClick={save}
        disabled={isPending}
        className="flex items-center gap-2 rounded-lg bg-[#172033] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#243352] disabled:opacity-60"
      >
        {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Save Pitch Deck
      </button>
    </div>
  );
}

// ── Team Tab ──────────────────────────────────────────────────────────────────

function TeamTab() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getDocsSectionAction("team").then((t) => {
      const data = t as { members?: TeamMember[] } | null;
      if (data?.members) setMembers(data.members);
    });
  }, []);

  const addMember = () => {
    setMembers((m) => [
      ...m,
      { id: crypto.randomUUID(), name: "", role: "", email: "", avatar_url: "" },
    ]);
  };

  const updateMember = (id: string, field: keyof TeamMember, value: string) => {
    setMembers((m) => m.map((mem) => (mem.id === id ? { ...mem, [field]: value } : mem)));
  };

  const removeMember = (id: string) => {
    setMembers((m) => m.filter((mem) => mem.id !== id));
  };

  const save = () => {
    startTransition(async () => {
      try {
        await updateDocsSectionAction("team", { members });
        toast.success("Team saved");
      } catch {
        toast.error("Failed to save team");
      }
    });
  };

  return (
    <div className="space-y-4 max-w-2xl">
      {members.map((member) => (
        <div key={member.id} className="rounded-xl border border-[#D8DED5] bg-[#F5F7F2] p-5">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-sm font-semibold text-[#172033]">
              {member.name || "New Member"}
            </span>
            <button
              type="button"
              onClick={() => removeMember(member.id)}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#68727A] transition-colors hover:bg-[#F1DDE2] hover:text-[#8A2F45]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {(
              [
                { field: "name", label: "Full Name", type: "text" },
                { field: "role", label: "Role", type: "text" },
                { field: "email", label: "Email", type: "email" },
                { field: "avatar_url", label: "Avatar URL (optional)", type: "url" },
              ] as const
            ).map(({ field, label, type }) => (
              <div key={field} className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#68727A]">
                  {label}
                </label>
                <input
                  type={type}
                  value={(member[field] as string) ?? ""}
                  onChange={(e) => updateMember(member.id, field, e.target.value)}
                  className="w-full rounded-lg border border-[#D8DED5] bg-white px-3 py-2 text-sm text-[#172033] outline-none focus:border-[#2A5A7A]"
                />
              </div>
            ))}
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={addMember}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#C8D0C5] py-4 text-sm font-medium text-[#68727A] transition-colors hover:border-[#D5A24B] hover:text-[#A46F2A]"
      >
        <Plus className="h-4 w-4" />
        Add Team Member
      </button>

      <button
        type="button"
        onClick={save}
        disabled={isPending}
        className="flex items-center gap-2 rounded-lg bg-[#172033] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#243352] disabled:opacity-60"
      >
        {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Save Team
      </button>
    </div>
  );
}

// ── Tech & Roadmap Tab ────────────────────────────────────────────────────────

function TechTab() {
  const [tech, setTech] = useState<Record<string, string>>({});
  const [roadmap, setRoadmap] = useState<{ short_term: string[]; mid_term: string[]; long_term: string[] }>({
    short_term: [],
    mid_term: [],
    long_term: [],
  });
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    Promise.all([
      getDocsSectionAction("tech"),
      getDocsSectionAction("roadmap"),
    ]).then(([t, r]) => {
      if (t) setTech(t as Record<string, string>);
      if (r) setRoadmap(r as typeof roadmap);
    });
  }, []);

  const save = () => {
    startTransition(async () => {
      try {
        await Promise.all([
          updateDocsSectionAction("tech", tech),
          updateDocsSectionAction("roadmap", roadmap),
        ]);
        toast.success("Tech & roadmap saved");
      } catch {
        toast.error("Failed to save");
      }
    });
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <h3 className="text-sm font-semibold text-[#172033]">Technology Stack</h3>
      {TECH_FIELDS.map(({ key, label, rows }) => (
        <FieldTextarea
          key={key}
          label={label}
          value={tech[key] ?? ""}
          onChange={(v) => setTech((f) => ({ ...f, [key]: v }))}
          rows={rows}
        />
      ))}

      <h3 className="pt-4 text-sm font-semibold text-[#172033]">Roadmap</h3>
      {(
        [
          { key: "short_term" as const, label: "Short-term (Now → 3 months)" },
          { key: "mid_term" as const, label: "Mid-term (3 → 12 months)" },
          { key: "long_term" as const, label: "Long-term (12 → 36 months)" },
        ] as const
      ).map(({ key, label }) => (
        <FieldTextarea
          key={key}
          label={label}
          value={(roadmap[key] ?? []).join("\n")}
          onChange={(v) =>
            setRoadmap((r) => ({ ...r, [key]: v.split("\n").filter(Boolean) }))
          }
          rows={5}
        />
      ))}
      <p className="text-xs text-[#68727A]">Enter one roadmap item per line.</p>

      <button
        type="button"
        onClick={save}
        disabled={isPending}
        className="flex items-center gap-2 rounded-lg bg-[#172033] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#243352] disabled:opacity-60"
      >
        {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        Save Tech & Roadmap
      </button>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AdminDocsPage() {
  const [tab, setTab] = useState<Tab>("access");

  return (
    <div className="space-y-7 pb-12">
      <AdminPageHeader
        title="Docs & Pitch Deck"
        heroColor="#243352"
        description="Control public documentation visibility and edit all pitch deck content."
      />

      <AdminTabs
        active={tab}
        onChange={(v) => setTab(v as Tab)}
        items={[
          { value: "access", label: "Access Control" },
          { value: "pitch", label: "Pitch Deck" },
          { value: "team", label: "Team" },
          { value: "tech", label: "Tech & Roadmap" },
        ]}
      />

      <div className="flex justify-end rounded-xl border border-border bg-white p-4 shadow-sm">
        <Link
          href="/docs"
          target="_blank"
          className="flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-[#172033] transition-colors hover:bg-[#F5F7F2]"
        >
          <ExternalLink className="h-4 w-4" />
          View /docs
        </Link>
      </div>

      <div className="pt-2">
        {tab === "access" && <AccessTab />}
        {tab === "pitch" && <PitchTab />}
        {tab === "team" && <TeamTab />}
        {tab === "tech" && <TechTab />}
      </div>
    </div>
  );
}
