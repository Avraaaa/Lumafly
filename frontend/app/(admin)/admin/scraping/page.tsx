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
import {
  type CompetitorMatch,
  type MatchTier,
  type RunMatchingResponse,
  listCompetitorMatches,
  manuallyLink,
  rejectMatch,
  runBatchMatching,
  verifyMatch,
} from "@/lib/api/matching";
import { ApiError, generatePricingSuggestions, listCategories } from "@/lib/api/client";
import type { Category } from "@/lib/types";

// ── Status helpers ────────────────────────────────────────────────────────────

const JOB_STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  running: "Running…",
  completed: "Completed",
  failed: "Failed",
  blocked: "Blocked / Rate limited",
};

const JOB_STATUS_COLOR: Record<string, string> = {
  pending: "bg-[#eceef0] text-[#454652]",
  running: "bg-[#e0e0ff] text-[#343d96]",
  completed: "bg-[#e8f5e9] text-[#1b5e20]",
  failed: "bg-[#ffdad6] text-[#93000a]",
  blocked: "bg-[#ffdcc6] text-[#723600]",
};

const MATCH_TIER_LABEL: Record<string, string> = {
  high_confidence: "Auto-matched",
  needs_review: "Needs Review",
  rejected: "Rejected",
};

const MATCH_TIER_COLOR: Record<string, string> = {
  high_confidence: "bg-[#E6EEE7] text-[#2F6B4F]",
  needs_review: "bg-[#F2E7D2] text-[#8A5A1F]",
  rejected: "bg-[#F1DDE2] text-[#8A2F45]",
};

function JobStatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${JOB_STATUS_COLOR[status] ?? "bg-gray-100 text-gray-700"}`}>
      {status === "running" && (
        <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
      )}
      {JOB_STATUS_LABEL[status] ?? status}
    </span>
  );
}

function MatchTierBadge({ tier }: { tier: string | null }) {
  if (!tier) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${MATCH_TIER_COLOR[tier] ?? "bg-gray-100 text-gray-700"}`}>
      {MATCH_TIER_LABEL[tier] ?? tier}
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

function getMatchTier(cp: CompetitorMatch): string | null {
  if (cp.matched_by === "rejected") return "rejected";
  if (!cp.product_id) return null;
  const conf = parseFloat(cp.match_confidence ?? "0");
  if (conf >= 0.85) return "high_confidence";
  if (conf >= 0.70) return "needs_review";
  return null;
}

// ── Tab bar ───────────────────────────────────────────────────────────────────

type Tab = "overview" | "jobs" | "competitors" | "matches";

function TabBar({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "jobs", label: "Jobs" },
    { id: "competitors", label: "Scraped" },
    { id: "matches", label: "Matches" },
  ];
  return (
    <div className="flex border-b border-border gap-0">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            active === t.id
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function ScrapingPage() {
  const t = useTranslations("admin");
  const [activeTab, setActiveTab] = useState<Tab>("overview");

  // Trigger form state
  const [platform, setPlatform] = useState<"daraz" | "pickaboo">("daraz");
  const [mode, setMode] = useState<"query" | "category">("query");
  const [inputValue, setInputValue] = useState("");
  const [maxPages, setMaxPages] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  // Multi-category state
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [customCategory, setCustomCategory] = useState("");

  // Jobs
  const [jobs, setJobs] = useState<ScrapeJob[]>([]);
  const [jobTotal, setJobTotal] = useState(0);
  const [jobsLoading, setJobsLoading] = useState(true);

  // Scraped competitors
  const [competitors, setCompetitors] = useState<CompetitorProduct[]>([]);
  const [competitorTotal, setCompetitorTotal] = useState(0);
  const [competitorsLoading, setCompetitorsLoading] = useState(true);

  // Platform status
  const [platformStatuses, setPlatformStatuses] = useState<PlatformStatus[]>([]);

  // Matches
  const [matchTierFilter, setMatchTierFilter] = useState<MatchTier>("all");
  const [matches, setMatches] = useState<CompetitorMatch[]>([]);
  const [matchCounts, setMatchCounts] = useState({ high_confidence: 0, needs_review: 0, unmatched: 0, rejected: 0 });
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [runningMatch, setRunningMatch] = useState(false);
  const [computingVariance, setComputingVariance] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [linkProductId, setLinkProductId] = useState("");

  const pollRef = useRef<NodeJS.Timeout | null>(null);

  const loadJobs = async () => {
    try {
      const res = await listScrapeJobs({ limit: 20 });
      setJobs(res.items);
      setJobTotal(res.total);
    } catch { /* silently ignore */ }
    finally { setJobsLoading(false); }
  };

  const loadCompetitors = async () => {
    try {
      const res = await listCompetitorProducts({ limit: 100 });
      setCompetitors(res.items);
      setCompetitorTotal(res.total);
    } catch { /* silently ignore */ }
    finally { setCompetitorsLoading(false); }
  };

  const loadStatus = async () => {
    try { setPlatformStatuses(await getScraperStatus()); } catch { /* ignore */ }
  };

  const loadCategories = async () => {
    try {
      const cats = await listCategories({ limit: 100 });
      setCategories(cats);
    } catch { /* ignore */ }
  };

  const loadMatches = async (tier: MatchTier = matchTierFilter) => {
    setMatchesLoading(true);
    try {
      const res = await listCompetitorMatches({ tier, limit: 100 });
      setMatches(res.items);
      setMatchCounts(res.tier_counts);
    } catch { /* silently ignore */ }
    finally { setMatchesLoading(false); }
  };

  useEffect(() => {
    queueMicrotask(() => {
      loadJobs();
      loadCompetitors();
      loadStatus();
      loadMatches("all");
      loadCategories();
    });
  }, []);

  // Auto-poll while jobs are running
  useEffect(() => {
    const hasRunning = jobs.some((j) => j.status === "running" || j.status === "pending");
    if (hasRunning) {
      pollRef.current = setInterval(async () => {
        await loadJobs();
        await loadCompetitors();
        await loadStatus();
      }, 5000);
    } else {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    }
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [jobs]);

  const handleScrapeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "query") {
      if (!inputValue.trim()) { toast.error("Please enter a search query."); return; }
      setSubmitting(true);
      try {
        const job = await triggerScrapeJob({ platform, query: inputValue.trim(), max_pages: maxPages });
        toast.success(`Scrape job started (${job.id.slice(0, 8)}…)`);
        setInputValue("");
        await loadJobs();
        await loadStatus();
      } catch (err) {
        if (err instanceof ApiError) {
          const d = err.data as { message?: string; detail?: string } | null;
          toast.error(d?.message ?? d?.detail ?? "Failed to start scrape job.");
        } else {
          toast.error("Failed to start scrape job.");
        }
      } finally { setSubmitting(false); }
      return;
    }

    // Category mode — build list of categories to scrape
    const categoriesToRun: string[] = [
      ...selectedCategoryIds.map((id) => {
        const cat = categories.find((c) => c.id === id);
        return cat?.slug || cat?.name || "";
      }).filter(Boolean),
      ...(customCategory.trim() ? [customCategory.trim()] : []),
    ];

    if (categoriesToRun.length === 0) {
      toast.error("Select at least one category or enter a custom category name.");
      return;
    }

    setSubmitting(true);
    let started = 0;
    let failed = 0;
    for (const category of categoriesToRun) {
      try {
        await triggerScrapeJob({ platform, category, max_pages: maxPages });
        started++;
      } catch {
        failed++;
      }
    }
    setSubmitting(false);
    if (started > 0) toast.success(`${started} scrape job${started > 1 ? "s" : ""} started.`);
    if (failed > 0) toast.error(`${failed} job${failed > 1 ? "s" : ""} failed to start.`);
    setSelectedCategoryIds([]);
    setCustomCategory("");
    await loadJobs();
    await loadStatus();
  };

  const handleRunMatching = async () => {
    setRunningMatch(true);
    try {
      const res: RunMatchingResponse = await runBatchMatching();
      toast.success(`Matching done — ${res.matched} high-confidence, ${res.needs_review} need review, ${res.no_match} no match.`);
      await loadMatches(matchTierFilter);
    } catch (err) {
      toast.error("Matching failed.");
    } finally { setRunningMatch(false); }
  };

  const handleComputeVariance = async () => {
    setComputingVariance(true);
    try {
      const res = await generatePricingSuggestions();
      toast.success(res.message || "Variance scores computed. Check the Pricing page.");
    } catch {
      toast.error("Failed to compute variance scores.");
    } finally { setComputingVariance(false); }
  };

  const handleVerify = async (id: string) => {
    try {
      await verifyMatch(id);
      toast.success("Match verified.");
      await loadMatches(matchTierFilter);
    } catch { toast.error("Failed to verify match."); }
  };

  const handleReject = async (id: string) => {
    try {
      await rejectMatch(id);
      toast.success("Match rejected.");
      await loadMatches(matchTierFilter);
    } catch { toast.error("Failed to reject match."); }
  };

  const handleManualLink = async (competitorId: string) => {
    if (!linkProductId.trim()) { toast.error("Enter a product ID."); return; }
    try {
      await manuallyLink(competitorId, linkProductId.trim());
      toast.success("Manually linked.");
      setLinkingId(null);
      setLinkProductId("");
      await loadMatches(matchTierFilter);
    } catch { toast.error("Failed to link — check the product ID."); }
  };

  const handleTierFilter = (tier: MatchTier) => {
    setMatchTierFilter(tier);
    loadMatches(tier);
  };

  const blockedPlatform = platformStatuses.find((s) => s.platform === platform && s.is_blocked);

  // ── Overview counts ───────────────────────────────────────────────────────
  const runningJobCount = jobs.filter((j) => j.status === "running").length;
  const completedJobCount = jobs.filter((j) => j.status === "completed").length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("nav.scraping")}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Collect competitor prices and match them to your products.
        </p>
      </div>

      {/* Circuit breaker banners */}
      {platformStatuses.filter((s) => s.is_blocked).map((s) => (
        <div key={s.platform} className="rounded border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
          <strong>{s.platform.charAt(0).toUpperCase() + s.platform.slice(1)} scraping paused</strong>
          {" — rate-limited. "}
          {s.cooldown_until && <>Accepts new jobs after <strong>{new Date(s.cooldown_until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</strong>.</>}
        </div>
      ))}

      <TabBar active={activeTab} onChange={setActiveTab} />

      {/* ── OVERVIEW TAB ─────────────────────────────────────────────────── */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: "Scraped Products", value: competitorTotal },
            { label: "High-confidence Matches", value: matchCounts.high_confidence, color: "text-green-700" },
            { label: "Needs Review", value: matchCounts.needs_review, color: "text-yellow-700" },
            { label: "Unmatched", value: matchCounts.unmatched },
          ].map((card) => (
            <div key={card.label} className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">{card.label}</p>
              <p className={`text-2xl font-semibold mt-1 ${card.color ?? ""}`}>{card.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* ── TRIGGER FORM (shown on overview tab) ─────────────────────────── */}
      {activeTab === "overview" && (
        <div className="rounded-lg border border-border bg-card p-6 space-y-4">
          <h2 className="font-medium text-base">Trigger New Scrape</h2>
          <form onSubmit={handleScrapeSubmit} className="space-y-4">
            <div className="flex flex-wrap gap-4">
              <div className="space-y-1">
                <label className="text-sm font-medium">Platform</label>
                <select className="rounded-md border border-input bg-background px-3 py-2 text-sm min-w-[140px]" value={platform} onChange={(e) => setPlatform(e.target.value as "daraz" | "pickaboo")}>
                  <option value="daraz">Daraz</option>
                  <option value="pickaboo">Pickaboo</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Mode</label>
                <select className="rounded-md border border-input bg-background px-3 py-2 text-sm min-w-[160px]" value={mode} onChange={(e) => setMode(e.target.value as "query" | "category")}>
                  <option value="query">Search query</option>
                  <option value="category">Category name</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Max pages</label>
                <input type="number" min={1} max={5} value={maxPages} onChange={(e) => setMaxPages(Math.min(5, Math.max(1, Number(e.target.value))))} className="rounded-md border border-input bg-background px-3 py-2 text-sm w-20" />
              </div>
            </div>
            {mode === "query" ? (
              <div className="flex gap-3 items-end">
                <div className="flex-1 space-y-1">
                  <label className="text-sm font-medium">Search query</label>
                  <input type="text" placeholder="e.g. smartphone" value={inputValue} onChange={(e) => setInputValue(e.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <button type="submit" disabled={submitting || !!blockedPlatform} className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors">
                  {submitting ? "Starting…" : "Start Scrape"}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {categories.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium">Select categories</label>
                      <div className="flex gap-2 text-xs text-muted-foreground">
                        <button type="button" onClick={() => setSelectedCategoryIds(categories.map((c) => c.id))} className="hover:text-foreground">All</button>
                        <span>·</span>
                        <button type="button" onClick={() => setSelectedCategoryIds([])} className="hover:text-foreground">None</button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto rounded-md border border-input bg-background p-2 sm:grid-cols-3">
                      {categories.map((cat) => (
                        <label key={cat.id} className="flex items-center gap-1.5 cursor-pointer rounded px-1.5 py-1 text-sm hover:bg-muted/50">
                          <input
                            type="checkbox"
                            checked={selectedCategoryIds.includes(cat.id)}
                            onChange={(e) =>
                              setSelectedCategoryIds((prev) =>
                                e.target.checked ? [...prev, cat.id] : prev.filter((id) => id !== cat.id)
                              )
                            }
                            className="h-3.5 w-3.5 shrink-0"
                          />
                          <span className="truncate">{cat.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-sm font-medium">Custom category{categories.length > 0 ? " (optional)" : ""}</label>
                  <input type="text" placeholder="e.g. smartphones" value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-muted-foreground">
                    {selectedCategoryIds.length + (customCategory.trim() ? 1 : 0)} categor{selectedCategoryIds.length + (customCategory.trim() ? 1 : 0) === 1 ? "y" : "ies"} selected
                  </span>
                  <button type="submit" disabled={submitting || !!blockedPlatform} className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors">
                    {submitting ? "Starting…" : "Start Scrape"}
                  </button>
                </div>
              </div>
            )}
            {blockedPlatform && <p className="text-xs text-orange-700">{platform} is currently rate-limited.</p>}
          </form>
        </div>
      )}

      {/* ── JOBS TAB ─────────────────────────────────────────────────────── */}
      {activeTab === "jobs" && (
        <div className="rounded-lg border border-border bg-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-medium text-base">Scrape Jobs ({jobTotal})</h2>
            <button onClick={() => { loadJobs(); loadStatus(); }} className="text-xs text-muted-foreground hover:text-foreground">Refresh</button>
          </div>
          {jobsLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scrape jobs yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">ID</th>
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
                      <td className="py-2 pr-4 max-w-[200px] truncate text-xs">{job.query ?? job.category ?? "—"}</td>
                      <td className="py-2 pr-4">
                        <JobStatusBadge status={job.status} />
                        {job.errors?.reason ? <p className="text-xs text-muted-foreground mt-0.5">{String(job.errors.reason)}</p> : null}
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">{job.products_scraped}</td>
                      <td className="py-2 pr-4 text-xs text-muted-foreground">{job.started_at ? new Date(job.started_at).toLocaleTimeString() : "—"}</td>
                      <td className="py-2 text-xs text-muted-foreground">{formatDuration(job)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── SCRAPED TAB ──────────────────────────────────────────────────── */}
      {activeTab === "competitors" && (
        <div className="rounded-lg border border-border bg-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-medium text-base">
              Scraped Competitor Products ({competitorTotal})
              {competitors.length < competitorTotal && (
                <span className="text-xs font-normal text-muted-foreground ml-2">showing {competitors.length} of {competitorTotal}</span>
              )}
            </h2>
            <button onClick={loadCompetitors} className="text-xs text-muted-foreground hover:text-foreground">Refresh</button>
          </div>
          {competitorsLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : competitors.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scraped products yet. Trigger a scrape first.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Name</th>
                    <th className="pb-2 pr-4 font-medium">Brand</th>
                    <th className="pb-2 pr-4 font-medium text-right">Price</th>
                    <th className="pb-2 pr-4 font-medium">Stock</th>
                    <th className="pb-2 font-medium">Scraped</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {competitors.map((cp) => (
                    <tr key={cp.id} className="hover:bg-muted/30">
                      <td className="py-2 pr-4 max-w-[220px]">
                        <a href={cp.external_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline line-clamp-1 text-xs" title={cp.external_name ?? ""}>{cp.external_name ?? "—"}</a>
                      </td>
                      <td className="py-2 pr-4 text-xs">{cp.brand ?? "—"}</td>
                      <td className="py-2 pr-4 text-right tabular-nums text-xs">{cp.price ? `৳${Number(cp.price).toLocaleString()}` : "—"}</td>
                      <td className="py-2 pr-4 text-xs">
                        <span className={cp.stock_status === "out_of_stock" ? "text-red-600" : cp.stock_status === "in_stock" ? "text-green-600" : "text-muted-foreground"}>
                          {cp.stock_status ?? "—"}
                        </span>
                      </td>
                      <td className="py-2 text-xs text-muted-foreground">{cp.scraped_at ? new Date(cp.scraped_at).toLocaleDateString() : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── MATCHES TAB ──────────────────────────────────────────────────── */}
      {activeTab === "matches" && (
        <div className="space-y-4">
          {/* Run matching + tier counts */}
          <div className="rounded-lg border border-border bg-card p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="font-medium text-base">Match Review</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Link scraped competitor products to your own products using embedding similarity.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleRunMatching}
                  disabled={runningMatch}
                  className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
                >
                  {runningMatch ? "Running…" : "Run Matching"}
                </button>
                <button
                  onClick={handleComputeVariance}
                  disabled={computingVariance || matchCounts.high_confidence === 0}
                  title={matchCounts.high_confidence === 0 ? "No high-confidence matches yet" : "Compute variance scores for matched products"}
                  className="rounded-md border border-border bg-background px-4 py-2 text-sm font-medium disabled:opacity-40 hover:bg-muted transition-colors"
                >
                  {computingVariance ? "Computing…" : "Compute Variance Scores"}
                </button>
              </div>
            </div>

            {/* Tier summary pills */}
            <div className="flex flex-wrap gap-3">
              {([
                { id: "all", label: "All", count: matchCounts.high_confidence + matchCounts.needs_review + matchCounts.unmatched + matchCounts.rejected },
                { id: "high_confidence", label: "High Confidence", count: matchCounts.high_confidence, color: "text-green-700" },
                { id: "needs_review", label: "Needs Review", count: matchCounts.needs_review, color: "text-yellow-700" },
                { id: "unmatched", label: "Unmatched", count: matchCounts.unmatched },
                { id: "rejected", label: "Rejected", count: matchCounts.rejected, color: "text-red-600" },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleTierFilter(t.id as MatchTier)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${matchTierFilter === t.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
                >
                  {t.label}
                  <span className={`ml-1.5 tabular-nums ${(t as { color?: string }).color ?? ""}`}>{t.count}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Match table */}
          <div className="rounded-lg border border-border bg-card p-6">
            {matchesLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : matches.length === 0 ? (
              <p className="text-sm text-muted-foreground">No records in this tier. Run matching to populate.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="pb-2 pr-4 font-medium">Competitor Product</th>
                      <th className="pb-2 pr-4 font-medium">Our Product</th>
                      <th className="pb-2 pr-4 font-medium">Confidence</th>
                      <th className="pb-2 pr-4 font-medium">Tier</th>
                      <th className="pb-2 pr-4 font-medium">Why matched</th>
                      <th className="pb-2 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {matches.map((m) => {
                      const tier = getMatchTier(m);
                      const reason = m.match_reason;
                      return (
                        <tr key={m.id} className="hover:bg-muted/30">
                          <td className="py-2 pr-4 max-w-[180px]">
                            <a href={m.external_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline line-clamp-1 text-xs" title={m.external_name ?? ""}>{m.external_name ?? "—"}</a>
                            {m.brand && <p className="text-xs text-muted-foreground">{m.brand}</p>}
                          </td>
                          <td className="py-2 pr-4 text-xs">
                            {m.product_name ? (
                              <span className="font-medium text-foreground">{m.product_name}</span>
                            ) : m.product_id ? (
                              <span className="font-mono text-xs text-muted-foreground">{m.product_id.slice(0, 8)}…</span>
                            ) : (
                              <span className="text-muted-foreground">Unmatched</span>
                            )}
                          </td>
                          <td className="py-2 pr-4 tabular-nums text-xs">
                            {m.match_confidence ? `${(parseFloat(m.match_confidence) * 100).toFixed(0)}%` : "—"}
                          </td>
                          <td className="py-2 pr-4">
                            <MatchTierBadge tier={tier} />
                          </td>
                          <td className="py-2 pr-4 text-xs text-muted-foreground max-w-[160px]">
                            {reason ? (
                              <span title={JSON.stringify(reason, null, 2)}>
                                emb: {typeof reason.emb === "number" ? (reason.emb as number).toFixed(2) : "—"}
                                {typeof reason.final === "number" ? ` · ${(reason.final as number).toFixed(2)}` : ""}
                                {(reason.cat as number) >= 0.5 ? " · cat ✓" : ""}
                                {(reason.brand as number) > 0 ? " · brand ✓" : ""}
                                {(reason.price as number) < 1.0 ? " · price ✗" : ""}
                                {reason.source === "manual" ? " · manual" : ""}
                              </span>
                            ) : "—"}
                          </td>
                          <td className="py-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {tier !== "rejected" && tier !== null && m.matched_by !== "manual" && (
                                <>
                                  {tier === "needs_review" || (tier === "high_confidence" && !m.is_verified) ? (
                                    <button onClick={() => handleVerify(m.id)} className="rounded px-2 py-0.5 bg-green-50 text-green-700 text-xs hover:bg-green-100 border border-green-200">Verify</button>
                                  ) : null}
                                  <button onClick={() => handleReject(m.id)} className="rounded px-2 py-0.5 bg-red-50 text-red-700 text-xs hover:bg-red-100 border border-red-200">Reject</button>
                                </>
                              )}
                              {(m.matched_by === "verified" || m.matched_by === "manual") && (
                                <button onClick={() => handleReject(m.id)} className="rounded px-2 py-0.5 bg-red-50 text-red-700 text-xs hover:bg-red-100 border border-red-200">Unlink</button>
                              )}
                              {!m.product_id && m.matched_by !== "rejected" && (
                                linkingId === m.id ? (
                                  <div className="flex gap-1 items-center">
                                    <input
                                      type="text"
                                      placeholder="Product UUID"
                                      value={linkProductId}
                                      onChange={(e) => setLinkProductId(e.target.value)}
                                      className="rounded border border-input text-xs px-2 py-0.5 w-32"
                                    />
                                    <button onClick={() => handleManualLink(m.id)} className="rounded px-2 py-0.5 bg-primary text-primary-foreground text-xs">Link</button>
                                    <button onClick={() => { setLinkingId(null); setLinkProductId(""); }} className="text-xs text-muted-foreground">✕</button>
                                  </div>
                                ) : (
                                  <button onClick={() => { setLinkingId(m.id); setLinkProductId(""); }} className="rounded px-2 py-0.5 bg-blue-50 text-blue-700 text-xs hover:bg-blue-100 border border-blue-200">Link…</button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
