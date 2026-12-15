import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";
import { NEWEST_SET_SORT, compareNewestSet, releaseDateMap } from "@/lib/newest-set-sort";

const SCRYFALL_BASE_URL = "https://api.scryfall.com";

const SNAPSHOT_PATH = path.join(
  process.cwd(),
  "src",
  "data",
  "magic-catalog-snapshot.json",
);

// Tiny companion file (counts + a few sample cards) written by
// the pipeline's catalog builder. Lets the homepage / games / landing pages
// show catalog stats without paying the ~51 MB snapshot read+parse.
const META_PATH = path.join(
  process.cwd(),
  "src",
  "data",
  "magic-catalog-meta.json",
);

// The snapshot is ~51 MB JSON (one entry per printing, from Scryfall
// default_cards), so we never `import` it (that would bundle it into the server
// build at compile time). Instead we read+parse from disk on the first call and
// cache the parsed result per-worker.
let snapshotCache: MagicCatalog | null = null;
let snapshotCachePromise: Promise<MagicCatalog> | null = null;
const sortedCatalogCache = new WeakMap<MagicCatalog, Map<string, MagicCatalogCard[]>>();
const releaseDateCache = new WeakMap<MagicCatalog, Map<string, string>>();
const NO_RELEASE_DATES = new Map<string, string>();

function releaseDatesFor(catalog: MagicCatalog): Map<string, string> {
  let map = releaseDateCache.get(catalog);
  if (!map) {
    map = releaseDateMap(catalog.sets, (s) => s.code, (s) => s.releasedAt);
    releaseDateCache.set(catalog, map);
  }
  return map;
}
const catalogIndexCache = new WeakMap<MagicCatalog, MagicCatalogIndex>();
const searchTextCache = new WeakMap<MagicCatalogCard, string>();

/** Max wait for the per-card live lookup on detail pages. */
const LIVE_CARD_TIMEOUT_MS = 4000;

export interface MagicCatalogCard {
  id: string;              // Scryfall UUID
  oracleId: string | null; // groups multiple printings of the same card
  name: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  manaCost: string | null;
  cmc: number | null;
  typeLine: string | null;
  colors: string[];        // W / U / B / R / G
  colorIdentity: string[];
  rarity: string | null;   // common / uncommon / rare / mythic / special / bonus
  imageUrl: string | null;
  legalities: Partial<Record<"standard" | "modern" | "pioneer" | "commander", string>>;
  tcgplayerId: number | null;
  cardmarketId: number | null;
  artist: string | null;
  layout: string | null;
  hasMultipleFaces: boolean;
  lowest_price?: number | null;
  // Stores with a Near Mint copy in stock (grid tiles: "NM CA$0.35 · 3 stores").
  store_count?: number | null;
}

export interface MagicCatalogSet {
  code: string;
  name: string;
  cardCount: number;
  releasedAt?: string | null; // Scryfall released_at (YYYY-MM-DD); older snapshots lack it
}

export interface MagicFilterOptions {
  sets: { value: string; label: string; count: number }[];
  rarities: { value: string; label: string; count: number }[];
  colors: { value: string; label: string; count: number }[];
  types: { value: string; label: string; count: number }[];
  formats: { value: string; label: string; count: number }[];
}

export interface MagicCatalog {
  source: string;
  generatedAt: string;
  cards: MagicCatalogCard[];
  sets: MagicCatalogSet[];
  options: MagicFilterOptions;
}

export interface MagicBrowseParams {
  query?: string;
  set?: string;
  rarity?: string;
  color?: string;
  type?: string;
  format?: string;
  sort?: string;
  /** When true, only show cards with at least one in-stock listing. */
  inStock?: boolean;
  page?: number;
  pageSize?: number;
}

export interface MagicBrowseResult {
  cards: MagicCatalogCard[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  source: string;
  generatedAt: string;
  options: MagicFilterOptions;
}

export interface MagicContentResult {
  ok: boolean;
  source: string;
  message: string | null;
  cardCount: number;
  setCount: number;
  sampleCards: MagicCatalogCard[];
  sampleSets: MagicCatalogSet[];
}

const COLOR_LABELS: Record<string, string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
  C: "Colorless",
};

const FORMAT_LABELS = {
  standard: "Standard",
  modern: "Modern",
  pioneer: "Pioneer",
  commander: "Commander",
} as const;

type FormatKey = keyof typeof FORMAT_LABELS;

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Returns the full Magic catalog. Prefers the local snapshot (~19 MB, bundled
 * with the deployment) because Scryfall doesn't have a single-request "give me
 * everything" endpoint — fetching ~30k cards via paginated search would take
 * dozens of requests and a long time.
 *
 * The snapshot is refreshed weekly by the `sync-magic-catalog.yml` workflow.
 */
export async function fetchMagicCatalog(): Promise<MagicCatalog> {
  if (snapshotCache) return snapshotCache;
  snapshotCachePromise ??= loadMagicCatalogSnapshot().catch((error) => {
    snapshotCachePromise = null;
    throw error;
  });
  return snapshotCachePromise;
}

interface MagicCatalogIndex {
  byId: Map<string, MagicCatalogCard>;
  bySlug: Map<string, MagicCatalogCard>;
  byOracleId: Map<string, MagicCatalogCard[]>;
}

async function loadMagicCatalogSnapshot(): Promise<MagicCatalog> {
  const raw = await fs.readFile(SNAPSHOT_PATH, "utf-8");
  const parsed = JSON.parse(raw) as {
    source?: string;
    generatedAt?: string;
    cards?: Partial<MagicCatalogCard>[];
    sets?: MagicCatalogSet[];
    options?: MagicFilterOptions;
  };

  const cards = (parsed.cards ?? []).map(normalizeCard);
  const sets = parsed.sets ?? [];

  const catalog: MagicCatalog = {
    source: parsed.source ?? "Scryfall oracle_cards bundled snapshot",
    generatedAt: parsed.generatedAt ?? new Date().toISOString(),
    cards,
    sets,
    // Prefer the precomputed options shipped in the snapshot (built by
    // the pipeline's catalog builder). Fall back to runtime computation for
    // older snapshots that pre-date the precompute change.
    options: parsed.options ?? buildFilterOptions(cards, sets),
  };
  snapshotCache = catalog;
  return catalog;
}

interface MagicCatalogMeta {
  source: string;
  generatedAt: string;
  cardCount: number;
  setCount: number;
  sampleCards: MagicCatalogCard[];
  sampleSets: MagicCatalogSet[];
}

let metaCache: MagicCatalogMeta | null = null;

async function loadMagicCatalogMeta(): Promise<MagicCatalogMeta | null> {
  if (metaCache) return metaCache;
  try {
    const raw = await fs.readFile(META_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<MagicCatalogMeta> & {
      sampleCards?: Partial<MagicCatalogCard>[];
    };
    const cardCount = Number(parsed.cardCount) || 0;
    if (cardCount <= 0) return null;

    metaCache = {
      source: parsed.source ?? "Scryfall oracle_cards bundled snapshot",
      generatedAt: parsed.generatedAt ?? "",
      cardCount,
      setCount: Number(parsed.setCount) || 0,
      sampleCards: (parsed.sampleCards ?? []).map(normalizeCard),
      sampleSets: parsed.sampleSets ?? [],
    };
    return metaCache;
  } catch {
    // Meta file missing (older snapshot build) — caller falls back to the
    // full catalog.
    return null;
  }
}

export async function fetchMagicContentSummary(): Promise<MagicContentResult> {
  // Prefer the meta companion file — same numbers, none of the 51 MB parse.
  const meta = await loadMagicCatalogMeta();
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
    const catalog = await fetchMagicCatalog();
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
      source: "Scryfall snapshot",
      message: error instanceof Error ? error.message : "Magic catalog unavailable.",
      cardCount: 0,
      setCount: 0,
      sampleCards: [],
      sampleSets: [],
    };
  }
}

export function browseMagicCatalog(
  catalog: MagicCatalog,
  params: MagicBrowseParams,
  lowestPrices?: Map<string, number>,
): MagicBrowseResult {
  const pageSize = clampNumber(params.pageSize, 24, 1, 60);
  const page = clampNumber(params.page, 1, 1, 10_000);
  let cards = catalog.cards;

  const query = params.query?.trim().toLowerCase();
  if (query) {
    cards = cards.filter((card) => getMagicSearchText(card).includes(query));
  }

  cards = filterExact(cards, params.set, (card) => card.setCode);
  cards = filterExact(cards, params.rarity, (card) => card.rarity);
  cards = filterColor(cards, params.color);
  cards = filterTypeLine(cards, params.type);
  cards = filterFormatLegal(cards, params.format);
  cards = filterInStock(cards, params.inStock, lowestPrices);

  const hasFilters = Boolean(
    query ||
    params.set ||
    params.rarity ||
    params.color ||
    params.type ||
    params.format ||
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

export function findMagicCard(
  catalog: MagicCatalog,
  idOrSlug: string,
): MagicCatalogCard | null {
  const decoded = decodeURIComponent(idOrSlug).trim().toLowerCase();
  if (!decoded) return null;

  const index = getMagicCatalogIndex(catalog);
  return index.byId.get(decoded) ?? index.bySlug.get(decoded) ?? null;
}

export function findRelatedMagicPrintings(
  catalog: MagicCatalog,
  card: MagicCatalogCard,
): MagicCatalogCard[] {
  if (!card.oracleId) return [];
  const related = getMagicCatalogIndex(catalog).byOracleId.get(card.oracleId.toLowerCase()) ?? [];
  return related.filter((candidate) => candidate.id !== card.id).slice(0, 12);
}

/**
 * Live Scryfall card fetch by UUID — used by the detail page to get oracleText,
 * flavorText, and per-face data that we strip from the snapshot to save space.
 * 24 h cache via Next's fetch cache.
 */
export async function fetchScryfallCardLive(id: string): Promise<ScryfallLiveCard | null> {
  try {
    const response = await fetch(`${SCRYFALL_BASE_URL}/cards/${encodeURIComponent(id)}`, {
      headers: {
        "User-Agent": "PriceCompareMagic/0.1",
        Accept: "application/json",
      },
      next: { revalidate: 60 * 60 * 24 },
      // A hanging upstream must not hold the card page until the function
      // times out (seen 2026-12-06: 12-26 s then 500). On timeout the page
      // renders from the catalog snapshot without the live rules text.
      signal: AbortSignal.timeout(LIVE_CARD_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as ScryfallLiveCard;
  } catch {
    return null;
  }
}

export interface ScryfallLiveCard {
  id: string;
  name: string;
  oracle_text?: string;
  flavor_text?: string;
  card_faces?: Array<{
    name: string;
    mana_cost?: string;
    type_line?: string;
    oracle_text?: string;
    flavor_text?: string;
    image_uris?: { normal?: string; large?: string };
    colors?: string[];
  }>;
}

// ── Internal helpers ───────────────────────────────────────────────────────

function normalizeCard(raw: Partial<MagicCatalogCard>): MagicCatalogCard {
  return {
    id: raw.id ?? "",
    oracleId: raw.oracleId ?? null,
    name: raw.name ?? "",
    setCode: (raw.setCode ?? "").toUpperCase(),
    setName: raw.setName ?? "",
    collectorNumber: raw.collectorNumber ?? "",
    manaCost: raw.manaCost ?? null,
    cmc: typeof raw.cmc === "number" ? raw.cmc : null,
    typeLine: raw.typeLine ?? null,
    colors: Array.isArray(raw.colors) ? raw.colors : [],
    colorIdentity: Array.isArray(raw.colorIdentity) ? raw.colorIdentity : [],
    rarity: raw.rarity ?? null,
    imageUrl: raw.imageUrl ?? null,
    legalities: raw.legalities ?? {},
    tcgplayerId: typeof raw.tcgplayerId === "number" ? raw.tcgplayerId : null,
    cardmarketId: typeof raw.cardmarketId === "number" ? raw.cardmarketId : null,
    artist: raw.artist ?? null,
    layout: raw.layout ?? null,
    hasMultipleFaces: raw.hasMultipleFaces ?? false,
  };
}

function getMagicCatalogIndex(catalog: MagicCatalog): MagicCatalogIndex {
  const cached = catalogIndexCache.get(catalog);
  if (cached) return cached;

  const index: MagicCatalogIndex = {
    byId: new Map(),
    bySlug: new Map(),
    byOracleId: new Map(),
  };

  for (const card of catalog.cards) {
    index.byId.set(card.id.toLowerCase(), card);

    const slug = buildMagicSlug(card);
    if (slug && !index.bySlug.has(slug)) index.bySlug.set(slug, card);

    if (card.oracleId) {
      const oracleId = card.oracleId.toLowerCase();
      const related = index.byOracleId.get(oracleId);
      if (related) related.push(card);
      else index.byOracleId.set(oracleId, [card]);
    }
  }

  catalogIndexCache.set(catalog, index);
  return index;
}

function buildMagicSlug(card: MagicCatalogCard): string | null {
  if (!card.setCode || !card.collectorNumber) return null;
  return `${card.setCode.toLowerCase()}-${card.collectorNumber.toLowerCase()}`;
}

function getMagicSearchText(card: MagicCatalogCard) {
  const cached = searchTextCache.get(card);
  if (cached) return cached;

  const text = [
    card.name,
    card.setName,
    card.setCode,
    card.collectorNumber,
    card.setCode && card.collectorNumber ? `${card.setCode}-${card.collectorNumber}` : null,
    card.typeLine,
    card.artist,
    ...card.colors,
    ...card.colorIdentity,
  ].filter(Boolean).join(" ").toLowerCase();

  searchTextCache.set(card, text);
  return text;
}

function buildFilterOptions(
  cards: MagicCatalogCard[],
  sets: MagicCatalogSet[],
): MagicFilterOptions {
  const setCounts = countValues(cards.map((card) => card.setCode));
  const colorCounts = new Map<string, number>();
  for (const card of cards) {
    const symbols = card.colors.length ? card.colors : ["C"];
    for (const symbol of symbols) {
      colorCounts.set(symbol, (colorCounts.get(symbol) ?? 0) + 1);
    }
  }

  const formatCounts = new Map<FormatKey, number>();
  for (const card of cards) {
    for (const key of Object.keys(FORMAT_LABELS) as FormatKey[]) {
      if (card.legalities[key] === "legal") {
        formatCounts.set(key, (formatCounts.get(key) ?? 0) + 1);
      }
    }
  }

  return {
    sets: sets
      .map((set) => ({
        value: set.code,
        label: set.name,
        count: setCounts.get(set.code) ?? set.cardCount,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    rarities: buildCountedOptions(
      cards.map((card) => card.rarity),
      capitalize,
    ),
    colors: ["W", "U", "B", "R", "G", "C"]
      .filter((symbol) => colorCounts.has(symbol))
      .map((symbol) => ({
        value: symbol,
        label: COLOR_LABELS[symbol] ?? symbol,
        count: colorCounts.get(symbol) ?? 0,
      })),
    types: buildCountedOptions(
      cards.map((card) => extractPrimaryType(card.typeLine)),
      (value) => value,
    ).slice(0, 24),
    formats: (Object.keys(FORMAT_LABELS) as FormatKey[])
      .filter((key) => (formatCounts.get(key) ?? 0) > 0)
      .map((key) => ({
        value: key,
        label: FORMAT_LABELS[key],
        count: formatCounts.get(key) ?? 0,
      })),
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
  cards: MagicCatalogCard[],
  value: string | undefined,
  read: (card: MagicCatalogCard) => string | null,
) {
  if (!value) return cards;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return cards;
  return cards.filter((card) => (read(card) ?? "").toLowerCase() === normalized);
}

// Color filter supports multi-select combinations. The `value` may list several
// symbols (e.g. "W,B" or "WUBRG"); a card matches only when its colours are
// *exactly* the selected set. Selecting W+B therefore shows two-colour
// white/black cards — not mono-colour cards or three-colour cards that merely
// include white and black. "C" on its own matches colourless cards.
function filterColor(cards: MagicCatalogCard[], value: string | undefined) {
  if (!value) return cards;
  const symbols = Array.from(
    new Set(
      value
        .toUpperCase()
        .split("")
        .filter((ch) => "WUBRGC".includes(ch)),
    ),
  );
  if (symbols.length === 0) return cards;

  const colorSymbols = symbols.filter((s) => s !== "C");
  // Colourless requested with no specific colours → cards with no colours.
  if (symbols.includes("C") && colorSymbols.length === 0) {
    return cards.filter((card) => card.colors.length === 0);
  }
  // Exact match: the card's colours must be exactly the selected set.
  const want = new Set(colorSymbols);
  return cards.filter(
    (card) =>
      card.colors.length === want.size &&
      card.colors.every((sym) => want.has(sym)),
  );
}

// Hides cards with no in-stock listing when `inStock` is set. A card counts as
// in stock when the lowest-price map (lowest NM in-stock price, keyed by
// lowercased Scryfall id) has an entry for it. When no price data is available
// the filter is a no-op so the grid doesn't appear empty.
function filterInStock(
  cards: MagicCatalogCard[],
  inStock: boolean | undefined,
  lowestPrices: Map<string, number> | undefined,
) {
  if (!inStock) return cards;
  if (!lowestPrices || lowestPrices.size === 0) return cards;
  return cards.filter((card) => lowestPrices.has(card.id.toLowerCase()));
}

function filterTypeLine(cards: MagicCatalogCard[], value: string | undefined) {
  if (!value) return cards;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return cards;
  return cards.filter((card) =>
    (card.typeLine ?? "").toLowerCase().includes(normalized),
  );
}

function filterFormatLegal(cards: MagicCatalogCard[], value: string | undefined) {
  if (!value) return cards;
  const key = value.trim().toLowerCase();
  if (!(key in FORMAT_LABELS)) return cards;
  return cards.filter((card) => card.legalities[key as FormatKey] === "legal");
}

function sortCards(
  cards: MagicCatalogCard[],
  sort = NEWEST_SET_SORT,
  lowestPrices?: Map<string, number>,
  released: Map<string, string> = NO_RELEASE_DATES,
): MagicCatalogCard[] {
  const sorted = [...cards];
  const priceOf = (card: MagicCatalogCard) =>
    lowestPrices?.get(card.id.toLowerCase()) ?? null;
  sorted.sort((a, b) => {
    if (sort === NEWEST_SET_SORT) {
      return compareNewestSet(a, b, (c) => c.setCode, released, compareSetThenNumber);
    }
    if (sort === "name_desc") return b.name.localeCompare(a.name);
    if (sort === "set_asc") return compareSetThenNumber(a, b);
    if (sort === "set_desc") return compareSetThenNumber(b, a);
    if (sort === "cmc_asc") return compareCmc(a, b) || a.name.localeCompare(b.name);
    if (sort === "cmc_desc") return compareCmc(b, a) || a.name.localeCompare(b.name);
    if (sort === "rarity_asc") return compareNullable(a.rarity, b.rarity) || a.name.localeCompare(b.name);
    if (sort === "price_asc" || sort === "price_desc") {
      // Cards without a price always sort last, regardless of direction.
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
  catalog: MagicCatalog,
  sort = NEWEST_SET_SORT,
  lowestPrices?: Map<string, number>,
): MagicCatalogCard[] {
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

function compareSetThenNumber(a: MagicCatalogCard, b: MagicCatalogCard): number {
  const setDiff = a.setCode.localeCompare(b.setCode);
  if (setDiff !== 0) return setDiff;
  const an = parseInt(a.collectorNumber, 10);
  const bn = parseInt(b.collectorNumber, 10);
  if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn;
  return a.collectorNumber.localeCompare(b.collectorNumber);
}

function compareCmc(a: MagicCatalogCard, b: MagicCatalogCard): number {
  const ax = a.cmc ?? Number.POSITIVE_INFINITY;
  const bx = b.cmc ?? Number.POSITIVE_INFINITY;
  return ax - bx;
}

function compareNullable(a: string | null, b: string | null): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b);
}

function clampNumber(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function extractPrimaryType(typeLine: string | null): string | null {
  if (!typeLine) return null;
  // Type line is like "Legendary Creature — Goblin Warrior". We want the primary
  // type (Creature, Sorcery, Instant, …). Strip supertypes and the subtype tail.
  const beforeDash = typeLine.split("—")[0].trim();
  const tokens = beforeDash.split(/\s+/);
  const SUPERTYPES = new Set(["Legendary", "Basic", "Snow", "World", "Tribal", "Ongoing"]);
  for (const token of tokens.reverse()) {
    if (!SUPERTYPES.has(token)) return token;
  }
  return beforeDash || null;
}
