"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface RecentRun {
  retailer: string;
  rowsWritten: number;
  durationSeconds: number;
  createdAt: string;
}

interface StatusPayload {
  recentRuns?: RecentRun[];
}

const GAMES: { slug: string; label: string; statusUrl: string }[] = [
  { slug: "fab",       label: "Flesh & Blood", statusUrl: "/api/status/prices" },
  { slug: "magic",     label: "Magic",         statusUrl: "/api/status/magic-prices" },
  { slug: "pokemon",   label: "Pokémon",       statusUrl: "/api/status/pokemon-prices" },
  { slug: "riftbound", label: "Riftbound",     statusUrl: "/api/status/riftbound-prices" },
];

function fmtWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function fmtDur(seconds: number): string {
  if (!seconds) return "—";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}

export default function AdminStores() {
  const [runs, setRuns] = useState<Record<string, RecentRun[] | null>>({});

  useEffect(() => {
    for (const g of GAMES) {
      fetch(g.statusUrl)
        .then(r => r.ok ? r.json() : null)
        .then((d: StatusPayload | null) => setRuns(prev => ({ ...prev, [g.slug]: d?.recentRuns ?? [] })))
        .catch(() => setRuns(prev => ({ ...prev, [g.slug]: null })));
    }
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-white">Store health</h1>
        <Link href="/admin" className="text-sm font-bold text-gray-400 hover:text-tint-teal transition">← Dashboard</Link>
      </div>

      <div className="space-y-6">
        {GAMES.map(g => {
          const list = runs[g.slug];
          return (
            <section key={g.slug}>
              <h2 className="mb-2 text-[10px] font-bold text-gray-500">{g.label}</h2>
              {list === undefined ? (
                <p className="text-xs text-gray-500">Loading…</p>
              ) : list === null ? (
                <p className="text-xs text-amber-500">Status unavailable.</p>
              ) : list.length === 0 ? (
                <p className="text-xs text-gray-500">No per-store run telemetry for this game.</p>
              ) : (
                <div className="overflow-x-auto bg-panel border border-border-default rounded-lg">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left font-mono text-[11px] text-text-muted border-b border-white/10">
                        <th className="px-4 py-2.5">Store</th>
                        <th className="px-4 py-2.5 text-right">Rows</th>
                        <th className="px-4 py-2.5 text-right">Duration</th>
                        <th className="px-4 py-2.5 text-right">Last run</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((r, i) => (
                        <tr key={`${r.retailer}-${i}`} className="border-b border-white/5 last:border-0">
                          <td className="px-4 py-2.5">
                            <span className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full ${r.rowsWritten > 0 ? "bg-accent-teal" : "bg-red-500"}`} />
                              <span className="text-gray-200 font-bold">{r.retailer}</span>
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right text-gray-300 font-mono">{r.rowsWritten.toLocaleString()}</td>
                          <td className="px-4 py-2.5 text-right text-gray-400 font-mono">{fmtDur(r.durationSeconds)}</td>
                          <td className="px-4 py-2.5 text-right text-gray-400 font-mono">{fmtWhen(r.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
