"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

// The 4 status APIs return two slightly different shapes (FAB uses
// `lastSuccessfulScrapeAt` and has no row counts); normalize to this.
interface Freshness {
  lastScrapeAt: string | null;
  totalRows: number | null;
  inStockNmRows: number | null;
  stale: boolean;
  /** Store scraping switched off on purpose (STORE_SCRAPE_PAUSED_GAMES). */
  paused: boolean;
  /** the pricing pipeline's TCGplayer reference prices, when the game has them. */
  tcgplayerDate: string | null;
  tcgplayerStale: boolean | null;
  /** Retailers whose latest feed hit Shopify's 25,000-product cap. */
  cappedRetailers: string[];
}

interface RawFreshness {
  stale?: boolean;
  lastScrapeAt?: string | null;
  lastSuccessfulScrapeAt?: string | null;
  totalRows?: number;
  inStockNmRows?: number;
  tcgplayer?: { priceDate: string | null; hoursSince: number | null; stale: boolean } | null;
  storeScrape?: { paused: boolean } | null;
  coverage?: { retailer: string; feedCapped: boolean | null }[];
}

interface UserStats {
  total: number;
  new1d: number;
  new7d: number;
  new30d: number;
  active1d: number;
  active7d: number;
  active30d: number;
  signupsByDay: { day: string; count: number }[];
}

interface BuyClickStats {
  clicks1d: number;
  clicks7d: number;
  clicks30d: number;
  topStores: { store: string; count: number }[];
  recent: { store: string; href: string; page: string | null; email: string | null; created_at: string }[];
}

interface AlertRun {
  id: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  status: "success" | "error";
  processed: number;
  without_current_price: number;
  triggered: number;
  emails_sent: number;
  emails_suppressed: number;
  emails_failed: number;
  error_message: string | null;
}

type SchedulerHealth = "ok" | "warning" | "running" | "pending" | "error" | "unknown";

interface SchedulerTask {
  job: string;
  taskName: string;
  label: string;
  expectedRuns: string[];
  health: SchedulerHealth;
  state: string;
  lastRunTime: string | null;
  lastTaskResult: number | null;
  lastTaskResultLabel: string;
  nextRunTime: string | null;
  missedRuns: number | null;
  executionTimeLimit: string | null;
  startWhenAvailable: boolean | null;
  multipleInstances: string | null;
  triggers: string[];
  // Set when the job's heartbeat is stale or stuck (scheduler not running it).
  overdueReason?: string | null;
  log: {
    exists: boolean;
    updatedAt: string | null;
    latestStartAt: string | null;
    latestFinishAt: string | null;
    finalStatus: "ok" | "failed" | "running" | "unknown";
    lastMessage: string | null;
    warningCount: number;
    errorCount: number;
    warnings: string[];
    errors: string[];
    tail: string[];
  };
}

interface SchedulerPayload {
  available: boolean;
  generatedAt: string;
  host: string;
  taskPath: string;
  taskQueryError: string | null;
  summary: Record<SchedulerHealth | "total", number>;
  tasks: SchedulerTask[];
  issues?: ScraperIssue[];
  openIssueCount?: number;
}

// the pricing pipeline's v_scraper_issues (one open row per job + kind).
interface ScraperIssue {
  issue_id: number;
  job: string;
  kind: "failed" | "warning";
  severity: "error" | "warning";
  host: string | null;
  first_seen: string;
  last_seen: string;
  occurrences: number;
  message: string | null;
  log_tail: string | null;
  resolved_at: string | null;
}

function normalize(raw: RawFreshness | null): Freshness | null {
  if (!raw) return null;
  return {
    lastScrapeAt: raw.lastScrapeAt ?? raw.lastSuccessfulScrapeAt ?? null,
    totalRows: typeof raw.totalRows === "number" ? raw.totalRows : null,
    inStockNmRows: typeof raw.inStockNmRows === "number" ? raw.inStockNmRows : null,
    stale: raw.stale ?? true,
    paused: raw.storeScrape?.paused === true,
    tcgplayerDate: raw.tcgplayer?.priceDate ?? null,
    tcgplayerStale: raw.tcgplayer ? raw.tcgplayer.stale : null,
    cappedRetailers: (raw.coverage ?? []).filter((c) => c.feedCapped === true).map((c) => c.retailer),
  };
}

const GAMES: { slug: string; label: string; statusUrl: string }[] = [
  { slug: "fab",       label: "Flesh & Blood", statusUrl: "/api/status/prices" },
  { slug: "magic",     label: "Magic",         statusUrl: "/api/status/magic-prices" },
  { slug: "pokemon",   label: "Pokémon",       statusUrl: "/api/status/pokemon-prices" },
  { slug: "riftbound", label: "Riftbound",     statusUrl: "/api/status/riftbound-prices" },
];

// The API only returns days that had signups; fill the full 30-day domain.
function last30Days(byDay: { day: string; count: number }[]): { day: string; count: number }[] {
  const map = new Map(byDay.map(d => [d.day, d.count]));
  const out: { day: string; count: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toLocaleDateString("en-CA"); // YYYY-MM-DD
    out.push({ day: key, count: map.get(key) ?? 0 });
  }
  return out;
}

function fmtDay(day: string): string {
  const d = new Date(`${day}T00:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

function fmtWhen(iso: string | null): string {
  if (!iso) return "never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function fmtDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "-";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(ms >= 10000 ? 0 : 1)}s`;
}

function healthLabel(health: SchedulerHealth): string {
  switch (health) {
    case "ok":
      return "OK";
    case "warning":
      return "OK + warnings";
    case "running":
      return "Running";
    case "pending":
      return "Pending";
    case "error":
      return "Error";
    default:
      return "Unknown";
  }
}

function healthClasses(health: SchedulerHealth): string {
  switch (health) {
    case "ok":
      return "border-accent-teal/30 bg-accent-teal/10 text-tint-teal";
    case "warning":
      return "border-amber-400/30 bg-amber-400/10 text-amber-300";
    case "running":
      return "border-sky-400/30 bg-sky-400/10 text-sky-300";
    case "pending":
      return "border-white/15 bg-white/5 text-gray-300";
    case "error":
      return "border-red-400/30 bg-red-400/10 text-red-300";
    default:
      return "border-white/10 bg-white/5 text-gray-500";
  }
}

function healthDot(health: SchedulerHealth): string {
  switch (health) {
    case "ok":
      return "bg-accent-teal";
    case "warning":
      return "bg-amber-400";
    case "running":
      return "bg-sky-400";
    case "pending":
      return "bg-gray-400";
    case "error":
      return "bg-red-500";
    default:
      return "bg-gray-700";
  }
}

export default function AdminDashboard() {
  const [fresh, setFresh] = useState<Record<string, Freshness | null>>({});
  const [userStats, setUserStats] = useState<UserStats | null>(null);
  const [buyClicks, setBuyClicks] = useState<BuyClickStats | null>(null);
  const [alertRuns, setAlertRuns] = useState<AlertRun[]>([]);
  const [triggering, setTriggering] = useState<string | null>(null);
  const [triggerMsg, setTriggerMsg] = useState<string>("");
  const [scheduler, setScheduler] = useState<SchedulerPayload | null>(null);
  const [schedulerLoading, setSchedulerLoading] = useState(false);
  const [schedulerError, setSchedulerError] = useState<string>("");

  const loadScheduler = useCallback(async () => {
    setSchedulerLoading(true);
    setSchedulerError("");
    try {
      const res = await fetch("/api/admin/scheduler", { cache: "no-store" });
      const data = await res.json().catch(() => null) as SchedulerPayload | { error?: string } | null;
      if (!res.ok || !data || !("tasks" in data)) {
        setScheduler(null);
        setSchedulerError(data && "error" in data ? data.error ?? `Scheduler check failed (HTTP ${res.status})` : `Scheduler check failed (HTTP ${res.status})`);
        return;
      }
      setScheduler(data);
    } catch (error) {
      setScheduler(null);
      setSchedulerError(error instanceof Error ? error.message : "Scheduler check failed.");
    } finally {
      setSchedulerLoading(false);
    }
  }, []);

  useEffect(() => {
    for (const g of GAMES) {
      fetch(g.statusUrl).then(r => r.ok ? r.json() : null).then((d: RawFreshness | null) => {
        setFresh(prev => ({ ...prev, [g.slug]: normalize(d) }));
      }).catch(() => setFresh(prev => ({ ...prev, [g.slug]: null })));
    }
    fetch("/api/admin/overview").then(r => r.ok ? r.json() : null).then((d: { userStats?: UserStats; buyClicks?: BuyClickStats; alertRuns?: AlertRun[] } | null) => {
      if (d) {
        setUserStats(d.userStats ?? null);
        setBuyClicks(d.buyClicks ?? null);
        setAlertRuns(Array.isArray(d.alertRuns) ? d.alertRuns : []);
      }
    }).catch(() => {});
    void loadScheduler();
  }, [loadScheduler]);

  async function trigger(game: string) {
    setTriggering(game);
    setTriggerMsg("");
    try {
      const res = await fetch("/api/admin/trigger-scrape", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game }),
      });
      const data = await res.json().catch(() => ({}));
      setTriggerMsg(res.ok ? `Triggered ${game} scrape ✓` : `${game}: ${data.error ?? "failed"}`);
    } finally {
      setTriggering(null);
    }
  }

  const latestAlertRun = alertRuns[0] ?? null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-white">Admin Dashboard</h1>
        <div className="flex gap-3 text-sm font-bold">
          <Link href="/admin/users" className="text-gray-400 hover:text-tint-teal transition">Users</Link>
          <Link href="/admin/stores" className="text-gray-400 hover:text-tint-teal transition">Stores</Link>
          <Link href="/admin/set-export" className="text-gray-400 hover:text-tint-teal transition">Set Export</Link>
        </div>
      </div>

      {/* Top stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
        <div className="bg-panel border border-border-default rounded-lg p-4">
          <div className="text-2xl font-black font-mono text-white">{userStats?.total ?? "—"}</div>
          <div className="text-xs text-gray-400">Registered users</div>
        </div>
        <div className="bg-panel border border-border-default rounded-lg p-4">
          <div className={`text-2xl font-black font-mono ${latestAlertRun?.status === "error" ? "text-red-300" : "text-white"}`}>
            {latestAlertRun ? latestAlertRun.triggered.toLocaleString() : "—"}
          </div>
          <div className="text-xs text-gray-400">Alerts triggered last run</div>
        </div>
        {GAMES.map(g => {
          const f = fresh[g.slug];
          return (
            <div key={g.slug} className="bg-panel border border-border-default rounded-lg p-4">
              <div className="text-2xl font-black font-mono text-white">{f && f.totalRows != null ? f.totalRows.toLocaleString() : "—"}</div>
              <div className="text-xs text-gray-400">{g.label} listings</div>
            </div>
          );
        })}
      </div>

      {/* Users & usage */}
      <h2 className="mb-3 text-[10px] font-bold text-gray-500">Users &amp; usage</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-4">
        {([
          ["New today", userStats?.new1d],
          ["New (7d)", userStats?.new7d],
          ["New (30d)", userStats?.new30d],
          ["Active today", userStats?.active1d],
          ["Active (7d)", userStats?.active7d],
          ["Active (30d)", userStats?.active30d],
        ] as const).map(([label, value]) => (
          <div key={label} className="bg-panel border border-border-default rounded-lg p-4">
            <div className="text-2xl font-black font-mono text-white">{value ?? "—"}</div>
            <div className="text-xs text-gray-400">{label}</div>
          </div>
        ))}
      </div>
      <div className="bg-panel border border-border-default rounded-lg p-4 mb-8">
        <div className="mb-3 flex items-baseline justify-between">
          <p className="text-xs font-bold text-gray-400">Signups · last 30 days</p>
          <Link href="/admin/users" className="text-xs font-bold text-tint-teal hover:text-tint-teal transition">View users →</Link>
        </div>
        {(() => {
          const days = last30Days(userStats?.signupsByDay ?? []);
          const max = Math.max(1, ...days.map(d => d.count));
          return (
            <>
              <div className="flex h-20 items-end gap-[2px]">
                {days.map(d => (
                  <div key={d.day} className="flex h-full flex-1 items-end" title={`${fmtDay(d.day)}: ${d.count} signup${d.count === 1 ? "" : "s"}`}>
                    {d.count > 0 ? (
                      <div className="w-full rounded-t-[4px] bg-accent-teal" style={{ height: `${Math.max(6, (d.count / max) * 100)}%` }} />
                    ) : (
                      <div className="h-[2px] w-full bg-white/10" />
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] text-text-muted">
                <span>{fmtDay(days[0].day)}</span>
                <span>{fmtDay(days[days.length - 1].day)}</span>
              </div>
            </>
          );
        })()}
        <p className="mt-3 text-xs text-gray-500">
          Active = a signed-in visit (hourly heartbeat). Anonymous page views live in the Vercel Analytics dashboard.
        </p>
      </div>

      {/* Buy clicks — outbound to store sites */}
      <h2 className="mb-3 text-[10px] font-bold text-gray-500">Buy clicks</h2>
      <div className="grid grid-cols-3 gap-4 mb-4">
        {([
          ["Today", buyClicks?.clicks1d],
          ["Last 7 days", buyClicks?.clicks7d],
          ["Last 30 days", buyClicks?.clicks30d],
        ] as const).map(([label, value]) => (
          <div key={label} className="bg-panel border border-border-default rounded-lg p-4">
            <div className="text-2xl font-black font-mono text-white">{value ?? "—"}</div>
            <div className="text-xs text-gray-400">{label}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 mb-2 lg:grid-cols-2">
        <div className="bg-panel border border-border-default rounded-lg p-4">
          <p className="mb-3 text-xs font-bold text-gray-400">Top stores · last 30 days</p>
          {buyClicks && buyClicks.topStores.length > 0 ? (
            <div className="space-y-2">
              {buyClicks.topStores.map(s => {
                const max = buyClicks.topStores[0].count;
                return (
                  <div key={s.store} className="flex items-center gap-3">
                    <span className="w-40 shrink-0 truncate text-xs text-gray-300" title={s.store}>{s.store}</span>
                    <div className="h-2 flex-1 rounded-full bg-white/5">
                      <div className="h-full rounded-full bg-accent-teal" style={{ width: `${Math.max(3, (s.count / max) * 100)}%` }} />
                    </div>
                    <span className="w-10 shrink-0 text-right font-mono text-xs text-gray-400">{s.count}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-gray-500">No buy clicks recorded yet.</p>
          )}
        </div>
        <div className="bg-panel border border-border-default rounded-lg overflow-hidden">
          <p className="px-4 pt-4 pb-2 text-xs font-bold text-gray-400">Recent clicks</p>
          {buyClicks && buyClicks.recent.length > 0 ? (
            <div className="max-h-64 overflow-y-auto">
              <table className="min-w-full text-xs">
                <tbody className="divide-y divide-white/5">
                  {buyClicks.recent.map((c, i) => (
                    <tr key={i} className="text-gray-300">
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-gray-500">{fmtWhen(c.created_at)}</td>
                      <td className="max-w-[10rem] truncate px-2 py-2" title={c.href}>{c.store}</td>
                      <td className="max-w-[12rem] truncate px-2 py-2 font-mono text-gray-500" title={c.page ?? undefined}>{c.page ?? "—"}</td>
                      <td className="max-w-[10rem] truncate px-4 py-2 text-gray-500" title={c.email ?? undefined}>{c.email ?? "anon"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-4 pb-4 text-sm text-gray-500">No buy clicks recorded yet.</p>
          )}
        </div>
      </div>
      <p className="mb-8 text-xs text-gray-500">
        Counts clicks out to store product pages. Whether checkout completes on the store&apos;s site is not knowable from here — that would need each store&apos;s affiliate program.
      </p>

      {/* Scraper freshness + triggers */}
      <h2 className="mb-3 text-[10px] font-bold text-gray-500">Scraper status</h2>
      <div className="space-y-2 mb-4">
        {GAMES.map(g => {
          const f = fresh[g.slug];
          const stale = f?.stale ?? true;
          return (
            <div key={g.slug} className="flex flex-wrap items-center justify-between gap-3 bg-panel border border-border-default rounded-lg px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    f?.paused ? "bg-gray-400" : f && !stale ? "bg-accent-teal" : "bg-amber-500"
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">{g.label}</p>
                  <p className="text-xs text-gray-500">
                    Last scrape: {fmtWhen(f?.lastScrapeAt ?? null)}
                    {f && f.inStockNmRows != null && <> · {f.inStockNmRows.toLocaleString()} in-stock NM</>}
                    {f?.paused && <span className="text-gray-400"> · store scrape paused</span>}
                    {f && stale && !f.paused && <span className="text-amber-500"> · stale</span>}
                    {f?.tcgplayerDate && (
                      <span className={f.tcgplayerStale ? "text-amber-500" : "text-gray-400"}>
                        {" "}· TCGplayer {fmtWhen(f.tcgplayerDate)}{f.tcgplayerStale ? " (stale)" : ""}
                      </span>
                    )}
                    {f && f.cappedRetailers.length > 0 && (
                      <span className="text-amber-300"> · partial feed: {f.cappedRetailers.join(", ")}</span>
                    )}
                  </p>
                </div>
              </div>
              <button
                onClick={() => trigger(g.slug)}
                disabled={triggering === g.slug}
                className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold bg-control border border-border-default text-gray-300 hover:border-white/20 hover:text-white disabled:opacity-50 transition"
              >
                {triggering === g.slug ? "Triggering…" : "Run scrape"}
              </button>
            </div>
          );
        })}
      </div>
      {triggerMsg && <p className="text-sm text-gray-400">{triggerMsg}</p>}

      {/* Local Windows scheduler visibility */}
      <div className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[10px] font-bold text-gray-500">Scraper health</h2>
            <p className="mt-1 text-xs text-gray-500">
              Heartbeats each job pushes to Oracle at start and finish (scrapers run on the scheduler host via
              the pricing pipeline), checked for overdue or stuck jobs, plus every scraping issue from the last 7 days.
            </p>
          </div>
          <button
            onClick={loadScheduler}
            disabled={schedulerLoading}
            className="rounded-lg border border-border-default bg-control px-3 py-1.5 text-xs font-bold text-gray-300 transition hover:border-white/20 hover:text-white disabled:opacity-50"
          >
            {schedulerLoading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {schedulerError && (
          <div className="mb-3 rounded-lg border-2 border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {schedulerError}
          </div>
        )}

        {!scheduler && !schedulerError ? (
          <div className="rounded-lg border border-border-default bg-panel px-4 py-6 text-sm text-gray-400">
            Loading scheduler status...
          </div>
        ) : scheduler ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-lg border border-border-default bg-panel p-4">
                <div className="font-mono text-2xl font-black text-white">{scheduler.summary.total}</div>
                <div className="text-xs text-gray-500">Tasks tracked</div>
              </div>
              <div className="rounded-lg border-2 border-accent-teal/20 bg-panel p-4">
                <div className="font-mono text-2xl font-black text-tint-teal">{scheduler.summary.ok}</div>
                <div className="text-xs text-gray-500">OK</div>
              </div>
              <div className="rounded-lg border-2 border-amber-400/20 bg-panel p-4">
                <div className="font-mono text-2xl font-black text-amber-300">{scheduler.summary.warning}</div>
                <div className="text-xs text-gray-500">Warnings</div>
              </div>
              <div className="rounded-lg border-2 border-sky-400/20 bg-panel p-4">
                <div className="font-mono text-2xl font-black text-sky-300">{scheduler.summary.running}</div>
                <div className="text-xs text-gray-500">Running</div>
              </div>
              <div className="rounded-lg border-2 border-red-400/20 bg-panel p-4">
                <div className="font-mono text-2xl font-black text-red-300">{scheduler.summary.error}</div>
                <div className="text-xs text-gray-500">Errors</div>
              </div>
            </div>

            {!scheduler.available && (
              <div className="rounded-lg border-2 border-amber-400/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
                Scheduler tasks are not readable on this host. {scheduler.taskQueryError ?? "Open this admin page from the PC running the local tasks."}
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-border-default bg-panel">
              <table className="min-w-full text-sm">
                <thead className="border-b border-white/10 font-mono text-[11px] text-text-muted">
                  <tr>
                    <th className="px-4 py-3 text-left">Task</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Last run</th>
                    <th className="px-4 py-3 text-left">Next run</th>
                    <th className="px-4 py-3 text-right">Missed</th>
                    <th className="px-4 py-3 text-left">Latest log update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {scheduler.tasks.map((task) => {
                    const problemLines = task.log.errors.length > 0 ? task.log.errors : task.log.warnings;
                    return (
                      <tr key={task.job} className="align-top text-gray-300">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${healthDot(task.health)}`} />
                            <div>
                              <div className="font-bold text-white">{task.label}</div>
                              <div className="font-mono text-xs text-gray-500">{task.taskName}</div>
                              <div className="mt-1 text-xs text-gray-500">{task.expectedRuns.join(", ")}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-black uppercase ${healthClasses(task.health)}`}>
                            {healthLabel(task.health)}
                          </span>
                          <div className="mt-2 text-xs text-gray-500">
                            {task.state} / {task.lastTaskResultLabel}
                          </div>
                          {task.overdueReason && (
                            <div className="mt-2 max-w-xs text-xs font-bold text-red-300">{task.overdueReason}</div>
                          )}
                          {problemLines.length > 0 && (
                            <div className="mt-2 max-w-xs space-y-1">
                              {problemLines.slice(-2).map((line, index) => (
                                <div
                                  key={`${task.job}-problem-${index}`}
                                  className={task.log.errors.length > 0 ? "text-xs text-red-300" : "text-xs text-amber-300"}
                                  title={line}
                                >
                                  {line.length > 96 ? `${line.slice(0, 96)}...` : line}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-gray-400">
                          {fmtWhen(task.lastRunTime)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-gray-400">
                          {task.nextRunTime ? fmtWhen(task.nextRunTime) : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-gray-400">
                          {task.missedRuns ?? "-"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-xs text-gray-400">{fmtWhen(task.log.updatedAt)}</div>
                          <div className="mt-1 max-w-md truncate text-xs text-gray-500" title={task.log.lastMessage ?? undefined}>
                            {task.log.lastMessage ?? "No log file found."}
                          </div>
                          <details className="mt-2">
                            <summary className="cursor-pointer select-none text-xs font-bold text-tint-teal hover:text-tint-teal">
                              Log tail
                            </summary>
                            <pre className="mt-2 max-h-72 overflow-auto rounded-lg border border-white/10 bg-inset p-3 text-[11px] leading-relaxed text-gray-300">
                              {task.log.tail.length > 0 ? task.log.tail.slice(-40).join("\n") : "No log lines available."}
                            </pre>
                          </details>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ScraperIssuesList issues={scheduler.issues ?? []} openCount={scheduler.openIssueCount ?? 0} />
            <p className="text-xs text-gray-500">
              Host: <span className="font-mono text-gray-400">{scheduler.host}</span> / Updated {fmtWhen(scheduler.generatedAt)}
            </p>
          </div>
        ) : null}
      </div>

      {/* Alert processor run visibility */}
      <div className="mt-8">
        <h2 className="mb-3 text-[10px] font-bold text-gray-500">Alert processor runs</h2>
        {latestAlertRun ? (
          <div className="bg-panel border border-border-default rounded-lg overflow-hidden">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-px bg-white/10">
              <div className="bg-panel p-4">
                <div className={`text-xs font-black uppercase ${latestAlertRun.status === "success" ? "text-price-up" : "text-price-down"}`}>
                  {latestAlertRun.status}
                </div>
                <div className="text-xs text-gray-500">Latest status</div>
              </div>
              <div className="bg-panel p-4">
                <div className="text-lg font-bold font-mono text-white">{fmtWhen(latestAlertRun.finished_at)}</div>
                <div className="text-xs text-gray-500">Last run</div>
              </div>
              <div className="bg-panel p-4">
                <div className="text-lg font-bold font-mono text-white">{latestAlertRun.processed.toLocaleString()}</div>
                <div className="text-xs text-gray-500">Processed</div>
              </div>
              <div className="bg-panel p-4">
                <div className="text-lg font-bold font-mono text-white">{latestAlertRun.triggered.toLocaleString()}</div>
                <div className="text-xs text-gray-500">Triggered</div>
              </div>
              <div className="bg-panel p-4">
                <div className={`text-lg font-bold font-mono ${latestAlertRun.emails_failed > 0 ? "text-red-300" : "text-white"}`}>
                  {latestAlertRun.emails_failed.toLocaleString()}
                </div>
                <div className="text-xs text-gray-500">Emails failed</div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-b border-white/10 font-mono text-[11px] text-text-muted">
                  <tr>
                    <th className="px-4 py-3 text-left">Finished</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-right">Processed</th>
                    <th className="px-4 py-3 text-right">Triggered</th>
                    <th className="px-4 py-3 text-right">Sent</th>
                    <th className="px-4 py-3 text-right">Suppressed</th>
                    <th className="px-4 py-3 text-right">Failed</th>
                    <th className="px-4 py-3 text-right">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {alertRuns.map((run) => (
                    <tr key={run.id} className="text-gray-300">
                      <td className="px-4 py-3 whitespace-nowrap font-mono">{fmtWhen(run.finished_at)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${run.status === "success" ? "bg-accent-teal/10 text-tint-teal" : "bg-red-500/10 text-red-300"}`}>
                          {run.status}
                        </span>
                        {run.error_message && (
                          <div className="mt-1 max-w-xs truncate text-xs text-red-300" title={run.error_message}>
                            {run.error_message}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-mono">{run.processed.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-mono">{run.triggered.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-mono">{run.emails_sent.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-mono">{run.emails_suppressed.toLocaleString()}</td>
                      <td className={`px-4 py-3 text-right tabular-nums font-mono ${run.emails_failed > 0 ? "text-red-300" : ""}`}>
                        {run.emails_failed.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-mono">{fmtDuration(run.duration_ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-border-default bg-panel px-4 py-6 text-sm text-gray-400">
            No alert processor runs have been recorded yet.
          </div>
        )}
      </div>
    </div>
  );
}

function ScraperIssuesList({ issues, openCount }: { issues: ScraperIssue[]; openCount: number }) {
  return (
    <div className="rounded-lg border border-border-default bg-panel">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h3 className="text-[10px] font-bold text-gray-500">Scraping issues (7 days)</h3>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-black uppercase ${healthClasses(openCount > 0 ? "error" : "ok")}`}>
          {openCount} open
        </span>
      </div>
      {issues.length === 0 ? (
        <p className="px-4 py-4 text-sm text-gray-400">No scraping issues in the last 7 days.</p>
      ) : (
        <ul className="divide-y divide-white/10">
          {issues.map((issue) => {
            const resolved = !!issue.resolved_at;
            const health: SchedulerHealth = resolved ? "ok" : issue.severity === "error" ? "error" : "warning";
            return (
              <li key={issue.issue_id} className={`px-4 py-3 ${resolved ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${healthClasses(health)}`}>
                    {resolved ? "Resolved" : issue.severity === "error" ? "Error" : "Warning"}
                  </span>
                  <span className="font-bold text-white">{issue.job}</span>
                  <span className="text-xs text-gray-500">
                    {issue.kind}
                    {issue.occurrences > 1 ? ` · ${issue.occurrences} runs` : ""}
                    {issue.host ? ` · ${issue.host}` : ""}
                  </span>
                  <span className="ml-auto font-mono text-xs text-gray-500">
                    {fmtWhen(issue.first_seen)}
                    {issue.last_seen !== issue.first_seen ? ` → ${fmtWhen(issue.last_seen)}` : ""}
                    {resolved ? ` · resolved ${fmtWhen(issue.resolved_at)}` : ""}
                  </span>
                </div>
                {issue.message && <p className="mt-1 break-words text-xs text-gray-300">{issue.message}</p>}
                {issue.log_tail && (
                  <details className="mt-2">
                    <summary className="cursor-pointer select-none text-xs font-bold text-tint-teal hover:text-tint-teal">
                      Log from that run
                    </summary>
                    <pre className="mt-2 max-h-72 overflow-auto rounded-lg border border-white/10 bg-inset p-3 text-[11px] leading-relaxed text-gray-300">
                      {issue.log_tail}
                    </pre>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
