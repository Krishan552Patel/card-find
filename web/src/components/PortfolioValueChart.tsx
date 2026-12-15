"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type TooltipEntry = { dataKey: string; value: number };

export interface PortfolioSnapshot {
  snapshot_date: string;
  market_value_cad: number;
  cost_basis_cad: number;
}

const VALUE_COLOR = "#2ee6c5"; // accent-teal
const COST_COLOR = "#8a8aa0"; // gray-400

function fmt(n: number): string {
  return `CA$${n.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function ChartTooltip({ active, payload, label }: {
  active?: boolean; payload?: TooltipEntry[]; label?: string | number;
}) {
  if (!active || !payload?.length) return null;
  const value = payload.find((p) => p.dataKey === "value")?.value;
  const cost = payload.find((p) => p.dataKey === "cost")?.value;
  return (
    <div className="rounded-lg border border-border-default bg-inset px-3 py-2 text-xs shadow-xl">
      <div className="mb-1 font-mono text-gray-400">
        {new Date(String(label) + "T12:00:00").toLocaleDateString("en-CA", {
          month: "short", day: "numeric", year: "numeric",
        })}
      </div>
      {typeof value === "number" && (
        <div className="font-mono font-bold text-tint-teal">{fmt(value)} market</div>
      )}
      {typeof cost === "number" && cost > 0 && (
        <div className="font-mono text-gray-400">{fmt(cost)} cost basis</div>
      )}
    </div>
  );
}

export default function PortfolioValueChart({ snapshots }: { snapshots: PortfolioSnapshot[] }) {
  const data = [...snapshots]
    .sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date))
    .map((s) => ({
      date: s.snapshot_date,
      value: Number(s.market_value_cad) || 0,
      cost: Number(s.cost_basis_cad) || 0,
    }));

  if (data.length < 2) {
    return (
      <p className="py-8 text-center text-sm text-gray-500">
        Value tracking has started. Your portfolio chart appears once there are at least two daily snapshots.
      </p>
    );
  }

  const first = data[0].value;
  const last = data[data.length - 1].value;
  const change = last - first;
  const changePct = first > 0 ? (change / first) * 100 : null;
  const up = change >= 0;
  const hasCost = data.some((d) => d.cost > 0);

  return (
    <div>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <div className="font-mono text-2xl font-black text-white">{fmt(last)}</div>
          <div className={`font-mono text-xs ${up ? "text-price-up" : "text-price-down"}`}>
            {up ? "+" : "-"}{fmt(Math.abs(change)).replace("CA$", "CA$")}
            {changePct !== null && ` (${up ? "+" : ""}${changePct.toFixed(1)}%)`}
            <span className="text-gray-500"> over {data.length} days</span>
          </div>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={data} margin={{ top: 6, right: 2, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="portfolioValueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={VALUE_COLOR} stopOpacity={0.2} />
              <stop offset="100%" stopColor={VALUE_COLOR} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "rgba(255,255,255,0.42)", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            minTickGap={40}
            tickFormatter={(d: string) =>
              new Date(d + "T12:00:00").toLocaleDateString("en-CA", { month: "short", day: "numeric" })
            }
          />
          <YAxis
            tick={{ fill: "rgba(255,255,255,0.42)", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `$${v}`}
            domain={["auto", "auto"]}
            width={48}
          />
          <Tooltip content={<ChartTooltip />} />
          <Area
            type="monotone"
            dataKey="value"
            name="Market value"
            stroke={VALUE_COLOR}
            strokeWidth={2}
            fill="url(#portfolioValueFill)"
            activeDot={{ r: 5, fill: VALUE_COLOR, stroke: "#13131c", strokeWidth: 2 }}
          />
          {hasCost && (
            <Line
              type="monotone"
              dataKey="cost"
              name="Cost basis"
              stroke={COST_COLOR}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
