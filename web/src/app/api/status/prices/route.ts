import { NextResponse } from "next/server";
import { getPriceFreshness } from "@/lib/queries";
import { getTcgplayerFreshness, storeScrapeState } from "@/lib/scrape-status";

// Cacheable on the CDN — see the `s-maxage` header on the response.
// Dropping `force-dynamic` lets multiple page loads share one origin call.
export const revalidate = 900;

export async function GET() {
  // TCGplayer reference freshness (the pricing pipeline's v_tcg_prices_fab) is
  // optional context; it never takes the store-freshness payload down.
  const tcgplayerPromise = getTcgplayerFreshness("fab").catch(() => null);

  try {
    const [freshness, tcgplayer] = await Promise.all([getPriceFreshness(), tcgplayerPromise]);

    return NextResponse.json(
      { ...freshness, tcgplayer, storeScrape: storeScrapeState("fab") },
      {
        headers: {
          "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600",
        },
      },
    );
  } catch (error) {
    console.error("[status/prices]", error);

    return NextResponse.json(
      {
        lastSuccessfulScrapeAt: null,
        lastListingUpdateAt: null,
        lastHistoryWriteAt: null,
        latestHistoryDate: null,
        stale: true,
        hoursSinceLastUpdate: null,
        tcgplayer: await tcgplayerPromise,
        storeScrape: storeScrapeState("fab"),
      },
      { status: 503 }
    );
  }
}
