import {
  getOracleCardPrices,
  getOracleDeckCardAllPrices,
  getOracleDeckCardAllPricesBatch,
  getOracleLowestNMPricesByCard,
  getOracleLowestNMPricesByPrinting,
  getOraclePriceFreshness,
  type DeckCardRequest,
} from "./oracle-current-prices";
import {
  browseOracleCards,
  getOracleAvailableArtVariations,
  getOracleAvailableEditions,
  getOracleAvailableFusions,
  getOracleAvailableKeywords,
  getOracleAvailableSets,
  getOracleAvailableSpecializations,
  getOracleAvailableSubtypes,
  getOracleAvailableTalents,
  getOracleCard,
  getOracleCardPrintings,
  getOracleFilterOptions,
  getOraclePrintingParent,
  getOracleStats,
  lookupOracleCardsByNames,
  searchOracleCardsQuick,
} from "./oracle-catalog";
import {
  fetchR2FabTrending,
  logPriceTrendingError,
  priceTrendingReadsEnabled,
} from "./data/fetch-trending";
import { cache } from "react";
import { withCache, getPriceTTL, TTL } from "./cache";
import { getPriceDataVersion } from "./price-data-version";
import type {
  Card,
  Printing,
  RetailerPrice,
  PriceFreshness,
  FilterOptions,
  SearchResult,
  TrendingCard,
} from "./types";

interface CrossFilters {
  keywords?: string[]; subtypes?: string[]; talent?: string;
  fusion?: string[]; specialization?: string; class?: string;
  artVariation?: string; set?: string; edition?: string;
}

// ============================================================
// SEARCH
// ============================================================

// Lightweight search used by borrowing modal — no retailer join, no stock filter
export async function searchCardsQuick(
  query: string,
  limit: number = 20
): Promise<SearchResult[]> {
  return searchOracleCardsQuick(query, limit);
}

// Bulk exact-name lookup used by deck list import
export interface CardLookupRow {
  unique_id: string;
  name: string;
  image_url: string | null;
}

export async function lookupCardsByNames(
  names: string[]
): Promise<CardLookupRow[]> {
  if (names.length === 0) return [];
  return lookupOracleCardsByNames(names);
}

// ============================================================
// CARD DETAIL
// ============================================================

// Bump this when the shape of a Redis-cached object changes (new/renamed
// field on Card/Printing/RetailerPrice): entries cached by the previous
// deploy otherwise keep their old shape for up to a full TTL (12-24h) and a
// page dereferencing the new field crashes in production only — the exact
// "Server Components render error" digest pages that work fine locally.
const FAB_CACHE_SHAPE = "v2";

// `cache()` from React dedupes calls within a single server render. The card
// detail page reads each of these in both `generateMetadata` and the page body,
// and Redis (withCache) is optional — without this, that's two Oracle
// round-trips per render. `cache()` collapses them to one regardless of Redis.
export const getCard = cache(
  async (uniqueId: string): Promise<Card | null> =>
    withCache(`fab:card:oracle:${FAB_CACHE_SHAPE}:${uniqueId}`, TTL.CARD, () =>
      getOracleCard(uniqueId)
    )
);

export const getPrintingParent = cache(
  async (printingUniqueId: string): Promise<string | null> =>
    getOraclePrintingParent(printingUniqueId)
);

export const getCardPrintings = cache(
  async (cardUniqueId: string): Promise<Printing[]> =>
    withCache(`fab:printings:oracle:${FAB_CACHE_SHAPE}:${cardUniqueId}`, TTL.PRINTINGS, () =>
      getOracleCardPrintings(cardUniqueId)
    )
);

// ============================================================
// PRICES
// ============================================================

export const getCardPrices = cache(
  async (
    cardUniqueId: string,
    inStockOnly: boolean = true
  ): Promise<RetailerPrice[]> => {
    // The scrape-version segment rolls this key when a scrape finishes, so a
    // fresh scrape is visible immediately instead of waiting out the 12 h TTL.
    const [ttl, version] = await Promise.all([
      getPriceTTL(cardUniqueId),
      getPriceDataVersion("fab"),
    ]);
    return withCache(
      `fab:prices:oracle:${FAB_CACHE_SHAPE}:${version}:${cardUniqueId}:${inStockOnly ? 1 : 0}`,
      ttl,
      () => getOracleCardPrices(cardUniqueId, inStockOnly)
    );
  }
);

// ============================================================
// BROWSE / FILTER
// ============================================================

// Filter options are expensive to compute (9 queries incl. two full-table
// scans). Redis (withCache) handles cross-request caching when configured;
// `cache()` dedupes within a single render so the browse page never recomputes
// them twice in one request even with Redis disabled.
export const getFilterOptions = cache(
  async (): Promise<FilterOptions> =>
    withCache(`fab:filters:oracle:v2`, TTL.FILTERS, () =>
      getOracleFilterOptions()
    )
);

export async function browseCards(params: {
  query?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  set?: string;
  rarity?: string;
  foiling?: string;
  edition?: string;
  color?: string;
  class?: string;
  pitch?: string;
  keyword?: string;
  subtype?: string;
  talent?: string;
  fusion?: string;
  specialization?: string;
  artVariation?: string;
  inStockOnly?: boolean;
  power?: string;
  health?: string;
  cost?: string;
  defense?: string;
}): Promise<{ cards: Card[]; total: number }> {
  return browseOracleCards(params);
}

// ============================================================
// STATS
// ============================================================

export const getStats = cache(
  async (): Promise<{
    totalCards: number;
    totalPrintings: number;
    totalRetailerProducts: number;
    retailers: number;
  }> => withCache(`fab:stats:oracle`, 6 * 60 * 60, () => getOracleStats())
);

export const getPriceFreshness = cache(
  async (): Promise<PriceFreshness> =>
    withCache(`fab:price-freshness:oracle`, 5 * 60, () =>
      getOraclePriceFreshness()
    )
);

async function getTrendingDataVersion(): Promise<string> {
  try {
    const freshness = await getPriceFreshness();
    return (
      freshness.lastHistoryWriteAt ??
      freshness.lastSuccessfulScrapeAt ??
      freshness.latestHistoryDate ??
      "unknown"
    );
  } catch {
    return "unknown";
  }
}

export async function getAvailableSubtypes(
  selected: string[],
  crossFilters?: CrossFilters
): Promise<string[]> {
  return getOracleAvailableSubtypes(selected, crossFilters);
}

export async function getAvailableKeywords(
  selected: string[],
  crossFilters?: CrossFilters
): Promise<string[]> {
  return getOracleAvailableKeywords(selected, crossFilters);
}

export async function getAvailableTalents(
  crossFilters?: CrossFilters
): Promise<string[]> {
  return getOracleAvailableTalents(crossFilters);
}

export async function getAvailableArtVariations(
  crossFilters?: CrossFilters
): Promise<string[]> {
  return getOracleAvailableArtVariations(crossFilters);
}

export async function getAvailableSets(
  crossFilters?: CrossFilters
): Promise<string[]> {
  return getOracleAvailableSets(crossFilters);
}

export async function getAvailableEditions(
  crossFilters?: CrossFilters
): Promise<string[]> {
  return getOracleAvailableEditions(crossFilters);
}

export async function getAvailableFusions(
  crossFilters?: CrossFilters
): Promise<string[]> {
  return getOracleAvailableFusions(crossFilters);
}

export async function getAvailableSpecializations(
  crossFilters?: CrossFilters
): Promise<string[]> {
  return getOracleAvailableSpecializations(crossFilters);
}

// ============================================================
// TRENDING
// ============================================================

const VALID_DAYS = [1, 7, 14, 30, 90] as const;
const TRENDING_CACHE_VERSION = "v3"; // v3: rows carry retailer_count
type TrendingDays = (typeof VALID_DAYS)[number];

export async function getTrendingCards(params: {
  days?: number;
  direction?: "up" | "down" | "both";
  minMove?: number;
  minPrice?: number;
  maxPrice?: number;
  rarity?: string;
  foiling?: string;
  set?: string;
  edition?: string;
  retailer?: string;
  class?: string;
  sortBy?: "dollar" | "percent";
}): Promise<TrendingCard[]> {
  const safeDays: TrendingDays = VALID_DAYS.includes(params.days as TrendingDays)
    ? (params.days as TrendingDays)
    : 7;

  const dataVersion = await getTrendingDataVersion();

  // Stable cache key from all params and the latest price data version.
  const cacheKey = `fab:trending:${TRENDING_CACHE_VERSION}:${safeDays}:${[
    dataVersion,
    params.direction ?? "both",
    params.sortBy ?? "dollar",
    params.minMove ?? 0,
    params.minPrice ?? 0,
    params.maxPrice ?? 999999,
    params.rarity ?? "",
    params.foiling ?? "",
    params.set ?? "",
    params.edition ?? "",
    params.retailer ?? "",
    params.class ?? "",
  ].join(":")}`;

  try {
    return await withCache(cacheKey, TTL.TRENDING, async () => {
      if (!priceTrendingReadsEnabled()) return [];
      try {
        return await fetchR2FabTrending({ ...params, days: safeDays });
      } catch (error) {
        logPriceTrendingError("getTrendingCards", error);
        return [];
      }
    });
  } catch (err) {
    console.error("[getTrendingCards] Error:", err);
    return [];
  }
}

// ============================================================
// COLLECTION — current lowest NM price per specific printing
// ============================================================

/**
 * Returns the lowest in-stock NM price for each printing_unique_id.
 */
export async function getLowestNMPricesByPrinting(
  printingUniqueIds: string[]
): Promise<Record<string, number>> {
  if (printingUniqueIds.length === 0) return {};
  return getOracleLowestNMPricesByPrinting(printingUniqueIds);
}

// ============================================================
// WATCHLIST — current lowest NM price for a card
// ============================================================

export async function getLowestNMPrices(
  cardUniqueIds: string[]
): Promise<Record<string, number>> {
  if (cardUniqueIds.length === 0) return {};
  return getOracleLowestNMPricesByCard(cardUniqueIds);
}

// ── Deck Checkout ────────────────────────────────────────────────────────────

/**
 * Returns ALL in-stock NM listings for a card across every retailer, foiling, and edition.
 */
export async function getDeckCardAllPrices(
  name: string,
  pitch: string | null
): Promise<Array<{
  card_name: string;
  card_unique_id: string;
  image_url: string | null;
  retailer_slug: string;
  retailer_name: string;
  shopify_variant_id: string;
  price_cad: number;
  product_url: string;
  foiling: string | null;
  edition: string | null;
  rarity: string | null;
  set_id: string | null;
  card_id: string | null;
}>> {
  return getOracleDeckCardAllPrices(name, pitch);
}

/**
 * Same as `getDeckCardAllPrices` for a whole deck list at once — three Oracle
 * round trips total rather than three per line. Results align positionally
 * with `requests`.
 */
export async function getDeckCardAllPricesBatch(requests: DeckCardRequest[]) {
  return getOracleDeckCardAllPricesBatch(requests);
}

/**
 * Find the cheapest in-stock NM listing for a card (any printing / edition / foiling).
 */
export async function getDeckCardPrice(
  name: string,
  pitch: string | null
): Promise<{
  card_name: string;
  card_unique_id: string;
  image_url: string | null;
  retailer_slug: string;
  retailer_name: string;
  shopify_variant_id: string;
  price_cad: number;
  product_url: string;
  foiling: string | null;
  edition: string | null;
} | null> {
  const rows = await getOracleDeckCardAllPrices(name, pitch);
  const first = rows[0];
  if (!first) return null;
  return {
    card_name: first.card_name,
    card_unique_id: first.card_unique_id,
    image_url: first.image_url,
    retailer_slug: first.retailer_slug,
    retailer_name: first.retailer_name,
    shopify_variant_id: first.shopify_variant_id,
    price_cad: first.price_cad,
    product_url: first.product_url,
    foiling: first.foiling,
    edition: first.edition,
  };
}
