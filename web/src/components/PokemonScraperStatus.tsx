"use client";

import GameScraperStatus, { type GameScraperStatusProps } from "./GameScraperStatus";

/** Pokémon freshness badges: store scrape state (paused since 2026-10-26) + TCGplayer reference date. */
export default function PokemonScraperStatus(props: GameScraperStatusProps) {
  return <GameScraperStatus label="Pokémon" statusUrl="/api/status/pokemon-prices" {...props} />;
}
