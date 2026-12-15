import type { Metadata } from "next";
import MagicTrendingClient from "@/app/magic/trending/MagicTrendingClient";
import PokemonTrendingClient from "@/app/pokemon/trending/PokemonTrendingClient";
import RiftboundTrendingClient from "@/app/riftbound/trending/RiftboundTrendingClient";
import { fetchMagicCatalog } from "@/lib/magic";
import { getMagicTrendingCards } from "@/lib/magic-prices";
import { fetchPokemonCatalog } from "@/lib/pokemon";
import { getPokemonTrendingCards } from "@/lib/pokemon-prices";
import { getTrendingCards } from "@/lib/queries";
import { fetchRiftboundCatalog } from "@/lib/riftbound";
import { getRiftboundTrendingCards } from "@/lib/riftbound-prices";
import TrendingClient from "./TrendingClient";


export const metadata: Metadata = {
  title: "Price trends",
  description: "The biggest card price moves at Canadian stores, by game and time window.",
};

// Revalidate hourly — aligns with scraper cadence (2-4x/day).
export const revalidate = 3600;

type Game = "fab" | "riftbound" | "magic" | "pokemon";

function parseGame(value: string | string[] | undefined): Game {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "magic" || raw === "riftbound" || raw === "pokemon") return raw;
  return "fab";
}

interface SearchParams {
  game?: string | string[];
}

export default async function TrendingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const game = parseGame(params.game);

  if (game === "magic") {
    const [initialCards, catalog] = await Promise.all([
      getMagicTrendingCards(7, "both"),
      fetchMagicCatalog(),
    ]);
    return <MagicTrendingClient initialCards={initialCards} sets={catalog.sets} />;
  }

  if (game === "riftbound") {
    const [initialCards, catalog] = await Promise.all([
      getRiftboundTrendingCards(7, "both"),
      fetchRiftboundCatalog(),
    ]);
    return <RiftboundTrendingClient initialCards={initialCards} filterOptions={catalog.options} />;
  }

  if (game === "pokemon") {
    const [initialCards, catalog] = await Promise.all([
      getPokemonTrendingCards(7, "both"),
      fetchPokemonCatalog(),
    ]);
    return <PokemonTrendingClient initialCards={initialCards} filterOptions={catalog.options} />;
  }

  const initialCards = await getTrendingCards({
    days: 7,
    direction: "both",
    minMove: 0.01,
    sortBy: "dollar",
  });
  return <TrendingClient initialCards={initialCards} />;
}
