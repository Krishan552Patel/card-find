import { cache } from "react";
import { withCache } from "./cache";
import { getOracleConnection, getOracleDbModule } from "./oracle-client";

/**
 * Source-aware price freshness.
 *
 * A game's prices now come from two independent pipelines: the retailer
 * scrapers (oracle_shadow_*_products, run log in oracle_shadow_run_log) and
 * the pricing pipeline's TCGplayer views (v_tcg_prices_<game>). A store scrape can
 * be paused on purpose (STORE_SCRAPE_PAUSED_GAMES) while TCGplayer keeps
 * refreshing, so the status payloads report both instead of one amber
 * "may be stale" that cannot tell the two apart.
 *
 * Everything that touches Oracle here is optional data for a status page:
 * a missing view (ORA-942) or a column the scraper has not added yet
 * (ORA-904) means "unknown", never an error for the caller.
 */

export type StatusGame = "fab" | "magic" | "pokemon" | "riftbound";

export interface TcgplayerFreshness {
  priceDate: string | null;
  hoursSince: number | null;
  stale: boolean;
}

export interface StoreScrapeState {
  paused: boolean;
}

/** Coverage of one retailer's latest scrape run, from oracle_shadow_run_log. */
export interface RetailerCoverage {
  retailer: string;
  createdAt: string;
  /** Feed pages fetched; null until the scraper records it. */
  pages: number | null;
  /** Pagination reached the natural end; null = unknown. */
  feedComplete: boolean | null;
  /** Feed hit Shopify's 25,000-product ceiling, so listings past it are invisible. */
  feedCapped: boolean | null;
  /** "hot" / "cold" feed tier; null until the scraper records it. */
  tier: string | null;
}

export type CoverageFields = Pick<RetailerCoverage, "pages" | "feedComplete" | "feedCapped" | "tier">;

/** TCGplayer sources publish about once a day; past this the view is considered stale. */
export const TCGPLAYER_STALE_HOURS = 30;

const TCG_VIEWS: Record<StatusGame, string> = {
  fab: "v_tcg_prices_fab",
  magic: "v_tcg_prices_magic",
  pokemon: "v_tcg_prices_pokemon",
  riftbound: "v_tcg_prices_riftbound",
};

const RUN_LOG_PREFIX: Record<StatusGame, string> = {
  fab: "fab-%",
  magic: "magic-%",
  pokemon: "pokemon-%",
  riftbound: "riftbound-%",
};

// ── Pure helpers (unit-tested) ─────────────────────────────────────────────

/** `STORE_SCRAPE_PAUSED_GAMES="pokemon, magic"` -> {"pokemon", "magic"}. */
export function parsePausedGames(value: string | null | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isStoreScrapePaused(
  game: StatusGame,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return parsePausedGames(env.STORE_SCRAPE_PAUSED_GAMES).has(game);
}

export function storeScrapeState(game: StatusGame): StoreScrapeState {
  return { paused: isStoreScrapePaused(game) };
}

/**
 * Short public label for how a game's prices stand, from real data rather
 * than a hard-coded string: store listings first, TCGplayer reference prices
 * as the fallback, otherwise "coming soon".
 */
export function priceStatusLabel(input: {
  inStockNmRows: number;
  stale: boolean;
  tcgplayer: TcgplayerFreshness | null;
}): string {
  if (input.inStockNmRows > 0) return input.stale ? "Prices delayed" : "Prices live";
  if (input.tcgplayer && !input.tcgplayer.stale) return "TCGplayer prices";
  return "Prices coming soon";
}

/** Freshness block for a TCGplayer price date; null when there is no date at all. */
export function tcgplayerFreshnessFrom(
  priceDate: string | Date | null | undefined,
  now: number = Date.now(),
): TcgplayerFreshness | null {
  const iso = toIso(priceDate);
  if (!iso) return null;
  const hoursSince = (now - new Date(iso).getTime()) / 3_600_000;
  return { priceDate: iso, hoursSince, stale: !(hoursSince <= TCGPLAYER_STALE_HOURS) };
}

/** Rows of the latest-run-per-retailer query -> coverage entries. */
export function coverageFromRunRows(rows: Array<Record<string, unknown>>): RetailerCoverage[] {
  return rows.flatMap((row) => {
    const retailer = text(row.retailer_slug);
    const createdAt = toIso(row.created_at as string | Date | null | undefined);
    if (!retailer || !createdAt) return [];
    return [{
      retailer,
      createdAt,
      pages: numberOrNull(row.pages),
      feedComplete: flagOrNull(row.feed_complete),
      feedCapped: flagOrNull(row.feed_capped),
      tier: text(row.tier),
    }];
  });
}

/** Index coverage by retailer slug for the price tables. */
export function coverageBySlug(list: RetailerCoverage[]): Record<string, RetailerCoverage> {
  return Object.fromEntries(list.map((entry) => [entry.retailer, entry]));
}

/**
 * Attach coverage fields to the recent-runs list where the run is the
 * retailer's latest one (same retailer, same timestamp). Other runs are left
 * untouched so a consumer can tell "unknown" from "complete".
 */
export function mergeCoverageIntoRuns<T extends { retailer: string; createdAt: string }>(
  runs: T[],
  coverage: RetailerCoverage[],
): Array<T & Partial<CoverageFields>> {
  const latest = new Map(coverage.map((entry) => [`${entry.retailer}|${entry.createdAt}`, entry]));
  return runs.map((run) => {
    const match = latest.get(`${run.retailer}|${run.createdAt}`);
    if (!match) return run;
    return {
      ...run,
      pages: match.pages,
      feedComplete: match.feedComplete,
      feedCapped: match.feedCapped,
      tier: match.tier,
    };
  });
}

/** Retailers whose latest run was capped — the ones to label "partial feed". */
export function cappedRetailers(coverage: RetailerCoverage[]): string[] {
  return coverage.filter((entry) => entry.feedCapped === true).map((entry) => entry.retailer);
}

/** Oracle error number from either `errorNum` (node-oracledb) or a "ORA-00942" code string. */
export function oracleErrorNum(error: unknown): number | null {
  const candidate = error as { errorNum?: unknown; code?: unknown } | null;
  if (candidate && typeof candidate.errorNum === "number") return candidate.errorNum;
  if (candidate && typeof candidate.code === "string") {
    const match = /^ORA-(\d+)$/.exec(candidate.code);
    if (match) return Number(match[1]);
  }
  return null;
}

/** ORA-942 (no such table/view) and ORA-904 (no such column) mean "not provisioned yet". */
export function isMissingSchemaError(error: unknown): boolean {
  const num = oracleErrorNum(error);
  return num === 942 || num === 904;
}

// ── Oracle reads (server only) ─────────────────────────────────────────────

/**
 * Latest TCGplayer price date for a game, or null when the view does not
 * exist yet or holds no rows. Other Oracle errors propagate; callers that
 * build a status payload should `.catch(() => null)`.
 */
export const getTcgplayerFreshness = cache(async (game: StatusGame): Promise<TcgplayerFreshness | null> => {
  const priceDate = await withCache(`${game}:tcgplayer-freshness:v1`, 15 * 60, () =>
    fetchTcgplayerPriceDate(game),
  );
  return tcgplayerFreshnessFrom(priceDate);
});

async function fetchTcgplayerPriceDate(game: StatusGame): Promise<string | null> {
  try {
    const rows = await executeOracleRows(`SELECT MAX(price_date) "price_date" FROM ${TCG_VIEWS[game]}`);
    return toIso(rows[0]?.price_date as string | Date | null | undefined);
  } catch (error) {
    if (isMissingSchemaError(error)) return null;
    throw error;
  }
}

/**
 * Coverage of each retailer's most recent run for a game. Falls back to a
 * query without the coverage columns while the scraper has not added them,
 * in which case every coverage field is null (unknown).
 */
export const getRetailerCoverage = cache(async (game: StatusGame): Promise<RetailerCoverage[]> =>
  withCache(`${game}:scrape-coverage:v1`, 30 * 60, () => fetchRetailerCoverage(game)),
);

async function fetchRetailerCoverage(game: StatusGame): Promise<RetailerCoverage[]> {
  const prefix = RUN_LOG_PREFIX[game];
  try {
    return coverageFromRunRows(await executeOracleRows(latestRunQuery(true), { prefix }));
  } catch (error) {
    if (oracleErrorNum(error) !== 904) throw error;
    return coverageFromRunRows(await executeOracleRows(latestRunQuery(false), { prefix }));
  }
}

function latestRunQuery(withCoverageColumns: boolean): string {
  const extra = withCoverageColumns
    ? "pages, feed_complete, feed_capped, tier"
    : "NULL AS pages, NULL AS feed_complete, NULL AS feed_capped, NULL AS tier";
  return `
    SELECT retailer_slug "retailer_slug", created_at "created_at",
           pages "pages", feed_complete "feed_complete", feed_capped "feed_capped", tier "tier"
    FROM (
      SELECT retailer_slug, created_at, ${extra},
             ROW_NUMBER() OVER (PARTITION BY retailer_slug ORDER BY created_at DESC) AS rn
      FROM oracle_shadow_run_log
      WHERE source_name LIKE :prefix
    )
    WHERE rn = 1
  `;
}

async function executeOracleRows(
  query: string,
  binds: Record<string, string | number | null> = {},
): Promise<Array<Record<string, unknown>>> {
  const oracledb = await getOracleDbModule();
  const connection = await getOracleConnection();
  try {
    const result = await connection.execute<Record<string, unknown>>(query, binds, {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
    });
    return result.rows ?? [];
  } finally {
    await connection.close();
  }
}

// ── Value helpers ──────────────────────────────────────────────────────────

function toIso(value: string | Date | null | undefined): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const clean = text(value);
  if (!clean) return null;
  const parsed = new Date(clean);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const clean = String(value).trim();
  return clean.length > 0 ? clean : null;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function flagOrNull(value: unknown): boolean | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return parsed !== 0;
}
