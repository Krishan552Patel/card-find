"use client";

import { useEffect, useState, useMemo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import type { PriceHistoryPoint, CardCondition } from "@/lib/types";
import { getRetailerColor } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";

interface ChartDataPoint {
  date: string;
  [key: string]: string | number | null;
}

const FOILING_NAMES: Record<string, string> = {
  S: "Standard",
  R: "Rainbow Foil",
  C: "Cold Foil",
  G: "Gold Cold Foil",
};

const EDITION_NAMES: Record<string, string> = {
  A: "Alpha",
  F: "1st Ed",
  U: "Unlimited",
  N: "",
};

const RETAILER_NAMES: Record<string, string> = {
  invasion: "Invasion",
  gobelin: "Gobelin",
  etb: "ETB",
};

type TimeRange = "7d" | "30d" | "90d" | "all";
type ConditionFilter = "all" | CardCondition;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const d = new Date(String(label) + "T12:00:00");
  return (
    <div className="rounded-lg border border-border-default bg-panel p-3 shadow-2xl min-w-[160px]">
      <p className="text-gray-500 text-xs mb-2">
        {d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" })}
      </p>
      <div className="space-y-1.5">
        {payload.map((e: { dataKey: string; name: string; value: number; color: string }) => (
          <div key={e.dataKey} className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: e.color }} />
            <span className="text-gray-400 text-xs truncate max-w-[120px]">{e.name}</span>
            <span className="ml-auto pl-2 font-mono text-xs font-bold text-tint-teal">
              CA${Number(e.value).toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PriceChart({
  cardUniqueId,
  initialData,
}: {
  cardUniqueId: string;
  initialData?: PriceHistoryPoint[];
}) {
  const [rawData, setRawData] = useState<PriceHistoryPoint[]>(initialData ?? []);
  const [loading, setLoading] = useState(initialData === undefined);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>("all");
  const [conditionFilter, setConditionFilter] = useState<ConditionFilter>("NM");
  const [printingFilter, setPrintingFilter] = useState<string>("all");
  const [enabledRetailers, setEnabledRetailers] = useState<Set<string>>(new Set());
  const [retailersInitialized, setRetailersInitialized] = useState(false);

  useEffect(() => {
    if (initialData !== undefined) {
      setRawData(initialData);
      setLoading(false);
      setFetchError(null);
      setRetailersInitialized(false);
      return;
    }

    setLoading(true);
    setRawData([]);
    setFetchError(null);
    setRetailersInitialized(false);
    fetch(`/api/card/${encodeURIComponent(cardUniqueId)}/history`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((pts: PriceHistoryPoint[]) => setRawData(pts))
      .catch(() => setFetchError("Could not load price history. Try refreshing."))
      .finally(() => setLoading(false));
  }, [cardUniqueId, initialData]);

  useEffect(() => {
    if (rawData.length > 0 && !retailersInitialized) {
      setEnabledRetailers(new Set(rawData.map((p) => p.retailer_slug)));
      setRetailersInitialized(true);
    }
  }, [rawData, retailersInitialized]);

  // Fall back to "all" if no NM data exists
  useEffect(() => {
    if (rawData.length > 0 && conditionFilter === "NM" && !rawData.some((p) => p.condition === "NM")) {
      setConditionFilter("all");
    }
  }, [rawData, conditionFilter]);

  const uniquePrintings = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const p of rawData) {
      if (!map.has(p.printing_unique_id)) {
        const foil = FOILING_NAMES[p.foiling || "S"] || p.foiling || "Non-Foil";
        const ed = p.edition ? (EDITION_NAMES[p.edition] ?? p.edition) : "";
        map.set(p.printing_unique_id, {
          id: p.printing_unique_id,
          label: [ed, foil].filter(Boolean).join(" · ") || p.printing_unique_id,
        });
      }
    }
    return Array.from(map.values());
  }, [rawData]);

  const uniqueRetailers = useMemo(
    () => Array.from(new Set(rawData.map((p) => p.retailer_slug))),
    [rawData]
  );

  const availableConditions = useMemo(
    () => new Set(rawData.map((p) => p.condition)),
    [rawData]
  );

  const filteredData = useMemo(() => {
    let f = rawData;
    if (timeRange !== "all") {
      const days = timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : 90;
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      f = f.filter((p) => p.scraped_date >= cutoff.toISOString().split("T")[0]);
    }
    if (conditionFilter !== "all") f = f.filter((p) => p.condition === conditionFilter);
    if (printingFilter !== "all") f = f.filter((p) => p.printing_unique_id === printingFilter);
    f = f.filter((p) => enabledRetailers.has(p.retailer_slug));
    return f;
  }, [rawData, timeRange, conditionFilter, printingFilter, enabledRetailers]);

  const { chartData, seriesKeys, seriesLabels, isSparse } = useMemo(() => {
    const dateMap = new Map<string, ChartDataPoint>();
    const keySet = new Set<string>();
    const labels: Record<string, string> = {};
    const multiCondition = conditionFilter === "all";

    for (const point of filteredData) {
      // Include condition in the key so NM and LP are separate series and
      // never overwrite each other (e.g. NM=$10 and LP=$5 on the same date).
      const key = `${point.retailer_slug}_${point.printing_unique_id}_${point.condition}`;
      keySet.add(key);
      const retailer = RETAILER_NAMES[point.retailer_slug] || point.retailer_slug;
      const foil = FOILING_NAMES[point.foiling || "S"] || "Standard";
      const ed = point.edition ? (EDITION_NAMES[point.edition] ?? point.edition) : "";
      // Only append condition to label when "all" is selected (avoids redundancy
      // when a single condition is already chosen via the filter pills).
      const condLabel = multiCondition ? point.condition : "";
      labels[key] = [retailer, ed, foil, condLabel].filter(Boolean).join(" · ");

      const dateKey = point.scraped_date.split("T")[0];
      if (!dateMap.has(dateKey)) dateMap.set(dateKey, { date: dateKey });
      const entry = dateMap.get(dateKey)!;
      const existing = entry[key] as number | undefined;
      if (existing === undefined || point.price_cad < existing) entry[key] = point.price_cad;
    }

    const sorted = Array.from(dateMap.values()).sort((a, b) =>
      (a.date as string).localeCompare(b.date as string)
    );
    return { chartData: sorted, seriesKeys: Array.from(keySet), seriesLabels: labels, isSparse: sorted.length <= 5 };
  }, [filteredData, conditionFilter]);

  // Current price per retailer (min across printings on the last chart date)
  const retailerCurrentPrices = useMemo(() => {
    const out: Record<string, number | null> = {};
    const lastPoint = chartData[chartData.length - 1];
    for (const slug of uniqueRetailers) {
      const keys = seriesKeys.filter((k) => k.startsWith(slug + "_"));
      let min: number | null = null;
      for (const k of keys) {
        const v = lastPoint?.[k] as number | null;
        if (v != null && v > 0 && (min === null || v < min)) min = v;
      }
      out[slug] = min;
    }
    return out;
  }, [chartData, seriesKeys, uniqueRetailers]);

  // Period low/high across all visible series
  const periodStats = useMemo(() => {
    const vals = chartData.flatMap((d) =>
      seriesKeys.map((k) => d[k] as number | null).filter((v): v is number => v != null && v > 0)
    );
    if (vals.length === 0) return null;
    return { low: Math.min(...vals), high: Math.max(...vals) };
  }, [chartData, seriesKeys]);

  const getRetailerFromKey = (key: string) => key.split("_")[0];
  const safeId = (key: string) => key.replace(/[^a-zA-Z0-9]/g, "_");

  const toggleRetailer = (slug: string) => {
    setEnabledRetailers((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <div className="flex gap-1">
            {[1, 2, 3].map((i) => <div key={i} className="h-6 w-16 bg-white/10 rounded-lg animate-pulse" />)}
          </div>
          <div className="h-7 w-44 bg-white/10 rounded-lg animate-pulse" />
        </div>
        <div className="h-[240px] bg-white/10 rounded-lg animate-pulse" />
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 bg-white/10 rounded-lg animate-pulse" />)}
        </div>
      </div>
    );
  }

  // ── Fetch error ────────────────────────────────────────────────────────────
  if (fetchError) {
    return (
      <div className="h-52 flex flex-col items-center justify-center gap-2 text-center">
        <svg className="w-9 h-9 text-tint-pink" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
        </svg>
        <p className="text-gray-400 font-medium text-sm">{fetchError}</p>
      </div>
    );
  }

  // ── No data ────────────────────────────────────────────────────────────────
  if (rawData.length === 0) {
    return (
      <div className="h-52 flex flex-col items-center justify-center gap-2 text-center">
        <svg className="w-9 h-9 text-text-disabled" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" />
        </svg>
        <p className="text-gray-400 font-medium text-sm">No price history yet</p>
        <p className="text-xs text-text-muted">Check back after the next scrape.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Top row: filters left, time range right */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          {/* Condition pills */}
          <div className="flex gap-1 rounded-lg bg-control p-0.5">
            {(["NM", "LP", "MP", "HP", "DMG", "all"] as const)
              .filter((c) => c === "all" || availableConditions.has(c))
              .map((c) => (
                <button
                  key={c}
                  onClick={() => setConditionFilter(c)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all ${
                    conditionFilter === c
                      ? "bg-control-hover text-white"
                      : "text-text-muted hover:text-white"
                  }`}
                >
                  {c === "all" ? "All" : c}
                </button>
              ))}
          </div>

          {/* Printing dropdown — only if multiple exist */}
          {uniquePrintings.length > 1 && (
            <Select value={printingFilter} onValueChange={setPrintingFilter}>
              <SelectTrigger className="h-auto rounded-lg border border-border-default bg-control px-2.5 py-1 text-xs font-bold text-white focus-visible:border-accent-pink focus-visible:ring-accent-pink/40 data-[size=default]:h-auto">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-w-[260px] rounded-lg border border-border-default bg-panel">
                <SelectItem value="all" className="text-xs font-bold text-gray-200 focus:bg-white/5 focus:text-white">
                  All printings
                </SelectItem>
                {uniquePrintings.map((p) => (
                  <SelectItem
                    key={p.id}
                    value={p.id}
                    className="text-xs font-bold text-gray-200 focus:bg-white/5 focus:text-white"
                  >
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {/* Time range */}
        <div className="flex gap-0.5 rounded-lg bg-control p-0.5">
          {(["7d", "30d", "90d", "all"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setTimeRange(r)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all ${
                timeRange === r ? "bg-control-hover text-white" : "text-text-muted hover:text-white"
              }`}
            >
              {r === "all" ? "All" : r.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Chart */}
      {chartData.length === 0 ? (
        <div className="h-48 flex flex-col items-center justify-center gap-3">
          <p className="text-gray-400 text-sm">No data for current filters</p>
          <button
            onClick={() => { setConditionFilter("all"); setPrintingFilter("all"); setTimeRange("all"); setEnabledRetailers(new Set(rawData.map((p) => p.retailer_slug))); }}
            className="text-xs font-bold text-tint-teal hover:text-tint-teal transition"
          >
            Reset filters
          </button>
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
              tickFormatter={(d: string) => {
                const dt = new Date(d + "T12:00:00");
                return dt.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
              }}
            />
            <YAxis
              tick={{ fill: "rgba(255,255,255,0.42)", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => `$${v}`}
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
                  dot={isSparse ? { r: 4, fill: color, strokeWidth: 0 } : false}
                  activeDot={{ r: 5, fill: color, stroke: "#13131c", strokeWidth: 2 }}
                  connectNulls
                />
              );
            })}
          </AreaChart>
        </ResponsiveContainer>
      )}

      {/* Retailer legend cards — click to toggle */}
      {uniqueRetailers.length > 0 && (
        <div className="mt-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${uniqueRetailers.length}, minmax(0, 1fr))` }}>
          {uniqueRetailers.map((slug) => {
            const active = enabledRetailers.has(slug);
            const color = getRetailerColor(slug);
            const price = retailerCurrentPrices[slug];
            return (
              <button
                key={slug}
                onClick={() => toggleRetailer(slug)}
                title={active ? "Click to hide" : "Click to show"}
                className={`flex flex-col items-start p-3 rounded-lg border-2 transition-all text-left ${
                  active
                    ? "border-white/10 bg-inset hover:bg-white/5"
                    : "border-white/5 bg-inset opacity-40 hover:opacity-60"
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: active ? color : "#2a2a3a" }}
                  />
                  <span className="text-xs text-gray-400 font-medium">
                    {RETAILER_NAMES[slug] || slug}
                  </span>
                </div>
                <span className={`font-mono text-base font-black tabular-nums ${active ? "text-tint-teal" : "text-text-muted"}`}>
                  {price != null ? `CA$${price.toFixed(2)}` : <span className="text-text-muted text-sm">—</span>}
                </span>
                <span className="text-xs text-text-muted mt-0.5">
                  {price != null ? "current" : "no data"}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Period stats */}
      {periodStats && chartData.length > 1 && (
        <div className="mt-3 flex gap-4 text-xs text-text-muted">
          <span>
            Period low:{" "}
            <span className="text-gray-400 font-medium">CA${periodStats.low.toFixed(2)}</span>
          </span>
          <span>
            Period high:{" "}
            <span className="text-gray-400 font-medium">CA${periodStats.high.toFixed(2)}</span>
          </span>
        </div>
      )}
    </div>
  );
}
