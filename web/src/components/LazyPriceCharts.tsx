"use client";

import dynamic from "next/dynamic";
import type { PriceHistoryPoint } from "@/lib/types";
import type { MagicPriceHistoryPoint } from "@/lib/magic-prices";
import type { PokemonPriceHistoryPoint } from "@/lib/pokemon-prices";
import type { RiftboundPriceHistoryPoint } from "@/lib/riftbound-prices";
import type { PortfolioSnapshot } from "./PortfolioValueChart";

const ChartSkeleton = () => (
  <div className="space-y-3">
    <div className="flex justify-between gap-3">
      <div className="h-7 w-40 animate-pulse rounded-lg bg-white/10" />
      <div className="h-7 w-32 animate-pulse rounded-lg bg-white/10" />
    </div>
    <div className="h-[240px] animate-pulse rounded-lg bg-white/10" />
  </div>
);

const FabPriceChart = dynamic(() => import("./PriceChart"), {
  ssr: false,
  loading: ChartSkeleton,
});

const MagicPriceChart = dynamic(() => import("./MagicPriceChart"), {
  ssr: false,
  loading: ChartSkeleton,
});

const PokemonPriceChart = dynamic(() => import("./PokemonPriceChart"), {
  ssr: false,
  loading: ChartSkeleton,
});

const RiftboundPriceChart = dynamic(() => import("./RiftboundPriceChart"), {
  ssr: false,
  loading: ChartSkeleton,
});

export function LazyFabPriceChart(props: {
  cardUniqueId: string;
  initialData?: PriceHistoryPoint[];
}) {
  return <FabPriceChart {...props} />;
}

export function LazyMagicPriceChart(props: {
  cardId: string;
  setId?: string | null;
  initialData?: MagicPriceHistoryPoint[];
}) {
  return <MagicPriceChart {...props} />;
}

export function LazyPokemonPriceChart(props: {
  cardId: string;
  setId?: string | null;
  initialData?: PokemonPriceHistoryPoint[];
}) {
  return <PokemonPriceChart {...props} />;
}

export function LazyRiftboundPriceChart(props: {
  riftboundId: string;
  token?: string;
  initialData?: RiftboundPriceHistoryPoint[];
}) {
  return <RiftboundPriceChart {...props} />;
}

const PortfolioValueChart = dynamic(() => import("./PortfolioValueChart"), {
  ssr: false,
  loading: ChartSkeleton,
});

export function LazyPortfolioValueChart(props: { snapshots: PortfolioSnapshot[] }) {
  return <PortfolioValueChart {...props} />;
}
