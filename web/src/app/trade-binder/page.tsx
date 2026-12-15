"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CardImage from "@/components/CardImage";
import { useCardSearch } from "@/hooks/useCardSearch";
import type { SearchResult, SearchGame } from "@/lib/types";

type Status = "owned" | "for_trade" | "wanted";

interface TradeRow {
  id: string;
  game: SearchGame;
  card_id_external: string;
  card_name: string;
  image_url: string | null;
  status: Status;
  quantity: number;
  condition: string;
  finish: string | null;
}

const TABS: { value: Status; label: string }[] = [
  { value: "owned",     label: "I have" },
  { value: "for_trade", label: "For trade" },
  { value: "wanted",    label: "I want" },
];

const GAME_BADGE: Record<SearchGame, string> = {
  fab:       "bg-red-900/40 text-red-300",
  magic:     "bg-sky-900/40 text-sky-300",
  pokemon:   "bg-amber-900/40 text-amber-300",
  riftbound: "bg-purple-900/40 text-purple-300",
};

// ── Add-card modal ──────────────────────────────────────────────
function AddModal({ status, onClose, onAdded }: { status: Status; onClose: () => void; onAdded: (r: TradeRow) => void }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<SearchResult | null>(null);
  const [saving, setSaving] = useState(false);
  const { results } = useCardSearch(query, { limit: 8 });

  async function add() {
    if (!picked) return;
    setSaving(true);
    const res = await fetch("/api/account/trade-binder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        game: picked.game,
        cardIdExternal: picked.unique_id,
        cardName: picked.name,
        imageUrl: picked.image_url,
        status,
        quantity: 1,
        condition: "NM",
      }),
    });
    setSaving(false);
    if (res.ok) { onAdded(await res.json()); onClose(); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={onClose}>
      <div className="bg-panel border border-border-default rounded-lg w-full max-w-md shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <span className="font-semibold text-white">Add to {TABS.find(t => t.value === status)?.label}</span>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl leading-none">×</button>
        </div>
        <div className="p-4">
          <input
            autoFocus value={query} onChange={e => { setQuery(e.target.value); setPicked(null); }}
            placeholder="Search any game's cards…"
            className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60"
          />
          {!picked && results.length > 0 && (
            <ul className="mt-2 max-h-64 overflow-y-auto divide-y divide-white/10 border border-border-default rounded-lg">
              {results.map(r => (
                <li key={`${r.game}-${r.unique_id}`}>
                  <button onClick={() => setPicked(r)}
                    className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/5 transition">
                    <div className="w-8 h-11 rounded overflow-hidden bg-control shrink-0">
                      {r.image_url && <img src={r.image_url} alt="" className="w-full h-full object-cover" loading="lazy" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-white truncate">{r.name}</span>
                        <span className={`text-[10px] font-bold uppercase rounded px-1.5 py-0.5 ${GAME_BADGE[r.game]}`}>{r.game}</span>
                      </div>
                      <div className="text-xs text-gray-500 truncate">{r.type_text}</div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {picked && (
            <div className="mt-3 flex items-center gap-3 bg-inset border border-border-default rounded-lg p-3">
              <div className="w-10 h-14 rounded overflow-hidden bg-control shrink-0">
                {picked.image_url && <img src={picked.image_url} alt="" className="w-full h-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{picked.name}</p>
                <span className={`text-[10px] font-bold uppercase rounded px-1.5 py-0.5 ${GAME_BADGE[picked.game]}`}>{picked.game}</span>
              </div>
              <button onClick={() => setPicked(null)} className="text-xs text-gray-400 hover:text-white">Change</button>
            </div>
          )}
          <div className="flex gap-3 mt-4">
            <button onClick={onClose} className="flex-1 px-4 py-2 rounded-lg text-sm font-bold bg-control border border-border-default text-gray-400 hover:text-white hover:border-white/20 transition">Cancel</button>
            <button onClick={add} disabled={!picked || saving} className="flex-1 px-4 py-2 rounded-lg text-sm font-semibold bg-primary text-primary-fg hover:bg-tint-pink disabled:opacity-50 transition">
              {saving ? "Adding…" : "Add"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function TradeBinderPage() {
  const [rows, setRows] = useState<TradeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Status>("for_trade");
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    fetch("/api/account/trade-binder").then(r => r.ok ? r.json() : []).then((d: TradeRow[]) => {
      setRows(Array.isArray(d) ? d : []);
      setLoading(false);
    });
  }, []);

  async function remove(id: string) {
    setRows(prev => prev.filter(r => r.id !== id));
    await fetch("/api/account/trade-binder", {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
    });
  }

  const visible = rows.filter(r => r.status === tab);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-5">
        <Link href="/account" className="text-sm text-gray-400 hover:text-white transition">← Back to account</Link>
        <h1 className="mt-3 text-2xl font-bold text-white">Trade Binder</h1>
        <p className="text-sm text-gray-400 mt-1">Mark cards you have for trade or want.</p>
      </div>

      <div className="flex items-center justify-between mb-4">
        <div className="flex gap-2 border-b border-white/10 flex-1">
          {TABS.map(t => {
            const count = rows.filter(r => r.status === t.value).length;
            return (
              <button key={t.value} onClick={() => setTab(t.value)}
                className={`px-3 py-2 text-sm font-semibold border-b-2 -mb-px transition ${
                  tab === t.value ? "border-accent-teal text-white" : "border-transparent text-gray-400 hover:text-white"
                }`}>
                {t.label} <span className="text-text-muted font-mono">({count})</span>
              </button>
            );
          })}
        </div>
        <button onClick={() => setAddOpen(true)} className="ml-3 px-3 py-1.5 bg-primary hover:bg-tint-pink text-primary-fg rounded-lg text-sm font-semibold transition shrink-0">
          + Add
        </button>
      </div>

      {loading ? (
        <div className="space-y-2">{[...Array(3)].map((_, i) => <div key={i} className="h-16 bg-panel border border-border-default rounded-lg animate-pulse" />)}</div>
      ) : visible.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-gray-400 font-bold">Nothing here yet</p>
          <p className="text-sm text-text-muted mt-1">Click <strong className="text-gray-400">+ Add</strong> to put a card in this list.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map(r => (
            <div key={r.id} className="flex items-center gap-3 bg-panel border border-border-default rounded-lg p-3">
              <div className="w-10 h-14 rounded overflow-hidden bg-control shrink-0">
                <CardImage src={r.image_url} alt={r.card_name} width={40} height={56} className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-white truncate">{r.card_name}</p>
                  <span className={`text-[10px] font-bold uppercase rounded px-1.5 py-0.5 ${GAME_BADGE[r.game]}`}>{r.game}</span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  Qty {r.quantity} · {r.condition}{r.finish ? ` · ${r.finish}` : ""}
                </p>
              </div>
              <button onClick={() => remove(r.id)} className="text-gray-500 hover:text-red-400 transition text-sm shrink-0" title="Remove">Remove</button>
            </div>
          ))}
        </div>
      )}

      {addOpen && <AddModal status={tab} onClose={() => setAddOpen(false)} onAdded={(r) => setRows(prev => [r, ...prev])} />}
    </div>
  );
}
