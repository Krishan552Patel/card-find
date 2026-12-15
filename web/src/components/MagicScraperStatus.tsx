"use client";

import GameScraperStatus, { type GameScraperStatusProps } from "./GameScraperStatus";

/** Magic freshness badges: store scrape state + TCGplayer reference date. */
export default function MagicScraperStatus(props: GameScraperStatusProps) {
  return <GameScraperStatus label="Magic" statusUrl="/api/status/magic-prices" {...props} />;
}
