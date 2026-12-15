"use client";

import GridPrice from "@/components/ui/GridPrice";
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import CardImage from "./CardImage";
import CardClickOverlay from "./CardClickOverlay";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";
import type {
  PokemonBrowseResult,
  PokemonCatalogCard,
  PokemonFilterOptions,
} from "@/lib/pokemon";

const FILTER_KEYS = ["q", "set", "series", "rarity", "supertype", "type", "inStock"] as const;
const API_KEYS = [...FILTER_KEYS, "sort"] as const;
const PAGE_SIZE = 24;
const browseSelectTrigger =
  "h-auto rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-bold text-white focus-visible:border-accent-pink focus-visible:ring-accent-pink/40 data-[size=default]:h-auto";
const browseSelectItem = "text-sm font-bold text-gray-200 focus:bg-white/5 focus:text-white";

type FilterKey = (typeof FILTER_KEYS)[number];
type ParamKey = FilterKey | "sort" | "page";

const EMPTY_OPTIONS: PokemonFilterOptions = {
  sets: [],
  series: [],
  rarities: [],
  types: [],
  supertypes: [],
};

function cx(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

interface PokemonBrowserProps {
  apiPath?: string;
  basePath?: string;
  cardBasePath?: string;
}

export default function PokemonBrowser({
  apiPath = "/api/pokemon/cards",
  basePath = "/pokemon",
  cardBasePath = "/pokemon/cards",
}: PokemonBrowserProps) {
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
  const [data, setData] = useState<PokemonBrowseResult | null>(null);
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
        if (!response.ok) throw new Error("Failed to load Pokémon cards.");
        const nextData = (await response.json()) as PokemonBrowseResult;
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
          `/api/pokemon/cards/prices?ids=${encodeURIComponent(visiblePriceIds)}`,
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
      {/* Search bar */}
      <form onSubmit={submitSearch}>
        <div className="relative">
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search Pokémon cards by name, set, series, or type..."
            className="h-10 w-full rounded-lg border border-border-default bg-inset px-3 pr-24 text-sm text-white outline-none transition placeholder:text-text-muted focus:border-accent-pink"
          />
          <button
            type="submit"
            className="absolute right-1 top-1 h-8 rounded-md border-2 border-primary bg-primary px-3 text-xs font-semibold text-primary-fg transition hover:bg-tint-pink"
          >
            Search
          </button>
        </div>
      </form>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <FilterSelect
          label="Set"
          value={searchParams.get("set") ?? ""}
          onChange={(value) => setParam("set", value)}
          options={options.sets.slice(0, 300)}
          allLabel="All sets"
        />
        <FilterSelect
          label="Series"
          value={searchParams.get("series") ?? ""}
          onChange={(value) => setParam("series", value)}
          options={options.series}
          allLabel="All series"
        />
        <FilterSelect
          label="Rarity"
          value={searchParams.get("rarity") ?? ""}
          onChange={(value) => setParam("rarity", value)}
          options={options.rarities}
          allLabel="Any rarity"
        />
        <FilterSelect
          label="Category"
          value={searchParams.get("supertype") ?? ""}
          onChange={(value) => setParam("supertype", value)}
          options={options.supertypes}
          allLabel="Any category"
        />
        <FilterSelect
          label="Type"
          value={searchParams.get("type") ?? ""}
          onChange={(value) => setParam("type", value)}
          options={options.types}
          allLabel="Any type"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={sort}
          onValueChange={(value) => setParam("sort", value === "newest" ? null : value)}
        >
          <SelectTrigger className={browseSelectTrigger}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="rounded-lg border border-border-default bg-panel">
            <SelectItem value="newest" className={browseSelectItem}>Newest set</SelectItem>
            <SelectItem value="name_asc" className={browseSelectItem}>Name A-Z</SelectItem>
            <SelectItem value="name_desc" className={browseSelectItem}>Name Z-A</SelectItem>
            <SelectItem value="set_asc" className={browseSelectItem}>Set A-Z</SelectItem>
            <SelectItem value="set_desc" className={browseSelectItem}>Set Z-A</SelectItem>
            <SelectItem value="price_desc" className={browseSelectItem}>Price: High → Low</SelectItem>
            <SelectItem value="price_asc" className={browseSelectItem}>Price: Low → High</SelectItem>
          </SelectContent>
        </Select>

        <button
          type="button"
          onClick={() => setParam("inStock", inStockOnly ? null : "1")}
          aria-pressed={inStockOnly}
          className={cx(
            "rounded-full border px-3 py-2 text-sm font-medium transition",
            inStockOnly
              ? "border-primary bg-primary text-primary-fg"
              : "border-border-strong bg-transparent text-text-secondary hover:border-white/30 hover:text-white",
          )}
        >
          In stock only
        </button>

        {activeFilterCount > 0 && (
          <button
            onClick={clearFilters}
            className="ml-auto text-xs font-medium text-gray-400 transition-colors hover:text-white"
          >
            Clear {activeFilterCount} filter{activeFilterCount === 1 ? "" : "s"}
          </button>
        )}
      </div>

      <div className="text-xs font-medium text-gray-500">
        {loading
          ? "Loading cards..."
          : `${(data?.total ?? 0).toLocaleString()} card${data?.total === 1 ? "" : "s"}`}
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
        <SelectTrigger className={`${browseSelectTrigger} w-full`}>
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

function CardGrid({
  cards,
  cardBasePath,
}: {
  cards: (PokemonCatalogCard & { lowest_price?: number | null; store_count?: number | null })[];
  cardBasePath: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {cards.map((card) => (
        <Link
          key={card.id}
          href={`${cardBasePath}/${encodeURIComponent(buildSlug(card))}`}
          prefetch={false}
          className="group relative rounded-lg border border-border-default bg-panel p-2 transition hover:-translate-y-1"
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
              {[card.setName, card.localId && `#${card.localId}`].filter(Boolean).join(" · ")}
            </p>
            {/* Wraps on narrow tiles so "NM CA$x · 3 stores" stays on one line. */}
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
              <span className="min-w-0 truncate text-gray-500">{card.rarity ?? "—"}</span>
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

function buildSlug(card: PokemonCatalogCard): string {
  // TCGdex ids are already friendly slugs, e.g. "swsh3-136".
  return card.id || `${card.setId}-${card.localId}`;
}
