"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import CardImage from "@/components/CardImage";

const DIRECTIONS = [
  { value: "both", label: "Any direction" },
  { value: "up", label: "Price up" },
  { value: "down", label: "Price down" },
];

interface AlertRow {
  id: string; card_unique_id: string; card_name: string; image_url: string | null;
  threshold_cad: number; direction: string; active: boolean;
  last_price_seen: number | null; last_notified_at: string | null; created_at: string;
  game?: string; trigger_type?: string; pct_threshold?: number | null;
}

const GAME_LABELS: Record<string, string> = {
  fab: "FAB", magic: "Magic", pokemon: "Pokémon", riftbound: "Riftbound",
};
const TRIGGER_LABELS: Record<string, string> = {
  price_threshold: "Price $", pct_change: "Price %", in_stock: "Back in stock", out_of_stock: "Out of stock",
};

interface AlertHistoryRow {
  id: string; alert_id: string; card_name: string | null;
  trigger_type: string | null; price_at_fire: number | null;
  retailer: string | null; fired_at: string;
}

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [tab, setTab] = useState<"active" | "history">("active");
  const [history, setHistory] = useState<AlertHistoryRow[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await fetch("/api/account/alerts").then(r => r.json());
    setAlerts(Array.isArray(data) ? data : []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (tab === "history" && !historyLoaded) {
      fetch("/api/account/alerts/history")
        .then(r => r.ok ? r.json() : [])
        .then(d => setHistory(Array.isArray(d) ? d : []))
        .finally(() => setHistoryLoaded(true));
    }
  }, [tab, historyLoaded]);

  async function toggleActive(id: string, active: boolean) {
    await fetch(`/api/account/alerts/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active }),
    });
    setAlerts(prev => prev.map(a => a.id === id ? { ...a, active } : a));
  }

  async function remove(id: string) {
    await fetch(`/api/account/alerts/${id}`, { method: "DELETE" });
    setAlerts(prev => prev.filter(a => a.id !== id));
  }

  async function saveEdit(id: string, thresholdCad: number, direction: string) {
    await fetch(`/api/account/alerts/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ thresholdCad, direction }),
    });
    setAlerts(prev => prev.map(a => a.id === id ? { ...a, threshold_cad: thresholdCad, direction } : a));
    setEditing(null);
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Price Alerts</h1>
          <p className="text-sm text-gray-400 mt-0.5">Daily email digest when prices cross your thresholds (NM pricing).</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4 border-b border-white/10">
        {([["active", "Active alerts"], ["history", "History"]] as const).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={`px-3 py-2 text-sm font-semibold border-b-2 -mb-px transition ${
              tab === value
                ? "border-accent-teal text-white"
                : "border-transparent text-gray-400 hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "history" ? (
        !historyLoaded ? (
          <div className="space-y-2">{[...Array(3)].map((_, i) => <div key={i} className="h-14 bg-panel border border-border-default rounded-lg animate-pulse" />)}</div>
        ) : history.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-400 font-bold">No alerts have fired yet</p>
            <p className="text-sm text-text-muted mt-1">When one of your alerts triggers, it&apos;ll show up here.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {history.map(h => (
              <div key={h.id} className="flex items-center justify-between gap-3 bg-panel border border-border-default rounded-lg px-4 py-3">
                <div className="min-w-0">
                  <p className="font-bold text-white text-sm truncate">{h.card_name ?? "Card"}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {TRIGGER_LABELS[h.trigger_type ?? "price_threshold"] ?? h.trigger_type}
                    {h.price_at_fire != null && <> · <span className="font-mono">CA${h.price_at_fire.toFixed(2)}</span></>}
                  </p>
                </div>
                <span className="text-xs text-text-muted shrink-0">
                  {new Date(h.fired_at).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </span>
              </div>
            ))}
          </div>
        )
      ) : loading ? (
        <div className="space-y-2">{[...Array(3)].map((_, i) => <div key={i} className="h-20 bg-panel border border-border-default rounded-lg animate-pulse" />)}</div>
      ) : alerts.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-gray-400 font-bold">No alerts set yet</p>
          <p className="text-sm text-text-muted mt-1">Open any card page and click <strong className="text-gray-400">&ldquo;Set Price Alert&rdquo;</strong>.</p>
          <Link href="/cards" className="mt-4 inline-block px-4 py-2 bg-primary hover:bg-tint-pink text-primary-fg rounded-lg text-sm font-semibold transition">Browse Cards</Link>
        </div>
      ) : (
        <div className="space-y-2">
          {alerts.map(alert => (
            <AlertCard
              key={alert.id}
              alert={alert}
              isEditing={editing === alert.id}
              onEdit={() => setEditing(editing === alert.id ? null : alert.id)}
              onToggle={(active) => toggleActive(alert.id, active)}
              onDelete={() => remove(alert.id)}
              onSave={(threshold, direction) => saveEdit(alert.id, threshold, direction)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
function AlertCard({ alert, isEditing, onEdit, onToggle, onDelete, onSave }: {
  alert: AlertRow; isEditing: boolean;
  onEdit: () => void; onToggle: (v: boolean) => void; onDelete: () => void;
  onSave: (t: number, d: string) => void;
}) {
  const [threshold, setThreshold] = useState(String(alert.threshold_cad));
  const [direction, setDirection] = useState(alert.direction);

  return (
    <div className={`bg-panel border-2 rounded-lg overflow-hidden transition ${alert.active ? "border-white/10" : "border-white/10 opacity-60"}`}>
      <div className="flex items-center gap-3 p-3">
        <Link href={`/cards/${alert.card_unique_id}`} className="shrink-0">
          <CardImage src={alert.image_url} alt={alert.card_name} width={48} height={67} className="rounded w-12 h-[67px] object-cover" />
        </Link>
        <div className="flex-1 min-w-0">
          <Link href={`/cards/${alert.card_unique_id}`}>
            <p className="font-bold text-white text-sm truncate hover:text-tint-teal transition">{alert.card_name}</p>
          </Link>
          {!isEditing ? (
            <div className="flex flex-wrap gap-2 mt-1">
              {alert.game && alert.game !== "fab" && (
                <span className="text-xs bg-white/5 border border-white/10 text-gray-200 px-2 py-0.5 rounded">
                  {GAME_LABELS[alert.game] ?? alert.game}
                </span>
              )}
              <span className="text-xs bg-white/5 border border-white/10 text-gray-300 px-2 py-0.5 rounded">
                {TRIGGER_LABELS[alert.trigger_type ?? "price_threshold"] ?? "Price"}
              </span>
              {(alert.trigger_type ?? "price_threshold") === "price_threshold" && (
                <span className="text-xs bg-white/5 border border-white/10 text-gray-300 px-2 py-0.5 rounded font-mono">
                  ≥ CA${alert.threshold_cad.toFixed(2)} move
                </span>
              )}
              {alert.trigger_type === "pct_change" && (
                <span className="text-xs bg-white/5 border border-white/10 text-gray-300 px-2 py-0.5 rounded font-mono">
                  ≥ {(alert.pct_threshold ?? 10).toFixed(0)}% move
                </span>
              )}
              {(alert.trigger_type ?? "price_threshold") !== "in_stock" && alert.trigger_type !== "out_of_stock" && (
                <span className="text-xs bg-white/5 border border-white/10 text-gray-300 px-2 py-0.5 rounded">
                  {DIRECTIONS.find(d => d.value === alert.direction)?.label ?? alert.direction}
                </span>
              )}
              {alert.last_price_seen != null && (
                <span className="text-xs text-gray-500 font-mono">Last seen: CA${alert.last_price_seen.toFixed(2)}</span>
              )}
              {alert.last_notified_at && (
                <span className="text-xs text-text-muted">Notified: {new Date(alert.last_notified_at).toLocaleDateString("en-CA")}</span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 mt-2">
              <div className="flex items-center gap-1">
                <span className="text-xs text-gray-400">≥ CA$</span>
                <input type="number" min="0.5" step="0.5" value={threshold} onChange={e => setThreshold(e.target.value)}
                  className="w-20 bg-inset border border-border-default rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent-pink/60" />
              </div>
              <select value={direction} onChange={e => setDirection(e.target.value)}
                className="bg-inset border border-border-default rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-accent-pink/60">
                {DIRECTIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
              <button onClick={() => onSave(Number(threshold), direction)}
                className="px-3 py-1 bg-primary hover:bg-tint-pink text-primary-fg rounded text-xs font-semibold transition">Save</button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => onToggle(!alert.active)}
            className={`relative w-10 h-5 rounded-full transition-colors ${alert.active ? "bg-accent-teal" : "bg-control border border-white/10"}`}>
            <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${alert.active ? "left-5.5 translate-x-0.5" : "left-0.5"}`} />
          </button>
          <button onClick={onEdit} className="text-gray-500 hover:text-gray-300 transition p-1">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button onClick={onDelete} className="text-text-muted hover:text-red-400 transition p-1">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
