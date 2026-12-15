"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatPercent } from "@/lib/utils";

// ── Shared option lists (same across all three games) ───────────────────────

export const DAYS_OPTIONS = [
  { value: 1, label: "Today" },
  { value: 7, label: "7d" },
  { value: 14, label: "14d" },
  { value: 30, label: "30d" },
  { value: 90, label: "90d" },
] as const;

export type TrendWindow = (typeof DAYS_OPTIONS)[number]["value"];

export const DIRECTION_OPTIONS = [
  { value: "both", label: "All" },
  { value: "up", label: "Up" },
  { value: "down", label: "Down" },
] as const;

export type TrendDirection = (typeof DIRECTION_OPTIONS)[number]["value"];

export type TrendSortBy = "dollar" | "percent";

function cx(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

// Neon Minimal segmented toggles: surface container, selected #2a2a3a with
// white text, others muted. Game colour only marks the active game tab (a 2px
// underline), never a fill.
const segmentWrap = "flex overflow-hidden rounded-[10px] border border-border-default bg-surface";
const segmentBtn = "px-4 py-2 text-xs font-semibold transition";
const segmentActive = "bg-control-hover text-white";
const segmentIdle = "text-text-muted hover:bg-white/5 hover:text-white";
const filterLabel = "mb-2 block font-mono text-[11px] text-text-muted";

// ── Game switcher pills ─────────────────────────────────────────────────────

export type TrendingGame = "fab" | "riftbound" | "magic" | "pokemon";

// activeClass is the game-identity cue: grey selected state + game-colour underline.
const GAME_DEFS: { game: TrendingGame; label: string; href: string; activeClass: string }[] = [
  { game: "fab",       label: "Flesh & Blood", href: "/trending",                  activeClass: "bg-control-hover text-white shadow-[inset_0_-2px_0_var(--color-accent-pink)]"    },
  { game: "riftbound", label: "Riftbound",     href: "/trending?game=riftbound",   activeClass: "bg-control-hover text-white shadow-[inset_0_-2px_0_var(--color-accent-teal)]" },
  { game: "magic",     label: "Magic",         href: "/trending?game=magic",       activeClass: "bg-control-hover text-white shadow-[inset_0_-2px_0_var(--color-accent-violet)]"    },
  { game: "pokemon",   label: "Pokemon",       href: "/trending?game=pokemon",     activeClass: "bg-control-hover text-white shadow-[inset_0_-2px_0_var(--color-accent-amber)]"  },
];

export function TrendingGameTabs({ game }: { game: TrendingGame }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <span className="font-mono text-[11px] text-text-muted">Game</span>
      <div className={segmentWrap}>
        {GAME_DEFS.map((def) => {
          const active = def.game === game;
          const className = cx(
            "px-4 py-2 text-xs font-semibold transition",
            active ? `${def.activeClass} cursor-default` : segmentIdle,
          );
          if (active) {
            return (
              <button key={def.game} className={className} aria-current="page">
                {def.label === "Flesh & Blood" ? <>Flesh &amp; Blood</> : def.label}
              </button>
            );
          }
          return (
            <Link key={def.game} href={def.href} className={className}>
              {def.label === "Flesh & Blood" ? <>Flesh &amp; Blood</> : def.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ── Filter blocks ───────────────────────────────────────────────────────────

interface AccentProps {
  /** Retained for API compatibility; global controls always use the shared active style. */
  activeClass?: string;
}

export function TrendingWindowFilter({
  days,
  setDays,
}: AccentProps & {
  days: TrendWindow;
  setDays: (value: TrendWindow) => void;
}) {
  return (
    <div>
      <label className={filterLabel}>Trend Window</label>
      <div className={segmentWrap}>
        {DAYS_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setDays(opt.value)}
            className={cx(segmentBtn, days === opt.value ? segmentActive : segmentIdle)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TrendingDirectionFilter({
  direction,
  setDirection,
}: AccentProps & {
  direction: TrendDirection;
  setDirection: (value: TrendDirection) => void;
}) {
  return (
    <div>
      <label className={filterLabel}>Direction</label>
      <div className={segmentWrap}>
        {DIRECTION_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setDirection(opt.value)}
            className={cx(
              segmentBtn,
              direction === opt.value
                ? segmentActive
                : segmentIdle,
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TrendingSortFilter({
  sortBy,
  setSortBy,
}: AccentProps & {
  sortBy: TrendSortBy;
  setSortBy: (value: TrendSortBy) => void;
}) {
  return (
    <div>
      <label className={filterLabel}>Sort By</label>
      <div className={segmentWrap}>
        <button
          onClick={() => setSortBy("dollar")}
          className={cx(segmentBtn, sortBy === "dollar" ? segmentActive : segmentIdle)}
        >
          CA$
        </button>
        <button
          onClick={() => setSortBy("percent")}
          className={cx(segmentBtn, sortBy === "percent" ? segmentActive : segmentIdle)}
        >
          %
        </button>
      </div>
    </div>
  );
}

// ── Hooks ───────────────────────────────────────────────────────────────────

/** Mobile-safe price and movement summary used by every trending row. */
export function MobileTrendSummary({
  pastPrice,
  currentPrice,
  priceChange,
  percentChange,
  changeColor,
  changeBg,
  formatPrice,
  formatDelta,
  thinMove = false,
}: {
  pastPrice: number;
  currentPrice: number;
  priceChange: number;
  percentChange: number;
  changeColor: string;
  changeBg: string;
  formatPrice: (value: number) => string;
  formatDelta: (value: number) => string;
  /** Big move resting on one store (see lib/trend-trust). */
  thinMove?: boolean;
}) {
  const percentText = formatPercent(percentChange);

  return (
    <div className="mt-2 space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 rounded-lg bg-inset px-2.5 py-2">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-wide text-gray-500">Was</p>
          <p className="truncate font-mono text-xs text-gray-300 tabular-nums">{formatPrice(pastPrice)}</p>
        </div>
        <span className="pb-0.5 text-xs text-text-muted" aria-hidden="true">
          -&gt;
        </span>
        <div className="min-w-0 text-right">
          <p className="text-[10px] font-medium uppercase tracking-wide text-gray-500">Now</p>
          <p className="truncate font-mono text-xs font-semibold text-white tabular-nums">{formatPrice(currentPrice)}</p>
        </div>
      </div>

      <div className={cx("grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-lg px-2.5 py-2", changeBg)}>
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
          Change
        </span>
        <span className={cx("min-w-0 text-right font-mono text-xs font-bold leading-snug tabular-nums", changeColor)}>
          <span className="inline-block max-w-full break-all align-bottom">{formatDelta(priceChange)}</span>
          <span className="ml-1 inline-block whitespace-nowrap font-sans text-[11px] font-semibold">
            ({percentText})
          </span>
        </span>
      </div>
      {thinMove && (
        <p className="text-[11px] text-amber-300">1 store only · check before buying</p>
      )}
    </div>
  );
}

/**
 * Returns a tuple `[value, flush]` where `value` lags `source` by `delayMs`,
 * and `flush(next)` updates the debounced value immediately (useful for
 * Clear-filters / chip-remove handlers that want an instant refetch).
 */
export function useDebouncedValue<T>(
  source: T,
  delayMs = 400,
): readonly [T, (next: T) => void] {
  const [debounced, setDebounced] = useState(source);
  useEffect(() => {
    const handle = setTimeout(() => setDebounced(source), delayMs);
    return () => clearTimeout(handle);
  }, [source, delayMs]);
  return [debounced, setDebounced];
}
