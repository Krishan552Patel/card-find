"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import CardImage from "@/components/CardImage";
import SearchableSelect from "@/components/SearchableSelect";
import {
  DAYS_OPTIONS,
  TrendingGameTabs,
  TrendingWindowFilter,
  TrendingDirectionFilter,
  TrendingSortFilter,
  MobileTrendSummary,
  useDebouncedValue,
  type TrendWindow,
} from "@/components/trending/shared";
import type { MagicTrendingCard } from "@/lib/magic-prices";
import type { MagicCatalogSet } from "@/lib/magic";
import { formatPercent } from "@/lib/utils";
import { isThinMove, THIN_MOVE_NOTE } from "@/lib/trend-trust";

// ── Constants ──────────────────────────────────────────────────────────────

const COLOR_OPTIONS = [
  { value: "W", label: "W" },
  { value: "U", label: "U" },
  { value: "B", label: "B" },
  { value: "R", label: "R" },
  { value: "G", label: "G" },
] as const;

const DEFAULT_MIN_MOVE       = "0.01";
const DEFAULT_MIN_MOVE_VALUE = 0.01;

// ── Helpers ────────────────────────────────────────────────────────────────

function cx(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

function formatCAD(n: number) {
  return `CA$${Math.abs(n).toFixed(2)}`;
}

function formatDeltaCAD(n: number) {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}CA$${Math.abs(n).toFixed(2)}`;
}

function buildSlug(card: MagicTrendingCard["card"]): string {
  if (card.setCode && card.collectorNumber) {
    return `${card.setCode.toLowerCase()}-${card.collectorNumber}`;
  }
  return card.id;
}

// ── Types ──────────────────────────────────────────────────────────────────

interface Props {
  initialCards: MagicTrendingCard[];
  sets: MagicCatalogSet[];
}

interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

// ── Main Component ─────────────────────────────────────────────────────────

export default function MagicTrendingClient({ initialCards, sets }: Props) {
  const [days, setDays]           = useState<TrendWindow>(7);
  const [direction, setDirection] = useState<"up" | "down" | "both">("both");
  const [sortBy, setSortBy]       = useState<"dollar" | "percent">("dollar");
  const [minMove, setMinMove]     = useState(DEFAULT_MIN_MOVE);
  const [minPrice, setMinPrice]   = useState("");
  const [maxPrice, setMaxPrice]   = useState("");
  const [set, setSet]             = useState("");
  const [rarity, setRarity]       = useState("");
  const [color, setColor]         = useState("");
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // Debounced number inputs — only flush 400 ms after the user stops typing.
  const [debouncedMinMove,  setDebouncedMinMove]  = useDebouncedValue(minMove);
  const [debouncedMinPrice, setDebouncedMinPrice] = useDebouncedValue(minPrice);
  const [debouncedMaxPrice, setDebouncedMaxPrice] = useDebouncedValue(maxPrice);

  const [cards, setCards]               = useState<MagicTrendingCard[]>(initialCards);
  const [previousCards, setPreviousCards] = useState<MagicTrendingCard[]>(initialCards);
  const [loading, setLoading]           = useState(false);
  const hasMounted = useRef(false);

  const fetchTrending = useCallback(() => {
    setLoading(true);
    const p = new URLSearchParams();
    p.set("days",      String(days));
    p.set("direction", direction);
    p.set("sortBy",    sortBy);
    p.set("minMove",   debouncedMinMove || DEFAULT_MIN_MOVE);
    if (debouncedMinPrice) p.set("minPrice", debouncedMinPrice);
    if (debouncedMaxPrice) p.set("maxPrice", debouncedMaxPrice);
    if (set)    p.set("set",    set);
    if (rarity) p.set("rarity", rarity);
    if (color)  p.set("color",  color);

    fetch(`/api/magic/trending?${p.toString()}`)
      .then((r) => r.json())
      .then((data: MagicTrendingCard[]) => {
        setCards(data);
        setPreviousCards(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [days, direction, sortBy, debouncedMinMove, debouncedMinPrice, debouncedMaxPrice, set, rarity, color]);

  useEffect(() => {
    if (!hasMounted.current) {
      hasMounted.current = true;
      return;
    }
    fetchTrending();
  }, [fetchTrending]);

  const displayCards  = loading && previousCards.length > 0 ? previousCards : cards;
  const upCount       = displayCards.filter((c) => c.price_change > 0).length;
  const downCount     = displayCards.filter((c) => c.price_change < 0).length;
  const minMoveValue  = Number(minMove || "0");
  const minPriceValue = Number(minPrice || "0");
  const maxPriceValue = Number(maxPrice || "0");
  const activeCardFilters = [set, rarity, color].filter(Boolean).length;

  const setOptions = sets;
  const setSelectOptions = sets.map((item) => ({
    value: item.code,
    label: item.name,
    count: item.cardCount,
  }));
  const rarities = ["common", "uncommon", "rare", "mythic"];

  const clearFilters = useCallback(() => {
    setDays(7);
    setDirection("both");
    setSortBy("dollar");
    setMinMove(DEFAULT_MIN_MOVE);
    setDebouncedMinMove(DEFAULT_MIN_MOVE);
    setMinPrice("");
    setDebouncedMinPrice("");
    setMaxPrice("");
    setDebouncedMaxPrice("");
    setSet("");
    setRarity("");
    setColor("");
  }, [setDebouncedMaxPrice, setDebouncedMinMove, setDebouncedMinPrice]);

  const activeFilters: FilterChip[] = [
    days !== 7 && {
      key: "days",
      label: `Window: ${DAYS_OPTIONS.find((o) => o.value === days)?.label ?? `${days}d`}`,
      onRemove: () => setDays(7),
    },
    direction !== "both" && {
      key: "direction",
      label: `Direction: ${direction === "up" ? "Up" : "Down"}`,
      onRemove: () => setDirection("both"),
    },
    sortBy !== "dollar" && {
      key: "sortBy",
      label: "Sort: %",
      onRemove: () => setSortBy("dollar"),
    },
    Number.isFinite(minMoveValue) && Math.abs(minMoveValue - DEFAULT_MIN_MOVE_VALUE) > 0.001 && {
      key: "minMove",
      label: `Move: CA$${minMoveValue.toFixed(2)}+`,
      onRemove: () => { setMinMove(DEFAULT_MIN_MOVE); setDebouncedMinMove(DEFAULT_MIN_MOVE); },
    },
    minPrice && Number.isFinite(minPriceValue) && {
      key: "minPrice",
      label: `Min: CA$${minPriceValue.toFixed(2)}`,
      onRemove: () => { setMinPrice(""); setDebouncedMinPrice(""); },
    },
    maxPrice && Number.isFinite(maxPriceValue) && {
      key: "maxPrice",
      label: `Max: CA$${maxPriceValue.toFixed(2)}`,
      onRemove: () => { setMaxPrice(""); setDebouncedMaxPrice(""); },
    },
    set    && { key: "set",    label: `Set: ${setOptions.find((s) => s.code === set)?.name ?? set}`, onRemove: () => setSet("") },
    rarity && { key: "rarity", label: `Rarity: ${rarity}`,                                        onRemove: () => setRarity("") },
    color  && { key: "color",  label: `Color: ${color}`,                                           onRemove: () => setColor("") },
  ].filter((chip): chip is FilterChip => Boolean(chip));

  const noResultsTitle =
    days === 1           ? "No price action today"            :
    direction === "up"   ? "No upward price moves found"   :
    direction === "down" ? "No downward price moves found" :
                           "No price movements found";
  const noResultsCopy =
    days === 1           ? "No Magic card prices changed since yesterday. Check back after the next scraper run or try a wider window." :
    direction === "up"   ? "No Magic cards are currently priced higher than in the selected window." :
    direction === "down" ? "No Magic cards are currently priced lower than in the selected window." :
                           "Price history builds up over multiple scraper runs. Add Magic retailer feeds to start tracking, or check back after the first scrape.";

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <TrendingGameTabs game="magic" />

      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Magic: The Gathering Price Trends</h1>
        <p className="text-sm text-gray-400 mt-1">
          Cards with the biggest NM price movements over a selected trend window.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="bg-panel border border-border-default rounded-lg p-4 mb-6 space-y-4">
        {/* Row 1: timeframe + direction + sort + min move + price range */}
        <div className="flex flex-wrap gap-4 items-end">
          <TrendingWindowFilter days={days} setDays={setDays} />
          <TrendingDirectionFilter direction={direction} setDirection={setDirection} />
          <TrendingSortFilter sortBy={sortBy} setSortBy={setSortBy} />

          {/* Min Move */}
          <div>
            <label className="mb-2 block font-mono text-[11px] text-text-muted">
              Min Move (CA$)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder={DEFAULT_MIN_MOVE}
              value={minMove}
              onChange={(e) => setMinMove(e.target.value)}
              className="w-28 bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60"
            />
          </div>

          {/* Price Range */}
          <div>
            <label className="mb-2 block font-mono text-[11px] text-text-muted">
              Price Range (CA$)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                placeholder="Min"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                className="w-24 bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60"
              />
              <span className="text-text-muted">–</span>
              <input
                type="number"
                min="0"
                placeholder="Max"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className="w-24 bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-accent-pink/60"
              />
            </div>
          </div>

          {/* Card Filters toggle */}
          <button
            onClick={() => setShowMoreFilters(!showMoreFilters)}
            className={cx(
              "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold border-2 transition self-end",
              activeCardFilters > 0
                ? "bg-accent-teal/10 border-accent-teal/40 text-tint-teal"
                : "bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-white",
            )}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h18M6 8h12M9 12h6" />
            </svg>
            Card Filters
            {activeCardFilters > 0 && (
              <span className="bg-primary text-primary-fg text-[10px] font-black rounded-full w-4 h-4 flex items-center justify-center">
                {activeCardFilters}
              </span>
            )}
          </button>
        </div>

        {/* Row 2 — card filters */}
        {showMoreFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-white/10">
            {/* Set */}
            <SearchableSelect
              label="Set"
              value={set}
              onChange={(value) => setSet(value ?? "")}
              options={setSelectOptions}
              allLabel="All sets"
              searchPlaceholder="Search sets..."
            />

            {/* Rarity */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Rarity
              </label>
              <div className="flex flex-wrap gap-1.5">
                {rarities.map((r) => (
                  <button
                    key={r}
                    onClick={() => setRarity(rarity === r ? "" : r)}
                    className={cx(
                      "px-2.5 py-1.5 rounded-md text-xs font-bold border-2 transition capitalize",
                      rarity === r
                        ? "bg-accent-teal/10 border-accent-teal/40 text-tint-teal"
                        : "bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-gray-200",
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {/* Color */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Color
              </label>
              <div className="flex flex-wrap gap-1.5">
                {COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setColor(color === opt.value ? "" : opt.value)}
                    className={cx(
                      "w-8 h-8 rounded-full border-2 text-xs font-bold transition",
                      color === opt.value
                        ? "border-accent-teal/60 bg-accent-teal/15 text-white"
                        : "border-white/10 bg-control text-gray-400 hover:border-white/20 hover:text-gray-200",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Active filter chips */}
        {activeFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
            <span className="font-mono text-[11px] text-text-muted">Active</span>
            {activeFilters.map((filter) => (
              <button
                key={filter.key}
                onClick={filter.onRemove}
                className="inline-flex items-center gap-1.5 rounded-md border-2 border-accent-teal/30 bg-accent-teal/10 px-2.5 py-1 text-xs font-bold text-tint-teal transition hover:border-accent-teal/60 hover:bg-accent-teal/20"
                title={`Remove ${filter.label}`}
              >
                <span>{filter.label}</span>
                <span className="text-tint-teal" aria-hidden="true">×</span>
              </button>
            ))}
            <button
              onClick={clearFilters}
              className="ml-auto text-xs font-medium text-gray-400 transition hover:text-white"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Stats bar */}
      {displayCards.length > 0 && (
        <div className="flex items-center gap-4 mb-4 text-sm">
          <span className="text-gray-400">{displayCards.length} cards found</span>
          {upCount > 0   && <span className="text-tint-teal">↑ {upCount} up</span>}
          {downCount > 0 && <span className="text-price-down">↓ {downCount} down</span>}
          {loading && (
            <span className="ml-auto flex items-center gap-1.5 text-gray-500 text-xs">
              <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              Updating…
            </span>
          )}
        </div>
      )}

      {/* Results */}
      {loading && displayCards.length === 0 ? (
        <TrendingSkeletons />
      ) : displayCards.length === 0 ? (
        <div className="text-center py-16 text-gray-500">
          <p className="text-lg">{noResultsTitle}</p>
          <p className="text-sm mt-2">{noResultsCopy}</p>
          {activeFilters.length > 0 && (
            <button
              onClick={clearFilters}
              className="mt-4 rounded-lg border border-border-default bg-control px-4 py-2 text-sm font-bold text-gray-300 transition hover:border-white/20 hover:text-white"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className={cx("space-y-2 transition-opacity duration-200", loading ? "opacity-50" : "opacity-100")}>
          {displayCards.map((item) => (
            <TrendingRow key={`${item.card.id}-${item.card.setCode}`} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Trending Row ───────────────────────────────────────────────────────────

function TrendingRow({ item }: { item: MagicTrendingCard }) {
  const isUp        = item.price_change > 0;
  const changeColor = isUp ? "text-price-up" : "text-price-down";
  const changeBg    = isUp ? "bg-price-up/10" : "bg-price-down/10";
  const href        = `/magic/cards/${encodeURIComponent(buildSlug(item.card))}`;

  return (
    <div className="bg-panel border border-border-default rounded-lg overflow-hidden hover:border-white/20 transition">
      {/* Mobile */}
      <div className="flex sm:hidden gap-3 p-3">
        <Link href={href} prefetch={false} className="shrink-0">
          <CardImage
            src={item.card.imageUrl}
            alt={item.card.name}
            width={60}
            height={84}
            className="rounded-md w-[60px] h-[84px] object-cover"
          />
        </Link>
        <div className="flex-1 min-w-0">
          <Link href={href} prefetch={false} className="block">
            <p className="font-semibold text-white text-sm truncate">{item.card.name}</p>
            <p className="text-xs text-gray-500 truncate mt-0.5">
              {item.card.typeLine ?? ""}{item.card.setName ? ` · ${item.card.setName}` : ""}
            </p>
            <div className="flex flex-wrap gap-1 mt-1.5">
              <CardBadges item={item} />
            </div>
          </Link>
          <MobileTrendSummary
            pastPrice={item.past_price}
            currentPrice={item.current_price}
            priceChange={item.price_change}
            percentChange={item.percent_change}
            changeColor={changeColor}
            changeBg={changeBg}
            formatPrice={formatCAD}
            formatDelta={formatDeltaCAD}
            thinMove={isThinMove(item)}
          />
        </div>
      </div>

      {/* Desktop */}
      <div className="hidden sm:flex items-center gap-4 p-3">
        <Link href={href} prefetch={false} className="shrink-0">
          <CardImage
            src={item.card.imageUrl}
            alt={item.card.name}
            width={48}
            height={67}
            className="rounded-md w-12 h-[67px] object-cover"
          />
        </Link>

        <Link href={href} prefetch={false} className="w-56 min-w-0">
          <p className="font-semibold text-white text-sm truncate">{item.card.name}</p>
          <p className="text-xs text-gray-500 truncate">
            {item.card.setName ?? item.card.setCode ?? ""}
          </p>
        </Link>

        <div className="hidden md:flex flex-wrap gap-1 flex-1 min-w-0">
          <CardBadges item={item} />
        </div>

        <div className="flex items-center gap-6 ml-auto shrink-0">
          <div className="text-right">
            <p className="text-xs text-gray-500">Was</p>
            <p className="text-sm font-mono text-gray-300">{formatCAD(item.past_price)}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-gray-500">Now</p>
            <p className="text-sm font-mono font-bold text-white">{formatCAD(item.current_price)}</p>
          </div>
          <div className={cx("text-right px-3 py-2 rounded-lg min-w-[100px]", changeBg)}>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              Change
            </p>
            <p className={cx("text-base font-bold", changeColor)}>
              {formatDeltaCAD(item.price_change)}
            </p>
            <p className={cx("text-xs", changeColor)}>
              {formatPercent(item.percent_change)}
            </p>
            {isThinMove(item) && (
              <p className="mt-1 text-[10px] font-semibold text-amber-300" title={THIN_MOVE_NOTE}>1 store only</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function finishLabel(finish?: string): string | null {
  if (!finish || finish.toLowerCase() === "regular") return null;
  return finish.toLowerCase() === "foil" ? "Foil" : finish;
}

function CardBadges({ item }: { item: MagicTrendingCard }) {
  const finish = finishLabel(item.finish);
  return (
    <>
      {finish && (
        <span className="bg-amber-900/40 text-amber-300 text-[10px] px-1.5 py-0.5 rounded capitalize">
          {finish}
        </span>
      )}
      {item.card.setCode && (
        <span className="bg-white/5 border border-white/10 text-gray-400 text-[10px] px-1.5 py-0.5 rounded uppercase">
          {item.card.setCode}
        </span>
      )}
      {item.card.rarity && (
        <span className="bg-sky-900/40 text-sky-300 text-[10px] px-1.5 py-0.5 rounded capitalize">
          {item.card.rarity}
        </span>
      )}
      {item.card.colors.slice(0, 3).map((c) => (
        <span key={c} className="bg-white/5 border border-white/10 text-gray-400 text-[10px] px-1.5 py-0.5 rounded">
          {c}
        </span>
      ))}
    </>
  );
}

function TrendingSkeletons() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="bg-panel border border-border-default rounded-lg p-3 h-20 animate-pulse" />
      ))}
    </div>
  );
}
