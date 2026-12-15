import { NextRequest, NextResponse } from "next/server";
import {
  getPokemonTrendingCards,
  type PokemonTrendingCard,
  type PokemonTrendingDirection,
} from "@/lib/pokemon-prices";

type SortBy = "dollar" | "percent";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const days = Number(sp.get("days") ?? "7");
  const rawDirection = sp.get("direction");
  const direction: PokemonTrendingDirection =
    rawDirection === "up" || rawDirection === "down" ? rawDirection : "both";
  const sortBy: SortBy = sp.get("sortBy") === "percent" ? "percent" : "dollar";
  const minMove = safeNumber(sp.get("minMove"), 0.01);
  const set = normalize(sp.get("set"));
  const series = normalize(sp.get("series"));
  const rarity = normalize(sp.get("rarity"));
  const q = normalize(sp.get("q"))?.toLowerCase() ?? "";

  const cards = await getPokemonTrendingCards(days, direction);
  const filtered = cards
    .filter((item) => Math.abs(item.price_change) >= minMove)
    .filter((item) => !set || item.card.setId?.toLowerCase() === set.toLowerCase())
    .filter((item) => !series || item.card.series?.toLowerCase() === series.toLowerCase())
    .filter((item) => !rarity || item.card.rarity?.toLowerCase() === rarity.toLowerCase())
    .filter((item) => {
      if (!q) return true;
      return [
        item.card.name,
        item.card.setName,
        item.card.setId,
        item.card.series,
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

function trendSort(a: PokemonTrendingCard, b: PokemonTrendingCard, sortBy: SortBy) {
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
