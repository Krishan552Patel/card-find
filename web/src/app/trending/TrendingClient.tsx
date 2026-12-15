"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import CardImage from "@/components/CardImage";
import PriceFreshnessStatus from "@/components/PriceFreshnessStatus";
import WatchlistButton from "@/components/WatchlistButton";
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
import type { TrendingCard, FilterOptions } from "@/lib/types";
import { formatPercent } from "@/lib/utils";
import { isThinMove, THIN_MOVE_NOTE } from "@/lib/trend-trust";

// ── Constants ────────────────────────────────────────────────

const FOILING_NAMES: Record<string, string> = {
  S: "Standard",
  R: "Rainbow Foil",
  C: "Cold Foil",
  G: "Gold Cold Foil",
};

const RARITY_NAMES: Record<string, string> = {
  C: "Common",
  R: "Rare",
  S: "Super Rare",
  M: "Majestic",
  L: "Legendary",
  F: "Fabled",
  V: "Marvel",
  T: "Token",
  P: "Promo",
  B: "Bronze",
};

const EDITION_NAMES: Record<string, string> = {
  A: "Alpha",
  F: "First Edition",
  U: "Unlimited",
  N: "Normal",
};

const DEFAULT_MIN_MOVE = "0.01";
const DEFAULT_MIN_MOVE_VALUE = Number(DEFAULT_MIN_MOVE);

// ── Helpers ────────────────────────────────────────────────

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

// ── Main Client Component ────────────────────────────────────────────────

interface Props {
  initialCards: TrendingCard[];
}

interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export default function TrendingClient({ initialCards }: Props) {
  // Filters (raw — update on every keystroke for number inputs)
  const [days, setDays] = useState<TrendWindow>(7);
  const [direction, setDirection] = useState<"up" | "down" | "both">("both");
  const [sortBy, setSortBy] = useState<"dollar" | "percent">("dollar");
  const [minMove, setMinMove] = useState(DEFAULT_MIN_MOVE);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [rarity, setRarity] = useState("");
  const [foiling, setFoiling] = useState("");
  const [set, setSet] = useState("");
  const [edition, setEdition] = useState("");
  const [retailer, setRetailer] = useState("");
  const [cardClass, setCardClass] = useState("");
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // Debounced number inputs — only flush 400 ms after the user stops typing.
  // The setter (e.g. `setDebouncedMinMove`) bypasses the timer for Clear/chip-remove handlers.
  const [debouncedMinMove,  setDebouncedMinMove]  = useDebouncedValue(minMove);
  const [debouncedMinPrice, setDebouncedMinPrice] = useDebouncedValue(minPrice);
  const [debouncedMaxPrice, setDebouncedMaxPrice] = useDebouncedValue(maxPrice);

  // Data — pre-populated from SSR so first paint shows cards immediately
  const [cards, setCards]               = useState<TrendingCard[]>(initialCards);
  const [previousCards, setPreviousCards] = useState<TrendingCard[]>(initialCards);
  const [loading, setLoading]           = useState(false); // false: SSR data ready
  const [filterOptions, setFilterOptions] = useState<FilterOptions | null>(null);

  // Skip the very first effect run — initialCards already has the default data.
  // After that, every filter change goes through the API.
  const hasMounted = useRef(false);

  // Load filter options once (for the "Card Filters" panel)
  useEffect(() => {
    fetch("/api/cards/filters")
      .then((r) => r.json())
      .then(setFilterOptions)
      .catch(() => {});
  }, []);

  // Fetch trending — only fires when debounced number values settle.
  // Optimistic UI: keep showing current cards (dimmed) while the request is in flight
  // instead of blanking them with a skeleton.
  const fetchTrending = useCallback(() => {
    setLoading(true);
    const p = new URLSearchParams();
    p.set("days", String(days));
    p.set("direction", direction);
    p.set("sortBy", sortBy);
    p.set("minMove", debouncedMinMove || DEFAULT_MIN_MOVE);
    if (debouncedMinPrice) p.set("minPrice", debouncedMinPrice);
    if (debouncedMaxPrice) p.set("maxPrice", debouncedMaxPrice);
    if (rarity) p.set("rarity", rarity);
    if (foiling) p.set("foiling", foiling);
    if (set) p.set("set", set);
    if (edition) p.set("edition", edition);
    if (retailer) p.set("retailer", retailer);
    if (cardClass) p.set("class", cardClass);

    fetch(`/api/cards/trending?${p.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        setCards(data);
        setPreviousCards(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [days, direction, sortBy, debouncedMinMove, debouncedMinPrice, debouncedMaxPrice, rarity, foiling, set, edition, retailer, cardClass]);

  useEffect(() => {
    if (!hasMounted.current) {
      hasMounted.current = true;
      return; // skip — we already have SSR data matching the defaults
    }
    fetchTrending();
  }, [fetchTrending]);

  // Show stale cards dimmed while loading new ones (optimistic UI).
  // Only fall back to skeletons if there's genuinely nothing to show yet.
  const displayCards = loading && previousCards.length > 0 ? previousCards : cards;
  const upCount   = displayCards.filter((c) => c.price_change > 0).length;
  const downCount = displayCards.filter((c) => c.price_change < 0).length;
  const activeCardFilters = [rarity, foiling, set, edition, retailer, cardClass].filter(Boolean).length;
  const minMoveValue = Number(minMove || "0");
  const minPriceValue = Number(minPrice || "0");
  const maxPriceValue = Number(maxPrice || "0");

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
    setRarity("");
    setFoiling("");
    setSet("");
    setEdition("");
    setRetailer("");
    setCardClass("");
  }, [setDebouncedMaxPrice, setDebouncedMinMove, setDebouncedMinPrice]);

  const activeFilters: FilterChip[] = [
    days !== 7 && {
      key: "days",
      label: `Window: ${DAYS_OPTIONS.find((opt) => opt.value === days)?.label ?? `${days}d`}`,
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
      onRemove: () => {
        setMinMove(DEFAULT_MIN_MOVE);
        setDebouncedMinMove(DEFAULT_MIN_MOVE);
      },
    },
    minPrice && Number.isFinite(minPriceValue) && {
      key: "minPrice",
      label: `Min: CA$${minPriceValue.toFixed(2)}`,
      onRemove: () => {
        setMinPrice("");
        setDebouncedMinPrice("");
      },
    },
    maxPrice && Number.isFinite(maxPriceValue) && {
      key: "maxPrice",
      label: `Max: CA$${maxPriceValue.toFixed(2)}`,
      onRemove: () => {
        setMaxPrice("");
        setDebouncedMaxPrice("");
      },
    },
    rarity && {
      key: "rarity",
      label: `Rarity: ${filterOptions?.rarities.find((r) => r.unique_id === rarity)?.name ?? rarity}`,
      onRemove: () => setRarity(""),
    },
    foiling && {
      key: "foiling",
      label: `Foiling: ${filterOptions?.foilings.find((f) => f.unique_id === foiling)?.name ?? foiling}`,
      onRemove: () => setFoiling(""),
    },
    set && {
      key: "set",
      label: `Set: ${filterOptions?.sets.find((s) => s.set_code === set)?.name ?? set}`,
      onRemove: () => setSet(""),
    },
    cardClass && {
      key: "class",
      label: `Class: ${cardClass}`,
      onRemove: () => setCardClass(""),
    },
    edition && {
      key: "edition",
      label: `Edition: ${filterOptions?.editions.find((e) => e.unique_id === edition)?.name ?? edition}`,
      onRemove: () => setEdition(""),
    },
    retailer && {
      key: "retailer",
      label: `Retailer: ${(filterOptions?.retailers ?? []).find((r) => r.slug === retailer)?.name ?? retailer}`,
      onRemove: () => setRetailer(""),
    },
  ].filter((chip): chip is FilterChip => Boolean(chip));
  const noResultsTitle =
    days === 1
      ? "No price action today"
      : direction === "up"
        ? "No upward price moves found"
        : direction === "down"
          ? "No downward price moves found"
          : "No price movements found";
  const noResultsCopy =
    days === 1
      ? "No FAB card prices changed since yesterday. Check back after the next scraper run or try a wider window."
      : direction === "up"
        ? "No cards are currently higher than their earlier price in this window."
        : direction === "down"
          ? "No cards are currently lower than their earlier price in this window."
          : "Try a wider window or clear one of the active filters.";

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <TrendingGameTabs game="fab" />

      {/* Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Price Trends</h1>
          <p className="text-sm text-gray-400 mt-1">
            Cards with the biggest NM price movements over a selected trend window.
          </p>
        </div>
        <PriceFreshnessStatus className="sm:mt-1" />
      </div>

      {/* Filter Bar */}
      <div className="bg-panel border border-border-default rounded-lg p-4 mb-6 space-y-4">
        {/* Row 1: timeframe + direction */}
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

          {/* More Filters toggle */}
          <button
            onClick={() => setShowMoreFilters(!showMoreFilters)}
            className={cx(
              "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold border-2 transition self-end",
              activeCardFilters > 0
                ? "bg-accent-teal/10 border-accent-teal/40 text-tint-teal"
                : "bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-white"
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

        {/* Row 2: optional card filters */}
        {showMoreFilters && filterOptions && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-white/10">
            {/* Rarity */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Rarity
              </label>
              <div className="flex flex-wrap gap-1.5">
                {filterOptions.rarities.map((r) => (
                  <button
                    key={r.unique_id}
                    onClick={() => setRarity(rarity === r.unique_id ? "" : r.unique_id)}
                    className={cx(
                      "px-2.5 py-1.5 rounded-md text-xs font-bold border-2 transition",
                      rarity === r.unique_id
                        ? "bg-accent-teal/10 border-accent-teal/40 text-tint-teal"
                        : "bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-gray-200"
                    )}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Foiling */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Foiling
              </label>
              <div className="flex flex-wrap gap-1.5">
                {filterOptions.foilings.map((f) => (
                  <button
                    key={f.unique_id}
                    onClick={() => setFoiling(foiling === f.unique_id ? "" : f.unique_id)}
                    className={cx(
                      "px-2.5 py-1.5 rounded-md text-xs font-bold border-2 transition",
                      foiling === f.unique_id
                        ? "bg-accent-teal/10 border-accent-teal/40 text-tint-teal"
                        : "bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-gray-200"
                    )}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Set */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Set
              </label>
              <select
                value={set}
                onChange={(e) => setSet(e.target.value)}
                className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
              >
                <option value="">All Sets</option>
                {filterOptions.sets.map((s) => (
                  <option key={s.set_code} value={s.set_code}>{s.name}</option>
                ))}
              </select>
            </div>

            {/* Class */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Class
              </label>
              <select
                value={cardClass}
                onChange={(e) => setCardClass(e.target.value)}
                className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
              >
                <option value="">All Classes</option>
                {filterOptions.classes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Edition */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Edition
              </label>
              <select
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
                className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
              >
                <option value="">All Editions</option>
                {filterOptions.editions.map((e) => (
                  <option key={e.unique_id} value={e.unique_id}>{e.name}</option>
                ))}
              </select>
            </div>

            {/* Retailer */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Retailer Availability
              </label>
              <select
                value={retailer}
                onChange={(e) => setRetailer(e.target.value)}
                className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
              >
                <option value="">Any Retailer</option>
                {(filterOptions.retailers ?? []).map((r) => (
                  <option key={r.slug} value={r.slug}>{r.name}</option>
                ))}
              </select>
            </div>
          </div>
        )}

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
                <span className="text-tint-teal" aria-hidden="true">x</span>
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
          {upCount > 0 && (
            <span className="text-tint-teal">↑ {upCount} up</span>
          )}
          {downCount > 0 && (
            <span className="text-price-down">↓ {downCount} down</span>
          )}
          {/* Subtle spinner while refreshing — no full skeleton flash */}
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
        // Only show skeleton on initial load with no prior data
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
        // Dim the previous results slightly while the next fetch is in flight
        <div
          className={cx(
            "space-y-2 transition-opacity duration-200",
            loading ? "opacity-50" : "opacity-100"
          )}
        >
          {displayCards.map((card) => (
            <TrendingRow key={card.printing_unique_id} card={card} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Trending Row ────────────────────────────────────────────

function TrendingRow({ card }: { card: TrendingCard }) {
  const isUp = card.price_change > 0;
  const changeColor = isUp ? "text-price-up" : "text-price-down";
  const changeBg = isUp ? "bg-price-up/10" : "bg-price-down/10";

  return (
    <div className="bg-panel border border-border-default rounded-lg overflow-hidden hover:border-white/20 transition">
      {/* Mobile: stacked layout */}
      <div className="flex sm:hidden gap-3 p-3">
        <Link href={`/cards/${card.printing_unique_id || card.card_unique_id}`} prefetch={false} className="shrink-0">
          <CardImage
            src={card.image_url}
            alt={card.card_name}
            width={60}
            height={84}
            className="rounded-md w-[60px] h-[84px] object-cover"
          />
        </Link>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <Link href={`/cards/${card.printing_unique_id || card.card_unique_id}`} prefetch={false} className="flex-1 min-w-0">
              <p className="font-semibold text-white text-sm truncate">{card.card_name}</p>
              <p className="text-xs text-gray-500 truncate mt-0.5">{card.type_text}</p>
              {isThinMove(card) && (
                <p className="mt-0.5 text-[11px] text-amber-300" title={THIN_MOVE_NOTE}>1 store only · check before buying</p>
              )}
              <div className="flex flex-wrap gap-1 mt-1.5">
                <PrintingBadges card={card} />
              </div>
            </Link>
            <WatchlistButton
              cardUniqueId={card.card_unique_id}
              cardName={card.card_name}
              imageUrl={card.image_url}
              priceAtAdd={card.current_price}
              variant="icon"
            />
          </div>
          <MobileTrendSummary
            pastPrice={card.past_price}
            currentPrice={card.current_price}
            priceChange={card.price_change}
            percentChange={card.percent_change}
            changeColor={changeColor}
            changeBg={changeBg}
            formatPrice={formatCAD}
            formatDelta={formatDeltaCAD}
          />
        </div>
      </div>

      {/* Desktop: row layout */}
      <div className="hidden sm:flex items-center gap-4 p-3">
        {/* Image */}
        <Link href={`/cards/${card.printing_unique_id || card.card_unique_id}`} prefetch={false} className="shrink-0">
          <CardImage
            src={card.image_url}
            alt={card.card_name}
            width={48}
            height={67}
            className="rounded-md w-12 h-[67px] object-cover"
          />
        </Link>

        {/* Name + type */}
        <Link href={`/cards/${card.printing_unique_id || card.card_unique_id}`} prefetch={false} className="w-56 min-w-0">
          <p className="font-semibold text-white text-sm truncate">{card.card_name}</p>
          <p className="text-xs text-gray-500 truncate">{card.type_text}</p>
          {isThinMove(card) && (
            <p className="text-[11px] text-amber-300 truncate" title={THIN_MOVE_NOTE}>1 store only · check before buying</p>
          )}
        </Link>

        {/* Badges */}
        <div className="hidden md:flex flex-wrap gap-1 flex-1 min-w-0">
          <PrintingBadges card={card} />
        </div>

        {/* Prices */}
        <div className="flex items-center gap-6 ml-auto shrink-0">
          <div className="text-right">
            <p className="text-xs text-gray-500">Was</p>
            <p className="text-sm font-mono text-gray-300">{formatCAD(card.past_price)}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-gray-500">Now</p>
            <p className="text-sm font-mono font-bold text-white">{formatCAD(card.current_price)}</p>
          </div>
          <div className={cx(
            "text-right px-3 py-2 rounded-lg min-w-[100px]",
            changeBg
          )}>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
              Change
            </p>
            <p className={cx("text-base font-bold", changeColor)}>
              {formatDeltaCAD(card.price_change)}
            </p>
            <p className={cx("text-xs", changeColor)}>
              {formatPercent(card.percent_change)}
            </p>
          </div>
          <WatchlistButton
            cardUniqueId={card.card_unique_id}
            cardName={card.card_name}
            imageUrl={card.image_url}
            priceAtAdd={card.current_price}
            variant="icon"
          />
        </div>
      </div>
    </div>
  );
}

function PrintingBadges({ card }: { card: TrendingCard }) {
  return (
    <>
      {card.set_name && (
        <span className="bg-white/5 border border-white/10 text-gray-400 text-[10px] px-1.5 py-0.5 rounded">
          {card.set_name}
        </span>
      )}
      {card.edition && EDITION_NAMES[card.edition] && (
        <span className="bg-white/5 border border-white/10 text-gray-400 text-[10px] px-1.5 py-0.5 rounded">
          {EDITION_NAMES[card.edition]}
        </span>
      )}
      {card.foiling && FOILING_NAMES[card.foiling] && (
        <span className="bg-yellow-900/40 text-yellow-400 text-[10px] px-1.5 py-0.5 rounded">
          {FOILING_NAMES[card.foiling]}
        </span>
      )}
      {card.rarity && RARITY_NAMES[card.rarity] && (
        <span className="bg-white/5 border border-white/10 text-gray-300 text-[10px] px-1.5 py-0.5 rounded">
          {RARITY_NAMES[card.rarity]}
        </span>
      )}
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
