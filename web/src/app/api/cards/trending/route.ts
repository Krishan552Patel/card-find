import { NextRequest, NextResponse } from "next/server";
import { getTrendingCards } from "@/lib/queries";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;

  const days = Number(sp.get("days") ?? "7");
  const direction = (sp.get("direction") ?? "both") as "up" | "down" | "both";
  const minMove = Number(sp.get("minMove") ?? "0.01");
  const minPrice = Number(sp.get("minPrice") ?? "0");
  const maxPrice = Number(sp.get("maxPrice") ?? "999999");
  const rarity = sp.get("rarity") || undefined;
  const foiling = sp.get("foiling") || undefined;
  const set = sp.get("set") || undefined;
  const edition = sp.get("edition") || undefined;
  const retailer = sp.get("retailer") || undefined;
  const cardClass = sp.get("class") || undefined;
  const sortBy = (sp.get("sortBy") === "percent" ? "percent" : "dollar") as "dollar" | "percent";

  const cards = await getTrendingCards({
    days,
    direction,
    minMove,
    minPrice,
    maxPrice,
    rarity,
    foiling,
    set,
    edition,
    retailer,
    class: cardClass,
    sortBy,
  });

  return NextResponse.json(cards, {
    headers: {
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=21600",
    },
  });
}
