"use client";

// Collection page: the cards a user owns, with quantities, conditions and
// current value.
//
// Loads the collection from /api/account/collection, prices it through
// /api/collection/prices, and records a value snapshot for the
// portfolio-value chart and biggest-movers lists. Supports editing and
// deleting rows, CSV import and export, and export in CardTrader's format.
import { useEffect, useState, useCallback, useMemo, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import CardImage from "@/components/CardImage";
import CardFilters from "@/components/CardFilters";
import { LazyPortfolioValueChart } from "@/components/LazyPriceCharts";

// ── Label maps ────────────────────────────────────────────────────────────

const FOILING: Record<string, string> = {
  S: "Standard", R: "Rainbow Foil", C: "Cold Foil", G: "Gold Cold Foil",
};
const RARITY: Record<string, string> = {
  C: "Common", R: "Rare", S: "Super Rare", M: "Majestic",
  L: "Legendary", F: "Fabled", V: "Marvel",
};
const EDITION: Record<string, string> = {
  A: "Alpha", F: "First Ed.", U: "Unlimited", N: "Normal",
};
const CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"];
const GAME_LABEL: Record<string, string> = {
  fab: "Flesh and Blood", magic: "Magic", pokemon: "Pokémon", riftbound: "Riftbound",
};

// ── Types ─────────────────────────────────────────────────────────────────

type GameSlug = "fab" | "magic" | "pokemon" | "riftbound";

const GAME_LABELS: Record<GameSlug, string> = {
  fab: "Flesh & Blood",
  magic: "Magic",
  pokemon: "Pokémon",
  riftbound: "Riftbound",
};

const GAME_ACCENT: Record<GameSlug, string> = {
  fab:       "bg-red-500 text-primary-fg",
  magic:     "bg-sky-500 text-primary-fg",
  pokemon:   "bg-amber-500 text-primary-fg",
  riftbound: "bg-purple-500 text-primary-fg",
};

interface CollectionRow {
  id: string; printing_unique_id: string; card_name: string | null; card_id: string | null;
  set_name: string | null; set_id: string | null;
  rarity: string | null; foiling: string | null; edition: string | null;
  image_url: string | null; quantity: number; condition: string;
  acquired_price: number | null; notes: string | null; hidden: boolean;
  game?: GameSlug; card_id_external?: string | null; finish?: string | null;
}
interface PriceMap { [key: string]: number | undefined; }
interface SnapshotRow {
  snapshot_date: string;
  market_value_cad: number;
  cost_basis_cad: number;
}
interface SnapshotSummary {
  snapshots: SnapshotRow[];
  changeCad: number | null;
  changePercent: number | null;
}

type SortKey =
  | "name_asc" | "name_desc"
  | "price_asc" | "price_desc"
  | "value_asc" | "value_desc"
  | "pnl_desc" | "pnl_asc";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "name_asc",   label: "Name A → Z" },
  { value: "name_desc",  label: "Name Z → A" },
  { value: "price_desc", label: "Price ↓ High first" },
  { value: "price_asc",  label: "Price ↑ Low first" },
  { value: "value_desc", label: "Value ↓ High first" },
  { value: "value_asc",  label: "Value ↑ Low first" },
  { value: "pnl_desc",   label: "P&L Best first" },
  { value: "pnl_asc",    label: "P&L Worst first" },
];

// ── Summary stat cell ─────────────────────────────────────────────────────

function Stat({
  label, value, sub, valueClass = "text-white", loading = false,
}: {
  label: string; value: string; sub?: string; valueClass?: string; loading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5 min-w-[90px]">
      <span className="text-[10px] font-black text-gray-500 uppercase tracking-[0.22em]">{label}</span>
      {loading ? (
        <div className="h-6 w-20 bg-white/10 rounded animate-pulse mt-0.5" />
      ) : (
        <span className={`text-lg font-black font-mono leading-tight ${valueClass}`}>{value}</span>
      )}
      {sub && !loading && <span className="text-xs text-gray-500">{sub}</span>}
    </div>
  );
}

// ── Best/worst performer list ──────────────────────────────────────────────

type MoverEntry = { row: CollectionRow; cur: number; pct: number };

function MoverList({ title, entries }: { title: string; entries: MoverEntry[] }) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-medium text-gray-500">{title}</div>
      {entries.length === 0 ? (
        <p className="text-xs text-text-muted">—</p>
      ) : (
        <ul className="space-y-1.5">
          {entries.map(({ row, cur, pct }) => {
            const up = pct >= 0;
            return (
              <li key={row.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate text-gray-300">{row.card_name ?? row.card_id ?? "Card"}</span>
                <span className="flex shrink-0 items-center gap-2 font-mono">
                  <span className="text-gray-500">CA${cur.toFixed(2)}</span>
                  <span className={up ? "text-price-up" : "text-price-down"}>
                    {up ? "+" : ""}{pct.toFixed(1)}%
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ── Outer page — provides Suspense boundary for useSearchParams ────────────

export default function CollectionPage() {
  return (
    <Suspense fallback={
      <div className="max-w-6xl mx-auto px-4 py-6">
        <div className="h-8 w-48 bg-white/10 rounded animate-pulse mb-6" />
        <div className="h-24 bg-panel border border-border-default rounded-lg animate-pulse mb-4" />
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-20 bg-panel border border-border-default rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    }>
      <CollectionPageInner />
    </Suspense>
  );
}

// ── Inner page — reads URL search params for filter state ─────────────────

function CollectionPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [rows, setRows] = useState<CollectionRow[]>([]);
  const [prices, setPrices] = useState<PriceMap>({});
  const [loading, setLoading] = useState(true);
  const [pricesLoading, setPricesLoading] = useState(false);
  const [snapshotSummary, setSnapshotSummary] = useState<SnapshotSummary | null>(null);

  // Sort is local state only (not URL-based)
  const [sort, setSort] = useState<SortKey>("name_asc");
  // Game tab filter — "all" shows every game
  const [activeGame, setActiveGame] = useState<GameSlug | "all">("all");
  // Search stays local to avoid re-pushing URL on every keystroke
  const [search, setSearch] = useState("");

  // ── CSV Import state ──────────────────────────────────────────────────────
  type ImportRow = {
    printingUniqueId: string; cardName: string;
    quantity: number; condition: string;
    acquiredPrice: number | null; notes: string | null;
  };
  const importRef = useRef<HTMLInputElement>(null);
  const [importModal, setImportModal] = useState<"preview" | "importing" | "done" | null>(null);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [importResult, setImportResult] = useState<{ imported: number; errors: { row: number; reason: string }[] } | null>(null);

  // ── CardTrader export state ──────────────────────────────────────────────
  type CtResult = {
    game: GameSlug; csv: string; columnNames: string;
    rowCount: number; totalInCollection: number;
    skipped: { name: string; reason: string }[];
  };
  const [ctModal, setCtModal] = useState<"picker" | "building" | "done" | null>(null);
  const [ctResult, setCtResult] = useState<CtResult | null>(null);
  const [ctError, setCtError] = useState<string | null>(null);

  // ── Data loading ─────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    setLoading(true);
    const data: CollectionRow[] = await fetch("/api/account/collection").then(r => r.json());
    setRows(data);
    setLoading(false);

    if (data.length > 0) {
      setPricesLoading(true);
      const ids = [...new Set(data.map(r => r.printing_unique_id))].join(",");
      fetch(`/api/collection/prices?ids=${encodeURIComponent(ids)}`)
        .then(r => r.json())
        .then(async (p: PriceMap) => {
          setPrices(p);
          setPricesLoading(false);

          const currentValue = data.reduce((s, r) => s + (p[r.printing_unique_id] ?? 0) * r.quantity, 0);
          const costBasis = data.reduce((s, r) => s + (r.acquired_price ?? 0) * r.quantity, 0);
          const totalCards = data.reduce((s, r) => s + r.quantity, 0);
          const pricedCards = data.reduce((s, r) => s + (p[r.printing_unique_id] != null ? r.quantity : 0), 0);

          const summary = await fetch("/api/account/collection/value-snapshots", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              marketValueCad: currentValue,
              costBasisCad: costBasis,
              totalCards,
              pricedCards,
            }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
          setSnapshotSummary(summary);
        })
        .catch(() => setPricesLoading(false));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Mutations ─────────────────────────────────────────────────────────────

  async function remove(id: string) {
    await fetch(`/api/account/collection/${id}`, { method: "DELETE" });
    setRows(prev => prev.filter(r => r.id !== id));
  }

  async function updateQty(id: string, qty: number) {
    if (qty < 1) return;
    await fetch(`/api/account/collection/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity: qty }),
    });
    setRows(prev => prev.map(r => r.id === id ? { ...r, quantity: qty } : r));
  }

  async function toggleHidden(id: string, hidden: boolean) {
    await fetch(`/api/account/collection/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hidden }),
    });
    setRows(prev => prev.map(r => r.id === id ? { ...r, hidden } : r));
  }

  // ── Condition URL param helper ─────────────────────────────────────────

  function setConditionParam(val: string | null) {
    const p = new URLSearchParams(searchParams.toString());
    if (val) p.set("condition", val); else p.delete("condition");
    p.delete("page");
    router.push(`/account/collection?${p.toString()}`);
  }

  // ── Collection-aware availability (for CardFilters graying) ───────────────
  // Values present in the user's collection — options not here get grayed out

  const collectionAvailable = useMemo(() => ({
    foiling: new Set(rows.map(r => r.foiling).filter((v): v is string => v !== null)),
    rarity:  new Set(rows.map(r => r.rarity ).filter((v): v is string => v !== null)),
    // set_id is the set_code — same values CardFilters uses for the set filter
    set:     new Set(rows.map(r => r.set_id ).filter((v): v is string => v !== null)),
    edition: new Set(rows.map(r => r.edition).filter((v): v is string => v !== null)),
  }), [rows]);

  // Condition options actually in the collection
  const conditionOptions = useMemo(() =>
    CONDITIONS.filter(c => rows.some(r => r.condition === c)),
  [rows]);

  // ── Active URL filter values (from CardFilters) ──────────────────────────

  const activeCondition = searchParams.get("condition") ?? "";
  const activeFoiling   = searchParams.get("foiling")   ?? "";
  const activeRarity    = searchParams.get("rarity")    ?? "";
  const activeSet       = searchParams.get("set")       ?? "";
  const activeEdition   = searchParams.get("edition")   ?? "";

  // ── Filtered + sorted rows ────────────────────────────────────────────────

  const visibleRows = useMemo(() => {
    let out = rows;

    if (activeGame !== "all") out = out.filter(r => (r.game ?? "fab") === activeGame);
    const q = search.trim().toLowerCase();
    if (q)             out = out.filter(r => r.card_name?.toLowerCase().includes(q) || r.card_id?.toLowerCase().includes(q));
    if (activeFoiling) out = out.filter(r => r.foiling === activeFoiling);
    if (activeRarity)  out = out.filter(r => r.rarity  === activeRarity);
    if (activeSet)     out = out.filter(r => r.set_id  === activeSet);
    if (activeEdition) out = out.filter(r => r.edition === activeEdition);
    if (activeCondition) out = out.filter(r => r.condition === activeCondition);

    // Sort
    out = [...out].sort((a, b) => {
      const pa = prices[a.printing_unique_id];
      const pb = prices[b.printing_unique_id];
      const va = (pa ?? 0) * a.quantity;
      const vb = (pb ?? 0) * b.quantity;
      const pnlA = a.acquired_price != null && pa != null ? va - a.acquired_price * a.quantity : null;
      const pnlB = b.acquired_price != null && pb != null ? vb - b.acquired_price * b.quantity : null;

      switch (sort) {
        case "name_desc":  return (b.card_name ?? "").localeCompare(a.card_name ?? "");
        case "price_desc": return (pb ?? -1) - (pa ?? -1);
        case "price_asc":  return (pa ?? Infinity) - (pb ?? Infinity);
        case "value_desc": return vb - va;
        case "value_asc":  return va - vb;
        case "pnl_desc":   return (pnlB ?? -Infinity) - (pnlA ?? -Infinity);
        case "pnl_asc":    return (pnlA ?? Infinity) - (pnlB ?? Infinity);
        default:           return (a.card_name ?? "").localeCompare(b.card_name ?? "");
      }
    });

    return out;
  }, [rows, activeGame, search, activeFoiling, activeRarity, activeSet, activeEdition, activeCondition, sort, prices]);

  // ── Best / worst performers (price now vs. acquired price) ────────────────

  const movers = useMemo(() => {
    const scored = visibleRows
      .map((r) => {
        const cur = prices[r.printing_unique_id];
        if (cur == null || r.acquired_price == null || r.acquired_price <= 0) return null;
        return { row: r, cur, pct: ((cur - r.acquired_price) / r.acquired_price) * 100 };
      })
      .filter((x): x is { row: CollectionRow; cur: number; pct: number } => x !== null);
    const gainers = [...scored].sort((a, b) => b.pct - a.pct).filter((x) => x.pct > 0).slice(0, 3);
    const losers = [...scored].sort((a, b) => a.pct - b.pct).filter((x) => x.pct < 0).slice(0, 3);
    return { gainers, losers, any: gainers.length > 0 || losers.length > 0 };
  }, [visibleRows, prices]);

  // ── Totals for summary bar (visible rows only) ────────────────────────────

  const totalCards    = visibleRows.reduce((s, r) => s + r.quantity, 0);
  const uniquePrints  = visibleRows.length;
  const pricedPrints  = visibleRows.filter(r => prices[r.printing_unique_id] != null).length;
  const pricedCards   = visibleRows.reduce((s, r) => s + (prices[r.printing_unique_id] != null ? r.quantity : 0), 0);
  const marketValue   = visibleRows.reduce((s, r) => s + (prices[r.printing_unique_id] ?? 0) * r.quantity, 0);
  const hasCostBasis  = visibleRows.some(r => r.acquired_price != null);
  const costBasis     = visibleRows.reduce((s, r) => s + (r.acquired_price ?? 0) * r.quantity, 0);
  const pnl           = marketValue - costBasis;
  const pricesResolved = !pricesLoading && Object.keys(prices).length > 0;

  const isFiltered = !!(search || activeFoiling || activeRarity || activeSet || activeEdition || activeCondition);

  function clearAll() {
    setSearch("");
    router.push("/account/collection");
  }

  // ── CSV Export ────────────────────────────────────────────────────────────

  function exportCSV() {
    const headers = ["printing_unique_id","card_name","card_id","set_id","edition","foiling","rarity","quantity","condition","acquired_price","notes"];
    const esc = (v: string | number | null | undefined) => {
      const s = String(v ?? "");
      return s.includes(",") ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(",")];
    for (const row of rows) {
      lines.push([
        esc(row.printing_unique_id), esc(row.card_name), esc(row.card_id),
        esc(row.set_id), esc(row.edition), esc(row.foiling), esc(row.rarity),
        esc(row.quantity), esc(row.condition), esc(row.acquired_price), esc(row.notes),
      ].join(","));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `k-cards-collection-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── CardTrader export ─────────────────────────────────────────────────────

  // CardTrader takes one CSV per game, so the sheet is built per game rather
  // than as one combined export.
  async function buildCardTraderCsv(game: GameSlug) {
    setCtModal("building");
    setCtError(null);
    setCtResult(null);
    try {
      const res = await fetch(`/api/account/collection/export/cardtrader?game=${game}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Export failed");
      setCtResult(data as CtResult);
      setCtModal("done");
    } catch (err) {
      setCtError(err instanceof Error ? err.message : "Export failed");
      setCtModal("done");
    }
  }

  function downloadCardTraderCsv() {
    if (!ctResult) return;
    const blob = new Blob([ctResult.csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cardtrader-${ctResult.game}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── CSV Import ────────────────────────────────────────────────────────────

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const lines = text.trim().split(/\r?\n/);
      if (lines.length < 2) { alert("CSV is empty or has no data rows."); return; }
      const headers = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
      const pidIdx   = headers.indexOf("printing_unique_id");
      const nameIdx  = headers.indexOf("card_name");
      const qtyIdx   = headers.indexOf("quantity");
      const condIdx  = headers.indexOf("condition");
      const priceIdx = headers.indexOf("acquired_price");
      const notesIdx = headers.indexOf("notes");
      if (pidIdx === -1) { alert("CSV must have a 'printing_unique_id' column."); return; }
      const parsed: ImportRow[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(",").map(c => c.trim().replace(/^"|"$/g, ""));
        const pid = cols[pidIdx];
        if (!pid) continue;
        const cond = condIdx >= 0 ? cols[condIdx] : "";
        parsed.push({
          printingUniqueId: pid,
          cardName: nameIdx >= 0 ? (cols[nameIdx] || "") : "",
          quantity: Math.max(1, parseInt(cols[qtyIdx] || "1", 10) || 1),
          condition: ["NM","LP","MP","HP","DMG"].includes(cond) ? cond : "NM",
          acquiredPrice: priceIdx >= 0 && cols[priceIdx] ? parseFloat(cols[priceIdx]) || null : null,
          notes: notesIdx >= 0 ? cols[notesIdx] || null : null,
        });
      }
      if (!parsed.length) { alert("No valid rows found in CSV."); return; }
      setImportRows(parsed);
      setImportResult(null);
      setImportModal("preview");
    };
    reader.readAsText(file);
  }

  async function confirmImport() {
    setImportModal("importing");
    const res = await fetch("/api/account/collection/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: importRows }),
    });
    const data = await res.json();
    setImportResult(data);
    setImportModal("done");
    if (data.imported > 0) load();
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">

      {/* ── Page header ───────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-white">My Collection</h1>
        <div className="flex items-center gap-2">
          {rows.length > 0 && (
            <button
              onClick={exportCSV}
              className="px-3 py-2 bg-control hover:border-white/20 border border-border-default text-gray-300 rounded-lg text-sm font-bold transition"
            >
              ↓ Export CSV
            </button>
          )}
          {rows.length > 0 && (
            <button
              onClick={() => setCtModal("picker")}
              className="px-3 py-2 bg-control hover:border-white/20 border border-border-default text-gray-300 rounded-lg text-sm font-bold transition"
            >
              ↗ CardTrader
            </button>
          )}
          <button
            onClick={() => importRef.current?.click()}
            className="px-3 py-2 bg-control hover:border-white/20 border border-border-default text-gray-300 rounded-lg text-sm font-bold transition"
          >
            ↑ Import CSV
          </button>
          <input ref={importRef} type="file" accept=".csv" className="hidden" onChange={handleImportFile} />
          <Link
            href="/cards"
            className="px-4 py-2 bg-primary hover:bg-tint-pink text-primary-fg rounded-lg text-sm font-semibold transition"
          >
            + Add Cards
          </Link>
        </div>
      </div>

      {/* ── Game tabs — only show if collection has multiple games ──────────── */}
      {(() => {
        const presentGames = [...new Set(rows.map(r => r.game ?? "fab"))] as GameSlug[];
        if (presentGames.length < 2) return null;
        return (
          <div className="flex flex-wrap gap-2 mb-4">
            <button
              onClick={() => setActiveGame("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border-2 transition ${
                activeGame === "all"
                  ? "bg-primary border-primary text-primary-fg"
                  : "bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-white"
              }`}
            >
              All games ({rows.length})
            </button>
            {presentGames.map(g => {
              const count = rows.filter(r => (r.game ?? "fab") === g).length;
              return (
                <button
                  key={g}
                  onClick={() => setActiveGame(g)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border-2 transition ${
                    activeGame === g
                      ? `${GAME_ACCENT[g]} border-transparent`
                      : "bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-white"
                  }`}
                >
                  {GAME_LABELS[g]} ({count})
                </button>
              );
            })}
          </div>
        );
      })()}

      {/* ── Summary bar ────────────────────────────────────────────────────── */}
      <div className="bg-panel border border-border-default rounded-lg px-5 py-4 mb-4">
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <Stat
            label={isFiltered ? "Cards (filtered)" : "Cards"}
            value={loading ? "—" : String(totalCards)}
          />
          <Stat
            label={isFiltered ? "Printings (filtered)" : "Printings"}
            value={loading ? "—" : String(uniquePrints)}
          />
          <div className="hidden sm:block w-px bg-white/10 self-stretch" />
          <Stat
            label="Market Value (NM)"
            value={pricesResolved ? `CA$${marketValue.toFixed(2)}` : "—"}
            loading={pricesLoading}
            valueClass="text-tint-teal"
          />
          <Stat
            label="Priced"
            value={pricesLoading ? "-" : `${pricedPrints}/${uniquePrints}`}
            sub={!pricesLoading && totalCards > pricedCards ? `${totalCards - pricedCards} cards missing NM price` : undefined}
            loading={pricesLoading}
          />
          <Stat
            label="Cost Basis"
            value={hasCostBasis ? `CA$${costBasis.toFixed(2)}` : "—"}
            sub={!hasCostBasis ? "add acquired prices" : undefined}
          />
          {hasCostBasis && pricesResolved && (
            <Stat
              label="P&L"
              value={`${pnl >= 0 ? "+" : ""}CA$${pnl.toFixed(2)}`}
              sub={costBasis > 0 ? `${pnl >= 0 ? "+" : ""}${((pnl / costBasis) * 100).toFixed(1)}%` : undefined}
              valueClass={pnl >= 0 ? "text-price-up" : "text-price-down"}
            />
          )}
          {!isFiltered && snapshotSummary?.changeCad !== null && snapshotSummary?.changeCad !== undefined && (
            <Stat
              label="Value Change"
              value={`${snapshotSummary.changeCad >= 0 ? "+" : "-"}CA$${Math.abs(snapshotSummary.changeCad).toFixed(2)}`}
              sub={snapshotSummary.changePercent !== null
                ? `${snapshotSummary.changePercent >= 0 ? "+" : ""}${snapshotSummary.changePercent.toFixed(1)}% since previous snapshot`
                : "since previous snapshot"}
              valueClass={snapshotSummary.changeCad >= 0 ? "text-price-up" : "text-price-down"}
            />
          )}
          {!isFiltered && snapshotSummary?.changeCad === null && snapshotSummary.snapshots.length > 0 && (
            <Stat
              label="Value Change"
              value="Tracking"
              sub="snapshot starts today"
              valueClass="text-gray-300"
            />
          )}
        </div>
      </div>

      {/* ── Portfolio analytics (value over time + best/worst performers) ───── */}
      {!isFiltered && (snapshotSummary?.snapshots?.length ?? 0) > 0 && (
        <div className="bg-panel border border-border-default rounded-lg px-5 py-4 mb-4">
          <h2 className="mb-3 text-[10px] font-bold text-gray-500">
            Portfolio value over time
          </h2>
          <LazyPortfolioValueChart snapshots={snapshotSummary!.snapshots} />

          {movers.any && (
            <div className="mt-5 border-t border-white/10 pt-4">
              <h3 className="mb-3 text-[10px] font-bold text-gray-500">
                Best &amp; worst performers{" "}
                <span className="font-normal tracking-normal text-text-muted normal-case">vs. acquired price</span>
              </h3>
              <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                <MoverList title="Gainers" entries={movers.gainers} />
                <MoverList title="Losers" entries={movers.losers} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Filter panel — only when data is loaded ───────────────────────── */}
      {!loading && rows.length > 0 && (
        <div className="bg-panel border border-border-default rounded-lg px-4 py-4 mb-4 space-y-4">

          {/* Search + Sort row */}
          <div className="flex flex-wrap gap-2 items-center">
            {/* Search (local state) */}
            <div className="relative flex-1 min-w-[160px] max-w-xs">
              <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                placeholder="Search card name…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full bg-inset border border-border-default rounded-lg pl-8 pr-3 py-1.5 text-sm text-white placeholder-text-muted focus:outline-none focus:border-accent-pink/60"
              />
              {search && (
                <button onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white">✕</button>
              )}
            </div>

            {/* Sort */}
            <div className="flex items-center gap-2 ml-auto">
              <span className="text-xs text-gray-500 hidden sm:block">Sort</span>
              <select
                value={sort}
                onChange={e => setSort(e.target.value as SortKey)}
                className="bg-inset border border-border-default rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-accent-pink/60"
              >
                {SORT_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* CardFilters — same component as card browse, with collection-aware graying */}
          <CardFilters
            basePath="/account/collection"
            collectionAvailable={collectionAvailable}
          />

          {/* Condition filter — collection-only, not part of CardFilters */}
          {conditionOptions.length > 1 && (
            <div>
              <span className="mb-2 block font-mono text-[11px] text-text-muted">
                Condition
              </span>
              <div className="flex flex-wrap gap-1.5">
                {conditionOptions.map(c => (
                  <button
                    key={c}
                    onClick={() => setConditionParam(activeCondition === c ? null : c)}
                    className={
                      activeCondition === c
                        ? "px-2.5 py-1 rounded-md text-xs font-bold border-2 bg-accent-teal/10 border-accent-teal/40 text-tint-teal"
                        : "px-2.5 py-1 rounded-md text-xs font-bold border-2 bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-gray-200 transition-all duration-150"
                    }
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Clear all — when any filter is active */}
          {isFiltered && (
            <div className="pt-1 border-t border-white/10">
              <button
                onClick={clearAll}
                className="text-xs font-bold text-tint-teal hover:text-tint-teal transition"
              >
                ✕ Clear all filters
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Collection list ───────────────────────────────────────────────── */}
      {loading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-20 bg-panel border border-border-default rounded-lg animate-pulse" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-gray-400 font-bold">Your collection is empty</p>
          <p className="text-sm text-text-muted mt-1">
            Browse cards and click <strong className="text-gray-400">&ldquo;+ Collection&rdquo;</strong> on any card page.
          </p>
          <Link
            href="/cards"
            className="mt-4 inline-block px-4 py-2 bg-primary hover:bg-tint-pink text-primary-fg rounded-lg text-sm font-semibold transition"
          >
            Browse Cards
          </Link>
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-400 font-bold">No cards match your filters</p>
          <button
            onClick={clearAll}
            className="mt-3 text-sm font-bold text-tint-teal hover:text-tint-teal transition"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {visibleRows.map(row => {
            const currentPrice = prices[row.printing_unique_id];
            const currentValue = (currentPrice ?? 0) * row.quantity;
            const costValue    = (row.acquired_price ?? 0) * row.quantity;
            const pnlRow       = row.acquired_price != null && currentPrice != null
              ? currentValue - costValue
              : null;

            return (
              <div
                key={row.id}
                className={`bg-panel border-2 rounded-lg overflow-hidden transition ${row.hidden ? "border-white/5 opacity-60 hover:opacity-90" : "border-white/10 hover:border-white/20"}`}
              >
                <div className="flex items-center gap-3 p-3">
                  <Link href={`/cards/${row.printing_unique_id}`} className="shrink-0">
                    <CardImage
                      src={row.image_url}
                      alt={row.card_name ?? ""}
                      width={48}
                      height={67}
                      className="rounded w-12 h-[67px] object-cover"
                    />
                  </Link>
                  <Link href={`/cards/${row.printing_unique_id}`} className="flex-1 min-w-0">
                    <p className="font-semibold text-white text-sm truncate">{row.card_name}</p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {row.card_id && (
                        <span className="text-[10px] font-mono text-gray-500">{row.card_id}</span>
                      )}
                      {row.set_name && (
                        <span className="text-[10px] bg-white/5 border border-white/10 text-gray-400 px-1.5 py-0.5 rounded">{row.set_name}</span>
                      )}
                      {row.edition && EDITION[row.edition] && (
                        <span className="text-[10px] bg-white/5 border border-white/10 text-gray-400 px-1.5 py-0.5 rounded">{EDITION[row.edition]}</span>
                      )}
                      {row.foiling && FOILING[row.foiling] && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded ${row.foiling !== "S" ? "bg-yellow-900/30 text-yellow-400" : "bg-white/5 border border-white/10 text-gray-400"}`}>
                          {FOILING[row.foiling]}
                        </span>
                      )}
                      {row.rarity && RARITY[row.rarity] && (
                        <span className="text-[10px] bg-white/5 border border-white/10 text-gray-400 px-1.5 py-0.5 rounded">{RARITY[row.rarity]}</span>
                      )}
                      <span className="text-[10px] bg-white/5 border border-white/10 text-gray-400 px-1.5 py-0.5 rounded">{row.condition}</span>
                    </div>
                  </Link>

                  <div className="flex items-center gap-4 shrink-0">
                    {/* Qty stepper */}
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateQty(row.id, row.quantity - 1)}
                        className="w-6 h-6 rounded bg-control border border-white/10 hover:border-white/20 text-gray-300 text-sm flex items-center justify-center transition"
                      >-</button>
                      <span className="w-8 text-center text-white text-sm font-bold font-mono">{row.quantity}</span>
                      <button
                        onClick={() => updateQty(row.id, row.quantity + 1)}
                        className="w-6 h-6 rounded bg-control border border-white/10 hover:border-white/20 text-gray-300 text-sm flex items-center justify-center transition"
                      >+</button>
                    </div>

                    {/* Per-row value + P&L */}
                    <div className="text-right hidden sm:block min-w-[80px]">
                      {pricesLoading ? (
                        <div className="h-4 w-16 bg-white/10 rounded animate-pulse ml-auto" />
                      ) : (
                        <>
                          <p className="text-sm font-bold font-mono text-white">
                            {currentPrice != null ? `CA$${currentValue.toFixed(2)}` : "—"}
                          </p>
                          {currentPrice != null && (
                            <p className="text-[10px] text-gray-500 font-mono">
                              CA${currentPrice.toFixed(2)} ea.
                            </p>
                          )}
                          {pnlRow != null && (
                            <p className={`text-xs font-bold font-mono ${pnlRow >= 0 ? "text-price-up" : "text-price-down"}`}>
                              {pnlRow >= 0 ? "+" : ""}CA${pnlRow.toFixed(2)}
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    {/* Hide from shared collection views */}
                    <button
                      onClick={() => toggleHidden(row.id, !row.hidden)}
                      title={row.hidden ? "Hidden from shared views - click to show" : "Visible in shared views - click to hide"}
                      className={`transition p-1 ${row.hidden ? "text-yellow-500 hover:text-yellow-300" : "text-text-muted hover:text-gray-400"}`}
                    >
                      {row.hidden ? (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>

                    {/* Delete */}
                    <button
                      onClick={() => remove(row.id)}
                      className="text-text-muted hover:text-red-400 transition p-1"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Footer count when filtered */}
          {isFiltered && (
            <p className="text-center text-xs text-text-muted pt-2">
              Showing {visibleRows.length} of {rows.length} entries
            </p>
          )}
        </div>
      )}

      {/* ── CardTrader Export Modal ─────────────────────────────────────────── */}
      {ctModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
          <div className="bg-panel border border-border-default rounded-lg w-full max-w-lg shadow-2xl">

            {ctModal === "picker" && (
              <>
                <div className="px-5 py-4 border-b border-white/10">
                  <h2 className="text-lg font-bold text-white">Export for CardTrader</h2>
                  <p className="text-sm text-gray-400 mt-0.5">
                    CardTrader takes one sheet per game. Pick which one to build.
                  </p>
                </div>
                <div className="px-5 py-3 space-y-2">
                  {(["fab", "magic", "pokemon", "riftbound"] as GameSlug[]).map((g) => {
                    const count = rows.filter((r) => r.game === g && !r.hidden).length;
                    return (
                      <button
                        key={g}
                        disabled={count === 0}
                        onClick={() => buildCardTraderCsv(g)}
                        className="w-full flex items-center justify-between px-4 py-3 bg-control border border-border-default rounded-lg text-sm font-bold text-gray-300 transition enabled:hover:border-white/20 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span>{GAME_LABEL[g]}</span>
                        <span className="text-xs text-gray-500">{count} card{count !== 1 ? "s" : ""}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="px-5 py-3 border-t border-white/10 flex justify-end">
                  <button
                    onClick={() => setCtModal(null)}
                    className="px-4 py-2 text-sm font-bold text-gray-400 hover:text-white transition"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}

            {ctModal === "building" && (
              <div className="px-5 py-8 text-center text-sm text-gray-400">Building sheet…</div>
            )}

            {ctModal === "done" && (
              <>
                <div className="px-5 py-4 border-b border-white/10">
                  <h2 className="text-lg font-bold text-white">
                    {ctError ? "Export failed" : "Sheet ready"}
                  </h2>
                  {ctError ? (
                    <p className="text-sm text-red-400 mt-0.5">{ctError}</p>
                  ) : ctResult && (
                    <p className="text-sm text-gray-400 mt-0.5">
                      <span className="text-white font-bold">{ctResult.rowCount}</span> of {ctResult.totalInCollection} {GAME_LABEL[ctResult.game]} card{ctResult.totalInCollection !== 1 ? "s" : ""} ready to upload.
                    </p>
                  )}
                </div>

                {ctResult && !ctError && (
                  <div className="px-5 py-3 space-y-3">
                    <div>
                      <div className="text-[10px] font-mono font-medium text-gray-500 mb-1">
                        Column mapping for CardTrader
                      </div>
                      <code className="block text-xs text-accent-teal bg-black/40 border border-white/10 rounded px-2 py-1.5 break-all">
                        {ctResult.columnNames}
                      </code>
                    </div>

                    {ctResult.skipped.length > 0 && (
                      <div>
                        <div className="text-[10px] font-mono font-medium text-yellow-500 mb-1">
                          {ctResult.skipped.length} card{ctResult.skipped.length !== 1 ? "s" : ""} left out
                        </div>
                        <div className="max-h-40 overflow-y-auto space-y-1">
                          {ctResult.skipped.map((s, i) => (
                            <div key={i} className="text-xs text-gray-400 border-b border-white/5 pb-1">
                              <span className="text-gray-300">{s.name}</span> — {s.reason}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="px-5 py-3 border-t border-white/10 flex justify-end gap-2">
                  <button
                    onClick={() => { setCtModal(null); setCtResult(null); setCtError(null); }}
                    className="px-4 py-2 text-sm font-bold text-gray-400 hover:text-white transition"
                  >
                    Close
                  </button>
                  {ctResult && !ctError && ctResult.rowCount > 0 && (
                    <button
                      onClick={downloadCardTraderCsv}
                      className="px-4 py-2 bg-primary hover:bg-tint-pink text-primary-fg rounded-lg text-sm font-semibold transition"
                    >
                      ↓ Download CSV
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Import Modal ────────────────────────────────────────────────────── */}
      {importModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
          <div className="bg-panel border border-border-default rounded-lg w-full max-w-lg shadow-2xl">

            {importModal === "preview" && (
              <>
                <div className="px-5 py-4 border-b border-white/10">
                  <h2 className="text-lg font-bold text-white">Import CSV</h2>
                  <p className="text-sm text-gray-400 mt-0.5">
                    Found <span className="text-white font-bold">{importRows.length}</span> card{importRows.length !== 1 ? "s" : ""} — quantities will be added to existing entries.
                  </p>
                </div>
                <div className="px-5 py-3 max-h-60 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-gray-500 border-b border-white/10">
                        <th className="text-left pb-2 font-bold">Card</th>
                        <th className="text-center pb-2 font-bold">Qty</th>
                        <th className="text-center pb-2 font-bold">Cond</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importRows.slice(0, 10).map((r, i) => (
                        <tr key={i} className="border-b border-white/5">
                          <td className="py-1.5 text-gray-300 truncate max-w-[220px]">
                            {r.cardName || r.printingUniqueId}
                          </td>
                          <td className="py-1.5 text-center text-white font-bold font-mono">{r.quantity}</td>
                          <td className="py-1.5 text-center text-gray-400">{r.condition}</td>
                        </tr>
                      ))}
                      {importRows.length > 10 && (
                        <tr>
                          <td colSpan={3} className="py-2 text-center text-text-muted text-xs">
                            …and {importRows.length - 10} more
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="px-5 py-4 border-t border-white/10 flex gap-2 justify-end">
                  <button
                    onClick={() => setImportModal(null)}
                    className="px-4 py-2 text-sm text-gray-400 hover:text-white transition"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={confirmImport}
                    className="px-4 py-2 bg-primary hover:bg-tint-pink text-primary-fg rounded-lg text-sm font-semibold transition"
                  >
                    Import {importRows.length} card{importRows.length !== 1 ? "s" : ""}
                  </button>
                </div>
              </>
            )}

            {importModal === "importing" && (
              <div className="px-5 py-10 text-center">
                <div className="w-8 h-8 border-2 border-accent-teal border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm text-gray-400">Importing cards…</p>
              </div>
            )}

            {importModal === "done" && importResult && (
              <>
                <div className="px-5 py-4 border-b border-white/10">
                  <h2 className="text-lg font-bold text-white">Import Complete</h2>
                </div>
                <div className="px-5 py-4 space-y-2">
                  <p className="text-sm text-tint-teal font-bold">
                    ✓ {importResult.imported} card{importResult.imported !== 1 ? "s" : ""} imported successfully
                  </p>
                  {importResult.errors.length > 0 && (
                    <div>
                      <p className="text-sm text-red-300 font-bold mb-1">
                        ✕ {importResult.errors.length} row{importResult.errors.length !== 1 ? "s" : ""} failed
                      </p>
                      <div className="max-h-28 overflow-y-auto space-y-1">
                        {importResult.errors.map((e, i) => (
                          <p key={i} className="text-xs text-gray-500">Row {e.row}: {e.reason}</p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="px-5 py-4 border-t border-white/10 flex justify-end">
                  <button
                    onClick={() => setImportModal(null)}
                    className="px-4 py-2 bg-control border border-border-default hover:border-white/20 text-white rounded-lg text-sm font-bold transition"
                  >
                    Close
                  </button>
                </div>
              </>
            )}

          </div>
        </div>
      )}
    </div>
  );
}
