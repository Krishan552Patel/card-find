import { NextResponse } from "next/server";
import { getOracleRiftboundPriceFreshness } from "@/lib/oracle-riftbound-prices";
import { getTcgplayerFreshness, storeScrapeState } from "@/lib/scrape-status";

// Same status payload structure as /api/status/prices — CDN-cacheable.
export const revalidate = 900;

export async function GET() {
  // TCGplayer reference freshness (the pricing pipeline's v_tcg_prices_riftbound) is
  // optional context; it never takes the store-freshness payload down.
  const tcgplayerPromise = getTcgplayerFreshness("riftbound").catch(() => null);

  try {
    const [freshness, tcgplayer] = await Promise.all([
      getOracleRiftboundPriceFreshness(),
      tcgplayerPromise,
    ]);
    return NextResponse.json(
      { ...freshness, tcgplayer, storeScrape: storeScrapeState("riftbound") },
      { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } },
    );
  } catch (error) {
    console.error("[status/riftbound-prices]", error);
    return NextResponse.json(
      { stale: true, lastScrapeAt: null, lastListingUpdateAt: null,
        totalRows: 0, inStockNmRows: 0, hoursSinceLastScrape: null, recentRuns: [],
        tcgplayer: await tcgplayerPromise, storeScrape: storeScrapeState("riftbound") },
      { status: 503 },
    );
  }
}
