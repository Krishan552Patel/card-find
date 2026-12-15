import "server-only";
import {
  fetchR2RiftboundTrending,
  logPriceTrendingError,
  priceTrendingReadsEnabled,
} from "@/lib/data/fetch-trending";
import {
  getOracleRiftboundCardPrices,
  getOracleRiftboundLowestPriceStats,
  getOracleRiftboundPriceHistory,
} from "@/lib/oracle-riftbound-prices";
import {
  fetchRiftboundCatalog,
  findRiftboundCard,
  type RiftboundCatalogCard,
} from "@/lib/riftbound";
import { withCache, TTL } from "@/lib/cache";
import { getPriceDataVersion } from "@/lib/price-data-version";
import { pricesFromStats, type LowestPriceStat } from "@/lib/lowest-price-stats";

const TRENDING_CACHE_VERSION = "v2";

export interface RiftboundRetailerPrice {
  retailer_slug: string;
  retailer_name: string;
  // Shopify variant id — needed to build retailer cart permalinks.
  external_variant_id: string | null;
  product_title: string | null;
  variant_title: string | null;
  price_cad: number;
  compare_at_price_cad: number | null;
  in_stock: boolean;
  product_url: string | null;
  riftbound_id: string;
  condition: string;
  updated_at: string;
}

export interface RiftboundPriceHistoryPoint {
  scraped_date: string;
  price_cad: number;
  in_stock: boolean;
  retailer_slug: string;
  retailer_name: string;
  riftbound_id: string;
  condition: string;
}

export interface RiftboundTrendingCard {
  card: RiftboundCatalogCard;
  current_price: number;
  past_price: number;
  price_change: number;
  percent_change: number;
  retailer_count: number;
}

export type RiftboundTrendingDirection = "up" | "down" | "both";

// Lowest NM in-stock price per card; used for filtering/sorting and alerts.
export async function getRiftboundLowestPrices(): Promise<Map<string, number>> {
  return pricesFromStats(await getRiftboundLowestPriceStats());
}

// { price, stores } per card for grid tiles.
// Maps are not JSON-serialisable, so we cache the entries array and reconstruct.
export async function getRiftboundLowestPriceStats(): Promise<Map<string, LowestPriceStat>> {
  // Scrape-versioned key: rolls as soon as a Riftbound scrape finishes instead
  // of serving the pre-scrape map for up to 12 h. "v2": entries carry a store
  // count, so no price-only v1 blob is read back.
  const version = await getPriceDataVersion("riftbound");
  const entries = await withCache<[string, LowestPriceStat][]>(
    `riftbound:lowest-prices:v2:${version}`,
    TTL.PRICE_STANDARD, // 12 h
    async () => {
      const map = await getOracleRiftboundLowestPriceStats();
      return Array.from(map.entries());
    },
  );
  return new Map(entries);
}

// Bump when the shape of RiftboundRetailerPrice changes. The scrape-version
// segment below only rolls on a new scrape, so without this a deploy that adds
// a field reads 12 h of cached rows that lack it.
const RIFTBOUND_PRICE_SHAPE = "v2-variant-id";

export async function getRiftboundCardPrices(riftboundId: string): Promise<RiftboundRetailerPrice[]> {
  const version = await getPriceDataVersion("riftbound");
  const key = `riftbound:prices:${RIFTBOUND_PRICE_SHAPE}:${version}:${riftboundId.toLowerCase()}`;
  return withCache<RiftboundRetailerPrice[]>(
    key,
    TTL.PRICE_STANDARD, // 12 h
    () => getOracleRiftboundCardPrices(riftboundId),
  );
}

export async function getRiftboundPriceHistory(riftboundId: string): Promise<RiftboundPriceHistoryPoint[]> {
  const key = `riftbound:history:${riftboundId.toLowerCase()}`;
  return withCache<RiftboundPriceHistoryPoint[]>(
    key,
    TTL.HISTORY, // 24 h — historical rows are immutable
    () => getOracleRiftboundPriceHistory(riftboundId),
  );
}

export async function getRiftboundTrendingCards(
  days = 7,
  direction: RiftboundTrendingDirection = "both",
): Promise<RiftboundTrendingCard[]> {
  const safeDays = Math.min(90, Math.max(1, Math.trunc(days || 7)));
  const safeDirection: RiftboundTrendingDirection =
    direction === "up" || direction === "down" ? direction : "both";

  // Cache all directions together under a days-only key so a stale empty entry
  // for one direction (e.g. "both" on first SSR before R2 has data) does not
  // block the other directions from seeing fresh data.  Direction filtering is
  // applied post-cache so every caller always shares the same warm copy.
  const allCards = await withCache<RiftboundTrendingCard[]>(
    `riftbound:trending:${TRENDING_CACHE_VERSION}:${safeDays}`,
    TTL.TRENDING, // 2 h
    () => fetchRiftboundTrendingUncached(safeDays),
  );

  if (safeDirection === "both") return allCards;
  return allCards.filter((c) =>
    safeDirection === "up" ? c.price_change > 0 : c.price_change < 0,
  );
}

async function fetchRiftboundTrendingUncached(
  safeDays: number,
): Promise<RiftboundTrendingCard[]> {
  if (priceTrendingReadsEnabled()) {
    try {
      const [catalog, rows] = await Promise.all([
        fetchRiftboundCatalog(),
        fetchR2RiftboundTrending(safeDays, "both"),
      ]);
      if (rows) {
        return rows.flatMap((row) => {
          const card = findRiftboundCard(catalog, row.riftbound_id);
          if (!card) return [];
          return [{
            card,
            current_price: Number(row.current_price),
            past_price: Number(row.past_price),
            price_change: Number(row.price_change),
            percent_change: Number(row.percent_change),
            retailer_count: Number(row.retailer_count),
          }];
        });
      }
    } catch (error) {
      logPriceTrendingError("getRiftboundTrendingCards", error);
    }
  }

  // Riftbound trending is sourced exclusively from R2 (written by the Oracle/R2
  // scraper). If R2 has no trending file yet, return empty and let the page show
  // the "check back later" empty state.
  return [];
}
