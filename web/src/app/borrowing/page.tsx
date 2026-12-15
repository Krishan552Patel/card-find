"use client";

// Borrowing tracker: cards lent to or borrowed from friends, with due dates.
//
// A record can be added one card at a time or by pasting a deck list, which
// /api/borrowing/parse-deck turns into a batch of records. Contacts and
// records are stored per account through the /api/borrowing/* routes.

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import CardImage from "@/components/CardImage";
import { useCardSearch } from "@/hooks/useCardSearch";
import type { SearchResult, SearchGame } from "@/lib/types";
import type { BorrowContact, BorrowRecord } from "@/lib/auth-queries";

const GAME_BADGE: Record<SearchGame, string> = {
  fab: "bg-red-900/40 text-red-300", magic: "bg-sky-900/40 text-sky-300",
  pokemon: "bg-amber-900/40 text-amber-300", riftbound: "bg-purple-900/40 text-purple-300",
};

// ── helpers ────────────────────────────────────────────────────

function fmt(date: string) {
  return new Date(date + "T00:00:00").toLocaleDateString("en-CA", {
    year: "numeric", month: "short", day: "numeric",
  });
}

type Direction = "borrowed" | "lent";

// ── Card search modal ──────────────────────────────────────────

// SearchResult is imported from @/lib/types (cross-game: includes `game`).

function CardSearchModal({
  onSelect,
  onClose,
}: {
  onSelect: (card: SearchResult) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const { results, isLoading } = useCardSearch(query, { limit: 10 });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-panel border border-border-default rounded-lg w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <span className="font-semibold text-white">Search Card</span>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl leading-none">×</button>
        </div>
        <div className="p-4">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any game's cards…"
            className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60"
          />
        </div>
        <div className="max-h-72 overflow-y-auto divide-y divide-white/10">
          {results.length === 0 && query.trim().length >= 2 && (
            <div className="px-4 py-3 text-sm text-gray-400">
              {isLoading ? "Searching…" : "No results"}
            </div>
          )}
          {results.map((card) => (
            <button
              key={`${card.game}-${card.unique_id}`}
              onClick={() => onSelect(card)}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-white/5 transition-colors text-left"
            >
              <div className="w-8 h-8 rounded overflow-hidden shrink-0 bg-control">
                {card.image_url && (
                  <img src={card.image_url} alt="" className="w-full h-full object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white truncate">{card.name}</span>
                  <span className={`text-[10px] font-bold uppercase rounded px-1.5 py-0.5 shrink-0 ${GAME_BADGE[card.game]}`}>{card.game}</span>
                </div>
                {card.type_text && <div className="text-xs text-gray-500 truncate">{card.type_text}</div>}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Shared form fields (contact / direction / date / notes) used by both tabs ──

interface SharedFields {
  contactId: string;
  direction: Direction;
  borrowedDate: string;
  dueDate: string;
  notes: string;
}

function SharedFormFields({
  contacts,
  fields,
  onChange,
}: {
  contacts: BorrowContact[];
  fields: SharedFields;
  onChange: (f: Partial<SharedFields>) => void;
}) {
  return (
    <>
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="block text-[10px] font-mono font-medium text-gray-500 mb-1">Person</label>
          <select
            value={fields.contactId}
            onChange={(e) => onChange({ contactId: e.target.value })}
            className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
          >
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="flex-1">
          <label className="block text-[10px] font-mono font-medium text-gray-500 mb-1">Date</label>
          <input
            type="date"
            value={fields.borrowedDate}
            onChange={(e) => onChange({ borrowedDate: e.target.value })}
            className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
          />
        </div>
        <div className="flex-1">
          <label className="block text-[10px] font-mono font-medium text-gray-500 mb-1">Due <span className="text-text-muted">(optional)</span></label>
          <input
            type="date"
            value={fields.dueDate}
            onChange={(e) => onChange({ dueDate: e.target.value })}
            className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
          />
        </div>
      </div>
      <div>
        <label className="block text-[10px] font-mono font-medium text-gray-500 mb-1">Direction</label>
        <div className="flex gap-2">
          {(["lent", "borrowed"] as Direction[]).map((d) => (
            <button
              key={d}
              onClick={() => onChange({ direction: d })}
              className={`flex-1 py-2 rounded-lg text-sm font-bold capitalize transition-colors border-2 ${
                fields.direction === d
                  ? d === "lent" ? "bg-primary border-primary text-primary-fg" : "bg-amber-500 border-amber-500 text-primary-fg"
                  : "bg-control border-white/10 text-gray-400 hover:border-white/20"
              }`}
            >
              {d === "lent" ? "I lent it" : "I borrowed it"}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="block text-[10px] font-mono font-medium text-gray-500 mb-1">Notes (optional, applies to all cards)</label>
        <input
          value={fields.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder="e.g. tournament loan"
          className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60"
        />
      </div>
    </>
  );
}

// ── Queued card row ─────────────────────────────────────────────

interface QueuedCard {
  card: SearchResult;
  qty: number;
}

// ── Add record modal ───────────────────────────────────────────

interface ParsedCardResult {
  inputName: string;
  inputQty: number;
  uniqueId: string | null;
  cardName: string | null;
  imageUrl: string | null;
  ownedQty: number | null;
  notFound: boolean;
}

function AddRecordModal({
  contacts,
  onSaveSingle,
  onSaveBatch,
  onClose,
}: {
  contacts: BorrowContact[];
  onSaveSingle: (data: {
    contactId: string;
    cardUniqueId: string;
    cardName: string;
    imageUrl: string | null;
    direction: Direction;
    qty: number;
    borrowedDate: string;
    notes: string | null;
    game: SearchGame;
    cardIdExternal: string | null;
    dueDate: string | null;
  }) => Promise<void>;
  onSaveBatch: (data: {
    cards: Array<{ uniqueId: string; cardName: string; imageUrl: string | null; qty: number }>;
    contactId: string;
    direction: Direction;
    borrowedDate: string;
    notes: string | null;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"add" | "import">("add");
  const [searchStep, setSearchStep] = useState<"form" | "card">("form");
  const [shared, setShared] = useState<SharedFields>({
    contactId: contacts[0]?.id ?? "",
    direction: "lent",
    borrowedDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    notes: "",
  });

  // ── Tab 1: Add Cards (queue) ──
  const [queue, setQueue] = useState<QueuedCard[]>([]);
  const [savingAdd, setSavingAdd] = useState(false);

  // ── Tab 2: Import Deck List ──
  const [deckText, setDeckText] = useState("");
  const [crossRef, setCrossRef] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseResults, setParseResults] = useState<ParsedCardResult[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [savingImport, setSavingImport] = useState(false);

  // ── Add Cards helpers ──

  function addToQueue(card: SearchResult) {
    setQueue((prev) => {
      const existing = prev.findIndex((q) => q.card.unique_id === card.unique_id);
      if (existing !== -1) {
        const next = [...prev];
        next[existing] = { ...next[existing], qty: next[existing].qty + 1 };
        return next;
      }
      return [...prev, { card, qty: 1 }];
    });
  }

  function removeFromQueue(uniqueId: string) {
    setQueue((prev) => prev.filter((q) => q.card.unique_id !== uniqueId));
  }

  function updateQueueQty(uniqueId: string, qty: number) {
    setQueue((prev) =>
      prev.map((q) => q.card.unique_id === uniqueId ? { ...q, qty: Math.max(1, qty) } : q)
    );
  }

  async function handleSaveQueue() {
    if (queue.length === 0 || !shared.contactId) return;
    setSavingAdd(true);
    const allFab = queue.every((q) => (q.card.game ?? "fab") === "fab");
    const dueDate = shared.dueDate.trim() || null;
    if (allFab && queue.length > 1 && !dueDate) {
      // FAB-only, no due date → keep the efficient batch insert path.
      await onSaveBatch({
        cards: queue.map((q) => ({
          uniqueId: q.card.unique_id,
          cardName: q.card.name,
          imageUrl: q.card.image_url,
          qty: q.qty,
        })),
        contactId: shared.contactId,
        direction: shared.direction,
        borrowedDate: shared.borrowedDate,
        notes: shared.notes.trim() || null,
      });
    } else {
      // Mixed games or a due date set → save each card individually so
      // game / card_id_external / due_date are recorded per card.
      for (const q of queue) {
        const game = (q.card.game ?? "fab") as SearchGame;
        await onSaveSingle({
          contactId: shared.contactId,
          cardUniqueId: q.card.unique_id,
          cardName: q.card.name,
          imageUrl: q.card.image_url,
          direction: shared.direction,
          qty: q.qty,
          borrowedDate: shared.borrowedDate,
          notes: shared.notes.trim() || null,
          game,
          cardIdExternal: game === "fab" ? null : q.card.unique_id,
          dueDate,
        });
      }
    }
    setSavingAdd(false);
  }

  // ── Import Deck List helpers ──

  async function handleParse() {
    const text = deckText.trim();
    if (!text) return;
    setParsing(true);
    setParseError(null);
    setParseResults(null);
    setSelected(new Set());
    try {
      const res = await fetch("/api/borrowing/parse-deck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deckList: text, crossReference: crossRef }),
      });
      const data = await res.json();
      if (!res.ok) { setParseError(data.error ?? "Parse failed"); return; }
      const results: ParsedCardResult[] = data.results;
      setParseResults(results);
      // Pre-select all found cards
      setSelected(new Set(results.map((_, i) => i).filter((i) => !results[i].notFound)));
    } catch {
      setParseError("Network error — please try again");
    } finally {
      setParsing(false);
    }
  }

  function toggleAll(check: boolean) {
    if (!parseResults) return;
    if (check) {
      setSelected(new Set(parseResults.map((_, i) => i).filter((i) => !parseResults[i].notFound)));
    } else {
      setSelected(new Set());
    }
  }

  async function handleImport() {
    if (!parseResults || selected.size === 0 || !shared.contactId) return;
    setSavingImport(true);
    const cards = [...selected]
      .map((i) => parseResults[i])
      .filter((r) => r.uniqueId && r.cardName)
      .map((r) => ({
        uniqueId: r.uniqueId!,
        cardName: r.cardName!,
        imageUrl: r.imageUrl,
        qty: r.inputQty,
      }));
    if (cards.length > 0) {
      await onSaveBatch({
        cards,
        contactId: shared.contactId,
        direction: shared.direction,
        borrowedDate: shared.borrowedDate,
        notes: shared.notes.trim() || null,
      });
    }
    setSavingImport(false);
  }

  return (
    <>
      {searchStep === "card" && tab === "add" && (
        <CardSearchModal
          onSelect={(c) => { addToQueue(c); setSearchStep("form"); }}
          onClose={() => setSearchStep("form")}
        />
      )}
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
        <div className="bg-panel border border-border-default rounded-lg w-full max-w-lg shadow-2xl flex flex-col max-h-[90vh]">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
            <span className="font-semibold text-white">Add Borrow Record</span>
            <button onClick={onClose} className="text-gray-400 hover:text-white text-xl leading-none">x</button>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-white/10 shrink-0">
            {(["add", "import"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 py-2.5 text-sm font-semibold transition-colors ${
                  tab === t
                    ? "text-white border-b-2 border-accent-teal"
                    : "text-gray-400 hover:text-gray-200"
                }`}
              >
                {t === "add" ? "Add Cards" : "Import Deck List"}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto">
            {/* ── Tab 1: Add Cards ── */}
            {tab === "add" && (
              <div className="p-4 space-y-4">
                {/* Card search + queue */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-[10px] font-mono font-medium text-gray-500">Cards to add</label>
                    <button
                      onClick={() => setSearchStep("card")}
                      className="text-xs px-2.5 py-1 rounded bg-primary text-primary-fg font-bold hover:bg-tint-pink transition-colors"
                    >
                      + Search Card
                    </button>
                  </div>
                  {queue.length === 0 ? (
                    <div className="text-sm text-gray-500 text-center py-4 border-2 border-dashed border-white/10 rounded-lg">
                      Search and add cards above
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {queue.map((q) => (
                        <div key={q.card.unique_id} className="flex items-center gap-2 bg-inset rounded-lg px-2.5 py-1.5">
                          {q.card.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={q.card.image_url} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
                          )}
                          <span className="flex-1 text-sm text-white truncate">{q.card.name}</span>
                          <input
                            type="number"
                            min={1}
                            value={q.qty}
                            onChange={(e) => updateQueueQty(q.card.unique_id, Number(e.target.value))}
                            className="w-14 bg-control border border-white/10 rounded px-1.5 py-0.5 text-sm text-white text-center font-mono focus:outline-none"
                          />
                          <button
                            onClick={() => removeFromQueue(q.card.unique_id)}
                            className="text-gray-500 hover:text-red-400 text-base leading-none shrink-0"
                          >
                            x
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <SharedFormFields contacts={contacts} fields={shared} onChange={(f) => setShared((s) => ({ ...s, ...f }))} />
              </div>
            )}

            {/* ── Tab 2: Import Deck List ── */}
            {tab === "import" && (
              <div className="p-4 space-y-4">
                <div>
                  <label className="block text-[10px] font-mono font-medium text-gray-500 mb-1">
                    FaBrary deck list
                    <span className="ml-1 font-normal normal-case text-gray-500">(e.g. 3x Dawnblade (red))</span>
                  </label>
                  <textarea
                    value={deckText}
                    onChange={(e) => { setDeckText(e.target.value); setParseResults(null); }}
                    rows={5}
                    placeholder={`3x Dawnblade (red)\n2x Bonds of Mortality\n1x Command and Conquer (blue)`}
                    className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-text-muted font-mono resize-none focus:outline-none focus:border-accent-pink/60"
                  />
                  <div className="flex items-center gap-3 mt-2">
                    <label className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={crossRef}
                        onChange={(e) => setCrossRef(e.target.checked)}
                        className="rounded border-white/10 bg-inset text-accent-teal focus:ring-0"
                      />
                      Cross-reference my collection
                    </label>
                    <button
                      onClick={handleParse}
                      disabled={parsing || !deckText.trim()}
                      className="ml-auto px-3 py-1.5 text-xs rounded bg-primary text-primary-fg font-bold hover:bg-tint-pink disabled:opacity-40 transition-colors"
                    >
                      {parsing ? "Parsing..." : "Parse List"}
                    </button>
                  </div>
                  {parseError && (
                    <p className="mt-1 text-xs text-red-300">{parseError}</p>
                  )}
                </div>

                {parseResults && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-mono font-medium text-gray-500">
                        {parseResults.filter((r) => !r.notFound).length} of {parseResults.length} cards found
                      </span>
                      <div className="flex gap-2">
                        <button onClick={() => toggleAll(true)} className="text-xs font-bold text-tint-teal hover:text-tint-teal">Select all</button>
                        <button onClick={() => toggleAll(false)} className="text-xs text-gray-400 hover:text-gray-300">Deselect all</button>
                      </div>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {parseResults.map((r, i) => (
                        <div
                          key={i}
                          className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 ${
                            r.notFound ? "bg-red-950 border-2 border-red-900" : "bg-inset"
                          }`}
                        >
                          {!r.notFound && (
                            <input
                              type="checkbox"
                              checked={selected.has(i)}
                              onChange={(e) => {
                                setSelected((s) => {
                                  const next = new Set(s);
                                  if (e.target.checked) next.add(i); else next.delete(i);
                                  return next;
                                });
                              }}
                              className="rounded border-white/10 bg-control text-accent-teal focus:ring-0 shrink-0"
                            />
                          )}
                          {r.imageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={r.imageUrl} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
                          )}
                          {r.notFound && (
                            <span className="w-7 h-7 rounded bg-red-900/50 shrink-0 flex items-center justify-center text-red-400 text-xs">?</span>
                          )}
                          <div className="flex-1 min-w-0">
                            <span className={`text-sm truncate block ${ r.notFound ? "text-red-400" : "text-white"}`}>
                              {r.cardName ?? r.inputName}
                              {r.notFound && <span className="ml-1 text-xs">(not found)</span>}
                            </span>
                          </div>
                          <span className="text-xs text-gray-400 shrink-0 font-mono">x{r.inputQty}</span>
                          {r.ownedQty !== null && (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ${
                              r.ownedQty > 0
                                ? "bg-accent-teal/15 text-tint-teal"
                                : "bg-control text-gray-400"
                            }`}>
                              {r.ownedQty > 0 ? "Owned" : "Not owned"}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <SharedFormFields contacts={contacts} fields={shared} onChange={(f) => setShared((s) => ({ ...s, ...f }))} />
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-3 border-t border-white/10 flex gap-2 shrink-0">
            <button onClick={onClose} className="flex-1 py-2 rounded-lg bg-control border border-border-default text-gray-300 hover:border-white/20 text-sm font-bold">
              Cancel
            </button>
            {tab === "add" && (
              <button
                onClick={handleSaveQueue}
                disabled={queue.length === 0 || !shared.contactId || savingAdd}
                className="flex-1 py-2 rounded-lg bg-primary text-primary-fg text-sm font-semibold hover:bg-tint-pink disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {savingAdd ? "Saving..." : queue.length > 1 ? `Add ${queue.length} Cards` : "Add Card"}
              </button>
            )}
            {tab === "import" && (
              <button
                onClick={handleImport}
                disabled={!parseResults || selected.size === 0 || !shared.contactId || savingImport}
                className="flex-1 py-2 rounded-lg bg-primary text-primary-fg text-sm font-semibold hover:bg-tint-pink disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {savingImport
                  ? "Importing..."
                  : selected.size > 0
                  ? `Import ${selected.size} Card${selected.size !== 1 ? "s" : ""}`
                  : "Import"}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ── Record card ────────────────────────────────────────────────

function RecordCard({
  record,
  onReturn,
  onDelete,
}: {
  record: BorrowRecord;
  onReturn: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const isReturned = !!record.returned_date;
  const isLent = record.direction === "lent";
  const dueDate = record.due_date ?? null;
  const isOverdue = !isReturned && !!dueDate && dueDate < new Date().toISOString().slice(0, 10);

  return (
    <div className={`bg-panel border-2 rounded-lg p-4 flex gap-3 ${
      isReturned ? "border-white/10 opacity-60"
      : isOverdue ? "border-red-700 bg-red-950/20"
      : isLent ? "border-accent-teal/40" : "border-amber-500/40"
    }`}>
      <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-control">
        {record.image_url ? (
          <CardImage src={record.image_url} alt={record.card_name} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-text-muted text-xs">?</div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="font-bold text-white text-sm">{record.card_name}</span>
            {record.qty > 1 && <span className="ml-1.5 text-xs text-gray-400 font-mono">×{record.qty}</span>}
          </div>
          <span className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${
            isReturned ? "bg-white/5 text-gray-400" :
            isLent ? "bg-accent-teal/15 text-tint-teal" : "bg-amber-900 text-amber-300"
          }`}>
            {isReturned ? "Returned" : isLent ? "Lent" : "Borrowed"}
          </span>
        </div>
        <div className="text-xs text-gray-400 mt-0.5">
          {isLent ? "To" : "From"}: <span className="text-gray-300">{record.contact_name}</span>
          <span className="mx-1.5">·</span>
          {fmt(record.borrowed_date)}
          {isReturned && record.returned_date && (
            <> → returned {fmt(record.returned_date)}</>
          )}
        </div>
        {dueDate && !isReturned && (
          <div className={`text-xs mt-0.5 ${isOverdue ? "text-red-400 font-medium" : "text-gray-500"}`}>
            {isOverdue ? "Overdue — due" : "Due"} {fmt(dueDate)}
          </div>
        )}
        {record.notes && <div className="text-xs text-gray-500 mt-0.5 italic">{record.notes}</div>}
      </div>
      {!isReturned && (
        <div className="flex flex-col gap-1 shrink-0">
          <button
            onClick={() => onReturn(record.id)}
            className="text-xs px-2 py-1 rounded bg-accent-teal/15 text-tint-teal hover:bg-accent-teal/25 transition-colors"
            title="Mark returned"
          >
            ✓ Done
          </button>
          <button
            onClick={() => onDelete(record.id)}
            className="text-xs px-2 py-1 rounded bg-control text-gray-400 hover:bg-red-900 hover:text-red-300 transition-colors"
            title="Delete"
          >
            Delete
          </button>
        </div>
      )}
      {isReturned && (
        <button
          onClick={() => onDelete(record.id)}
          className="text-xs px-2 py-1 rounded bg-control text-gray-500 hover:bg-red-900 hover:text-red-300 transition-colors shrink-0 self-start"
          title="Delete"
        >
          Delete
        </button>
      )}
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────

export default function BorrowingPage() {
  const { status } = useSession();
  const [contacts, setContacts] = useState<BorrowContact[]>([]);
  const [records, setRecords] = useState<BorrowRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactName, setNewContactName] = useState("");
  const [newContactNotes, setNewContactNotes] = useState("");
  const [savingContact, setSavingContact] = useState(false);

  const [showAddRecord, setShowAddRecord] = useState(false);
  const [filter, setFilter] = useState<"all" | "active" | "returned">("active");
  const [dirFilter, setDirFilter] = useState<"all" | Direction>("all");

  const load = useCallback(async () => {
    const [c, r] = await Promise.all([
      fetch("/api/borrowing/contacts").then((x) => x.json()),
      fetch("/api/borrowing/records").then((x) => x.json()),
    ]);
    setContacts(c ?? []);
    setRecords(r ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (status === "authenticated") load();
  }, [status, load]);

  async function addContact() {
    if (!newContactName.trim()) return;
    setSavingContact(true);
    const r = await fetch("/api/borrowing/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newContactName.trim(),
        notes: newContactNotes.trim() || null,
      }),
    });
    if (r.ok) {
      const contact = await r.json();
      setContacts((prev) => [...prev, contact].sort((a, b) => a.name.localeCompare(b.name)));
      setNewContactName("");
      setNewContactNotes("");
      setShowAddContact(false);
    }
    setSavingContact(false);
  }

  async function deleteContact(id: string) {
    if (!confirm("Delete this contact? All their borrow records will also be deleted.")) return;
    await fetch(`/api/borrowing/contacts/${id}`, { method: "DELETE" });
    setContacts((prev) => prev.filter((c) => c.id !== id));
    setRecords((prev) => prev.filter((r) => r.contact_id !== id));
  }

  async function addRecord(data: {
    contactId: string; cardUniqueId: string; cardName: string;
    imageUrl: string | null; direction: Direction; qty: number;
    borrowedDate: string; notes: string | null;
    game?: SearchGame; cardIdExternal?: string | null; dueDate?: string | null;
  }) {
    const r = await fetch("/api/borrowing/records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (r.ok) {
      const record = await r.json();
      setRecords((prev) => [record, ...prev]);
      setShowAddRecord(false);
    }
  }

  async function addBatchRecords(data: {
    cards: Array<{ uniqueId: string; cardName: string; imageUrl: string | null; qty: number }>;
    contactId: string;
    direction: Direction;
    borrowedDate: string;
    notes: string | null;
  }) {
    const r = await fetch("/api/borrowing/records/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        records: data.cards.map((c) => ({
          contactId: data.contactId,
          cardUniqueId: c.uniqueId,
          cardName: c.cardName,
          imageUrl: c.imageUrl,
          direction: data.direction,
          qty: c.qty,
        })),
        borrowedDate: data.borrowedDate,
        notes: data.notes,
      }),
    });
    if (r.ok) {
      const body = await r.json();
      setRecords(body.records ?? []);
      setShowAddRecord(false);
    }
  }

  async function markReturned(id: string) {
    await fetch(`/api/borrowing/records/${id}`, { method: "PATCH" });
    setRecords((prev) =>
      prev.map((rec) =>
        rec.id === id ? { ...rec, returned_date: new Date().toISOString().slice(0, 10) } : rec
      )
    );
  }

  async function deleteRecord(id: string) {
    await fetch(`/api/borrowing/records/${id}`, { method: "DELETE" });
    setRecords((prev) => prev.filter((r) => r.id !== id));
  }

  if (status === "unauthenticated") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-control border border-border-default mb-4">
          <svg className="w-8 h-8 text-text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-white mb-2">Borrowing Tracker</h1>
        <p className="text-gray-400 mb-6">Sign in to track cards you&apos;ve lent or borrowed.</p>
        <Link
          href="/login?callbackUrl=/borrowing"
          className="inline-block px-6 py-2.5 bg-primary text-primary-fg rounded-lg hover:bg-tint-pink font-semibold transition-colors"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-20 text-center">
        <div className="text-gray-400">Loading…</div>
      </div>
    );
  }

  const filteredRecords = records.filter((r) => {
    if (filter === "active" && r.returned_date) return false;
    if (filter === "returned" && !r.returned_date) return false;
    if (dirFilter !== "all" && r.direction !== dirFilter) return false;
    return true;
  });

  const lentActive = records.filter((r) => !r.returned_date && r.direction === "lent");
  const borrowedActive = records.filter((r) => !r.returned_date && r.direction === "borrowed");

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Borrowing Tracker</h1>
          <p className="text-sm text-gray-400 mt-0.5">
            {lentActive.length > 0 && `${lentActive.length} lent out`}
            {lentActive.length > 0 && borrowedActive.length > 0 && " · "}
            {borrowedActive.length > 0 && `${borrowedActive.length} borrowed`}
            {lentActive.length === 0 && borrowedActive.length === 0 && "No active loans"}
          </p>
        </div>
        <div className="flex gap-2">
          {contacts.length > 0 && (
            <button
              onClick={() => setShowAddRecord(true)}
              className="px-3 py-1.5 text-sm bg-primary text-primary-fg font-semibold rounded-lg hover:bg-tint-pink transition-colors"
            >
              + Add Record
            </button>
          )}
        </div>
      </div>

      {/* Contacts panel */}
      <div className="bg-panel border border-border-default rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <h2 className="font-bold text-white text-sm">People</h2>
          <button
            onClick={() => setShowAddContact(!showAddContact)}
            className="text-xs px-2 py-1 rounded bg-control border border-white/10 text-gray-300 hover:border-white/20 transition-colors"
          >
            + Add Person
          </button>
        </div>

        {showAddContact && (
          <div className="p-4 border-b border-white/10 bg-inset space-y-2">
            <input
              autoFocus
              value={newContactName}
              onChange={(e) => setNewContactName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addContact()}
              placeholder="Name"
              className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60"
            />
            <input
              value={newContactNotes}
              onChange={(e) => setNewContactNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60"
            />
            <div className="flex gap-2">
              <button onClick={() => { setShowAddContact(false); setNewContactName(""); setNewContactNotes(""); }}
                className="flex-1 py-1.5 rounded bg-control border border-white/10 text-gray-400 text-sm hover:border-white/20">
                Cancel
              </button>
              <button onClick={addContact} disabled={savingContact || !newContactName.trim()}
                className="flex-1 py-1.5 rounded bg-primary text-primary-fg text-sm font-bold hover:bg-tint-pink disabled:opacity-40">
                {savingContact ? "Saving…" : "Add"}
              </button>
            </div>
          </div>
        )}

        {contacts.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-gray-500">
            Add people to start tracking loans.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 p-4">
            {contacts.map((c) => {
              const active = records.filter((r) => r.contact_id === c.id && !r.returned_date).length;
              return (
                <div key={c.id} className="flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 bg-control border border-white/10 rounded-full px-3 py-1.5 group">
                    <span className="text-sm text-white">{c.name}</span>
                    {active > 0 && (
                      <span className="text-xs bg-primary text-primary-fg rounded-full px-1.5 py-0.5 font-bold font-mono">{active}</span>
                    )}
                    <button
                      onClick={() => deleteContact(c.id)}
                      className="ml-1 text-text-muted hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity text-sm leading-none"
                      title="Remove contact"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Records section */}
      <div>
        <div className="flex items-center flex-wrap gap-2 mb-4">
          <h2 className="font-bold text-white mr-2">Records</h2>
          {/* Status filter */}
          <div className="flex bg-control border border-border-default rounded-lg overflow-hidden text-xs font-bold">
            {(["active", "all", "returned"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)}
                className={`px-3 py-1.5 capitalize transition-colors ${filter === f ? "bg-control-hover text-white" : "text-text-muted hover:text-white"}`}>
                {f}
              </button>
            ))}
          </div>
          {/* Direction filter */}
          <div className="flex bg-control border border-border-default rounded-lg overflow-hidden text-xs font-bold">
            {([["all", "All"], ["lent", "Lent"], ["borrowed", "Borrowed"]] as [string, string][]).map(([v, label]) => (
              <button key={v} onClick={() => setDirFilter(v as "all" | Direction)}
                className={`px-3 py-1.5 transition-colors ${dirFilter === v ? "bg-control-hover text-white" : "text-text-muted hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {contacts.length === 0 ? (
          <div className="text-center py-12 text-sm text-gray-500">
            Add a person above, then track cards.
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="text-center py-12 text-sm text-gray-500">
            {filter === "active" ? "No active loans." : "No records."}
            {filter !== "returned" && contacts.length > 0 && (
              <> <button onClick={() => setShowAddRecord(true)} className="font-bold text-tint-teal hover:underline">Add one?</button></>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredRecords.map((r) => (
              <RecordCard key={r.id} record={r} onReturn={markReturned} onDelete={deleteRecord} />
            ))}
          </div>
        )}
      </div>

      {showAddRecord && contacts.length > 0 && (
        <AddRecordModal
          contacts={contacts}
          onSaveSingle={addRecord}
          onSaveBatch={addBatchRecords}
          onClose={() => setShowAddRecord(false)}
        />
      )}
    </div>
  );
}
