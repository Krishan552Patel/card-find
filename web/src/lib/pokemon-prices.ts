import "server-only";

import { withCache, TTL, hashCacheSegment } from "./cache";
import { getPriceDataVersion } from "./price-data-version";
import {
  oraclePokemonPriceReadsEnabled,
  getOraclePokemonLowestPriceStats,
  getOraclePokemonLowestPriceStatsForIds,
  getOraclePokemonCardPrices,
  getOraclePokemonPriceHistory,
  type PokemonRetailerPrice,
  type PokemonPriceHistoryPoint,
} from "./oracle-pokemon-prices";
import {
  fetchR2PokemonTrending,
  priceTrendingReadsEnabled,
  type R2PokemonTrendingRow,
} from "./data/fetch-trending";
import { fetchPokemonCatalog, findPokemonCard, type PokemonCatalogCard } from "./pokemon";
import { pricesFromStats, type LowestPriceStat } from "./lowest-price-stats";

export type { PokemonRetailerPrice, PokemonPriceHistoryPoint };

const TRENDING_CACHE_VERSION = "v3";

export interface PokemonTrendingCard {
  card: PokemonCatalogCard;
  current_price: number;
  past_price: number;
  finish?: string;
  price_change: number;
  percent_change: number;
  retailer_count: number;
}

export type PokemonTrendingDirection = "up" | "down" | "both";

export function pricePokemonReadsEnabled() {
  return oraclePokemonPriceReadsEnabled();
}

/**
 * Returns a Map of lowercased tcgdex_id → lowest NM in-stock price (CAD).
 * Used for price filtering/sorting and by price alerts.
 */
export async function getPokemonLowestPrices(): Promise<Map<string, number>> {
  return pricesFromStats(await getPokemonLowestPriceStats());
}

/**
 * Returns a Map of lowercased tcgdex_id → { lowest NM in-stock price, number
 * of stores with NM stock }. Used by the browse API for grid tiles.
 *
 * Maps are not JSON-serialisable so we cache the entries array and rebuild.
 */
export async function getPokemonLowestPriceStats(): Promise<Map<string, LowestPriceStat>> {
  if (!pricePokemonReadsEnabled()) return new Map();
  return emptyIfPriceReadUnavailable(getPokemonLowestPriceStatsCached(), new Map());
}

async function getPokemonLowestPriceStatsCached(): Promise<Map<string, LowestPriceStat>> {
  // Scrape-versioned key: rolls as soon as a Pokémon scrape finishes instead
  // of serving the pre-scrape map for up to 12 h. "v2": entries carry a store
  // count, so no price-only v1 blob is read back.
  const version = await getPriceDataVersion("pokemon");
  const entries = await withCache<[string, LowestPriceStat][]>(
    `pokemon:lowest-prices:v2:${version}`,
    TTL.PRICE_STANDARD, // 12 h
    async () => {
      const map = await getOraclePokemonLowestPriceStats();
      return Array.from(map.entries());
    },
  );

  return new Map(entries);
}

export async function getPokemonLowestPricesForIds(
  tcgdexIds: string[],
): Promise<Map<string, LowestPriceStat>> {
  if (!pricePokemonReadsEnabled()) return new Map();

  const ids = uniqueLowercaseIds(tcgdexIds).slice(0, 1000);
  if (ids.length === 0) return new Map();
  return emptyIfPriceReadUnavailable(getPokemonLowestPricesForIdsCached(ids), new Map());
}

async function getPokemonLowestPricesForIdsCached(
  ids: string[],
): Promise<Map<string, LowestPriceStat>> {
  // Hash the id list (joined ids build huge key names) and fold in the scrape
  // version so the cache rolls after each scrape. v3: { price, stores } entries.
  const version = await getPriceDataVersion("pokemon");
  const entries = await withCache<[string, LowestPriceStat][]>(
    `pokemon:lowest-prices:ids:v3:${version}:${hashCacheSegment(ids)}`,
    TTL.PRICE_STANDARD,
    async () => {
      const map = await getOraclePokemonLowestPriceStatsForIds(ids);
      return Array.from(map.entries());
    },
  );

  return new Map(entries);
}

/**
 * Returns all current retailer listings for a single TCGdex card id.
 * Not cached — called once per card detail page render.
 */
export async function getPokemonCardPrices(
  tcgdexId: string,
): Promise<PokemonRetailerPrice[]> {
  if (!pricePokemonReadsEnabled()) return [];
  return emptyIfPriceReadUnavailable(getPokemonCardPricesCached(tcgdexId), []);
}

async function getPokemonCardPricesCached(
  tcgdexId: string,
): Promise<PokemonRetailerPrice[]> {
  const version = await getPriceDataVersion("pokemon");
  const key = `pokemon:card-prices:v1:${version}:${encodeURIComponent(tcgdexId.trim().toLowerCase())}`;
  return withCache<PokemonRetailerPrice[]>(
    key,
    TTL.PRICE_STANDARD,
    () => getOraclePokemonCardPrices(tcgdexId),
  );
}

/**
 * Returns price-history points for a single card from live Oracle data.
 * The R2 set-file history read is layered on top in fetchPokemonCardHistory().
 */
export async function getPokemonCardHistory(
  tcgdexId: string,
): Promise<PokemonPriceHistoryPoint[]> {
  if (!pricePokemonReadsEnabled()) return [];
  return emptyIfPriceReadUnavailable(getPokemonCardHistoryCached(tcgdexId), []);
}

async function getPokemonCardHistoryCached(
  tcgdexId: string,
): Promise<PokemonPriceHistoryPoint[]> {
  const key = `pokemon:history:v1:${encodeURIComponent(tcgdexId.trim().toLowerCase())}`;
  return withCache<PokemonPriceHistoryPoint[]>(
    key,
    TTL.HISTORY,
    () => getOraclePokemonPriceHistory(tcgdexId),
  );
}

// Treat non-critical price-read failures as "no live prices" so card pages
// still render when Oracle is temporarily busy or a fresh env lacks the table.
async function emptyIfPriceReadUnavailable<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === "ORA-00942" || code === "NJS-040") {
      console.warn(`Pokemon price read unavailable (${code}) - returning empty result.`);
      return fallback;
    }
    throw err;
  }
}

/**
 * Returns trending Pokémon cards for the given window + direction.
 * Fetches all directions together and filters post-cache so direction changes
 * don't evict each other from the cache.
 */
export async function getPokemonTrendingCards(
  days = 7,
  direction: PokemonTrendingDirection = "both",
): Promise<PokemonTrendingCard[]> {
  const safeDays = Math.min(90, Math.max(1, Math.trunc(days || 7)));
  const safeDirection: PokemonTrendingDirection =
    direction === "up" || direction === "down" ? direction : "both";

  const allCards = await withCache<PokemonTrendingCard[]>(
    `pokemon:trending:${TRENDING_CACHE_VERSION}:${safeDays}`,
    TTL.TRENDING, // 2 h
    () => fetchPokemonTrendingUncached(safeDays),
  );

  if (safeDirection === "both") return allCards;
  return allCards.filter((c) =>
    safeDirection === "up" ? c.price_change > 0 : c.price_change < 0,
  );
}

async function fetchPokemonTrendingUncached(
  safeDays: number,
): Promise<PokemonTrendingCard[]> {
  if (!priceTrendingReadsEnabled()) return [];

  const [catalog, rows] = await Promise.all([
    fetchPokemonCatalog(),
    fetchR2PokemonTrending(safeDays, "both"),
  ]);

  if (!rows) return [];

  return rows.flatMap((row: R2PokemonTrendingRow) => {
    const card = findPokemonCard(catalog, row.tcgdex_id);
    if (!card) return [];
    return [{
      card,
      current_price: Number(row.current_price),
      past_price: Number(row.past_price),
      price_change: Number(row.price_change),
      percent_change: Number(row.percent_change),
      retailer_count: Number(row.retailer_count ?? 0),
      finish: row.finish,
    }];
  });
}

function uniqueLowercaseIds(ids: string[]) {
  return Array.from(
    new Set(
      ids
        .map((id) => id.trim().toLowerCase())
        .filter(Boolean),
    ),
  ).sort();
}
