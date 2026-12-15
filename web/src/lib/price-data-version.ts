import "server-only";

import { getOracleConnection, getOracleDbModule } from "./oracle-client";
import { withCache } from "./cache";

export type PriceDataGame = "fab" | "magic" | "pokemon" | "riftbound";

const VERSION_TTL_SECONDS = 5 * 60;
const VERSION_MEMORY_TTL_MS = 5 * 60 * 1000;

const versionMemo = new Map<
  PriceDataGame,
  { expiresAt: number; promise: Promise<string> }
>();

/**
 * Short version token for a game's current price data — the timestamp of the
 * last successful scrape run from oracle_shadow_run_log. Folded into price
 * cache keys (the same pattern getTrendingCards uses) so a finished scrape
 * naturally rolls every price cache instead of waiting out the 12 h TTLs.
 *
 * Cheap by construction: one tiny Oracle query, memoized in-process and in
 * Redis for ~5 min. Errors resolve to "unknown" so price caching still works
 * when the run log is unreachable — keys just stop rolling until it recovers.
 */
export async function getPriceDataVersion(game: PriceDataGame): Promise<string> {
  const now = Date.now();
  const cached = versionMemo.get(game);
  if (cached && cached.expiresAt > now) return cached.promise;

  const promise = withCache(`price-version:${game}`, VERSION_TTL_SECONDS, () =>
    fetchLastScrapeStamp(game)
  ).catch(() => "unknown");
  versionMemo.set(game, { expiresAt: now + VERSION_MEMORY_TTL_MS, promise });
  return promise;
}

async function fetchLastScrapeStamp(game: PriceDataGame): Promise<string> {
  const connection = await getOracleConnection();
  try {
    const oracledb = await getOracleDbModule();
    const result = await connection.execute<{ last_run: unknown }>(
      `SELECT TO_CHAR(MAX(created_at) AT TIME ZONE 'UTC', 'YYYYMMDD"T"HH24MISS') "last_run"
       FROM oracle_shadow_run_log
       WHERE source_name LIKE :prefix
         AND rows_read > 0`,
      { prefix: `${game}-%` },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const value = result.rows?.[0]?.last_run;
    return value ? String(value) : "none";
  } finally {
    await connection.close();
  }
}
