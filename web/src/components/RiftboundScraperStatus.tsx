"use client";

import GameScraperStatus, { type GameScraperStatusProps } from "./GameScraperStatus";

/** Riftbound freshness badges: store scrape state + TCGplayer reference date. */
export default function RiftboundScraperStatus(props: GameScraperStatusProps) {
  return <GameScraperStatus label="Riftbound" statusUrl="/api/status/riftbound-prices" {...props} />;
}
