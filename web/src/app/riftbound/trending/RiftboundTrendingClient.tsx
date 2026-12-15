"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import CardImage from "@/components/CardImage";
import RiftboundScraperStatus from "@/components/RiftboundScraperStatus";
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
import type { RiftboundTrendingCard } from "@/lib/riftbound-prices";
import type { RiftboundFilterOptions } from "@/lib/riftbound";
import { formatPercent } from "@/lib/utils";
import { isThinMove, THIN_MOVE_NOTE } from "@/lib/trend-trust";

// ── Constants ──────────────────────────────────────────────────────────────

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

// ── Types ──────────────────────────────────────────────────────────────────

interface Props {
  initialCards: RiftboundTrendingCard[];
  filterOptions: RiftboundFilterOptions;
}

interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

// ── Main Component ─────────────────────────────────────────────────────────

export default function RiftboundTrendingClient({ initialCards, filterOptions }: Props) {
  const [days, setDays]           = useState<TrendWindow>(7);
  const [direction, setDirection] = useState<"up" | "down" | "both">("both");
  const [sortBy, setSortBy]       = useState<"dollar" | "percent">("dollar");
  const [minMove, setMinMove]     = useState(DEFAULT_MIN_MOVE);
  const [minPrice, setMinPrice]   = useState("");
  const [maxPrice, setMaxPrice]   = useState("");
  const [set, setSet]             = useState("");
  const [rarity, setRarity]       = useState("");
  const [type, setType]           = useState("");
  const [domain, setDomain]       = useState("");
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // Debounced number inputs — only flush 400 ms after the user stops typing.
  const [debouncedMinMove,  setDebouncedMinMove]  = useDebouncedValue(minMove);
  const [debouncedMinPrice, setDebouncedMinPrice] = useDebouncedValue(minPrice);
  const [debouncedMaxPrice, setDebouncedMaxPrice] = useDebouncedValue(maxPrice);

  // Data state — start with SSR data
  const [cards, setCards]               = useState<RiftboundTrendingCard[]>(initialCards);
  const [previousCards, setPreviousCards] = useState<RiftboundTrendingCard[]>(initialCards);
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
    if (type)   p.set("type",   type);
    if (domain) p.set("domain", domain);

    fetch(`/api/riftbound/trending?${p.toString()}`)
      .then((r) => r.json())
      .then((data: RiftboundTrendingCard[]) => {
        setCards(data);
        setPreviousCards(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [days, direction, sortBy, debouncedMinMove, debouncedMinPrice, debouncedMaxPrice, set, rarity, type, domain]);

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
  const activeCardFilters = [set, rarity, type, domain].filter(Boolean).length;

  const sets = filterOptions.sets;
  const rarities = filterOptions.rarities;
  const types = filterOptions.types;
  const domains = filterOptions.domains;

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
    setType("");
    setDomain("");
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
    set    && { key: "set",    label: `Set: ${sets.find((s) => s.value === set)?.label ?? set}`,         onRemove: () => setSet("") },
    rarity && { key: "rarity", label: `Rarity: ${rarities.find((r) => r.value === rarity)?.label ?? rarity}`, onRemove: () => setRarity("") },
    type   && { key: "type",   label: `Type: ${types.find((t) => t.value === type)?.label ?? type}`,      onRemove: () => setType("") },
    domain && { key: "domain", label: `Domain: ${domains.find((d) => d.value === domain)?.label ?? domain}`, onRemove: () => setDomain("") },
  ].filter((chip): chip is FilterChip => Boolean(chip));

  const noResultsTitle =
    days === 1       ? "No price action today"            :
    direction === "up"   ? "No upward price moves found"   :
    direction === "down" ? "No downward price moves found" :
                           "No price movements found";
  const noResultsCopy =
    days === 1       ? "No Riftbound card prices changed since yesterday. Check back after the next scraper run or try a wider window." :
    direction === "up"   ? "No Riftbound cards are currently priced higher than in the selected window." :
    direction === "down" ? "No Riftbound cards are currently priced lower than in the selected window." :
                           "Price history builds up over multiple scraper runs. Try a wider window or check back tomorrow.";

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <TrendingGameTabs game="riftbound" />

      {/* Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Riftbound Price Trends</h1>
          <p className="text-sm text-gray-400 mt-1">
            Cards with the biggest NM price movements over a selected trend window.
          </p>
        </div>
        <RiftboundScraperStatus className="sm:mt-1" />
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

        {/* Row 2 — card filters (same grid structure as FAB) */}
        {showMoreFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-white/10">
            {/* Rarity */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Rarity
              </label>
              <div className="flex flex-wrap gap-1.5">
                {rarities.map((r) => (
                  <button
                    key={r.value}
                    onClick={() => setRarity(rarity === r.value ? "" : r.value)}
                    className={cx(
                      "px-2.5 py-1.5 rounded-md text-xs font-bold border-2 transition",
                      rarity === r.value
                        ? "bg-accent-teal/10 border-accent-teal/40 text-tint-teal"
                        : "bg-control border-white/10 text-gray-400 hover:border-white/20 hover:text-gray-200",
                    )}
                  >
                    {r.label}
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
                {sets.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>

            {/* Type */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
              >
                <option value="">All Types</option>
                {types.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>

            {/* Domain */}
            <div>
              <label className="mb-2 block font-mono text-[11px] text-text-muted">
                Domain
              </label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full bg-inset border border-border-default rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-pink/60"
              >
                <option value="">All Domains</option>
                {domains.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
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
            <TrendingRow key={item.card.riftboundId} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Trending Row — matches FAB TrendingRow layout exactly ──────────────────

function TrendingRow({ item }: { item: RiftboundTrendingCard }) {
  const isUp        = item.price_change > 0;
  const changeColor = isUp ? "text-price-up" : "text-price-down";
  const changeBg    = isUp ? "bg-price-up/10" : "bg-price-down/10";

  return (
    <div className="bg-panel border border-border-default rounded-lg overflow-hidden hover:border-white/20 transition">
      {/* Mobile: stacked layout */}
      <div className="flex sm:hidden gap-3 p-3">
        <Link href={`/riftbound/cards/${encodeURIComponent(item.card.riftboundId)}`} prefetch={false} className="shrink-0">
          <CardImage
            src={item.card.imageUrl}
            alt={item.card.name}
            width={60}
            height={84}
            className="rounded-md w-[60px] h-[84px] object-cover"
          />
        </Link>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <Link href={`/riftbound/cards/${encodeURIComponent(item.card.riftboundId)}`} prefetch={false} className="flex-1 min-w-0">
              <p className="font-semibold text-white text-sm truncate">{item.card.name}</p>
              <p className="text-xs text-gray-500 truncate mt-0.5">
                {item.card.type ?? ""}{item.card.setName ? ` · ${item.card.setName}` : ""}
              </p>
              <div className="flex flex-wrap gap-1 mt-1.5">
                <CardBadges item={item} />
              </div>
            </Link>
          </div>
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

      {/* Desktop: row layout — identical structure to FAB TrendingRow */}
      <div className="hidden sm:flex items-center gap-4 p-3">
        {/* Image */}
        <Link href={`/riftbound/cards/${encodeURIComponent(item.card.riftboundId)}`} prefetch={false} className="shrink-0">
          <CardImage
            src={item.card.imageUrl}
            alt={item.card.name}
            width={48}
            height={67}
            className="rounded-md w-12 h-[67px] object-cover"
          />
        </Link>

        {/* Name + type */}
        <Link href={`/riftbound/cards/${encodeURIComponent(item.card.riftboundId)}`} prefetch={false} className="w-56 min-w-0">
          <p className="font-semibold text-white text-sm truncate">{item.card.name}</p>
          <p className="text-xs text-gray-500 truncate">{item.card.type ?? ""}</p>
        </Link>

        {/* Badges */}
        <div className="hidden md:flex flex-wrap gap-1 flex-1 min-w-0">
          <CardBadges item={item} />
        </div>

        {/* Prices */}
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

function CardBadges({ item }: { item: RiftboundTrendingCard }) {
  return (
    <>
      {item.card.setName && (
        <span className="bg-white/5 border border-white/10 text-gray-400 text-[10px] px-1.5 py-0.5 rounded">
          {item.card.setName}
        </span>
      )}
      {item.card.rarity && (
        <span className="bg-purple-900/40 text-purple-300 text-[10px] px-1.5 py-0.5 rounded">
          {item.card.rarity}
        </span>
      )}
      {item.card.domains.slice(0, 2).map((d) => (
        <span key={d} className="bg-white/5 border border-white/10 text-gray-400 text-[10px] px-1.5 py-0.5 rounded">
          {d}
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
