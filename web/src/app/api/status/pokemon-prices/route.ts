import { NextResponse } from "next/server";
import {
  getOraclePokemonPriceFreshness,
  oraclePokemonPriceReadsEnabled,
} from "@/lib/oracle-pokemon-prices";
import {
  getRetailerCoverage,
  getTcgplayerFreshness,
  mergeCoverageIntoRuns,
  storeScrapeState,
  type RetailerCoverage,
  type TcgplayerFreshness,
} from "@/lib/scrape-status";

// Same status payload structure as /api/status/magic-prices — CDN-cacheable.
//
// Source-aware: `stale` keeps describing the STORE scrape (oracle_shadow_*),
// `tcgplayer` describes the pricing pipeline's daily reference prices, and
// `storeScrape.paused` says when the store scrape is off on purpose (Pokémon
// since 2026-10-26), so a paused game is not shown as broken.
export const revalidate = 900;

function empty(tcgplayer: TcgplayerFreshness | null = null) {
  return {
    stale: true,
    lastScrapeAt: null,
    lastListingUpdateAt: null,
    totalRows: 0,
    inStockNmRows: 0,
    hoursSinceLastScrape: null,
    recentRuns: [],
    tcgplayer,
    storeScrape: storeScrapeState("pokemon"),
    coverage: [] as RetailerCoverage[],
  };
}

export async function GET() {
  if (!oraclePokemonPriceReadsEnabled()) {
    return NextResponse.json(empty(), { status: 200 });
  }

  // Optional context: a failure in either block must never take the store
  // freshness payload down with it.
  const tcgplayerPromise = getTcgplayerFreshness("pokemon").catch(() => null);
  const coveragePromise = getRetailerCoverage("pokemon").catch(() => [] as RetailerCoverage[]);

  try {
    const [freshness, tcgplayer, coverage] = await Promise.all([
      getOraclePokemonPriceFreshness(),
      tcgplayerPromise,
      coveragePromise,
    ]);
    return NextResponse.json(
      {
        ...freshness,
        recentRuns: mergeCoverageIntoRuns(freshness.recentRuns, coverage),
        tcgplayer,
        storeScrape: storeScrapeState("pokemon"),
        coverage,
      },
      { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } },
    );
  } catch (error) {
    const tcgplayer = await tcgplayerPromise;
    if ((error as { code?: string } | null)?.code === "ORA-00942") {
      // Shadow table not provisioned yet — surface as "unknown" rather than 503.
      return NextResponse.json(empty(tcgplayer), { status: 200 });
    }
    console.error("[status/pokemon-prices]", error);
    return NextResponse.json(empty(tcgplayer), { status: 503 });
  }
}
