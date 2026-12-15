import { NextRequest, NextResponse } from "next/server";
import {
  getRiftboundTrendingCards,
  type RiftboundTrendingCard,
  type RiftboundTrendingDirection,
} from "@/lib/riftbound-prices";

type SortBy = "dollar" | "percent";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const days = Number(sp.get("days") ?? "7");
  const rawDirection = sp.get("direction");
  const direction: RiftboundTrendingDirection =
    rawDirection === "up" || rawDirection === "down" ? rawDirection : "both";
  const sortBy: SortBy = sp.get("sortBy") === "percent" ? "percent" : "dollar";
  const minMove = safeNumber(sp.get("minMove"), 0.01);
  const set = normalize(sp.get("set"));
  const rarity = normalize(sp.get("rarity"));
  const type = normalize(sp.get("type"));
  const domain = normalize(sp.get("domain"));
  const q = normalize(sp.get("q"))?.toLowerCase() ?? "";

  const cards = await getRiftboundTrendingCards(days, direction);
  const filtered = cards
    .filter((item) => Math.abs(item.price_change) >= minMove)
    .filter((item) => !set || item.card.setId?.toLowerCase() === set.toLowerCase())
    .filter((item) => !rarity || item.card.rarity?.toLowerCase() === rarity.toLowerCase())
    .filter((item) => !type || item.card.type?.toLowerCase() === type.toLowerCase())
    .filter((item) => !domain || item.card.domains.some((value) => value.toLowerCase() === domain.toLowerCase()))
    .filter((item) => {
      if (!q) return true;
      return [
        item.card.name,
        item.card.riftboundId,
        item.card.setName,
        item.card.setId,
        item.card.type,
        item.card.rarity,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    })
    .sort((a, b) => trendSort(a, b, sortBy))
    .slice(0, 100);

  return NextResponse.json(filtered, {
    headers: {
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=21600",
    },
  });
}

function trendSort(a: RiftboundTrendingCard, b: RiftboundTrendingCard, sortBy: SortBy) {
  const aMove = sortBy === "percent" ? a.percent_change : a.price_change;
  const bMove = sortBy === "percent" ? b.percent_change : b.price_change;
  return Math.abs(bMove) - Math.abs(aMove);
}

function normalize(value: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function safeNumber(value: string | null, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
