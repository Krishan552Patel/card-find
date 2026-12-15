"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CardImage from "./CardImage";
import type { RiftboundTrendingCard, RiftboundTrendingDirection } from "@/lib/riftbound-prices";
import { formatPercent } from "@/lib/utils";

type TrendWindow = "7" | "30" | "90";

const TREND_WINDOWS: { value: TrendWindow; label: string }[] = [
  { value: "7", label: "7D" },
  { value: "30", label: "30D" },
  { value: "90", label: "90D" },
];

const DIRECTIONS: { value: RiftboundTrendingDirection; label: string }[] = [
  { value: "both", label: "All" },
  { value: "up", label: "Up" },
  { value: "down", label: "Down" },
];

export default function RiftboundTrendingPanel({ token }: { token: string }) {
  const [cards, setCards] = useState<RiftboundTrendingCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState<TrendWindow>("7");
  const [direction, setDirection] = useState<RiftboundTrendingDirection>("both");

  useEffect(() => {
    const params = new URLSearchParams({ days, direction });
    if (token) params.set("token", token);

    setLoading(true);
    fetch(`/api/internal/riftbound/trending?${params.toString()}`)
      .then((response) => response.ok ? response.json() : [])
      .then((data: RiftboundTrendingCard[]) => setCards(data))
      .catch(() => setCards([]))
      .finally(() => setLoading(false));
  }, [days, direction, token]);

  return (
    <section className="mt-8 rounded-lg border border-border-default bg-panel p-4">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Riftbound Price Trends</h2>
          <p className="mt-1 text-xs text-gray-500">Lowest in-stock NM price movement</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="flex rounded-lg border border-border-default bg-control p-1">
            {TREND_WINDOWS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setDays(option.value)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  days === option.value ? "bg-control-hover text-white" : "text-text-muted hover:text-white"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="flex rounded-lg border border-border-default bg-control p-1">
            {DIRECTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setDirection(option.value)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  direction === option.value ? "bg-control-hover text-white" : "text-text-muted hover:text-white"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-lg bg-white/10" />
          ))}
        </div>
      ) : cards.length === 0 ? (
        <div className="rounded-lg border border-border-default bg-inset p-6 text-center text-sm font-bold text-gray-400">
          No Riftbound price movement yet. This will populate after the scraper writes
          current listings and at least one history point.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {cards.slice(0, 8).map((item) => {
            const isUp = item.price_change > 0;
            const movementClass = isUp ? "text-price-up" : "text-price-down";
            return (
              <Link
                key={item.card.id}
                href={buildCardHref(item.card.riftboundId, token)}
                className="flex gap-3 rounded-lg border border-border-default bg-inset p-3 transition hover:-translate-y-1"
              >
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded-md bg-control">
                  <CardImage
                    src={item.card.imageUrl}
                    alt={item.card.name}
                    width={80}
                    height={112}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-white">{item.card.name}</p>
                  <p className="mt-1 text-xs text-gray-500">{item.card.setName ?? item.card.setId}</p>
                  <p className={`mt-2 font-mono text-sm font-black ${movementClass}`}>
                    {isUp ? "+" : ""}{formatCurrency(item.price_change)}
                    <span className="ml-1 text-xs font-normal text-gray-500">
                      ({formatPercent(item.percent_change)})
                    </span>
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-gray-500">
                    <span>
                      Now <strong className="block text-xs text-gray-200">{formatCurrency(item.current_price)}</strong>
                    </span>
                    <span>
                      Was <strong className="block text-xs text-gray-200">{formatCurrency(item.past_price)}</strong>
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] text-text-muted">
                    {item.retailer_count} {item.retailer_count === 1 ? "retailer" : "retailers"}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
  }).format(value);
}

function buildCardHref(riftboundId: string, token: string) {
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  const query = params.toString();
  return `/internal/riftbound/cards/${encodeURIComponent(riftboundId)}${query ? `?${query}` : ""}`;
}
