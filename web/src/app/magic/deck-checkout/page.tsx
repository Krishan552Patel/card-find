"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import CardImage from "@/components/CardImage";
import type {
  MagicDeckCheckoutResponse,
  MagicDeckCheckoutResult,
  MagicDeckCardOption,
} from "@/lib/types";
import { getRetailerColor } from "@/lib/utils";

// ── Constants ─────────────────────────────────────────────────────────────────
// Store colours come from the shared Neon Minimal map (lib/utils), not
// red/green/blue, which clash with price down/up.

function formatCAD(n: number) {
  return `CA$${n.toFixed(2)}`;
}

function cardKey(r: MagicDeckCheckoutResult) {
  return `${r.input.name.toLowerCase()}|${r.input.setHint ?? ""}|${r.input.collectorNumber ?? ""}|${r.input.sideboard ? "sb" : ""}`;
}

// Cheapest option at a specific retailer for this deck card.
function cheapestAt(options: MagicDeckCardOption[], slug: string): MagicDeckCardOption | null {
  return (
    options
      .filter((o) => o.retailerSlug === slug)
      .sort((a, b) => a.price - b.price)[0] ?? null
  );
}

// Cheapest across a set of retailers.
function cheapestAcross(
  options: MagicDeckCardOption[],
  retailers: Set<string>,
): MagicDeckCardOption | null {
  return (
    options
      .filter((o) => retailers.has(o.retailerSlug))
      .sort((a, b) => a.price - b.price)[0] ?? null
  );
}

// ── Sign-in prompt ────────────────────────────────────────────────────────────
function SignInPrompt() {
  return (
    <div className="max-w-xl mx-auto px-4 py-20 text-center">
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-control border border-border-default mb-4">
        <svg
          className="w-8 h-8 text-text-muted"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.874-7.148a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z"
          />
        </svg>
      </div>
      <h1 className="text-2xl font-bold text-white mb-2">Magic Deck Checkout</h1>
      <p className="text-gray-400 mb-6">
        Sign in to paste a Moxfield deck list and get the cheapest cart per shop.
      </p>
      <Link
        href="/login?callbackUrl=/magic/deck-checkout"
        className="inline-block px-5 py-2.5 rounded-lg bg-primary text-primary-fg font-semibold hover:bg-tint-pink transition"
      >
        Sign In
      </Link>
    </div>
  );
}

// ── Shop toggles ──────────────────────────────────────────────────────────────
function ShopToggles({
  retailers,
  selected,
  onToggle,
}: {
  retailers: { slug: string; name: string }[];
  selected: Set<string>;
  onToggle: (slug: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-gray-500">Shops:</span>
      {retailers.map((r) => {
        const on = selected.has(r.slug);
        const color = getRetailerColor(r.slug);
        return (
          <button
            key={r.slug}
            onClick={() => onToggle(r.slug)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-bold border-2 transition ${
              on ? "text-white border-transparent" : "text-gray-500 border-white/10 bg-transparent"
            }`}
            style={on ? { backgroundColor: color } : {}}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: on ? "rgba(255,255,255,0.5)" : color }}
            />
            {r.name}
          </button>
        );
      })}
    </div>
  );
}

// ── Card row inside a split section ──────────────────────────────────────────
function CardRow({
  result,
  sectionSlug,
}: {
  result: MagicDeckCheckoutResult;
  sectionSlug: string;
}) {
  const bestOpt = cheapestAt(result.options, sectionSlug);
  const cardHref = result.scryfallId ? `/magic/cards/${result.scryfallId}` : "#";

  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <Link href={cardHref} className="shrink-0">
        <CardImage
          src={result.imageUrl}
          alt={result.cardName ?? result.input.name}
          width={36}
          height={50}
          className="rounded w-9 h-[50px] object-cover"
        />
      </Link>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Link href={cardHref}>
            <span className="text-sm font-bold text-white hover:text-tint-teal">
              {result.cardName ?? result.input.name}
            </span>
          </Link>
          {bestOpt?.setCode && (
            <span className="text-[10px] text-gray-500 font-mono">
              {bestOpt.setCode}
              {bestOpt.collectorNumber ? ` · ${bestOpt.collectorNumber}` : ""}
            </span>
          )}
          {bestOpt?.finish && bestOpt.finish.toLowerCase() !== "regular" && (
            <span className="text-[10px] text-amber-300 font-semibold uppercase tracking-wide">
              {bestOpt.finish}
            </span>
          )}
        </div>
      </div>

      <div className="shrink-0 text-right">
        <p className="text-xs text-gray-500 font-mono">×{result.input.qty}</p>
        {bestOpt ? (
          <>
            <p className="text-sm font-mono font-bold text-white">
              {formatCAD(bestOpt.price * result.input.qty)}
            </p>
            {result.input.qty > 1 && (
              <p className="text-xs text-text-muted font-mono">{formatCAD(bestOpt.price)} ea</p>
            )}
          </>
        ) : (
          <p className="text-sm text-text-muted">—</p>
        )}
      </div>

      {bestOpt?.productUrl && (
        <a
          href={bestOpt.productUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-text-muted hover:text-gray-300 transition p-1"
          title="View product"
        >
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
            />
          </svg>
        </a>
      )}
    </div>
  );
}

// ── Split section (one per retailer) ────────────────────────────────────────
function SplitSection({
  optionNumber,
  showOptionLabel,
  slug,
  name,
  results,
  total,
}: {
  optionNumber: number;
  showOptionLabel: boolean;
  slug: string;
  name: string;
  results: MagicDeckCheckoutResult[];
  total: number;
}) {
  const color = getRetailerColor(slug);

  return (
    <div
      className="bg-panel border border-border-default rounded-lg overflow-hidden"
      style={{ borderLeftColor: color, borderLeftWidth: 3 }}
    >
      <div className="flex items-center justify-between gap-4 px-4 py-3 border-b border-white/10 flex-wrap">
        <div className="flex items-center gap-2">
          {showOptionLabel && (
            <span className="text-[10px] font-black uppercase text-gray-500 tracking-[0.22em]">
              OPTION {optionNumber}
            </span>
          )}
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
          <span className="font-bold text-white">{name}</span>
          <span className="text-xs text-gray-500">
            {results.length} card{results.length !== 1 ? "s" : ""}
          </span>
        </div>
        <span className="font-mono font-black text-tint-teal">{formatCAD(total)}</span>
      </div>

      <div className="divide-y divide-white/10">
        {results.map((result) => (
          <CardRow key={cardKey(result)} result={result} sectionSlug={slug} />
        ))}
      </div>
    </div>
  );
}

// ── Not available section ─────────────────────────────────────────────────────
function MissingSection({
  results,
  selectedRetailers,
  allRetailers,
}: {
  results: MagicDeckCheckoutResult[];
  selectedRetailers: Set<string>;
  allRetailers: { slug: string; name: string }[];
}) {
  if (results.length === 0) return null;

  const singleStore =
    selectedRetailers.size === 1
      ? allRetailers.find((r) => selectedRetailers.has(r.slug))?.name
      : null;

  return (
    <div className="bg-panel border-2 border-yellow-900/40 rounded-lg overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-yellow-900/40">
        <span className="w-2.5 h-2.5 rounded-full bg-yellow-600 shrink-0" />
        <span className="font-bold text-yellow-400">
          {singleStore ? `Not available at ${singleStore}` : "Not available"}
        </span>
        <span className="text-xs text-gray-500">
          {results.length} card{results.length !== 1 ? "s" : ""}
        </span>
      </div>
      <div className="divide-y divide-white/5">
        {results.map((r) => (
          <div key={cardKey(r)} className="flex items-center justify-between px-4 py-2.5">
            <div>
              <p className="text-sm text-gray-400">{r.cardName ?? r.input.name}</p>
              {r.input.sideboard && <p className="text-xs text-text-muted">sideboard</p>}
              {!r.input.sideboard && r.scryfallId === null && (
                <p className="text-xs text-text-muted">no catalog match</p>
              )}
            </div>
            <span className="text-xs text-text-muted">×{r.input.qty}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Store comparison summary ────────────────────────────────────────────────
function StoreComparison({
  rows,
  totalCards,
  bestSplitTotal,
}: {
  rows: { slug: string; name: string; found: number; missing: number; total: number }[];
  totalCards: number;
  bestSplitTotal: number;
}) {
  if (rows.length === 0) return null;

  const completeRows = rows.filter((r) => r.missing === 0);
  const bestCompleteTotal = completeRows.length > 0 ? Math.min(...completeRows.map((r) => r.total)) : null;

  return (
    <div className="bg-panel border border-border-default rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10">
        <h2 className="text-[10px] font-bold text-gray-500">Single-store comparison</h2>
        <p className="text-xs text-gray-500 mt-0.5">
          Compare each shop against the cheapest split cart.
        </p>
      </div>
      <div className="divide-y divide-white/10">
        {rows.map((row) => {
          const color = getRetailerColor(row.slug);
          const complete = row.missing === 0;
          const isBestSingleStore = complete && bestCompleteTotal === row.total;
          const delta = complete ? row.total - bestSplitTotal : null;

          return (
            <div key={row.slug} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                  <span className="font-bold text-white">{row.name}</span>
                  {isBestSingleStore && (
                    <span className="text-[10px] font-black uppercase text-tint-teal border-2 border-accent-teal/40 bg-accent-teal/10 rounded px-1.5 py-0.5">
                      BEST STORE
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {row.found}/{totalCards} cards available
                  {row.missing > 0 && <span className="text-yellow-500"> - {row.missing} missing</span>}
                </p>
              </div>

              <div className="text-right">
                <p className="font-mono font-bold text-white">
                  {row.found > 0 ? formatCAD(row.total) : "-"}
                </p>
                <p className={`text-xs ${complete ? "text-gray-500" : "text-yellow-500"}`}>
                  {complete
                    ? delta === 0
                      ? "same as split"
                      : delta && delta > 0
                        ? `+${formatCAD(delta)} vs split`
                        : "best split"
                    : "partial total"}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function MagicDeckCheckoutPage() {
  const { status } = useSession();
  const [deckText, setDeckText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<MagicDeckCheckoutResponse | null>(null);
  const [selectedRetailers, setSelectedRetailers] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!data) return;
    setSelectedRetailers(new Set(data.retailers.map((r) => r.slug)));
  }, [data]);

  // Compute best split: assign each card to its cheapest retailer in the
  // selected set; collect cards with no available listing into `missing`.
  const split = useMemo(() => {
    if (!data) return null;

    const mainResults = data.results.filter((r) => !r.input.sideboard);
    const groups: Record<string, MagicDeckCheckoutResult[]> = {};
    const missing: MagicDeckCheckoutResult[] = [];

    const storeComparisons = data.retailers
      .filter((retailer) => selectedRetailers.has(retailer.slug))
      .map((retailer) => {
        let total = 0;
        let found = 0;
        for (const result of mainResults) {
          const opt = cheapestAt(result.options, retailer.slug);
          if (opt) {
            found += 1;
            total += opt.price * result.input.qty;
          }
        }
        return {
          slug: retailer.slug,
          name: retailer.name,
          found,
          missing: mainResults.length - found,
          total,
        };
      })
      .sort((a, b) => a.missing - b.missing || a.total - b.total);

    for (const result of mainResults) {
      const best = cheapestAcross(result.options, selectedRetailers);
      if (best) {
        (groups[best.retailerSlug] = groups[best.retailerSlug] ?? []).push(result);
      } else {
        missing.push(result);
      }
    }

    const sections = Object.entries(groups)
      .map(([slug, results]) => {
        let total = 0;
        for (const r of results) {
          const opt = cheapestAt(r.options, slug);
          if (opt) total += opt.price * r.input.qty;
        }
        const name = data.retailers.find((r) => r.slug === slug)?.name ?? slug;
        return { slug, name, results, total };
      })
      .sort((a, b) => b.results.length - a.results.length);

    const grandTotal = sections.reduce((s, r) => s + r.total, 0);
    const totalFound = mainResults.length - missing.length;

    return {
      sections,
      missing,
      grandTotal,
      totalFound,
      storeComparisons,
      mainCount: mainResults.length,
    };
  }, [data, selectedRetailers]);

  const showOptionLabels = (split?.sections.length ?? 0) > 1;

  if (status === "unauthenticated") return <SignInPrompt />;
  if (status === "loading") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="h-8 w-48 bg-white/10 rounded animate-pulse" />
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!deckText.trim()) return;
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const res = await fetch("/api/magic/deck-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deckList: deckText }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? "Request failed");
      }
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  function toggleRetailer(slug: string) {
    setSelectedRetailers((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Magic Deck Checkout</h1>
        <p className="text-sm text-gray-400 mt-1">
          Paste a Moxfield-style deck list (one card per line as <code className="font-mono text-gray-300">1 Card Name</code>),
          pick your shops, and get the cheapest cart per store.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mb-6">
        <textarea
          value={deckText}
          onChange={(e) => setDeckText(e.target.value)}
          placeholder={"1 Sol Ring\n1 Mana Drain\n1 Brainstorm\n1 Ponder\n7 Island"}
          className="w-full h-48 bg-inset border border-border-default rounded-lg px-4 py-3 text-sm text-gray-200 placeholder-text-muted focus:outline-none focus:border-accent-pink/60 resize-y font-mono"
        />
        <div className="flex items-center gap-3 mt-3">
          <button
            type="submit"
            disabled={loading || !deckText.trim()}
            className="px-5 py-2 rounded-lg bg-primary text-primary-fg text-sm font-semibold hover:bg-tint-pink disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {loading ? "Finding prices…" : "Find Prices"}
          </button>
          {data && (
            <button
              type="button"
              onClick={() => {
                setData(null);
                setDeckText("");
              }}
              className="px-4 py-2 rounded-lg border border-border-default text-gray-400 text-sm font-bold hover:border-white/20 hover:text-white transition"
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-900/30 border-2 border-red-800 text-red-300 text-sm">
          {error}
        </div>
      )}

      {data && split && (
        <div className="space-y-4">
          <div className="bg-panel border border-border-default rounded-lg px-4 py-3 space-y-3">
            <ShopToggles
              retailers={data.retailers}
              selected={selectedRetailers}
              onToggle={toggleRetailer}
            />
            <div className="flex items-center justify-between text-sm border-t border-white/10 pt-3">
              <div className="flex items-center gap-3 text-gray-400">
                <span>
                  <span className="font-bold text-white font-mono">{split.totalFound}</span>
                  <span> / {split.mainCount} cards available</span>
                </span>
                {split.missing.length > 0 && (
                  <span className="text-yellow-500">{split.missing.length} not found</span>
                )}
              </div>
              {split.sections.length > 0 && (
                <div className="text-right">
                  {showOptionLabels && <p className="font-mono text-[11px] text-text-muted mb-0.5">Best split total</p>}
                  <p className="font-mono font-black text-tint-teal text-lg">
                    {formatCAD(split.grandTotal)}
                  </p>
                </div>
              )}
            </div>
          </div>

          <StoreComparison
            rows={split.storeComparisons}
            totalCards={split.mainCount}
            bestSplitTotal={split.grandTotal}
          />

          {split.sections.map((section, i) => (
            <SplitSection
              key={section.slug}
              optionNumber={i + 1}
              showOptionLabel={showOptionLabels}
              slug={section.slug}
              name={section.name}
              results={section.results}
              total={section.total}
            />
          ))}

          <MissingSection
            results={split.missing}
            selectedRetailers={selectedRetailers}
            allRetailers={data.retailers}
          />
        </div>
      )}
    </div>
  );
}
