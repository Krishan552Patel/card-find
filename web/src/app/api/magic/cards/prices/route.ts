import { NextRequest, NextResponse } from "next/server";
import {
  getMagicLowestPricesForIds,
  priceMagicReadsEnabled,
} from "@/lib/magic-prices";

export async function GET(req: NextRequest) {
  const ids = (req.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 60);

  if (ids.length === 0 || !priceMagicReadsEnabled()) {
    return pricesResponse({}, {});
  }

  try {
    const statsMap = await getMagicLowestPricesForIds(ids);
    // `prices` keeps its old id → number shape so a client still running the
    // previous bundle keeps working; `stores` is the new per-card store count.
    const prices: Record<string, number> = {};
    const stores: Record<string, number> = {};
    for (const [id, stat] of statsMap) {
      prices[id] = stat.price;
      stores[id] = stat.stores;
    }
    return pricesResponse(prices, stores);
  } catch (error) {
    console.error("Magic visible-price lookup error:", error);
    return pricesResponse({}, {});
  }
}

function pricesResponse(prices: Record<string, number>, stores: Record<string, number>) {
  return NextResponse.json(
    { prices, stores },
    {
      headers: {
        "Cache-Control": "public, s-maxage=900, stale-while-revalidate=21600",
      },
    },
  );
}
