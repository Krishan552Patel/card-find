"use client";

/**
 * GameCardActions — collection + alert buttons for Magic, Pokémon, and Riftbound
 * card detail pages. Mirrors the FAB CardActions component but uses the
 * game + card_id_external fields instead of printing_unique_id.
 *
 * Usage:
 *   <GameCardActions
 *     game="magic"
 *     cardIdExternal={card.id}         // scryfall_id / tcgdex_id / riftbound_id
 *     cardName={card.name}
 *     imageUrl={card.imageUrl}
 *     currentNMPrice={lowestPrice}
 *     accentClass="bg-sky-600 hover:bg-sky-700"   // per-game colour
 *   />
 */

import { useState } from "react";

type GameSlug = "magic" | "pokemon" | "riftbound";
type SubmitStatus = "idle" | "loading" | "success" | "error";

const CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"] as const;
const CONDITION_LABELS: Record<string, string> = {
  NM: "Near Mint", LP: "Lightly Played", MP: "Moderately Played",
  HP: "Heavily Played", DMG: "Damaged",
};

const FINISHES: Record<GameSlug, string[]> = {
  magic:     ["Regular", "Foil", "Etched", "Gilded"],
  pokemon:   ["Regular", "Holo", "Reverse Holo"],
  riftbound: ["Regular", "Foil"],
};

function Modal({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={onClose}>
      <div className="w-full max-w-md rounded-lg border border-border-default bg-panel shadow-2xl" onClick={e => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

function CollectionModal({
  game, cardIdExternal, cardName, onClose,
}: {
  game: GameSlug;
  cardIdExternal: string;
  cardName: string;
  onClose: () => void;
}) {
  const [quantity, setQuantity]           = useState(1);
  const [condition, setCondition]         = useState("NM");
  const [finish, setFinish]               = useState("Regular");
  const [acquiredPrice, setAcquiredPrice] = useState("");
  const [status, setStatus]               = useState<SubmitStatus>("idle");
  const [errorMsg, setErrorMsg]           = useState("");

  const finishOptions = FINISHES[game];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading"); setErrorMsg("");
    try {
      const res = await fetch("/api/account/collection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Non-FAB cards use their own ID as the printing_unique_id since
          // there are no FAB printing rows to reference.
          printingUniqueId: cardIdExternal,
          game,
          cardIdExternal,
          finish: finish === "Regular" ? null : finish,
          quantity,
          condition,
          acquiredPrice: acquiredPrice ? parseFloat(acquiredPrice) : null,
          notes: null,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to add to collection");
      }
      setStatus("success");
      setTimeout(onClose, 1500);
    } catch (err: unknown) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="p-5 border-b border-border-default">
        <h2 className="text-lg font-bold text-white">Add to Collection</h2>
        <p className="text-sm text-gray-400 mt-0.5 truncate">{cardName}</p>
      </div>
      <form onSubmit={submit} className="p-5 space-y-4">
        {/* Finish */}
        {finishOptions.length > 1 && (
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-400">Finish</label>
            <div className="flex flex-wrap gap-2">
              {finishOptions.map(f => (
                <button key={f} type="button" onClick={() => setFinish(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border-2 transition ${
                    finish === f
                      ? "bg-primary border-primary text-primary-fg"
                      : "bg-control border-white/10 text-gray-400 hover:border-white/30 hover:text-white"
                  }`}>{f}</button>
              ))}
            </div>
          </div>
        )}

        {/* Quantity + Condition */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-400">Quantity</label>
            <input type="number" min={1} max={999} value={quantity}
              onChange={e => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
              className="w-full rounded-lg border border-border-default bg-inset px-3 py-2 text-sm text-white focus:border-accent-pink focus:outline-none"
              required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-400">Condition</label>
            <select value={condition} onChange={e => setCondition(e.target.value)}
              className="w-full rounded-lg border border-border-default bg-inset px-3 py-2 text-sm text-white focus:border-accent-pink focus:outline-none">
              {CONDITIONS.map(c => (
                <option key={c} value={c}>{c} — {CONDITION_LABELS[c]}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Acquired price */}
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-400">
            Acquired Price (CA$) <span className="text-gray-500 font-normal">optional</span>
          </label>
          <input type="number" min={0} step={0.01} placeholder="e.g. 12.50"
            value={acquiredPrice} onChange={e => setAcquiredPrice(e.target.value)}
            className="w-full rounded-lg border border-border-default bg-inset px-3 py-2 text-sm text-white placeholder-text-muted focus:border-accent-pink focus:outline-none" />
        </div>

        {status === "error" && <p className="text-sm text-red-400">{errorMsg}</p>}
        {status === "success" && <p className="text-sm font-bold text-tint-teal">Added to collection!</p>}

        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose}
            className="flex-1 rounded-lg border-2 border-white/15 bg-control px-4 py-2 text-sm font-medium text-gray-200 transition hover:border-white/30 hover:bg-control-hover">
            Cancel
          </button>
          <button type="submit" disabled={status === "loading" || status === "success"}
            className="flex-1 rounded-lg border-2 border-primary bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition hover:bg-tint-pink disabled:opacity-60 disabled:cursor-not-allowed">
            {status === "loading" ? "Adding…" : status === "success" ? "Added!" : "Add to Collection"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AlertModal({
  cardIdExternal, game, cardName, imageUrl, currentNMPrice, onClose,
}: {
  cardIdExternal: string;
  game: GameSlug;
  cardName: string;
  imageUrl: string | null;
  currentNMPrice: number | null;
  onClose: () => void;
}) {
  const [triggerType, setTriggerType] = useState("price_threshold");
  const [threshold, setThreshold] = useState("1.00");
  const [pctThreshold, setPctThreshold] = useState("10");
  const [direction, setDirection] = useState("both");
  const [status, setStatus]       = useState<SubmitStatus>("idle");
  const [errorMsg, setErrorMsg]   = useState("");

  const isPrice = triggerType === "price_threshold";
  const isPct   = triggerType === "pct_change";
  const isStock = triggerType === "in_stock" || triggerType === "out_of_stock";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading"); setErrorMsg("");
    try {
      const res = await fetch("/api/account/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardUniqueId: cardIdExternal,
          cardName,
          imageUrl,
          // threshold_cad is NOT NULL in the schema; send a sentinel for non-price triggers
          thresholdCad: isPrice ? (parseFloat(threshold) || 1) : 0.01,
          direction: isStock ? "both" : direction,
          lastPriceSeen: currentNMPrice,
          game,
          cardIdExternal,
          triggerType,
          pctThreshold: isPct ? (parseFloat(pctThreshold) || 10) : null,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create alert");
      }
      setStatus("success");
      setTimeout(onClose, 1500);
    } catch (err: unknown) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  const TRIGGERS = [
    { value: "price_threshold", label: "Price change ($)" },
    { value: "pct_change",      label: "Price change (%)" },
    { value: "in_stock",        label: "Back in stock" },
    { value: "out_of_stock",    label: "Out of stock" },
  ];

  return (
    <Modal onClose={onClose}>
      <div className="p-5 border-b border-border-default">
        <h2 className="text-lg font-bold text-white">Set Price Alert</h2>
        <p className="text-sm text-gray-400 mt-0.5 truncate">{cardName}</p>
        {currentNMPrice != null && (
          <p className="text-sm text-gray-500 mt-0.5">
            Current NM: <span className="font-mono font-bold text-tint-teal">CA${currentNMPrice.toFixed(2)}</span>
          </p>
        )}
      </div>
      <form onSubmit={submit} className="p-5 space-y-4">
        {/* Trigger type */}
        <div>
          <label className="mb-2 block text-xs font-medium text-gray-400">Alert type</label>
          <div className="grid grid-cols-2 gap-2">
            {TRIGGERS.map(t => (
              <button key={t.value} type="button" onClick={() => setTriggerType(t.value)}
                className={`px-2 py-2 rounded-lg text-xs font-bold border-2 transition ${
                  triggerType === t.value
                    ? "bg-gray-700 border-gray-500 text-white"
                    : "bg-control border-white/10 text-gray-400 hover:border-white/30 hover:text-white"
                }`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {isPrice && (
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-400">Alert me when price changes by (CA$)</label>
            <input type="number" min={0.01} step={0.01} value={threshold}
              onChange={e => setThreshold(e.target.value)}
              className="w-full rounded-lg border border-border-default bg-inset px-3 py-2 text-sm text-white focus:border-accent-pink focus:outline-none"
              required />
          </div>
        )}
        {isPct && (
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-400">Alert me when price changes by (%)</label>
            <input type="number" min={1} step={1} value={pctThreshold}
              onChange={e => setPctThreshold(e.target.value)}
              className="w-full rounded-lg border border-border-default bg-inset px-3 py-2 text-sm text-white focus:border-accent-pink focus:outline-none"
              required />
          </div>
        )}
        {!isStock && (
          <div>
            <label className="mb-2 block text-xs font-medium text-gray-400">Direction</label>
            <div className="flex gap-2">
              {[{ value: "both", label: "Either way" }, { value: "up", label: "↑ Goes up" }, { value: "down", label: "↓ Drops" }].map(opt => (
                <button key={opt.value} type="button" onClick={() => setDirection(opt.value)}
                  className={`flex-1 px-2 py-2 rounded-lg text-xs font-medium border transition ${
                    direction === opt.value
                      ? "bg-primary border-primary text-primary-fg"
                      : "bg-control border-white/10 text-gray-400 hover:border-white/30 hover:text-white"
                  }`}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="text-xs text-gray-500">
          {isStock
            ? `You'll be notified when this card ${triggerType === "in_stock" ? "comes back in stock" : "goes out of stock"}.`
            : "You'll receive a notification when this card's NM price crosses your threshold."}
        </p>
        {status === "error" && <p className="text-sm text-red-400">{errorMsg}</p>}
        {status === "success" && <p className="text-sm font-bold text-tint-teal">Alert set!</p>}
        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose}
            className="flex-1 rounded-lg border-2 border-white/15 bg-control px-4 py-2 text-sm font-medium text-gray-200 transition hover:border-white/30 hover:bg-control-hover">
            Cancel
          </button>
          <button type="submit" disabled={status === "loading" || status === "success"}
            className="flex-1 rounded-lg border-2 border-primary bg-primary px-4 py-2 text-sm font-semibold text-primary-fg transition hover:bg-tint-pink disabled:opacity-60 disabled:cursor-not-allowed">
            {status === "loading" ? "Setting…" : status === "success" ? "Alert Set!" : "Set Alert"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── Main export ─────────────────────────────────────────────────────────────

export default function GameCardActions({
  game,
  cardIdExternal,
  cardName,
  imageUrl,
  currentNMPrice,
}: {
  game: GameSlug;
  cardIdExternal: string;
  cardName: string;
  imageUrl: string | null;
  currentNMPrice: number | null;
  accentClass?: string;
}) {
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [alertOpen, setAlertOpen]           = useState(false);
  const [watchState, setWatchState]         = useState<"idle" | "saving" | "saved">("idle");

  async function addToWatchlist() {
    if (watchState !== "idle") return;
    setWatchState("saving");
    try {
      const res = await fetch("/api/account/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardUniqueId: cardIdExternal,
          priceAtAdd: currentNMPrice,
          game,
          cardIdExternal,
        }),
      });
      setWatchState(res.ok ? "saved" : "idle");
    } catch {
      setWatchState("idle");
    }
  }

  return (
    <>
      <div className="flex gap-2 mt-2">
        <button onClick={() => setCollectionOpen(true)}
          className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border-2 border-white/15 bg-control px-3 py-2 text-sm font-medium text-gray-200 transition hover:border-white/30 hover:text-white"
          title="Add to Collection">
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m7-7v14" />
          </svg>
          <span>Collection</span>
        </button>
        <button onClick={() => setAlertOpen(true)}
          className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border-2 border-white/15 bg-control px-3 py-2 text-sm font-medium text-gray-200 transition hover:border-white/30 hover:text-white"
          title="Set Price Alert">
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
          <span>Set Alert</span>
        </button>
      </div>
      <button onClick={addToWatchlist} disabled={watchState !== "idle"}
        className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg border-2 border-white/15 bg-control px-3 py-2 text-sm font-medium text-gray-200 transition hover:border-white/30 hover:text-white disabled:opacity-60"
        title="Add to Watchlist">
        <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        <span>{watchState === "saved" ? "On your watchlist ✓" : watchState === "saving" ? "Adding…" : "Add to Watchlist"}</span>
      </button>

      {collectionOpen && (
        <CollectionModal game={game} cardIdExternal={cardIdExternal} cardName={cardName}
          onClose={() => setCollectionOpen(false)} />
      )}
      {alertOpen && (
        <AlertModal game={game} cardIdExternal={cardIdExternal} cardName={cardName}
          imageUrl={imageUrl} currentNMPrice={currentNMPrice}
          onClose={() => setAlertOpen(false)} />
      )}
    </>
  );
}
