import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";
import { NEWEST_SET_SORT, compareNewestSet, releaseDateMap } from "@/lib/newest-set-sort";

const TCGDEX_BASE_URL = "https://api.tcgdex.net/v2/en";

const SNAPSHOT_PATH = path.join(
  process.cwd(),
  "src",
  "data",
  "pokemon-catalog-snapshot.json",
);

// Tiny companion file (counts + a few sample cards) written by
// the pipeline's catalog builder. Lets the homepage / games / landing pages
// show catalog stats without parsing the multi-MB snapshot.
const META_PATH = path.join(
  process.cwd(),
  "src",
  "data",
  "pokemon-catalog-meta.json",
);

// The snapshot is a few MB of JSON, so we never `import` it (that would bundle
// it into the server build at compile time). Instead we read+parse from disk on
// the first call and cache the parsed result per-worker.
let snapshotCache: PokemonCatalog | null = null;
let snapshotCachePromise: Promise<PokemonCatalog> | null = null;
const sortedCatalogCache = new WeakMap<PokemonCatalog, Map<string, PokemonCatalogCard[]>>();
const releaseDateCache = new WeakMap<PokemonCatalog, Map<string, string>>();
const NO_RELEASE_DATES = new Map<string, string>();

function releaseDatesFor(catalog: PokemonCatalog): Map<string, string> {
  let map = releaseDateCache.get(catalog);
  if (!map) {
    map = releaseDateMap(catalog.sets, (s) => s.code, (s) => s.releaseDate);
    releaseDateCache.set(catalog, map);
  }
  return map;
}
const catalogIndexCache = new WeakMap<PokemonCatalog, PokemonCatalogIndex>();
const searchTextCache = new WeakMap<PokemonCatalogCard, string>();

/** Max wait for the per-card live lookup on detail pages. */
const LIVE_CARD_TIMEOUT_MS = 4000;

export interface PokemonCatalogCard {
  id: string;              // TCGdex id, e.g. "swsh3-136"
  localId: string;         // collector number within the set
  name: string;
  setId: string;
  setName: string;
  series: string;
  imageUrl: string | null;
  rarity: string | null;
  supertype: string | null; // Pokemon | Trainer | Energy
  types: string[];
  hp: number | null;
  lowest_price?: number | null;
  // Stores with a Near Mint copy in stock (grid tiles: "NM CA$0.35 · 3 stores").
  store_count?: number | null;
}

export interface PokemonCatalogSet {
  code: string;
  name: string;
  series: string;
  releaseDate: string | null;
  cardCount: number;
}

export interface PokemonFilterOptions {
  sets: { value: string; label: string; count: number }[];
  series: { value: string; label: string; count: number }[];
  rarities: { value: string; label: string; count: number }[];
  types: { value: string; label: string; count: number }[];
  supertypes: { value: string; label: string; count: number }[];
}

export interface PokemonCatalog {
  source: string;
  generatedAt: string;
  cards: PokemonCatalogCard[];
  sets: PokemonCatalogSet[];
  options: PokemonFilterOptions;
}

export interface PokemonBrowseParams {
  query?: string;
  set?: string;
  series?: string;
  rarity?: string;
  type?: string;
  supertype?: string;
  sort?: string;
  /** When true, only show cards with at least one in-stock listing. */
  inStock?: boolean;
  page?: number;
  pageSize?: number;
}

export interface PokemonBrowseResult {
  cards: PokemonCatalogCard[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  source: string;
  generatedAt: string;
  options: PokemonFilterOptions;
}

export interface PokemonContentResult {
  ok: boolean;
  source: string;
  message: string | null;
  cardCount: number;
  setCount: number;
  sampleCards: PokemonCatalogCard[];
  sampleSets: PokemonCatalogSet[];
}

interface PokemonCatalogIndex {
  byId: Map<string, PokemonCatalogCard>;
  bySlug: Map<string, PokemonCatalogCard>;
  byName: Map<string, PokemonCatalogCard[]>;
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Returns the full Pokémon catalog from the bundled TCGdex snapshot. TCGdex has
 * no single "give me everything" endpoint, so the snapshot (built weekly by
 * the pipeline's catalog builder) holds the lightweight per-card data and the
 * detail page enriches a single card live via {@link fetchTcgdexCardLive}.
 */
export async function fetchPokemonCatalog(): Promise<PokemonCatalog> {
  if (snapshotCache) return snapshotCache;
  snapshotCachePromise ??= loadPokemonCatalogSnapshot().catch((error) => {
    snapshotCachePromise = null;
    throw error;
  });
  return snapshotCachePromise;
}

async function loadPokemonCatalogSnapshot(): Promise<PokemonCatalog> {
  const raw = await fs.readFile(SNAPSHOT_PATH, "utf-8");
  const parsed = JSON.parse(raw) as {
    source?: string;
    generatedAt?: string;
    cards?: Partial<PokemonCatalogCard>[];
    sets?: Partial<PokemonCatalogSet>[];
    options?: PokemonFilterOptions;
  };

  const cards = (parsed.cards ?? []).map(normalizeCard);
  const sets = (parsed.sets ?? []).map(normalizeSet);

  const catalog: PokemonCatalog = {
    source: parsed.source ?? "TCGdex sets snapshot",
    generatedAt: parsed.generatedAt ?? new Date().toISOString(),
    cards,
    sets,
    options: parsed.options ?? buildFilterOptions(cards, sets),
  };
  snapshotCache = catalog;
  return catalog;
}

interface PokemonCatalogMeta {
  source: string;
  generatedAt: string;
  cardCount: number;
  setCount: number;
  sampleCards: PokemonCatalogCard[];
  sampleSets: PokemonCatalogSet[];
}

let metaCache: PokemonCatalogMeta | null = null;

async function loadPokemonCatalogMeta(): Promise<PokemonCatalogMeta | null> {
  if (metaCache) return metaCache;
  try {
    const raw = await fs.readFile(META_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<PokemonCatalogMeta> & {
      sampleCards?: Partial<PokemonCatalogCard>[];
      sampleSets?: Partial<PokemonCatalogSet>[];
    };
    const cardCount = Number(parsed.cardCount) || 0;
    if (cardCount <= 0) return null;

    metaCache = {
      source: parsed.source ?? "TCGdex sets snapshot",
      generatedAt: parsed.generatedAt ?? "",
      cardCount,
      setCount: Number(parsed.setCount) || 0,
      sampleCards: (parsed.sampleCards ?? []).map(normalizeCard),
      sampleSets: (parsed.sampleSets ?? []).map(normalizeSet),
    };
    return metaCache;
  } catch {
    // Meta file missing (older snapshot build) — caller falls back to the
    // full catalog.
    return null;
  }
}

export async function fetchPokemonContentSummary(): Promise<PokemonContentResult> {
  // Prefer the meta companion file — same numbers, none of the snapshot parse.
  const meta = await loadPokemonCatalogMeta();
  if (meta) {
    return {
      ok: true,
      source: meta.source,
      message: null,
      cardCount: meta.cardCount,
      setCount: meta.setCount,
      sampleCards: meta.sampleCards,
      sampleSets: meta.sampleSets,
    };
  }

  try {
    const catalog = await fetchPokemonCatalog();
    return {
      ok: true,
      source: catalog.source,
      message: null,
      cardCount: catalog.cards.length,
      setCount: catalog.sets.length,
      sampleCards: catalog.cards.slice(0, 12),
      sampleSets: catalog.sets.slice(0, 8),
    };
  } catch (error) {
    return {
      ok: false,
      source: "TCGdex snapshot",
      message: error instanceof Error ? error.message : "Pokémon catalog unavailable.",
      cardCount: 0,
      setCount: 0,
      sampleCards: [],
      sampleSets: [],
    };
  }
}

export function browsePokemonCatalog(
  catalog: PokemonCatalog,
  params: PokemonBrowseParams,
  lowestPrices?: Map<string, number>,
): PokemonBrowseResult {
  const pageSize = clampNumber(params.pageSize, 24, 1, 60);
  const page = clampNumber(params.page, 1, 1, 10_000);
  let cards = catalog.cards;

  const query = params.query?.trim().toLowerCase();
  if (query) {
    cards = cards.filter((card) => getPokemonSearchText(card).includes(query));
  }

  cards = filterExact(cards, params.set, (card) => card.setId);
  cards = filterExact(cards, params.series, (card) => card.series);
  cards = filterExact(cards, params.rarity, (card) => card.rarity);
  cards = filterExact(cards, params.supertype, (card) => card.supertype);
  cards = filterType(cards, params.type);
  cards = filterInStock(cards, params.inStock, lowestPrices);

  const hasFilters = Boolean(
    query ||
    params.set ||
    params.series ||
    params.rarity ||
    params.supertype ||
    params.type ||
    params.inStock,
  );
  cards = hasFilters
    ? sortCards(cards, params.sort, lowestPrices, releaseDatesFor(catalog))
    : getSortedCatalogCards(catalog, params.sort, lowestPrices);

  const total = cards.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    cards: cards.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
    source: catalog.source,
    generatedAt: catalog.generatedAt,
    options: catalog.options,
  };
}

export function findPokemonCard(
  catalog: PokemonCatalog,
  idOrSlug: string,
): PokemonCatalogCard | null {
  const decoded = decodeURIComponent(idOrSlug).trim().toLowerCase();
  if (!decoded) return null;

  const index = getPokemonCatalogIndex(catalog);
  return index.byId.get(decoded) ?? index.bySlug.get(decoded) ?? null;
}

/**
 * Pokémon has no stable "oracle id" linking reprints, so related printings are
 * grouped by card name (a card with the same name in other sets).
 */
export function findRelatedPokemonPrintings(
  catalog: PokemonCatalog,
  card: PokemonCatalogCard,
): PokemonCatalogCard[] {
  const name = card.name.trim().toLowerCase();
  if (!name) return [];
  const related = getPokemonCatalogIndex(catalog).byName.get(name) ?? [];
  return related.filter((candidate) => candidate.id !== card.id).slice(0, 12);
}

/**
 * Live TCGdex card fetch by id — used by the detail page to get rarity, types,
 * HP, attacks, illustrator, legality and reference pricing that we strip from
 * the snapshot to keep it small. 24 h cache via Next's fetch cache.
 */
export async function fetchTcgdexCardLive(id: string): Promise<TcgdexLiveCard | null> {
  try {
    const response = await fetch(`${TCGDEX_BASE_URL}/cards/${encodeURIComponent(id)}`, {
      headers: {
        "User-Agent": "PriceCompareBot/0.1 (pokemon detail)",
        Accept: "application/json",
      },
      next: { revalidate: 60 * 60 * 24 },
      // A hanging upstream must not hold the card page until the function
      // times out (seen 2026-12-06: 12-26 s then 500). On timeout the page
      // renders from the catalog snapshot without the live rules text.
      signal: AbortSignal.timeout(LIVE_CARD_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as TcgdexLiveCard;
  } catch {
    return null;
  }
}

export interface TcgdexLiveCard {
  id: string;
  name: string;
  category?: string;       // Pokemon | Trainer | Energy
  rarity?: string;
  illustrator?: string;
  image?: string;
  hp?: number;
  types?: string[];
  stage?: string;
  evolveFrom?: string;
  description?: string;
  regulationMark?: string;
  attacks?: Array<{ cost?: string[]; name?: string; effect?: string; damage?: number | string }>;
  weaknesses?: Array<{ type?: string; value?: string }>;
  resistances?: Array<{ type?: string; value?: string }>;
  retreat?: number;
  variants?: { firstEdition?: boolean; holo?: boolean; normal?: boolean; reverse?: boolean; wPromo?: boolean };
  legal?: { standard?: boolean; expanded?: boolean };
  set?: { id?: string; name?: string };
  pricing?: {
    tcgplayer?: Record<string, unknown> & { unit?: string };
    cardmarket?: Record<string, unknown> & { unit?: string };
  };
}

// ── Internal helpers ───────────────────────────────────────────────────────

function normalizeCard(raw: Partial<PokemonCatalogCard>): PokemonCatalogCard {
  return {
    id: raw.id ?? "",
    localId: String(raw.localId ?? ""),
    name: raw.name ?? "",
    setId: raw.setId ?? "",
    setName: raw.setName ?? "",
    series: raw.series ?? "",
    imageUrl: raw.imageUrl ?? null,
    rarity: raw.rarity ?? null,
    supertype: raw.supertype ?? null,
    types: Array.isArray(raw.types) ? raw.types : [],
    hp: typeof raw.hp === "number" ? raw.hp : null,
  };
}

function normalizeSet(raw: Partial<PokemonCatalogSet>): PokemonCatalogSet {
  return {
    code: raw.code ?? "",
    name: raw.name ?? "",
    series: raw.series ?? "",
    releaseDate: raw.releaseDate ?? null,
    cardCount: typeof raw.cardCount === "number" ? raw.cardCount : 0,
  };
}

function getPokemonCatalogIndex(catalog: PokemonCatalog): PokemonCatalogIndex {
  const cached = catalogIndexCache.get(catalog);
  if (cached) return cached;

  const index: PokemonCatalogIndex = {
    byId: new Map(),
    bySlug: new Map(),
    byName: new Map(),
  };

  for (const card of catalog.cards) {
    index.byId.set(card.id.toLowerCase(), card);

    const slug = buildPokemonSlug(card);
    if (slug && !index.bySlug.has(slug)) index.bySlug.set(slug, card);

    const name = card.name.trim().toLowerCase();
    if (name) {
      const related = index.byName.get(name);
      if (related) related.push(card);
      else index.byName.set(name, [card]);
    }
  }

  catalogIndexCache.set(catalog, index);
  return index;
}

function buildPokemonSlug(card: PokemonCatalogCard): string | null {
  if (!card.setId || !card.localId) return null;
  return `${card.setId.toLowerCase()}-${card.localId.toLowerCase()}`;
}

function getPokemonSearchText(card: PokemonCatalogCard) {
  const cached = searchTextCache.get(card);
  if (cached) return cached;

  const text = [
    card.name,
    card.setName,
    card.setId,
    card.series,
    card.localId,
    card.setId && card.localId ? `${card.setId}-${card.localId}` : null,
    card.supertype,
    card.rarity,
    ...card.types,
  ].filter(Boolean).join(" ").toLowerCase();

  searchTextCache.set(card, text);
  return text;
}

function buildFilterOptions(
  cards: PokemonCatalogCard[],
  sets: PokemonCatalogSet[],
): PokemonFilterOptions {
  const setCounts = countValues(cards.map((card) => card.setId));
  const seriesCounts = countValues(cards.map((card) => card.series));

  return {
    sets: sets
      .map((set) => ({
        value: set.code,
        label: set.name,
        count: setCounts.get(set.code) ?? set.cardCount,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    series: Array.from(seriesCounts.entries())
      .map(([value, count]) => ({ value, label: value, count }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    rarities: buildCountedOptions(cards.map((card) => card.rarity), (v) => v),
    types: buildCountedOptions(cards.flatMap((card) => card.types), (v) => v),
    supertypes: buildCountedOptions(cards.map((card) => card.supertype), (v) => v),
  };
}

function buildCountedOptions(
  values: Array<string | null | undefined>,
  formatLabel: (value: string) => string,
) {
  const counts = countValues(values);
  return Array.from(counts.entries())
    .map(([value, count]) => ({ value, label: formatLabel(value), count }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function countValues(values: Array<string | null | undefined>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (!value) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function filterExact(
  cards: PokemonCatalogCard[],
  value: string | undefined,
  read: (card: PokemonCatalogCard) => string | null,
) {
  if (!value) return cards;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return cards;
  return cards.filter((card) => (read(card) ?? "").toLowerCase() === normalized);
}

function filterType(cards: PokemonCatalogCard[], value: string | undefined) {
  if (!value) return cards;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return cards;
  return cards.filter((card) =>
    card.types.some((type) => type.toLowerCase() === normalized),
  );
}

// Hides cards with no in-stock listing when `inStock` is set. A card counts as
// in stock when the lowest-price map (keyed by lowercased TCGdex id) has an
// entry for it. When no price data is available the filter is a no-op so the
// grid doesn't appear empty.
function filterInStock(
  cards: PokemonCatalogCard[],
  inStock: boolean | undefined,
  lowestPrices: Map<string, number> | undefined,
) {
  if (!inStock) return cards;
  if (!lowestPrices || lowestPrices.size === 0) return cards;
  return cards.filter((card) => lowestPrices.has(card.id.toLowerCase()));
}

function sortCards(
  cards: PokemonCatalogCard[],
  sort = NEWEST_SET_SORT,
  lowestPrices?: Map<string, number>,
  released: Map<string, string> = NO_RELEASE_DATES,
): PokemonCatalogCard[] {
  const sorted = [...cards];
  const priceOf = (card: PokemonCatalogCard) =>
    lowestPrices?.get(card.id.toLowerCase()) ?? null;
  sorted.sort((a, b) => {
    if (sort === NEWEST_SET_SORT) {
      return compareNewestSet(a, b, (c) => c.setId, released, compareSetThenNumber);
    }
    if (sort === "name_desc") return b.name.localeCompare(a.name);
    if (sort === "set_asc") return compareSetThenNumber(a, b);
    if (sort === "set_desc") return compareSetThenNumber(b, a);
    if (sort === "price_asc" || sort === "price_desc") {
      const ax = priceOf(a);
      const bx = priceOf(b);
      if (ax === null && bx === null) return a.name.localeCompare(b.name);
      if (ax === null) return 1;
      if (bx === null) return -1;
      const diff = sort === "price_asc" ? ax - bx : bx - ax;
      return diff || a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });
  return sorted;
}

function getSortedCatalogCards(
  catalog: PokemonCatalog,
  sort = NEWEST_SET_SORT,
  lowestPrices?: Map<string, number>,
): PokemonCatalogCard[] {
  if (sort === "price_asc" || sort === "price_desc") {
    return sortCards(catalog.cards, sort, lowestPrices);
  }

  let cachedSorts = sortedCatalogCache.get(catalog);
  if (!cachedSorts) {
    cachedSorts = new Map();
    sortedCatalogCache.set(catalog, cachedSorts);
  }

  const key = sort || NEWEST_SET_SORT;
  let sorted = cachedSorts.get(key);
  if (!sorted) {
    sorted = sortCards(catalog.cards, key, lowestPrices, releaseDatesFor(catalog));
    cachedSorts.set(key, sorted);
  }

  return sorted;
}

function compareSetThenNumber(a: PokemonCatalogCard, b: PokemonCatalogCard): number {
  const setDiff = a.setId.localeCompare(b.setId);
  if (setDiff !== 0) return setDiff;
  const an = parseInt(a.localId, 10);
  const bn = parseInt(b.localId, 10);
  if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn;
  return a.localId.localeCompare(b.localId);
}

function clampNumber(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}
