"use client";

// Price-history chart for a Magic card: one line per store, condition and
// finish, with a time-range toggle (7d to all). Data comes from
// /api/magic/cards/[id]/history.
//
// PokemonPriceChart.tsx is the same component for Pokémon, and
// RiftboundPriceChart.tsx is close to it; the history point types differ per
// game. A shared generic chart is the obvious next refactor.

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MagicPriceHistoryPoint } from "@/lib/magic-prices";
import { getRetailerColor } from "@/lib/utils";

interface ChartDataPoint {
  date: string;
  [key: string]: string | number | null;
}

type TimeRange = "7d" | "30d" | "90d" | "all";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;

  return (
    <div className="min-w-[160px] rounded-lg border border-border-default bg-panel p-3 shadow-2xl">
      <p className="mb-2 text-xs text-gray-500">
        {new Date(`${label}T12:00:00`).toLocaleDateString("en-CA", {
          year: "numeric",
          month: "short",
          day: "numeric",
        })}
      </p>
      <div className="space-y-1.5">
        {payload.map((entry: { dataKey: string; name: string; value: number; color: string }) => (
          <div key={entry.dataKey} className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} />
            <span className="max-w-[140px] truncate text-xs text-gray-400">{entry.name}</span>
            <span className="ml-auto pl-2 font-mono text-xs font-bold text-tint-teal">
              CA${Number(entry.value).toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MagicPriceChart({
  cardId,
  setId,
  initialData,
}: {
  cardId?: string;
  setId?: string | null;
  initialData?: MagicPriceHistoryPoint[];
}) {
  const [rawData, setRawData] = useState<MagicPriceHistoryPoint[]>(initialData ?? []);
  const [loading, setLoading] = useState(initialData === undefined);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>("all");

  useEffect(() => {
    if (initialData !== undefined) {
      setRawData(initialData);
      setLoading(false);
      setFetchError(null);
      return;
    }

    if (!cardId) {
      setRawData([]);
      setLoading(false);
      return;
    }

    const params = new URLSearchParams();
    if (setId) params.set("set", setId);

    setLoading(true);
    setFetchError(null);
    fetch(`/api/magic/cards/${encodeURIComponent(cardId)}/history?${params.toString()}`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((points: MagicPriceHistoryPoint[]) => setRawData(points))
      .catch(() => setFetchError("Could not load Magic price history."))
      .finally(() => setLoading(false));
  }, [cardId, setId, initialData]);

  const filteredData = useMemo(() => {
    if (timeRange === "all") return rawData;
    const days = timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : 90;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const cutoffIso = cutoff.toISOString().slice(0, 10);
    return rawData.filter((point) => point.scraped_date >= cutoffIso);
  }, [rawData, timeRange]);

  const { chartData, seriesKeys, seriesLabels } = useMemo(() => {
    const dateMap = new Map<string, ChartDataPoint>();
    const keySet = new Set<string>();
    const labels: Record<string, string> = {};

    for (const point of filteredData) {
      const finish = point.finish ?? "regular";
      const key = `${point.retailer_slug}_${point.condition}_${finish}`;
      keySet.add(key);
      const finishLabel = finish === "regular" ? "" : ` (${capitalize(finish)})`;
      labels[key] = `${point.retailer_name} - ${point.condition}${finishLabel}`;

      if (!dateMap.has(point.scraped_date)) dateMap.set(point.scraped_date, { date: point.scraped_date });
      const entry = dateMap.get(point.scraped_date)!;
      const existing = entry[key] as number | undefined;
      if (existing === undefined || point.price_cad < existing) entry[key] = point.price_cad;
    }

    return {
      chartData: Array.from(dateMap.values()).sort((a, b) => String(a.date).localeCompare(String(b.date))),
      seriesKeys: Array.from(keySet),
      seriesLabels: labels,
    };
  }, [filteredData]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-7 w-48 animate-pulse rounded-lg bg-white/10" />
        <div className="h-[240px] animate-pulse rounded-lg bg-white/10" />
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="flex h-52 items-center justify-center text-center text-sm text-tint-pink">
        {fetchError}
      </div>
    );
  }

  if (rawData.length === 0) {
    return (
      <div className="flex h-52 flex-col items-center justify-center gap-2 text-center">
        <p className="text-sm font-medium text-gray-400">No Magic price history yet</p>
        <p className="text-xs text-text-muted">Run the Magic price scraper after configuring approved retailer feeds.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <div className="flex gap-0.5 rounded-lg bg-control p-0.5">
          {(["7d", "30d", "90d", "all"] as const).map((range) => (
            <button
              key={range}
              onClick={() => setTimeRange(range)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                timeRange === range ? "bg-control-hover text-white" : "text-text-muted hover:text-white"
              }`}
            >
              {range === "all" ? "All" : range.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex h-48 items-center justify-center text-sm text-gray-400">
          No data for this range
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={chartData} margin={{ top: 6, right: 2, bottom: 0, left: 0 }}>
            <defs>
              {seriesKeys.map((key) => {
                const color = getRetailerColor(getRetailerFromKey(key));
                return (
                  <linearGradient key={key} id={safeId(key)} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.18} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                );
              })}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: "rgba(255,255,255,0.42)", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              minTickGap={40}
              tickFormatter={(date: string) => {
                const dt = new Date(`${date}T12:00:00`);
                return dt.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
              }}
            />
            <YAxis
              tick={{ fill: "rgba(255,255,255,0.42)", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => `$${value}`}
              domain={["auto", "auto"]}
              width={44}
            />
            <Tooltip content={<ChartTooltip />} />
            {seriesKeys.map((key) => {
              const color = getRetailerColor(getRetailerFromKey(key));
              return (
                <Area
                  key={key}
                  type="monotone"
                  dataKey={key}
                  name={seriesLabels[key]}
                  stroke={color}
                  strokeWidth={2}
                  fill={`url(#${safeId(key)})`}
                  dot={chartData.length <= 5 ? { r: 4, fill: color, strokeWidth: 0 } : false}
                  activeDot={{ r: 5, fill: color, stroke: "#13131c", strokeWidth: 2 }}
                  connectNulls
                />
              );
            })}
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

function safeId(key: string): string {
  return key.replace(/[^a-zA-Z0-9]/g, "_");
}

function getRetailerFromKey(key: string): string {
  return key.split("_")[0];
}

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}
