"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  type CompetitorProduct,
  type PlatformStatus,
  type ScrapeJob,
  getScraperStatus,
  listCompetitorProducts,
  listScrapeJobs,
  triggerScrapeJob,
} from "@/lib/api/scraping";
import { ApiError } from "@/lib/api/client";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  running: "Running…",
  completed: "Completed",
  failed: "Failed",
  blocked: "Blocked / Rate limited",
};

const STATUS_COLOR: Record<string, string> = {
  pending: "bg-gray-100 text-gray-700",
  running: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  failed: "bg-red-100 text-red-700",
  blocked: "bg-orange-100 text-orange-700",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${STATUS_COLOR[status] ?? "bg-gray-100 text-gray-700"}`}
    >
      {status === "running" && (
        <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
      )}
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

function formatDuration(job: ScrapeJob): string {
  if (!job.started_at) return "—";
  const end = job.completed_at ? new Date(job.completed_at) : new Date();
  const secs = Math.round((end.getTime() - new Date(job.started_at).getTime()) / 1000);
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

export default function ScrapingPage() {
  const t = useTranslations("admin");

  const [platform, setPlatform] = useState<"daraz" | "pickaboo">("daraz");
  const [mode, setMode] = useState<"query" | "category">("query");
  const [inputValue, setInputValue] = useState("");
  const [maxPages, setMaxPages] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const [jobs, setJobs] = useState<ScrapeJob[]>([]);
  const [jobTotal, setJobTotal] = useState(0);
  const [jobsLoading, setJobsLoading] = useState(true);

  const [competitors, setCompetitors] = useState<CompetitorProduct[]>([]);
  const [competitorsLoading, setCompetitorsLoading] = useState(true);

  const [platformStatuses, setPlatformStatuses] = useState<PlatformStatus[]>([]);

  const pollRef = useRef<NodeJS.Timeout | null>(null);

  const loadJobs = async () => {
    try {
      const res = await listScrapeJobs({ limit: 20 });
      setJobs(res.items);
      setJobTotal(res.total);
    } catch {
      // silently ignore
    } finally {
      setJobsLoading(false);
    }
  };

  const loadCompetitors = async () => {
    try {
      const items = await listCompetitorProducts({ limit: 100 });
      setCompetitors(items);
    } catch {
      // silently ignore
    } finally {
      setCompetitorsLoading(false);
    }
  };

  const loadStatus = async () => {
    try {
      const statuses = await getScraperStatus();
      setPlatformStatuses(statuses);
    } catch {
      // silently ignore
    }
  };

  useEffect(() => {
    loadJobs();
    loadCompetitors();
    loadStatus();
  }, []);

  // Poll every 5s while any job is running
  useEffect(() => {
    const hasRunning = jobs.some((j) => j.status === "running" || j.status === "pending");
    if (hasRunning) {
      pollRef.current = setInterval(async () => {
        await loadJobs();
        await loadCompetitors();
        await loadStatus();
      }, 5000);
    } else {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [jobs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) {
      toast.error("Please enter a search query or category name.");
      return;
    }
    setSubmitting(true);
    try {
      const body =
        mode === "query"
          ? { platform, query: inputValue.trim(), max_pages: maxPages }
          : { platform, category: inputValue.trim(), max_pages: maxPages };
      const job = await triggerScrapeJob(body);
      toast.success(`Scrape job started (ID: ${job.id.slice(0, 8)}…)`);
      setInputValue("");
      await loadJobs();
      await loadStatus();
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.data as { message?: string; detail?: string } | null;
        toast.error(detail?.message ?? detail?.detail ?? "Failed to start scrape job.");
      } else {
        toast.error("Failed to start scrape job.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const blockedPlatform = platformStatuses.find((s) => s.platform === platform && s.is_blocked);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("nav.scraping")}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Collect competitor product and price data from Daraz and Pickaboo.
        </p>
      </div>

      {/* Circuit breaker banners */}
      {platformStatuses
        .filter((s) => s.is_blocked)
        .map((s) => (
          <div
            key={s.platform}
            className="rounded border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800"
          >
            <strong>{s.platform.charAt(0).toUpperCase() + s.platform.slice(1)} scraping paused</strong>
            {" — rate-limited or blocked. "}
            {s.cooldown_until && (
              <>
                New jobs accepted after{" "}
                <strong>{new Date(s.cooldown_until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} UTC</strong>.
              </>
            )}
          </div>
        ))}

      {/* Trigger form */}
      <div className="rounded-lg border border-border bg-card p-6 space-y-4">
        <h2 className="font-medium text-base">Trigger New Scrape</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap gap-4">
            {/* Platform */}
            <div className="space-y-1">
              <label className="text-sm font-medium">Platform</label>
              <select
                className="rounded-md border border-input bg-background px-3 py-2 text-sm min-w-[140px]"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as "daraz" | "pickaboo")}
              >
                <option value="daraz">Daraz</option>
                <option value="pickaboo">Pickaboo</option>
              </select>
            </div>

            {/* Mode */}
            <div className="space-y-1">
              <label className="text-sm font-medium">Mode</label>
              <select
                className="rounded-md border border-input bg-background px-3 py-2 text-sm min-w-[160px]"
                value={mode}
                onChange={(e) => setMode(e.target.value as "query" | "category")}
              >
                <option value="query">Search query</option>
                <option value="category">Category name</option>
              </select>
            </div>

            {/* Max pages */}
            <div className="space-y-1">
              <label className="text-sm font-medium">Max pages</label>
              <input
                type="number"
                min={1}
                max={5}
                value={maxPages}
                onChange={(e) => setMaxPages(Math.min(5, Math.max(1, Number(e.target.value))))}
                className="rounded-md border border-input bg-background px-3 py-2 text-sm w-20"
              />
            </div>
          </div>

          <div className="flex gap-3 items-end">
            <div className="flex-1 space-y-1">
              <label className="text-sm font-medium">
                {mode === "query" ? "Search query" : "Category name / slug"}
              </label>
              <input
                type="text"
                placeholder={mode === "query" ? "e.g. smartphone, laptop" : "e.g. smartphones, laptops"}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !!blockedPlatform}
              className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
            >
              {submitting ? "Starting…" : "Start Scrape"}
            </button>
          </div>

          {blockedPlatform && (
            <p className="text-xs text-orange-700">
              {platform.charAt(0).toUpperCase() + platform.slice(1)} is currently rate-limited. Try a different platform or wait for the cooldown.
            </p>
          )}
        </form>
      </div>

      {/* Jobs table */}
      <div className="rounded-lg border border-border bg-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-base">Scrape Jobs ({jobTotal})</h2>
          <button
            onClick={() => { loadJobs(); loadStatus(); }}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            Refresh
          </button>
        </div>

        {jobsLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : jobs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No scrape jobs yet. Trigger one above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="pb-2 pr-4 font-medium">ID</th>
                  <th className="pb-2 pr-4 font-medium">Platform</th>
                  <th className="pb-2 pr-4 font-medium">Query / Category</th>
                  <th className="pb-2 pr-4 font-medium">Status</th>
                  <th className="pb-2 pr-4 font-medium text-right">Products</th>
                  <th className="pb-2 pr-4 font-medium">Started</th>
                  <th className="pb-2 font-medium">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-muted/30">
                    <td className="py-2 pr-4 font-mono text-xs text-muted-foreground">{job.id.slice(0, 8)}</td>
                    <td className="py-2 pr-4 capitalize">{job.platform_id ?? "—"}</td>
                    <td className="py-2 pr-4 max-w-[200px] truncate text-xs">
                      {job.query ?? job.category ?? "—"}
                    </td>
                    <td className="py-2 pr-4">
                      <StatusBadge status={job.status} />
                      {job.errors?.reason && (
                        <p className="text-xs text-muted-foreground mt-0.5">{String(job.errors.reason)}</p>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">{job.products_scraped}</td>
                    <td className="py-2 pr-4 text-xs text-muted-foreground">
                      {job.started_at ? new Date(job.started_at).toLocaleTimeString() : "—"}
                    </td>
                    <td className="py-2 text-xs text-muted-foreground">{formatDuration(job)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Scraped competitors table */}
      <div className="rounded-lg border border-border bg-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-medium text-base">Scraped Competitors ({competitors.length})</h2>
          <button
            onClick={loadCompetitors}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            Refresh
          </button>
        </div>

        <div className="rounded border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-700">
          These records are unmatched — product linking to your catalog happens in Week 18.
        </div>

        {competitorsLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : competitors.length === 0 ? (
          <p className="text-sm text-muted-foreground">No scraped competitor products yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="pb-2 pr-4 font-medium">Name</th>
                  <th className="pb-2 pr-4 font-medium">Brand</th>
                  <th className="pb-2 pr-4 font-medium">Category</th>
                  <th className="pb-2 pr-4 font-medium text-right">Price</th>
                  <th className="pb-2 pr-4 font-medium text-right">Discount</th>
                  <th className="pb-2 pr-4 font-medium text-right">Rating</th>
                  <th className="pb-2 pr-4 font-medium">Stock</th>
                  <th className="pb-2 font-medium">Scraped</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {competitors.map((cp) => (
                  <tr key={cp.id} className="hover:bg-muted/30">
                    <td className="py-2 pr-4 max-w-[200px]">
                      <a
                        href={cp.external_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline line-clamp-1"
                        title={cp.external_name ?? ""}
                      >
                        {cp.external_name ?? "—"}
                      </a>
                      {cp.external_seller && (
                        <p className="text-xs text-muted-foreground">{cp.external_seller}</p>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-xs">{cp.brand ?? "—"}</td>
                    <td className="py-2 pr-4 text-xs">{cp.category ?? "—"}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {cp.price ? `৳${Number(cp.price).toLocaleString()}` : "—"}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums text-xs text-muted-foreground">
                      {cp.discount_percentage ? `${cp.discount_percentage}%` : "—"}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums text-xs">
                      {cp.rating ? Number(cp.rating).toFixed(1) : "—"}
                    </td>
                    <td className="py-2 pr-4">
                      <span className={`text-xs ${cp.stock_status === "out_of_stock" ? "text-red-600" : cp.stock_status === "in_stock" ? "text-green-600" : "text-muted-foreground"}`}>
                        {cp.stock_status ?? "—"}
                      </span>
                    </td>
                    <td className="py-2 text-xs text-muted-foreground">
                      {cp.scraped_at ? new Date(cp.scraped_at).toLocaleDateString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
