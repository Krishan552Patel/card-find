import "server-only";

import { withCache, TTL, hashCacheSegment } from "./cache";
import { getPriceDataVersion } from "./price-data-version";
import {
  oracleMagicPriceReadsEnabled,
  getOracleMagicLowestPriceStats,
  getOracleMagicCardPrices,
  getOracleMagicPriceHistory,
  getOracleMagicListingsForScryfallIds,
  type MagicRetailerPrice,
  type MagicPriceHistoryPoint,
} from "./oracle-magic-prices";
import {
  fetchR2MagicTrending,
  priceTrendingReadsEnabled,
  type R2MagicTrendingRow,
} from "./data/fetch-trending";
import { fetchMagicCatalog, findMagicCard, type MagicCatalogCard } from "./magic";
import {
  pricesFromStats,
  statsFromListings,
  type LowestPriceStat,
} from "./lowest-price-stats";

export type { MagicRetailerPrice, MagicPriceHistoryPoint };

const TRENDING_CACHE_VERSION = "v2";

export interface MagicTrendingCard {
  card: MagicCatalogCard;
  current_price: number;
  past_price: number;
  price_change: number;
  percent_change: number;
  retailer_count: number;
  finish?: string;
}

export type MagicTrendingDirection = "up" | "down" | "both";

export function priceMagicReadsEnabled() {
  return oracleMagicPriceReadsEnabled();
}

/**
 * Returns a Map of lowercased scryfall_id → lowest NM in-stock price (CAD).
 * Used for price filtering/sorting and by price alerts.
 */
export async function getMagicLowestPrices(): Promise<Map<string, number>> {
  return pricesFromStats(await getMagicLowestPriceStats());
}

/**
 * Returns a Map of lowercased scryfall_id → { lowest NM in-stock price, number
 * of stores with NM stock }. Used by the browse API for grid tiles.
 *
 * Maps are not JSON-serialisable so we cache the entries array and rebuild.
 */
export async function getMagicLowestPriceStats(): Promise<Map<string, LowestPriceStat>> {
  if (!priceMagicReadsEnabled()) return new Map();

  // Scrape-versioned key: rolls as soon as a Magic scrape finishes instead of
  // serving the pre-scrape map for up to 12 h. "v2": entries carry a store
  // count, so no price-only v1 blob is read back.
  const version = await getPriceDataVersion("magic");
  const entries = await withCache<[string, LowestPriceStat][]>(
    `magic:lowest-prices:v2:${version}`,
    TTL.PRICE_STANDARD, // 12 h
    async () => {
      const map = await emptyIfTableMissing(getOracleMagicLowestPriceStats(), new Map());
      return Array.from(map.entries());
    },
  );

  return new Map(entries);
}

export async function getMagicLowestPricesForIds(
  scryfallIds: string[],
): Promise<Map<string, LowestPriceStat>> {
  if (!priceMagicReadsEnabled()) return new Map();

  const ids = uniqueLowercaseIds(scryfallIds).slice(0, 1000);
  if (ids.length === 0) return new Map();

  // Hash the id list (1,000 UUIDs would otherwise build a ~37 KB key name)
  // and fold in the scrape version so the cache rolls after each scrape.
  // v3: entries are { price, stores } instead of a bare price.
  const version = await getPriceDataVersion("magic");
  const entries = await withCache<[string, LowestPriceStat][]>(
    `magic:lowest-prices:ids:v3:${version}:${hashCacheSegment(ids)}`,
    TTL.PRICE_STANDARD,
    async () => {
      const listings = await emptyIfTableMissing(
        getOracleMagicListingsForScryfallIds(ids),
        [] as MagicRetailerPrice[],
      );
      // Listings are already NM + in stock (see getOracleMagicListingsForScryfallIds).
      const stats = statsFromListings(
        listings.map((listing) => ({
          id: listing.scryfall_id.toLowerCase(),
          price: Number(listing.price_cad),
          retailer: listing.retailer_slug,
        })),
      );
      return Array.from(stats.entries());
    },
  );

  return new Map(entries);
}

/**
 * Returns all current retailer listings for a single Scryfall card UUID.
 * Not cached — called once per card detail page render.
 */
export async function getMagicCardPrices(
  scryfallId: string,
): Promise<MagicRetailerPrice[]> {
  if (!priceMagicReadsEnabled()) return [];
  return emptyIfTableMissing(getOracleMagicCardPrices(scryfallId), []);
}

/**
 * Returns price-history points for a single card from live Oracle (today only).
 * This is the FALLBACK path: card pages read multi-day history from the R2 set
 * files via `fetchMagicCardHistory` (lib/data/fetch-prices.ts), which only calls
 * this when R2 has no data for the card.
 */
export async function getMagicCardHistory(
  scryfallId: string,
): Promise<MagicPriceHistoryPoint[]> {
  if (!priceMagicReadsEnabled()) return [];
  return emptyIfTableMissing(getOracleMagicPriceHistory(scryfallId), []);
}

// When the shadow-magic-products table isn't provisioned yet (local dev, fresh
// envs), Oracle throws ORA-00942. Treat that as "no data" rather than a 500 —
// the page should render the cards with empty price/history sections.
async function emptyIfTableMissing<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    if ((err as { code?: string } | null)?.code === "ORA-00942") {
      console.warn("Magic shadow-prices table missing — returning empty result.");
      return fallback;
    }
    throw err;
  }
}

/**
 * Returns trending Magic cards for the given window + direction.
 * Fetches all directions together and filters post-cache so direction changes
 * don't evict each other from the cache.
 */
export async function getMagicTrendingCards(
  days = 7,
  direction: MagicTrendingDirection = "both",
): Promise<MagicTrendingCard[]> {
  const safeDays = Math.min(90, Math.max(1, Math.trunc(days || 7)));
  const safeDirection: MagicTrendingDirection =
    direction === "up" || direction === "down" ? direction : "both";

  const allCards = await withCache<MagicTrendingCard[]>(
    `magic:trending:${TRENDING_CACHE_VERSION}:${safeDays}`,
    TTL.TRENDING, // 2 h
    () => fetchMagicTrendingUncached(safeDays),
  );

  if (safeDirection === "both") return allCards;
  return allCards.filter((c) =>
    safeDirection === "up" ? c.price_change > 0 : c.price_change < 0,
  );
}

async function fetchMagicTrendingUncached(
  safeDays: number,
): Promise<MagicTrendingCard[]> {
  if (!priceTrendingReadsEnabled()) return [];

  const [catalog, rows] = await Promise.all([
    fetchMagicCatalog(),
    fetchR2MagicTrending(safeDays, "both"),
  ]);

  if (!rows) return [];

  return rows.flatMap((row: R2MagicTrendingRow) => {
    const card = findMagicCard(catalog, row.scryfall_id);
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

// ── Deck checkout helpers ────────────────────────────────────────────────────

/**
 * For a single deck-list entry, return:
 *   - matched: the catalog card(s) whose name (and optional set/collector hint)
 *     match the input
 *   - listings: all in-stock NM retailer listings for those scryfall IDs
 *
 * Caller chooses how to display options (cheapest per retailer, all printings,
 * etc.). Returns empty arrays if Magic price reads are disabled or no match
 * exists in the catalog.
 */
export async function getMagicDeckCardOptions(input: {
  name: string;
  setHint?: string | null;
  collectorNumber?: string | null;
}): Promise<{
  matched: MagicCatalogCard[];
  listings: MagicRetailerPrice[];
}> {
  if (!priceMagicReadsEnabled()) return { matched: [], listings: [] };

  const catalog = await fetchMagicCatalog();
  const matched = findMagicCardsByName(catalog.cards, input);
  if (matched.length === 0) return { matched: [], listings: [] };

  const scryfallIds = matched.map((card) => card.id.toLowerCase());
  const listings = await emptyIfTableMissing(
    getOracleMagicListingsForScryfallIds(scryfallIds),
    [] as MagicRetailerPrice[],
  );

  return { matched, listings };
}

export interface MagicDeckCardInput {
  name: string;
  setHint?: string | null;
  collectorNumber?: string | null;
}

/**
 * `getMagicDeckCardOptions` for a whole deck list in one listings query.
 *
 * Name matching runs against the in-memory catalog, so the only DB work is a
 * single lookup over every scryfall id the list resolved to. Results align
 * positionally with `inputs`.
 */
export async function getMagicDeckCardOptionsBatch(
  inputs: MagicDeckCardInput[],
): Promise<Array<{ matched: MagicCatalogCard[]; listings: MagicRetailerPrice[] }>> {
  const empty = () => ({ matched: [] as MagicCatalogCard[], listings: [] as MagicRetailerPrice[] });
  if (inputs.length === 0) return [];
  if (!priceMagicReadsEnabled()) return inputs.map(empty);

  const catalog = await fetchMagicCatalog();
  const matchedPerInput = inputs.map((input) => {
    const direct = findMagicCardsByName(catalog.cards, input);
    // Double-faced cards are often pasted as just the front face; fall back to
    // the half before "//" the same way the single-card path does.
    if (direct.length > 0 || !input.name.includes("//")) return direct;
    return findMagicCardsByName(catalog.cards, { ...input, name: input.name.split("//")[0].trim() });
  });

  const allIds = Array.from(
    new Set(matchedPerInput.flat().map((card) => card.id.toLowerCase())),
  );
  if (allIds.length === 0) return inputs.map(empty);

  const listings = await emptyIfTableMissing(
    getOracleMagicListingsForScryfallIds(allIds),
    [] as MagicRetailerPrice[],
  );

  const listingsById = new Map<string, MagicRetailerPrice[]>();
  for (const listing of listings) {
    const id = listing.scryfall_id.toLowerCase();
    const bucket = listingsById.get(id);
    if (bucket) bucket.push(listing);
    else listingsById.set(id, [listing]);
  }

  return matchedPerInput.map((matched) => ({
    matched,
    listings: matched.flatMap((card) => listingsById.get(card.id.toLowerCase()) ?? []),
  }));
}

function findMagicCardsByName(
  cards: MagicCatalogCard[],
  input: { name: string; setHint?: string | null; collectorNumber?: string | null },
): MagicCatalogCard[] {
  const target = input.name.trim().toLowerCase();
  if (!target) return [];

  const exact = cards.filter((card) => card.name.toLowerCase() === target);
  if (exact.length === 0) return [];

  // If the line included an explicit set + collector hint, narrow down so the
  // user gets the exact printing they asked for. Otherwise return all matches
  // and let the caller pick the cheapest.
  if (input.setHint && input.collectorNumber) {
    const set = input.setHint.toUpperCase();
    const cn = input.collectorNumber.toLowerCase();
    const exactPrint = exact.find(
      (card) =>
        card.setCode.toUpperCase() === set &&
        card.collectorNumber.toLowerCase() === cn,
    );
    if (exactPrint) return [exactPrint];
  }
  if (input.setHint) {
    const set = input.setHint.toUpperCase();
    const setMatches = exact.filter((card) => card.setCode.toUpperCase() === set);
    if (setMatches.length > 0) return setMatches;
  }

  return exact;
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
