import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import {
  browseRiftboundCatalog,
  fetchRiftboundCatalog,
} from "@/lib/riftbound";
import { getRiftboundLowestPriceStats } from "@/lib/riftbound-prices";
import {
  pricesFromStats,
  type LowestPriceStatEntry,
} from "@/lib/lowest-price-stats";

const getCachedRiftboundCatalog = unstable_cache(
  fetchRiftboundCatalog,
  ["public-riftbound-catalog-v4"],
  { revalidate: 60 * 60 },
);

// v2: entries are [id, { price, stores }].
const getCachedRiftboundLowestPrices = unstable_cache(
  async () => Array.from((await getRiftboundLowestPriceStats()).entries()),
  ["public-riftbound-lowest-prices-v2"],
  { revalidate: 60 * 5 },
);

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;

  try {
    const [catalog, lowestEntries] = await Promise.all([
      getCachedRiftboundCatalog(),
      getCachedRiftboundLowestPrices().catch(() => [] as LowestPriceStatEntry[]),
    ]);
    const statsMap = new Map(lowestEntries);
    const lowestMap = pricesFromStats(statsMap);

    const result = browseRiftboundCatalog(
      catalog,
      {
        query: p.get("q") || undefined,
        set: p.get("set") || undefined,
        rarity: p.get("rarity") || undefined,
        type: p.get("type") || undefined,
        domain: p.get("domain") || undefined,
        tag: p.get("tag") || undefined,
        sort: p.get("sort") || undefined,
        inStock: p.get("inStock") === "1",
        page: parseInt(p.get("page") || "1", 10),
        pageSize: parseInt(p.get("pageSize") || "24", 10),
      },
      lowestMap,
    );

    const cardsWithPrices = result.cards.map((card) => {
      const stat = statsMap.get(card.riftboundId.toLowerCase());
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
    console.error("Public Riftbound browse error:", error);
    return NextResponse.json(
      { cards: [], total: 0, error: "Failed to fetch Riftbound cards" },
      { status: 500 },
    );
  }
}
