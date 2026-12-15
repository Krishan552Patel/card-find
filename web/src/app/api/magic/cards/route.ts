import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import {
  browseMagicCatalog,
  fetchMagicCatalog,
} from "@/lib/magic";
import {
  getMagicLowestPriceStats,
  getMagicLowestPricesForIds,
  priceMagicReadsEnabled,
} from "@/lib/magic-prices";
import {
  pricesFromStats,
  type LowestPriceStat,
  type LowestPriceStatEntry,
} from "@/lib/lowest-price-stats";

// v2: entries are [id, { price, stores }].
const getCachedMagicLowestPrices = unstable_cache(
  async () => Array.from((await getMagicLowestPriceStats()).entries()),
  ["public-magic-lowest-prices-v2"],
  { revalidate: 60 * 5 },
);

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const sort = p.get("sort") || undefined;
  const inStock = p.get("inStock") === "1";
  const needsFullPriceMap = inStock || sort === "price_asc" || sort === "price_desc";

  try {
    // The full lowest-price map is only needed when it drives filtering/sorting.
    // Normal browse pages fetch prices just for the visible cards after slicing.
    const [catalog, lowestEntries] = await Promise.all([
      fetchMagicCatalog(),
      priceMagicReadsEnabled() && needsFullPriceMap
        ? getCachedMagicLowestPrices().catch(() => [] as LowestPriceStatEntry[])
        : Promise.resolve([] as LowestPriceStatEntry[]),
    ]);
    let statsMap = new Map<string, LowestPriceStat>(lowestEntries);

    const result = browseMagicCatalog(
      catalog,
      {
        query: p.get("q") || undefined,
        set: p.get("set") || undefined,
        rarity: p.get("rarity") || undefined,
        color: p.get("color") || undefined,
        type: p.get("type") || undefined,
        format: p.get("format") || undefined,
        sort,
        inStock,
        page: parseInt(p.get("page") || "1", 10),
        pageSize: parseInt(p.get("pageSize") || "24", 10),
      },
      needsFullPriceMap ? pricesFromStats(statsMap) : undefined,
    );

    if (
      priceMagicReadsEnabled() &&
      !needsFullPriceMap &&
      p.get("prices") === "1" &&
      result.cards.length > 0
    ) {
      statsMap = await getMagicLowestPricesForIds(result.cards.map((card) => card.id))
        .catch(() => new Map<string, LowestPriceStat>());
    }

    const cardsWithPrices = result.cards.map((card) => {
      const stat = statsMap.get(card.id.toLowerCase());
      return {
        ...card,
        lowest_price: stat?.price ?? null,
        store_count: stat?.stores ?? null,
      };
    });

    return NextResponse.json(
      { ...result, cards: cardsWithPrices },
      {
        headers: {
          "Cache-Control": "public, s-maxage=900, stale-while-revalidate=21600",
        },
      },
    );
  } catch (error) {
    console.error("Public Magic browse error:", error);
    return NextResponse.json(
      { cards: [], total: 0, error: "Failed to fetch Magic cards" },
      { status: 500 },
    );
  }
}
