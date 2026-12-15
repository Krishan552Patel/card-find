import { NextRequest, NextResponse } from "next/server";
import { getRiftboundLabAccess } from "@/lib/riftbound";
import { getRiftboundTrendingCards } from "@/lib/riftbound-prices";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const access = getRiftboundLabAccess(p.get("token"));
  if (!access.authorized) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const days = Number(p.get("days") ?? "7");
  const rawDirection = p.get("direction");
  const direction = rawDirection === "up" || rawDirection === "down" ? rawDirection : "both";
  const cards = await getRiftboundTrendingCards(days, direction);

  return NextResponse.json(cards, {
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}
