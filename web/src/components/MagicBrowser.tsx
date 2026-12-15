"use client";

import GridPrice from "@/components/ui/GridPrice";
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import CardImage from "./CardImage";
import CardClickOverlay from "./CardClickOverlay";
import SearchableSelect from "./SearchableSelect";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";
import type {
  MagicBrowseResult,
  MagicCatalogCard,
  MagicFilterOptions,
} from "@/lib/magic";

const FILTER_KEYS = ["q", "set", "rarity", "color", "type", "format", "inStock"] as const;
const API_KEYS = [...FILTER_KEYS, "sort"] as const;
const browseSelectTrigger =
  "h-auto rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-bold text-white focus-visible:border-accent-pink focus-visible:ring-accent-pink/40 data-[size=default]:h-auto";
const browseSelectItem = "text-sm font-bold text-gray-200 focus:bg-white/5 focus:text-white";
const PAGE_SIZE = 24;

type FilterKey = (typeof FILTER_KEYS)[number];
type ParamKey = FilterKey | "sort" | "page";

const EMPTY_OPTIONS: MagicFilterOptions = {
  sets: [],
  rarities: [],
  colors: [],
  types: [],
  formats: [],
};

const COLOR_PILL_STYLES: Record<string, string> = {
  W: "bg-yellow-100/10 border-yellow-300/40 text-yellow-200",
  U: "bg-blue-500/10 border-blue-400/50 text-blue-200",
  B: "bg-control border-white/15 text-gray-300",
  R: "bg-red-500/10 border-red-400/50 text-red-200",
  G: "bg-green-500/10 border-green-400/50 text-green-200",
  C: "bg-zinc-800 border-zinc-600 text-zinc-300",
};

function cx(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

interface MagicBrowserProps {
  apiPath?: string;
  basePath?: string;
  cardBasePath?: string;
}

export default function MagicBrowser({
  apiPath = "/api/magic/cards",
  basePath = "/magic",
  cardBasePath = "/magic/cards",
}: MagicBrowserProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramsString = searchParams.toString();
  const query = searchParams.get("q") ?? "";
  const page = parseInt(searchParams.get("page") || "1", 10);
  // Default: newest set first (lib/newest-set-sort). Name A-Z opened on
  // joke/promo cards with no prices.
  const sort = searchParams.get("sort") ?? "newest";
  const inStockOnly = searchParams.get("inStock") === "1";

  const [searchText, setSearchText] = useState(query);
  const [data, setData] = useState<MagicBrowseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const apiQuery = (() => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    for (const key of API_KEYS) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }
    return params.toString();
  })();
  const options = data?.options ?? EMPTY_OPTIONS;
  const visiblePriceIds = data?.cards
    .filter((card) => card.lowest_price == null)
    .map((card) => card.id.toLowerCase())
    .join(",") ?? "";

  useEffect(() => {
    setSearchText(query);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCards() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`${apiPath}?${apiQuery}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Failed to load Magic cards.");
        const nextData = (await response.json()) as MagicBrowseResult;
        setData(nextData);
      } catch (err) {
        if (err instanceof Error && err.name !== "AbortError") setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadCards();
    return () => controller.abort();
  }, [apiPath, apiQuery]);

  useEffect(() => {
    if (!visiblePriceIds) return;

    const controller = new AbortController();
    async function loadVisiblePrices() {
      try {
        const response = await fetch(
          `/api/magic/cards/prices?ids=${encodeURIComponent(visiblePriceIds)}`,
          { signal: controller.signal },
        );
        if (!response.ok) return;
        const payload = (await response.json()) as {
          prices?: Record<string, number>;
          stores?: Record<string, number>;
        };
        const prices = payload.prices ?? {};
        const stores = payload.stores ?? {};
        setData((current) => {
          if (!current) return current;
          let changed = false;
          const cards = current.cards.map((card) => {
            const price = prices[card.id.toLowerCase()];
            if (typeof price !== "number") return card;
            changed = true;
            const storeCount = stores[card.id.toLowerCase()];
            return {
              ...card,
              lowest_price: price,
              store_count: typeof storeCount === "number" ? storeCount : null,
            };
          });
          return changed ? { ...current, cards } : current;
        });
      } catch (err) {
        if (!(err instanceof Error && err.name === "AbortError")) {
          // Prices are supplementary; the card grid is still usable without them.
        }
      }
    }

    loadVisiblePrices();
    return () => controller.abort();
  }, [visiblePriceIds]);

  function setParam(key: ParamKey, value: string | null) {
    const params = new URLSearchParams(paramsString);
    if (value) params.set(key, value);
    else params.delete(key);
    if (key !== "page") params.delete("page");
    const newQuery = params.toString();
    router.push(`${basePath}${newQuery ? `?${newQuery}` : ""}`);
  }

  function clearFilters() {
    const params = new URLSearchParams(paramsString);
    for (const key of FILTER_KEYS) params.delete(key);
    params.delete("page");
    const newQuery = params.toString();
    router.push(`${basePath}${newQuery ? `?${newQuery}` : ""}`);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setParam("q", searchText.trim() || null);
  }

  const activeFilterCount = FILTER_KEYS.filter((key) => Boolean(searchParams.get(key))).length;

  return (
    <section className="space-y-5">
      <div className="rounded-lg border border-border-default bg-panel p-3 sm:p-4">
        <form onSubmit={submitSearch} className="flex flex-col gap-2 sm:flex-row">
          <div className="contents">
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search Magic cards by name, set, type, or artist..."
            className="h-11 min-w-0 flex-1 rounded-lg border border-border-default bg-inset px-3 text-sm text-white outline-none transition placeholder:text-text-muted focus:border-accent-pink"
          />
          <button
            type="submit"
            className="h-11 rounded-lg border-2 border-primary bg-primary px-4 text-sm font-semibold text-primary-fg transition hover:bg-tint-pink sm:w-auto"
          >
            Search
          </button>
          </div>
        </form>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[minmax(260px,1.4fr)_repeat(3,minmax(0,1fr))_minmax(180px,0.8fr)]">
        <SearchableSelect
          label="Set"
          value={searchParams.get("set") ?? ""}
          onChange={(value) => setParam("set", value)}
          options={options.sets}
          allLabel="All sets"
          searchPlaceholder="Search sets..."
        />
        <FilterSelect
          label="Format"
          value={searchParams.get("format") ?? ""}
          onChange={(value) => setParam("format", value)}
          options={options.formats}
          allLabel="Any format"
        />
        <FilterSelect
          label="Rarity"
          value={searchParams.get("rarity") ?? ""}
          onChange={(value) => setParam("rarity", value)}
          options={options.rarities}
          allLabel="Any rarity"
        />
        <FilterSelect
          label="Type"
          value={searchParams.get("type") ?? ""}
          onChange={(value) => setParam("type", value)}
          options={options.types}
          allLabel="Any type"
        />
        <ColorPills
          value={searchParams.get("color") ?? ""}
          options={options.colors}
          onChange={(value) => setParam("color", value)}
        />
      </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-border-default pt-3 md:flex-row md:items-center md:justify-between">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(180px,240px)_auto]">
        <Select
          value={sort}
          onValueChange={(value) => setParam("sort", value === "newest" ? null : value)}
        >
          <SelectTrigger className={`${browseSelectTrigger} h-10`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="rounded-lg border border-border-default bg-panel">
            <SelectItem value="newest" className={browseSelectItem}>Newest set</SelectItem>
            <SelectItem value="name_asc" className={browseSelectItem}>Name A-Z</SelectItem>
            <SelectItem value="name_desc" className={browseSelectItem}>Name Z-A</SelectItem>
            <SelectItem value="set_asc" className={browseSelectItem}>Set</SelectItem>
            <SelectItem value="cmc_asc" className={browseSelectItem}>Mana value ↑</SelectItem>
            <SelectItem value="cmc_desc" className={browseSelectItem}>Mana value ↓</SelectItem>
            <SelectItem value="rarity_asc" className={browseSelectItem}>Rarity</SelectItem>
            <SelectItem value="price_desc" className={browseSelectItem}>Price: High → Low</SelectItem>
            <SelectItem value="price_asc" className={browseSelectItem}>Price: Low → High</SelectItem>
          </SelectContent>
        </Select>

        <button
          type="button"
          onClick={() => setParam("inStock", inStockOnly ? null : "1")}
          aria-pressed={inStockOnly}
          className={cx(
            "h-10 rounded-full border px-3 text-sm font-medium transition",
            inStockOnly
              ? "border-primary bg-primary text-primary-fg"
              : "border-border-strong bg-transparent text-text-secondary hover:border-white/30 hover:text-white",
          )}
        >
          In stock only
        </button>

          </div>

          <div className="flex items-center justify-between gap-3 md:justify-end">
            <span className="text-xs font-medium text-gray-500">
              {loading
                ? "Loading cards..."
                : `${(data?.total ?? 0).toLocaleString()} card${data?.total === 1 ? "" : "s"}`}
            </span>
            {activeFilterCount > 0 && (
              <button
                onClick={clearFilters}
                className="text-xs font-medium text-gray-400 transition-colors hover:text-white"
              >
                Clear {activeFilterCount} filter{activeFilterCount === 1 ? "" : "s"}
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border-2 border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100/75">
          {error}
        </div>
      )}

      {loading ? (
        <CardGridSkeleton />
      ) : data && data.cards.length > 0 ? (
        <CardGrid cards={data.cards} cardBasePath={cardBasePath} />
      ) : (
        <div className="rounded-lg border border-border-default bg-panel p-8 text-center text-sm font-bold text-gray-400">
          No cards match your filters.
        </div>
      )}

      {data && data.totalPages > 1 && (
        <Pagination
          page={data.page}
          totalPages={data.totalPages}
          onChange={(next) => setParam("page", String(next))}
        />
      )}
    </section>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────

function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string | null) => void;
  options: { value: string; label: string; count: number }[];
  allLabel: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-[11px] text-text-muted">
        {label}
      </span>
      <Select
        value={value || "__all__"}
        onValueChange={(next) => onChange(next === "__all__" ? null : next)}
      >
        <SelectTrigger className={`${browseSelectTrigger} h-10 w-full`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72 rounded-lg border border-border-default bg-panel">
          <SelectItem value="__all__" className={browseSelectItem}>{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className={browseSelectItem}>
              {option.label} ({option.count.toLocaleString()})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}

function ColorPills({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string | null) => void;
}) {
  // `value` is a comma-joined list of symbols, e.g. "W,U". Multiple pills can be
  // active at once; a card must contain every selected colour (AND).
  const selected = value
    .split(",")
    .map((symbol) => symbol.trim())
    .filter(Boolean);

  function toggle(symbol: string) {
    const next = selected.includes(symbol)
      ? selected.filter((s) => s !== symbol)
      : [...selected, symbol];
    onChange(next.length ? next.join(",") : null);
  }

  return (
    <div>
      <span className="mb-1 block font-mono text-[11px] text-text-muted">
        Color {selected.length > 1 && <span className="text-text-muted">(exactly)</span>}
      </span>
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-border-default bg-inset px-2 py-1.5">
        {options.map((option) => {
          const active = selected.includes(option.value);
          const palette = COLOR_PILL_STYLES[option.value] ?? "bg-control border-white/10 text-gray-300";
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => toggle(option.value)}
              aria-pressed={active}
              className={cx(
                "rounded-md border-2 px-2.5 py-1 text-xs font-bold transition",
                active ? palette : "border-white/10 bg-control text-gray-500 hover:text-white",
              )}
              title={`${option.label} (${option.count.toLocaleString()})`}
            >
              {option.value === "C" ? "◇" : option.value}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CardGrid({
  cards,
  cardBasePath,
}: {
  cards: (MagicCatalogCard & { lowest_price?: number | null; store_count?: number | null })[];
  cardBasePath: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {cards.map((card) => (
        <Link
          key={card.id}
          href={`${cardBasePath}/${encodeURIComponent(buildSlug(card))}`}
          prefetch={false}
          className="group relative min-w-0 rounded-lg border border-border-default bg-panel p-2 transition hover:-translate-y-1"
        >
          <CardClickOverlay />
          <div className="relative overflow-hidden rounded-md">
            <CardImage
              src={card.imageUrl}
              alt={card.name}
              width={240}
              height={336}
              sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, (max-width: 1280px) 22vw, 180px"
              className="aspect-[5/7] w-full rounded-md object-cover"
            />
            <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-signature" aria-hidden="true" />
          </div>
          <div className="mt-2 space-y-1">
            <p className="truncate text-sm font-black text-white transition-colors group-hover:text-tint-teal" title={card.name}>
              {card.name}
            </p>
            <p className="truncate text-xs text-gray-500">
              {[card.setCode, card.collectorNumber].filter(Boolean).join(" · ")}
            </p>
            {/* Wraps on narrow tiles so "NM CA$x · 3 stores" stays on one line. */}
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
              <span className="min-w-0 truncate text-gray-500">
                {card.rarity ? capitalize(card.rarity) : "—"}
              </span>
              <GridPrice price={card.lowest_price} stores={card.store_count} className="ml-auto" />
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

function CardGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {Array.from({ length: 12 }).map((_, idx) => (
        <div
          key={idx}
          className="aspect-[5/7] animate-pulse rounded-lg border border-border-default bg-white/5"
        />
      ))}
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const canPrev = page > 1;
  const canNext = page < totalPages;

  return (
    <div className="flex items-center justify-center gap-2 pt-4">
      <button
        type="button"
        disabled={!canPrev}
        onClick={() => onChange(page - 1)}
        className="rounded-lg border border-border-default bg-control px-3 py-1.5 text-xs font-semibold text-gray-300 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        ← Prev
      </button>
      <span className="text-xs font-medium text-gray-500">
        Page {page.toLocaleString()} of {totalPages.toLocaleString()}
      </span>
      <button
        type="button"
        disabled={!canNext}
        onClick={() => onChange(page + 1)}
        className="rounded-lg border border-border-default bg-control px-3 py-1.5 text-xs font-semibold text-gray-300 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        Next →
      </button>
    </div>
  );
}

function buildSlug(card: MagicCatalogCard): string {
  // Friendly URL: e.g. "mh3-209". Falls back to the Scryfall UUID.
  if (card.setCode && card.collectorNumber) {
    return `${card.setCode.toLowerCase()}-${card.collectorNumber}`;
  }
  return card.id;
}

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}
