"use client";

// Riftbound card browser: search, filters, grid or table view, and pagination.
//
// All state (query, filters, page, density, view) lives in the URL search
// params, so any view can be shared or bookmarked and the back button works.
// The same component serves the public /riftbound page and an internal tool
// page; the props choose the API path and link targets for each.

import { formatPrice } from "@/lib/utils";
import { storeCountLabel } from "@/lib/lowest-price-stats";
import { FormEvent, useEffect, useMemo, useState } from "react";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/shadcn/command";
import type {
  RiftboundBrowseResult,
  RiftboundCatalogCard,
  RiftboundFilterOptions,
} from "@/lib/riftbound";

const FILTER_KEYS = ["q", "set", "rarity", "type", "domain", "tag"] as const;
const API_KEYS = [...FILTER_KEYS, "sort", "inStock"] as const;
const PAGE_SIZE = 24;
const browseSelectTrigger =
  "h-auto rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-bold text-white focus-visible:border-accent-pink focus-visible:ring-accent-pink/40 data-[size=default]:h-auto";
const browseSelectItem = "text-sm font-bold text-gray-200 focus:bg-white/5 focus:text-white";

type FilterKey = (typeof FILTER_KEYS)[number];
type ParamKey = FilterKey | "sort" | "inStock" | "density" | "view" | "page";
type Density = "few" | "regular" | "many" | "most";
type View = "grid" | "table";

const EMPTY_OPTIONS: RiftboundFilterOptions = {
  sets: [],
  rarities: [],
  types: [],
  domains: [],
  tags: [],
};

const densityClasses: Record<Density, string> = {
  few: "grid-cols-2 lg:grid-cols-3",
  regular: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
  many: "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6",
  most: "grid-cols-4 sm:grid-cols-5 lg:grid-cols-8",
};

const densityOptions: { value: Density; label: string }[] = [
  { value: "few", label: "Few" },
  { value: "regular", label: "Regular" },
  { value: "many", label: "Many" },
  { value: "most", label: "Most" },
];

function cx(...classes: (string | false | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

interface RiftboundBrowserProps {
  apiPath?: string;
  basePath?: string;
  cardBasePath?: string;
  includeToken?: boolean;
  priceLabel?: string;
}

export default function RiftboundBrowser({
  apiPath = "/api/internal/riftbound/cards",
  basePath = "/internal/riftbound",
  cardBasePath = "/internal/riftbound/cards",
  includeToken = true,
  priceLabel = "Prices later",
}: RiftboundBrowserProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramsString = searchParams.toString();
  const token = includeToken ? searchParams.get("token") ?? "" : "";
  const query = searchParams.get("q") ?? "";
  const page = parseInt(searchParams.get("page") || "1", 10);
  // Default: newest set first (lib/newest-set-sort); collector order opened
  // on Judge promo cards with no listings.
  const sort = searchParams.get("sort") ?? "newest";
  const inStockOnly = searchParams.get("inStock") === "1";
  const density = readDensity(searchParams.get("density"));
  const view = readView(searchParams.get("view"));
  const [searchText, setSearchText] = useState(query);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [data, setData] = useState<RiftboundBrowseResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const apiQuery = (() => {
    const params = new URLSearchParams();
    if (token) params.set("token", token);
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    for (const key of API_KEYS) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }
    return params.toString();
  })();
  const options = data?.options ?? EMPTY_OPTIONS;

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
        if (!response.ok) throw new Error("Failed to load Riftbound cards.");

        const nextData = await response.json() as RiftboundBrowseResult;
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

  const activeFilters = useMemo(() => {
    return FILTER_KEYS
      .map((key) => {
        const value = searchParams.get(key);
        if (!value) return null;
        return {
          key,
          label: `${formatLabel(key)}: ${displayValue(key, value, options)}`,
          value,
        };
      })
      .filter((item): item is { key: FilterKey; label: string; value: string } => Boolean(item));
  }, [searchParams, options]);

  function setParam(key: ParamKey, value: string | null) {
    const params = new URLSearchParams(paramsString);
    if (!includeToken) params.delete("token");
    if (value) params.set(key, value);
    else params.delete(key);
    if (key !== "page") params.delete("page");
    const query = params.toString();
    router.push(`${basePath}${query ? `?${query}` : ""}`);
  }

  function clearFilters() {
    const params = new URLSearchParams(paramsString);
    if (!includeToken) params.delete("token");
    for (const key of FILTER_KEYS) params.delete(key);
    params.delete("inStock");
    params.delete("page");
    const query = params.toString();
    router.push(`${basePath}${query ? `?${query}` : ""}`);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setParam("q", searchText.trim() || null);
  }

  return (
    <section className="space-y-5">
      <form onSubmit={submitSearch}>
        <div className="relative">
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search Riftbound cards..."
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

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SearchableSelect
              label="Set"
              value={searchParams.get("set") ?? ""}
              options={options.sets}
              onChange={(value) => setParam("set", value)}
            />
            <PillGroup
              label="Rarity"
              value={searchParams.get("rarity") ?? ""}
              options={options.rarities}
              onChange={(value) => setParam("rarity", value)}
            />
            <PillGroup
              label="Type"
              value={searchParams.get("type") ?? ""}
              options={options.types}
              onChange={(value) => setParam("type", value)}
            />
            <PillGroup
              label="Domain"
              value={searchParams.get("domain") ?? ""}
              options={options.domains}
              onChange={(value) => setParam("domain", value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setTagModalOpen(true)}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-all duration-200 ${
                searchParams.get("tag")
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-border-strong bg-transparent text-text-secondary hover:border-white/30 hover:text-white"
              }`}
            >
              <PlusIcon className="h-3.5 w-3.5" />
              More Filters
              {searchParams.get("tag") && (
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent-teal text-[10px] font-black text-primary-fg">
                  1
                </span>
              )}
            </button>

            {activeFilters.map((filter) => (
              <span
                key={filter.key}
                className="inline-flex items-center gap-1 rounded-full border border-border-default bg-control px-2 py-1 text-xs font-medium text-gray-300"
              >
                {filter.label}
                <button
                  onClick={() => setParam(filter.key, null)}
                  aria-label={`Remove ${filter.label}`}
                  className="ml-0.5 text-gray-500 transition-colors hover:text-white"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              </span>
            ))}

            {activeFilters.length > 0 && (
              <button
                onClick={clearFilters}
                className="ml-auto text-xs font-medium text-gray-400 transition-colors hover:text-white"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        <Select value={sort} onValueChange={(value) => setParam("sort", value === "newest" ? null : value)}>
          <SelectTrigger className={browseSelectTrigger}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="rounded-lg border border-border-default bg-panel">
            <SelectItem value="newest" className={browseSelectItem}>Newest set</SelectItem>
            <SelectItem value="collector_asc" className={browseSelectItem}>Collector number</SelectItem>
            <SelectItem value="collector_desc" className={browseSelectItem}>Collector number desc</SelectItem>
            <SelectItem value="name_asc" className={browseSelectItem}>Name A-Z</SelectItem>
            <SelectItem value="name_desc" className={browseSelectItem}>Name Z-A</SelectItem>
            <SelectItem value="set_asc" className={browseSelectItem}>Set</SelectItem>
            <SelectItem value="rarity_asc" className={browseSelectItem}>Rarity</SelectItem>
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

        <div className="ml-auto">
          <BrowseControls
            view={view}
            density={density}
            onViewChange={(value) => setParam("view", value === "grid" ? null : value)}
            onDensityChange={(value) => setParam("density", value)}
          />
        </div>
      </div>

      {tagModalOpen && (
        <TagModal
          value={searchParams.get("tag") ?? ""}
          options={options.tags}
          onChange={(value) => setParam("tag", value)}
          onClose={() => setTagModalOpen(false)}
        />
      )}

      <div className="text-xs font-medium text-gray-500">
        {loading ? "Loading cards..." : `${(data?.total ?? 0).toLocaleString()} card${data?.total === 1 ? "" : "s"}`}
      </div>

      {error && (
        <div className="rounded-lg border-2 border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100/75">
          {error}
        </div>
      )}

      {loading ? (
        view === "table" ? <CardTableSkeleton /> : <CardSkeletonGrid density={density} />
      ) : (
        <>
          {view === "table" ? (
            <RiftboundCardTable
              cards={data?.cards ?? []}
              token={token}
              cardBasePath={cardBasePath}
              priceLabel={priceLabel}
            />
          ) : (
            <RiftboundCardGrid
              cards={data?.cards ?? []}
              density={density}
              token={token}
              cardBasePath={cardBasePath}
              priceLabel={priceLabel}
            />
          )}
          {(data?.totalPages ?? 1) > 1 && (
            <Pagination
              page={data?.page ?? 1}
              totalPages={data?.totalPages ?? 1}
              onPage={(nextPage) => setParam("page", String(nextPage))}
            />
          )}
        </>
      )}
    </section>
  );
}

function BrowseControls({
  view,
  density,
  onViewChange,
  onDensityChange,
}: {
  view: View;
  density: Density;
  onViewChange: (view: View) => void;
  onDensityChange: (density: Density | null) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex overflow-hidden rounded-lg border border-border-default bg-control">
        <button
          type="button"
          onClick={() => onViewChange("grid")}
          title="Grid view"
          className={`px-2.5 py-1.5 transition ${
            view === "grid"
              ? "bg-control-hover text-white"
              : "text-text-muted hover:bg-white/5 hover:text-white"
          }`}
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onViewChange("table")}
          title="Table view"
          className={`px-2.5 py-1.5 transition ${
            view === "table"
              ? "bg-control-hover text-white"
              : "text-text-muted hover:bg-white/5 hover:text-white"
          }`}
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>

      {view === "grid" && (
        <>
        <span className="hidden text-xs font-bold text-gray-400 sm:inline">Cards per row</span>
        <div className="flex overflow-hidden rounded-lg border border-border-default bg-control" role="group" aria-label="Cards per row">
          {densityOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => onDensityChange(option.value === "regular" ? null : option.value)}
              className={`px-3 py-1.5 text-xs font-semibold transition ${
                density === option.value
                  ? "bg-control-hover text-white"
                  : "text-text-muted hover:bg-white/5 hover:text-white"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        </>
      )}
    </div>
  );
}

function SearchableSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((option) => option.value === value)?.label ?? value;

  function choose(next: string | null) {
    onChange(next);
    setOpen(false);
  }

  return (
    <div className="relative">
      <span className="mb-2 block font-mono text-[11px] text-text-muted">
        {label}
      </span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={`flex w-full items-center justify-between rounded-full border px-3 py-2 text-left text-sm transition-all duration-150 ${
              value
                ? "border-primary bg-primary text-primary-fg"
                : "border-white/10 bg-inset text-gray-400 hover:border-white/30"
            }`}
          >
            <span className="truncate">{value ? selectedLabel : `All ${label}s`}</span>
            <span className="ml-2 flex shrink-0 items-center gap-1">
              {value && (
                <span
                  role="button"
                  tabIndex={-1}
                  aria-label={`Clear ${label}`}
                  onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); choose(null); }}
                  className="cursor-pointer text-gray-500 transition-colors hover:text-white"
                >
                  <CloseIcon className="h-3 w-3" />
                </span>
              )}
              <ChevronDownIcon className={cx("h-4 w-4 text-gray-500 transition-transform", open && "rotate-180")} />
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={6}
          className="w-(--radix-popover-trigger-width) overflow-hidden rounded-lg border border-border-default bg-panel p-0 shadow-2xl"
        >
          <Command>
            <CommandInput placeholder={`Search ${label.toLowerCase()}s...`} className="text-white" />
            <CommandList className="max-h-48">
              <CommandEmpty className="px-3 py-3 text-center text-sm text-text-muted">No matches</CommandEmpty>
              <CommandGroup className="p-1">
                <CommandItem
                  value={`All ${label}s`}
                  onSelect={() => choose(null)}
                  className={cx(
                    "cursor-pointer rounded-md px-3 py-1.5 text-sm",
                    !value ? "bg-accent-teal/10 text-tint-teal" : "text-gray-300",
                  )}
                >
                  All {label}s
                </CommandItem>
                {options.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={`${option.label} ${option.value}`}
                    onSelect={() => choose(option.value)}
                    className={cx(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-1.5 text-sm",
                      value === option.value ? "bg-accent-teal/10 text-tint-teal" : "text-gray-300",
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    <span className="shrink-0 text-xs text-text-muted">({option.count})</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function PillGroup({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string | null) => void;
}) {
  return (
    <div>
      <span className="mb-2 block font-mono text-[11px] text-text-muted">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange(selected ? null : option.value)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-all duration-150 ${
                selected
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-border-strong bg-transparent text-text-secondary hover:border-white/30 hover:text-white"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TagModal({
  value,
  options,
  onChange,
  onClose,
}: {
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string | null) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((option) => option.label.toLowerCase().includes(q));
  }, [options, search]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-border-default bg-panel shadow-2xl">
        <div className="flex items-center justify-between border-b border-border-default px-6 py-4">
          <h2 className="text-lg font-bold text-white">Riftbound Tags</h2>
          <button onClick={onClose} className="p-1 text-gray-500 transition-colors hover:text-white">
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-6">
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tags..."
            className="w-full rounded-md border border-border-default bg-inset px-3 py-2 text-sm text-white outline-none transition focus:border-accent-pink"
          />
          <div className="flex flex-wrap gap-1.5">
            {filtered.map((option) => {
              const selected = value === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(selected ? null : option.value);
                    onClose();
                  }}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    selected
                      ? "border-primary bg-primary text-primary-fg"
                      : "border-border-strong bg-transparent text-text-secondary hover:border-white/30 hover:text-white"
                  }`}
                >
                  {option.label} <span className="text-text-muted">({option.count})</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function RiftboundCardGrid({
  cards,
  density,
  token,
  cardBasePath,
  priceLabel,
}: {
  cards: RiftboundCatalogCard[];
  density: Density;
  token: string;
  cardBasePath: string;
  priceLabel: string;
}) {
  const compact = density === "many" || density === "most";
  const imageSizes = compact
    ? "(max-width: 640px) 31vw, (max-width: 1024px) 22vw, 140px"
    : "(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 180px";

  if (cards.length === 0) {
    return (
      <div className="py-16 text-center text-gray-500">
        <p className="text-lg">No cards found</p>
        <p className="mt-2 text-sm">Try adjusting your search or filters</p>
      </div>
    );
  }

  return (
    <div className={`grid ${densityClasses[density]} gap-3`}>
      {cards.map((card) => (
        <div
          key={card.id}
          className="group relative overflow-hidden rounded-lg border border-border-default bg-panel transition hover:-translate-y-1"
        >
          <Link href={buildRiftboundCardHref(card, token, cardBasePath)} prefetch={false} className="block">
            <CardClickOverlay />
            <div className="relative aspect-[5/7] overflow-hidden bg-inset">
              <CardImage
                src={card.imageUrl}
                alt={card.name}
                width={250}
                height={350}
                sizes={imageSizes}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-signature" aria-hidden="true" />
            </div>
            {compact ? (
              <div className="flex items-center gap-1.5 px-2 py-1.5">
                <p className="min-w-0 truncate text-xs font-black text-white">{card.name}</p>
                {card.lowest_price != null ? (
                  <span className="ml-auto shrink-0 font-mono text-xs font-black text-tint-teal">
                    {formatPrice(card.lowest_price)}
                  </span>
                ) : card.rarity ? (
                  <span className="ml-auto shrink-0 text-[10px] font-bold text-gray-500">
                    {card.rarity}
                  </span>
                ) : null}
              </div>
            ) : (
              <div className="p-3">
                <h3 className="truncate text-sm font-bold text-white transition-colors group-hover:text-tint-teal">{card.name}</h3>
                <p className="mt-0.5 truncate text-xs text-gray-400">
                  {[card.setName ?? card.setId, card.collectorNumber ? `#${card.collectorNumber}` : null]
                    .filter(Boolean)
                    .join(" - ")}
                </p>
                {/* Wraps on narrow tiles so the price label stays on one line. */}
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {card.rarity && <Badge>{card.rarity}</Badge>}
                  {card.type && <Badge>{card.type}</Badge>}
                  {card.lowest_price != null ? (
                    <span className="ml-auto whitespace-nowrap font-display text-sm font-bold text-accent-teal">
                      {formatPrice(card.lowest_price)}
                      {storeCountLabel(card.store_count) && (
                        <span className="ml-1 font-sans text-[10px] font-bold text-text-muted">
                          · {storeCountLabel(card.store_count)}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="ml-auto whitespace-nowrap text-xs font-medium text-text-muted">{priceLabel}</span>
                  )}
                </div>
              </div>
            )}
          </Link>
        </div>
      ))}
    </div>
  );
}

function RiftboundCardTable({
  cards,
  token,
  cardBasePath,
  priceLabel,
}: {
  cards: RiftboundCatalogCard[];
  token: string;
  cardBasePath: string;
  priceLabel: string;
}) {
  if (cards.length === 0) {
    return (
      <div className="py-16 text-center text-gray-500">
        <p className="text-lg">No cards found</p>
        <p className="mt-2 text-sm">Try adjusting your search or filters</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border-default bg-panel">
      <table className="w-full text-sm">
        <thead className="border-b border-border-default bg-table-head text-xs font-semibold text-gray-500">
          <tr className="text-left">
            <th className="px-3 py-3">Name</th>
            <th className="px-2 py-3">Set</th>
            <th className="px-2 py-3 text-center">No.</th>
            <th className="px-2 py-3">Type</th>
            <th className="px-2 py-3">Rarity</th>
            <th className="px-2 py-3">Domain</th>
            <th className="px-2 py-3 text-center">Energy</th>
            <th className="px-2 py-3 text-center">Might</th>
            <th className="px-2 py-3 text-right">Prices</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((card) => (
            <tr
              key={card.id}
              className="border-b border-white/10 transition-colors hover:bg-white/[0.03]"
            >
              <td className="px-3 py-2.5">
                <Link
                  href={buildRiftboundCardHref(card, token, cardBasePath)}
                  prefetch={false}
                  className="font-bold text-white transition-colors hover:text-tint-teal"
                >
                  {card.name}
                </Link>
                <div className="mt-0.5 text-xs text-text-muted">{card.riftboundId}</div>
              </td>
              <td className="max-w-[180px] truncate px-2 py-2.5 text-gray-300">
                {card.setName ?? card.setId ?? "-"}
              </td>
              <td className="px-2 py-2.5 text-center text-gray-300">
                {card.collectorNumber ? `#${card.collectorNumber}` : "-"}
              </td>
              <td className="max-w-[180px] truncate px-2 py-2.5 text-gray-400">
                {[card.supertype, card.type].filter(Boolean).join(" ") || "-"}
              </td>
              <td className="px-2 py-2.5 text-gray-300">{card.rarity ?? "-"}</td>
              <td className="max-w-[180px] truncate px-2 py-2.5 text-gray-400">
                {card.domains.length ? card.domains.join(", ") : "-"}
              </td>
              <td className="px-2 py-2.5 text-center text-gray-300">
                {card.energy ?? "-"}
              </td>
              <td className="px-2 py-2.5 text-center text-gray-300">
                {card.might ?? "-"}
              </td>
              <td className="px-2 py-2.5 text-right">
                {card.lowest_price != null ? (
                  <span className="font-mono text-xs font-black text-tint-teal">
                    {formatPrice(card.lowest_price)}
                  </span>
                ) : (
                  <span className="text-xs font-bold text-gray-500">{priceLabel}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m19 9-7 7-7-7" />
    </svg>
  );
}

function Badge({ children }: { children: string }) {
  return (
    <span className="rounded bg-white/5 px-1.5 py-0.5 text-[11px] text-gray-300">
      {children}
    </span>
  );
}

function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  const pages: (number | "...")[] = [];

  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (page > 3) pages.push("...");
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) {
      pages.push(i);
    }
    if (page < totalPages - 2) pages.push("...");
    pages.push(totalPages);
  }

  return (
    <div className="mt-8 flex items-center justify-center gap-2">
      {page > 1 && (
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          className="rounded-lg border border-border-default bg-control px-3 py-1 text-xs font-semibold text-gray-300 transition hover:border-white/30 hover:text-white"
        >
          Prev
        </button>
      )}

      {pages.map((item, index) =>
        item === "..." ? (
          <span key={`ellipsis-${index}`} className="px-2 font-mono text-text-muted">
            ...
          </span>
        ) : (
          <button
            key={item}
            type="button"
            onClick={() => onPage(item)}
            className={`rounded px-3 py-1 transition ${
              item === page ? "bg-control-hover text-white" : "text-text-muted hover:bg-white/5 hover:text-white"
            }`}
          >
            {item}
          </button>
        )
      )}

      {page < totalPages && (
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          className="rounded-lg border border-border-default bg-control px-3 py-1 text-xs font-semibold text-gray-300 transition hover:border-white/30 hover:text-white"
        >
          Next
        </button>
      )}
    </div>
  );
}

function CardSkeletonGrid({ density }: { density: Density }) {
  return (
    <div className={`grid ${densityClasses[density]} gap-3`}>
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-lg border border-border-default bg-panel">
          <div className="aspect-[5/7] animate-pulse bg-white/10" />
          <div className="space-y-2 p-3">
            <div className="h-4 animate-pulse rounded bg-white/10" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-white/10" />
            <div className="h-6 animate-pulse rounded bg-white/10" />
          </div>
        </div>
      ))}
    </div>
  );
}

function CardTableSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-border-default">
      <div className="border-b border-white/10 bg-panel px-3 py-3">
        <div className="h-4 w-40 animate-pulse rounded bg-white/10" />
      </div>
      {Array.from({ length: 10 }, (_, index) => (
        <div
          key={index}
          className="grid grid-cols-[minmax(180px,1fr)_120px_80px_120px_100px] gap-3 border-b border-white/10 px-3 py-3"
        >
          <div className="h-4 animate-pulse rounded bg-white/10" />
          <div className="h-4 animate-pulse rounded bg-white/10" />
          <div className="h-4 animate-pulse rounded bg-white/10" />
          <div className="h-4 animate-pulse rounded bg-white/10" />
          <div className="h-4 animate-pulse rounded bg-white/10" />
        </div>
      ))}
    </div>
  );
}

function readDensity(value: string | null): Density {
  if (value === "few" || value === "many" || value === "most") return value;
  return "regular";
}

function readView(value: string | null): View {
  return value === "table" ? "table" : "grid";
}

function formatLabel(key: string): string {
  const map: Record<string, string> = {
    q: "Search",
    set: "Set",
    rarity: "Rarity",
    type: "Type",
    domain: "Domain",
    tag: "Tag",
  };
  return map[key] ?? key;
}

function displayValue(key: FilterKey, value: string, options: RiftboundFilterOptions): string {
  if (key === "set") return options.sets.find((option) => option.value === value)?.label ?? value;
  if (key === "tag") return options.tags.find((option) => option.value === value)?.label ?? value;
  return value;
}

function buildRiftboundCardHref(card: RiftboundCatalogCard, token: string, cardBasePath: string) {
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  const query = params.toString();
  return `${cardBasePath}/${encodeURIComponent(card.riftboundId)}${query ? `?${query}` : ""}`;
}
