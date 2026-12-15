"use client";

import { useEffect, useState } from "react";

/**
 * Shared freshness badge for the Magic / Pokémon / Riftbound pages.
 *
 * Two chips, because a game's prices come from two pipelines that fail (or
 * pause) independently:
 *   - store prices: the retailer scrapers (fresh / stale / deliberately paused)
 *   - TCGplayer: the pricing pipeline's daily reference prices (date, or stale)
 * A paused store scrape is a neutral state, not a warning: the site knows the
 * data is old because we chose not to fetch it.
 */

interface RecentRun {
  retailer: string;
  rowsWritten: number;
  durationSeconds: number;
  createdAt: string;
  pages?: number | null;
  feedComplete?: boolean | null;
  feedCapped?: boolean | null;
  tier?: string | null;
}

interface TcgplayerBlock {
  priceDate: string | null;
  hoursSince: number | null;
  stale: boolean;
}

interface CoverageEntry {
  retailer: string;
  feedCapped: boolean | null;
}

interface GameFreshness {
  lastScrapeAt: string | null;
  lastListingUpdateAt: string | null;
  totalRows: number;
  inStockNmRows: number;
  stale: boolean;
  hoursSinceLastScrape: number | null;
  recentRuns: RecentRun[];
  tcgplayer?: TcgplayerBlock | null;
  storeScrape?: { paused: boolean } | null;
  coverage?: CoverageEntry[];
}

export interface GameScraperStatusProps {
  className?: string;
  /** Show the detailed panel (row counts + recent run log). Default: false (compact badges only). */
  detailed?: boolean;
}

interface Props extends GameScraperStatusProps {
  /** Game name as shown in the chip text, e.g. "Magic". */
  label: string;
  statusUrl: string;
}

export default function GameScraperStatus({ label, statusUrl, className = "", detailed = false }: Props) {
  const [data, setData] = useState<GameFreshness | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(statusUrl, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: GameFreshness | null) => setData(d))
      .catch(() => {});
    return () => controller.abort();
  }, [statusUrl]);

  const anchor = data?.lastScrapeAt ?? data?.lastListingUpdateAt;
  const relative = anchor ? formatRelative(anchor) : "unknown";
  const isLoading = data === null;
  const isPaused = data?.storeScrape?.paused === true;
  const isStale = data?.stale ?? true;
  const tcg = data?.tcgplayer ?? null;
  const capped = (data?.coverage ?? []).filter((c) => c.feedCapped === true).map((c) => c.retailer);

  const storeTone = isLoading
    ? "border-white/10 bg-control text-gray-500"
    : isPaused
    ? "border-white/10 bg-control text-gray-300"
    : isStale
    ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
    : "border-accent-teal/20 bg-accent-teal/10 text-tint-teal";
  const storeDot = isLoading
    ? "bg-gray-600"
    : isPaused
    ? "bg-gray-400"
    : isStale
    ? "bg-amber-400"
    : "bg-accent-teal animate-pulse";

  const storeText = isLoading
    ? "Checking scrape status…"
    : isPaused
    ? `${label} store prices paused${anchor ? ` · last ${relative}` : ""}`
    : isStale
    ? `${label} store prices may be stale ${anchor ? relative : ""}`
    : `${label} store prices scraped ${anchor ? relative : ""}`;

  const storeTitle = isPaused
    ? `${label} store scraping is paused on purpose${anchor ? `; last scrape ${new Date(anchor).toLocaleString()}` : ""}`
    : anchor
    ? `Last ${label} scrape: ${new Date(anchor).toLocaleString()}`
    : `${label} scrape status unknown`;

  const storeChip = (
    <button
      onClick={() => detailed && setOpen((v) => !v)}
      className={`inline-flex items-center gap-2 rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition ${storeTone} ${
        detailed ? "cursor-pointer hover:opacity-80" : "cursor-default"
      }`}
      title={storeTitle}
    >
      <span className={`h-2 w-2 rounded-full ${storeDot}`} />
      {storeText}
      {!isLoading && detailed && data && (
        <span className="ml-1 text-[10px] opacity-60">
          {data.inStockNmRows.toLocaleString()} in stock
          {open ? " ▲" : " ▼"}
        </span>
      )}
    </button>
  );

  const tcgChip = tcg && (
    <span
      className={`inline-flex items-center gap-2 rounded-lg border-2 px-2.5 py-1 text-xs font-bold ${
        tcg.stale ? "border-amber-500/30 bg-amber-500/10 text-amber-300" : "border-white/10 bg-control text-gray-300"
      }`}
      title={
        tcg.priceDate
          ? `TCGplayer reference prices as of ${new Date(tcg.priceDate).toLocaleString()} (daily publication, reference only)`
          : "TCGplayer reference prices"
      }
    >
      <span className={`h-2 w-2 rounded-full ${tcg.stale ? "bg-amber-400" : "bg-accent-teal"}`} />
      TCGplayer {tcg.priceDate ? formatDay(tcg.priceDate) : "—"}
      {tcg.stale ? " · stale" : ""}
    </span>
  );

  const badges = (
    <div className={`inline-flex flex-wrap items-center gap-2 ${className}`}>
      {storeChip}
      {tcgChip}
    </div>
  );

  if (!detailed) return badges;

  return (
    <div>
      {badges}
      {open && data && (
        <div className="mt-2 rounded-lg border border-border-default bg-panel p-4 text-xs space-y-3">
          {isPaused && (
            <p className="text-gray-400">
              Store scraping for {label} is paused on purpose. Listings below keep their last seen
              price{tcg ? "; TCGplayer reference prices continue to update daily" : ""}.
            </p>
          )}
          {capped.length > 0 && (
            <p className="text-gray-400">
              Partial feed at {capped.join(", ")}: the store lists more products than its public feed
              can expose, so a missing price there may be unknown rather than out of stock.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Total rows" value={data.totalRows.toLocaleString()} />
            <Stat label="In-stock NM" value={data.inStockNmRows.toLocaleString()} />
            <Stat
              label="Last scrape"
              value={data.lastScrapeAt ? formatRelative(data.lastScrapeAt) : "—"}
            />
            <Stat
              label="Hours since"
              value={
                data.hoursSinceLastScrape !== null
                  ? `${data.hoursSinceLastScrape.toFixed(1)}h`
                  : "—"
              }
              highlight={
                isPaused
                  ? undefined
                  : data.hoursSinceLastScrape !== null && data.hoursSinceLastScrape > 8
                  ? "amber"
                  : "green"
              }
            />
            {tcg && (
              <Stat
                label="TCGplayer prices"
                value={tcg.priceDate ? formatDay(tcg.priceDate) : "—"}
                highlight={tcg.stale ? "amber" : "green"}
              />
            )}
          </div>

          {data.recentRuns.length > 0 ? (
            <div>
              <p className="mb-2 font-mono text-[11px] text-text-muted">Recent scraper runs</p>
              <table className="w-full text-left">
                <thead>
                  <tr className="text-text-muted border-b border-border-default">
                    <th className="pb-1 pr-3 font-medium">Retailer</th>
                    <th className="pb-1 pr-3 font-medium">Rows written</th>
                    <th className="pb-1 pr-3 font-medium">Duration</th>
                    <th className="pb-1 pr-3 font-medium">Feed</th>
                    <th className="pb-1 font-medium">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {data.recentRuns.map((run, i) => (
                    <tr key={i} className="text-gray-400">
                      <td className="py-1 pr-3 font-mono text-gray-300">{run.retailer}</td>
                      <td className="py-1 pr-3">{run.rowsWritten.toLocaleString()}</td>
                      <td className="py-1 pr-3">{run.durationSeconds.toFixed(1)}s</td>
                      <td className="py-1 pr-3">{feedLabel(run)}</td>
                      <td className="py-1 text-gray-500">{formatRelative(run.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-gray-500">
              No scraper runs recorded yet. The scheduled scrape runs several times a day; the first run
              will appear here once it has written rows.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function feedLabel(run: RecentRun): string {
  if (run.feedCapped === true) return "capped";
  if (run.feedComplete === true) return run.tier ? `complete · ${run.tier}` : "complete";
  if (run.feedComplete === false) return "partial";
  return "—";
}

function Stat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: "green" | "amber";
}) {
  return (
    <div className="rounded-lg border border-border-default bg-inset px-3 py-2">
      <p className="text-gray-500 uppercase tracking-wider text-[10px]">{label}</p>
      <p
        className={`mt-0.5 font-mono font-semibold ${
          highlight === "green"
            ? "text-accent-teal"
            : highlight === "amber"
            ? "text-amber-400"
            : "text-white"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function formatRelative(value: string): string {
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return "recently";
  const diffMs = Date.now() - ts;
  const mins = Math.max(0, Math.round(diffMs / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

function formatDay(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-CA", { month: "short", day: "numeric" }).format(date);
}
