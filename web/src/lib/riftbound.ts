import "server-only";
import riftboundCatalogSnapshot from "@/data/riftbound-catalog-snapshot.json";
import { cache } from "react";
import { NEWEST_SET_SORT, compareNewestSet, releaseDateMap } from "@/lib/newest-set-sort";

const DEFAULT_RIFTCODEX_BASE_URL = "https://api.riftcodex.com";
const RIFTCODEX_DOCS_URL = "https://api.riftcodex.com/docs";
const RIFTCODEX_PAGE_SIZE = 100;
const MAX_RIFTCODEX_PAGES = 50;
const RIFTCODEX_SOURCE_LABEL = "RiftCodex public API";

// RiftHunt is the primary catalog source; RiftCodex is kept as a live fallback.
// RiftHunt emits the same `riftbound_id` strings as RiftCodex (verified a strict
// superset across OGN/OPP/SFD/UNL/VEN), so the scraper's join key is unchanged.
// It also ships the newest set before RiftCodex does, which is why it leads.
const DEFAULT_RIFTHUNT_BASE_URL = "https://api.rifthunt.com";
const RIFTHUNT_DOCS_URL = "https://rifthunt.com/api/";
const RIFTHUNT_SOURCE_LABEL = "RiftHunt public API";
// RiftHunt's page size is fixed server-side at 175 regardless of any
// page_size/limit/size param, so paging is driven purely by `next_page`.
const MAX_RIFTHUNT_PAGES_PER_SET = 20;

export interface RiftboundLabAccess {
  authorized: boolean;
  mode: "secret" | "dev-open" | "locked";
}

export interface RiftboundCatalogCard {
  id: string;
  riftboundId: string;
  name: string;
  setId: string | null;
  setName: string | null;
  collectorNumber: number | null;
  tcgplayerId: string | null;
  type: string | null;
  supertype: string | null;
  rarity: string | null;
  domains: string[];
  tags: string[];
  energy: number | null;
  might: number | null;
  power: number | null;
  text: string | null;
  flavorText: string | null;
  imageUrl: string | null;
  artist: string | null;
  updatedOn: string | null;
  alternateArt: boolean;
  signature: boolean;
  lowest_price?: number | null;
  // Stores with a Near Mint copy in stock (grid tiles: "NM CA$0.35 · 3 stores").
  store_count?: number | null;
}

export interface RiftboundCatalogSet {
  id: string;
  name: string;
  setId: string;
  cardCount: number | null;
  publishedOn: string | null;
  tcgplayerId: string | null;
  cardmarketIds: string[];
}

export interface RiftboundFilterOptions {
  sets: { value: string; label: string; count: number }[];
  rarities: { value: string; label: string; count: number }[];
  types: { value: string; label: string; count: number }[];
  domains: { value: string; label: string; count: number }[];
  tags: { value: string; label: string; count: number }[];
}

export interface RiftboundCatalog {
  source: string;
  docsUrl: string;
  baseUrl: string;
  generatedAt: string;
  cardsEndpoint: string;
  setsEndpoint: string;
  topLevelKeys: string[];
  cards: RiftboundCatalogCard[];
  sets: RiftboundCatalogSet[];
  options: RiftboundFilterOptions;
}

export interface RiftboundBrowseParams {
  query?: string;
  set?: string;
  rarity?: string;
  type?: string;
  domain?: string;
  tag?: string;
  sort?: string;
  inStock?: boolean;
  page?: number;
  pageSize?: number;
}

export interface RiftboundBrowseResult {
  cards: RiftboundCatalogCard[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  source: string;
  generatedAt: string;
  options: RiftboundFilterOptions;
}

export interface RiftboundContentResult {
  ok: boolean;
  status: number | null;
  source: string;
  endpoint: string;
  docsUrl: string;
  message: string | null;
  canUseMockData: boolean;
  topLevelKeys: string[];
  cardCount: number;
  setCount: number;
  sampleCards: RiftboundCatalogCard[];
  sampleSets: RiftboundCatalogSet[];
}

type JsonObject = Record<string, unknown>;

interface PageResult {
  items: unknown[];
  total: number;
  pages: number;
  endpoint: string;
  topLevelKeys: string[];
  /** RiftHunt-style cursor; null for RiftCodex's page-number paging. */
  nextPage?: string | null;
}

interface RiftboundCatalogIndex {
  byId: Map<string, RiftboundCatalogCard>;
  byRiftboundId: Map<string, RiftboundCatalogCard>;
  byCleanName: Map<string, RiftboundCatalogCard[]>;
  byTcgplayerId: Map<string, RiftboundCatalogCard[]>;
}

const catalogIndexCache = new WeakMap<RiftboundCatalog, RiftboundCatalogIndex>();
const searchTextCache = new WeakMap<RiftboundCatalogCard, string>();
const sortedCatalogCache = new WeakMap<RiftboundCatalog, Map<string, RiftboundCatalogCard[]>>();

export function getRiftboundLabAccess(token?: string | null): RiftboundLabAccess {
  const configuredSecret = process.env.RIFTBOUND_LAB_SECRET?.trim();

  if (configuredSecret) {
    return {
      authorized: token === configuredSecret,
      mode: "secret",
    };
  }

  return {
    authorized: process.env.NODE_ENV !== "production",
    mode: process.env.NODE_ENV !== "production" ? "dev-open" : "locked",
  };
}

export function getRiftboundSourceLabel(): string {
  return RIFTHUNT_SOURCE_LABEL;
}

export const fetchRiftboundCatalog = cache(async (): Promise<RiftboundCatalog> => {
  try {
    return await fetchLiveRiftHuntCatalog();
  } catch (riftHuntError) {
    console.warn("RiftHunt live fetch failed; falling back to RiftCodex.", riftHuntError);

    try {
      return await fetchLiveRiftboundCatalog();
    } catch (riftCodexError) {
      console.warn("RiftCodex live fetch failed; using bundled snapshot.", riftCodexError);
      return buildSnapshotCatalog();
    }
  }
});

async function fetchLiveRiftHuntCatalog(): Promise<RiftboundCatalog> {
  const baseUrl = getRiftHuntApiBaseUrl();
  const setsPage = await fetchRiftHuntSets(baseUrl);
  const sets = setsPage.items.filter(isObject).map(mapRiftHuntSet);

  if (sets.length === 0) {
    throw new Error("RiftHunt returned no sets.");
  }

  // One paged chain per set, run concurrently: a 3-page set finishes without
  // waiting on the whole 1.7k-card catalog, and `q=set:<code>` is a documented
  // filter rather than a catch-all trick.
  const perSet = await Promise.all(
    sets.map((set) => fetchRiftHuntCardsForSet(baseUrl, set.setId)),
  );

  // No-op on RiftHunt today (0 dropped: it never ingested RiftCodex's
  // pre-release Vendetta copies, so VEN reads 243 not 358). Applied anyway so
  // all three catalog paths hold the same one-record-per-linked-id invariant.
  const cards = dropStaleDuplicates(
    perSet.flatMap((page) => page.items).filter(isObject).map(mapRiftHuntCard),
  );

  if (cards.length === 0) {
    throw new Error("RiftHunt returned no cards.");
  }

  return {
    source: RIFTHUNT_SOURCE_LABEL,
    docsUrl: RIFTHUNT_DOCS_URL,
    baseUrl,
    generatedAt: new Date().toISOString(),
    cardsEndpoint: `${baseUrl}/cards/search?q=set:<code>&unique=prints`,
    setsEndpoint: setsPage.endpoint,
    topLevelKeys: Array.from(new Set([
      ...setsPage.topLevelKeys.map((key) => `sets.${key}`),
      ...(perSet[0]?.topLevelKeys ?? []).map((key) => `cards.${key}`),
    ])),
    cards,
    sets,
    options: buildFilterOptions(cards, sets),
  };
}

async function fetchLiveRiftboundCatalog(): Promise<RiftboundCatalog> {
  const baseUrl = getRiftboundApiBaseUrl();
  const [setsPage, cardsPage] = await Promise.all([
    fetchAllRiftCodexItems(baseUrl, "/sets"),
    fetchAllRiftCodexItems(baseUrl, "/cards", { sort: "collector_number", dir: "1" }),
  ]);

  const sets = setsPage.items.filter(isObject).map(mapCatalogSet);
  const cards = dropStaleDuplicates(cardsPage.items.filter(isObject).map(mapCatalogCard));

  return {
    // Not getRiftboundSourceLabel(): that reports the primary source, and this
    // is the RiftCodex fallback path — it must name itself honestly.
    source: RIFTCODEX_SOURCE_LABEL,
    docsUrl: RIFTCODEX_DOCS_URL,
    baseUrl,
    generatedAt: new Date().toISOString(),
    cardsEndpoint: cardsPage.endpoint,
    setsEndpoint: setsPage.endpoint,
    topLevelKeys: Array.from(new Set([
      ...setsPage.topLevelKeys.map((key) => `sets.${key}`),
      ...cardsPage.topLevelKeys.map((key) => `cards.${key}`),
    ])),
    cards,
    sets,
    options: buildFilterOptions(cards, sets),
  };
}

// RiftCodex re-imported Vendetta without deleting its pre-release records, so
// 131 riftboundIds appear twice: a stale copy (no tcgplayerId, pre-release name
// without "(Alternate Art)") beside the TCGplayer-linked one — duplicate browse
// tiles, and the stale name on whichever card page it sorts first. Drop a
// record only when a sibling with the same riftboundId HAS a tcgplayerId. Not
// "newest wins": the 16 OPP Metal/regular pairs share an id but are distinct
// products, each with its own tcgplayerId.
function dropStaleDuplicates(cards: RiftboundCatalogCard[]): RiftboundCatalogCard[] {
  const linked = new Set(
    cards.filter((card) => card.tcgplayerId).map((card) => normalizeKey(card.riftboundId)),
  );
  return cards.filter((card) => card.tcgplayerId || !linked.has(normalizeKey(card.riftboundId)));
}

function buildSnapshotCatalog(): RiftboundCatalog {
  const snapshot = riftboundCatalogSnapshot as {
    source?: string;
    generatedAt?: string;
    cards?: RiftboundCatalogCard[];
    sets?: RiftboundCatalogSet[];
  };
  const cards = dropStaleDuplicates(Array.isArray(snapshot.cards) ? snapshot.cards : []);
  const sets = Array.isArray(snapshot.sets) ? snapshot.sets : [];

  return {
    source: snapshot.source ?? "RiftCodex snapshot fallback",
    docsUrl: RIFTCODEX_DOCS_URL,
    baseUrl: getRiftboundApiBaseUrl(),
    generatedAt: snapshot.generatedAt ?? new Date().toISOString(),
    cardsEndpoint: "bundled-snapshot",
    setsEndpoint: "bundled-snapshot",
    topLevelKeys: ["snapshot.cards", "snapshot.sets"],
    cards,
    sets,
    options: buildFilterOptions(cards, sets),
  };
}

export async function fetchRiftboundContentSummary(): Promise<RiftboundContentResult> {
  try {
    const catalog = await fetchRiftboundCatalog();

    return {
      ok: true,
      status: 200,
      source: catalog.source,
      endpoint: `${catalog.setsEndpoint} + ${catalog.cardsEndpoint}`,
      docsUrl: catalog.docsUrl,
      message: catalog.cardsEndpoint === "bundled-snapshot"
        ? "RiftCodex live fetch was unavailable, so the bundled catalog snapshot is being used."
        : "RiftCodex sets and cards fetched from documented public JSON endpoints.",
      canUseMockData: false,
      topLevelKeys: catalog.topLevelKeys,
      cardCount: catalog.cards.length,
      setCount: catalog.sets.length,
      sampleCards: catalog.cards.slice(0, 12),
      sampleSets: catalog.sets.slice(0, 8),
    };
  } catch (error) {
    const baseUrl = getRiftHuntApiBaseUrl();

    return {
      ok: false,
      status: null,
      source: getRiftboundSourceLabel(),
      endpoint: `${baseUrl}/sets + ${baseUrl}/cards/search`,
      docsUrl: RIFTHUNT_DOCS_URL,
      message: error instanceof Error ? error.message : "Failed to fetch Riftbound content.",
      canUseMockData: true,
      topLevelKeys: [],
      cardCount: 0,
      setCount: 0,
      sampleCards: [],
      sampleSets: [],
    };
  }
}

export function browseRiftboundCatalog(
  catalog: RiftboundCatalog,
  params: RiftboundBrowseParams,
  lowestPrices?: Map<string, number>,
): RiftboundBrowseResult {
  const pageSize = clampNumber(params.pageSize, 24, 1, 60);
  const page = clampNumber(params.page, 1, 1, 10_000);
  let cards = catalog.cards;

  const query = params.query?.trim().toLowerCase();
  if (query) {
    cards = cards.filter((card) => getRiftboundSearchText(card).includes(query));
  }

  cards = filterExact(cards, params.set, (card) => card.setId);
  cards = filterExact(cards, params.rarity, (card) => card.rarity);
  cards = filterExact(cards, params.type, (card) => card.type);
  cards = filterIncludes(cards, params.domain, (card) => card.domains);
  cards = filterIncludes(cards, params.tag, (card) => card.tags);
  cards = filterInStock(cards, params.inStock, lowestPrices);
  const hasFilters = Boolean(
    query ||
    params.set ||
    params.rarity ||
    params.type ||
    params.domain ||
    params.tag ||
    params.inStock,
  );
  cards = hasFilters
    ? sortCards(cards, params.sort, releaseDatesFor(catalog))
    : getSortedCatalogCards(catalog, params.sort);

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

export function findRiftboundCard(
  catalog: RiftboundCatalog,
  idOrRiftboundId: string,
): RiftboundCatalogCard | null {
  const normalized = normalizeKey(decodeURIComponent(idOrRiftboundId));
  const index = getRiftboundCatalogIndex(catalog);
  return index.byId.get(normalized) ?? index.byRiftboundId.get(normalized) ?? null;
}

export function findRelatedRiftboundCards(
  catalog: RiftboundCatalog,
  card: RiftboundCatalogCard,
): RiftboundCatalogCard[] {
  const cleanName = normalizeKey(card.name.replace(/\s+\(.*?\)$/g, ""));
  const index = getRiftboundCatalogIndex(catalog);
  const related = new Map<string, RiftboundCatalogCard>();

  for (const candidate of index.byCleanName.get(cleanName) ?? []) {
    if (candidate.id !== card.id) related.set(candidate.id, candidate);
  }
  if (card.tcgplayerId) {
    for (const candidate of index.byTcgplayerId.get(card.tcgplayerId) ?? []) {
      if (candidate.id !== card.id) related.set(candidate.id, candidate);
    }
  }

  return Array.from(related.values()).slice(0, 12);
}

function getRiftHuntApiBaseUrl(): string {
  return (process.env.RIFTHUNT_API_BASE_URL ?? DEFAULT_RIFTHUNT_BASE_URL).replace(/\/+$/, "");
}

async function fetchRiftHuntSets(baseUrl: string): Promise<PageResult> {
  return fetchRiftHuntPage(`${baseUrl}/sets`);
}

async function fetchRiftHuntCardsForSet(baseUrl: string, setId: string): Promise<PageResult> {
  // `unique=prints` is required: the default `unique=cards` collapses variants
  // and silently drops ~20% of a set (183 of 235 for RAD).
  const firstUrl = `${baseUrl}/cards/search?${new URLSearchParams({
    q: `set:${setId.toLowerCase()}`,
    unique: "prints",
  }).toString()}`;

  let page = await fetchRiftHuntPage(firstUrl);
  const items = [...page.items];
  const seen = new Set<string>([firstUrl]);

  for (let index = 1; index < MAX_RIFTHUNT_PAGES_PER_SET; index += 1) {
    if (!page.nextPage) break;

    // `next_page` is a relative path ("/cards/search?...").
    const nextUrl = new URL(page.nextPage, `${baseUrl}/`).toString();
    if (seen.has(nextUrl)) break;
    seen.add(nextUrl);

    page = await fetchRiftHuntPage(nextUrl);
    items.push(...page.items);
  }

  return { ...page, items, endpoint: firstUrl };
}

async function fetchRiftHuntPage(url: string): Promise<PageResult> {
  const response = await fetch(url, {
    // Identified, for the same reason the RiftCodex fetch is: an anonymous
    // request from Vercel got 403 there (logged 2026-09), and that failure was
    // invisible locally because it only happens off our own IPs.
    headers: { Accept: "application/json", "User-Agent": "CardFind/1.0 (+https://www.card-find.ca)" },
    next: { revalidate: 60 * 60 },
  });

  if (!response.ok) {
    throw new Error(`RiftHunt API returned ${response.status} for ${url}.`);
  }

  const data = await response.json() as unknown;
  if (!isObject(data)) {
    throw new Error(`RiftHunt API returned an unexpected response for ${url}.`);
  }

  const total = readNumber(data, ["total_cards", "total"]) ?? 0;

  return {
    items: Array.isArray(data.data) ? data.data : [],
    total,
    pages: 1,
    endpoint: url,
    topLevelKeys: Object.keys(data),
    nextPage: data.has_more === true ? readString(data, ["next_page"]) : null,
  };
}

function mapRiftHuntSet(set: JsonObject): RiftboundCatalogSet {
  const setId = (readString(set, ["code"]) ?? "UNK").toUpperCase();

  return {
    id: readString(set, ["id"]) ?? `rifthunt-${setId}`,
    name: readString(set, ["name"]) ?? "Unknown set",
    setId,
    cardCount: readNumber(set, ["card_count"]),
    publishedOn: readString(set, ["release_date"]),
    // RiftHunt carries marketplace ids per card (`tcg_id`), not per set.
    tcgplayerId: null,
    cardmarketIds: [],
  };
}

function mapRiftHuntCard(card: JsonObject): RiftboundCatalogCard {
  const id = readString(card, ["id"]) ?? "unknown-card";
  const riftboundId = readString(card, ["riftbound_id"]) ?? id;
  const variant = (readString(card, ["variant"]) ?? "").toLowerCase();
  const name = readString(card, ["name"]) ?? riftboundId;

  return {
    id,
    riftboundId,
    name,
    setId: readString(card, ["set"])?.toUpperCase() ?? null,
    setName: readString(card, ["set_name"]),
    // RiftHunt sends zero-padded strings ("038"); RiftCodex sent ints. Variant
    // suffixes ("229a") parse to their numeric stem, matching RiftCodex.
    collectorNumber: parseCollectorNumber(readString(card, ["collector_number"])),
    tcgplayerId: readString(card, ["tcg_id"]),
    type: readString(card, ["type"]),
    // RiftHunt has no supertype field. Only "Signature" is recoverable (from
    // `variant`); Basic/Champion/Token are not expressible and stay null.
    supertype: variant === "signature" ? "Signature" : null,
    rarity: toTitleCase(readString(card, ["rarity"])),
    domains: readStringArray(card.domains).map((domain) => toTitleCase(domain) ?? domain),
    tags: readStringArray(card.tags).map((tag) => toTitleCase(tag) ?? tag),
    energy: readNumber(card, ["energy"]),
    might: readNumber(card, ["might"]),
    power: readNumber(card, ["power"]),
    text: readString(card, ["rules_text"]),
    flavorText: readString(card, ["flavor_text"]),
    // RiftHunt replaced {full,thumb} on Riot's CDN with {small,normal,large}
    // on its own (2026-10). `normal` (480x670, ~49 KB) is the balanced default
    // for the 250px grid slots; CardImage upgrades to `large` for hero images.
    // The old keys are kept as fallbacks so either schema maps cleanly.
    imageUrl:
      readNestedString(card, ["images", "normal"]) ??
      readNestedString(card, ["images", "large"]) ??
      readNestedString(card, ["images", "full"]) ??
      readNestedString(card, ["images", "small"]),
    artist: readString(card, ["artist"]),
    // RiftHunt exposes no catalog mtime; `prices.updated_at` tracks pricing, not
    // the card record, so it would be misleading here.
    updatedOn: null,
    alternateArt: variant === "alternate" || /\(Alternate Art\)/i.test(name),
    signature: variant === "signature" || /\(Signature\)/i.test(name),
  };
}

function parseCollectorNumber(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function toTitleCase(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.replace(/\b[a-z]/g, (character) => character.toUpperCase());
}

function getRiftboundApiBaseUrl(): string {
  return (process.env.RIFTCODEX_API_BASE_URL ?? DEFAULT_RIFTCODEX_BASE_URL).replace(/\/+$/, "");
}

async function fetchAllRiftCodexItems(
  baseUrl: string,
  path: string,
  params: Record<string, string> = {},
): Promise<PageResult> {
  const firstUrl = buildRiftCodexUrl(baseUrl, path, {
    ...params,
    page: "1",
    size: String(RIFTCODEX_PAGE_SIZE),
  });
  const firstPage = await fetchRiftCodexPage(firstUrl);
  const pages = Math.min(firstPage.pages, MAX_RIFTCODEX_PAGES);

  if (pages <= 1) return firstPage;

  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, index) => {
      const page = String(index + 2);
      return fetchRiftCodexPage(buildRiftCodexUrl(baseUrl, path, {
        ...params,
        page,
        size: String(RIFTCODEX_PAGE_SIZE),
      }));
    }),
  );

  return {
    ...firstPage,
    items: [firstPage, ...rest].flatMap((page) => page.items),
    pages,
  };
}

async function fetchRiftCodexPage(url: string): Promise<PageResult> {
  const response = await fetch(url, {
    // An identified client, like the snapshot builder that RiftCodex serves:
    // the anonymous request from Vercel gets 403 (logged 2026-09).
    headers: { Accept: "application/json", "User-Agent": "CardFind/1.0 (+https://www.card-find.ca)" },
    next: { revalidate: 60 * 60 },
  });

  if (!response.ok) {
    throw new Error(`RiftCodex API returned ${response.status} for ${url}.`);
  }

  const data = await response.json() as unknown;
  if (!isObject(data)) {
    throw new Error(`RiftCodex API returned an unexpected response for ${url}.`);
  }

  return {
    items: Array.isArray(data.items) ? data.items : [],
    total: readNumber(data, ["total"]) ?? 0,
    pages: readNumber(data, ["pages"]) ?? 1,
    endpoint: url,
    topLevelKeys: Object.keys(data),
  };
}

function buildRiftCodexUrl(baseUrl: string, path: string, params: Record<string, string>): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${baseUrl}${normalizedPath}`);

  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  return url.toString();
}

function mapCatalogSet(set: JsonObject): RiftboundCatalogSet {
  return {
    id: readString(set, ["id"]) ?? "unknown-set",
    name: readString(set, ["name"]) ?? "Unknown set",
    setId: readString(set, ["set_id", "setId"]) ?? "UNK",
    cardCount: readNumber(set, ["card_count", "cardCount"]),
    publishedOn: readString(set, ["published_on", "publishedOn"]),
    tcgplayerId: readString(set, ["tcgplayer_id", "tcgplayerId"]),
    cardmarketIds: readStringArray(set.cardmarket_id),
  };
}

function mapCatalogCard(card: JsonObject): RiftboundCatalogCard {
  const id = readString(card, ["id"]) ?? "unknown-card";
  const riftboundId = readString(card, ["riftbound_id", "riftboundId"]) ?? id;
  const collectorNumber = readNumber(card, ["collector_number", "collectorNumber"]);

  return {
    id,
    riftboundId,
    name: readString(card, ["name"]) ?? riftboundId,
    setId: readNestedString(card, ["set", "set_id"]),
    setName: readNestedString(card, ["set", "label"]),
    collectorNumber,
    tcgplayerId: readString(card, ["tcgplayer_id", "tcgplayerId"]),
    type: readNestedString(card, ["classification", "type"]),
    supertype: readNestedString(card, ["classification", "supertype"]),
    rarity: readNestedString(card, ["classification", "rarity"]),
    domains: readNestedStringArray(card, ["classification", "domain"]),
    tags: readStringArray(card.tags),
    energy: readNestedNumber(card, ["attributes", "energy"]),
    might: readNestedNumber(card, ["attributes", "might"]),
    power: readNestedNumber(card, ["attributes", "power"]),
    text: readNestedString(card, ["text", "plain"]),
    flavorText: readNestedString(card, ["text", "flavour"]),
    imageUrl: readNestedString(card, ["media", "image_url"]),
    artist: readNestedString(card, ["media", "artist"]),
    updatedOn: readNestedString(card, ["metadata", "updated_on"]),
    alternateArt: readNestedBoolean(card, ["metadata", "alternate_art"]),
    signature: readNestedBoolean(card, ["metadata", "signature"]),
  };
}

function buildFilterOptions(cards: RiftboundCatalogCard[], sets: RiftboundCatalogSet[]): RiftboundFilterOptions {
  const setCounts = countValues(cards.map((card) => card.setId));

  return {
    sets: sets
      .map((set) => ({
        value: set.setId,
        label: set.name,
        count: setCounts.get(set.setId) ?? 0,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    rarities: buildCountedOptions(cards.map((card) => card.rarity)),
    types: buildCountedOptions(cards.map((card) => card.type)),
    domains: buildCountedOptions(cards.flatMap((card) => card.domains)),
    tags: buildCountedOptions(cards.flatMap((card) => card.tags)).slice(0, 80),
  };
}

function getRiftboundCatalogIndex(catalog: RiftboundCatalog): RiftboundCatalogIndex {
  const cached = catalogIndexCache.get(catalog);
  if (cached) return cached;

  const index: RiftboundCatalogIndex = {
    byId: new Map(),
    byRiftboundId: new Map(),
    byCleanName: new Map(),
    byTcgplayerId: new Map(),
  };

  for (const card of catalog.cards) {
    const id = normalizeKey(card.id);
    const riftboundId = normalizeKey(card.riftboundId);
    if (!index.byId.has(id)) index.byId.set(id, card);
    if (!index.byRiftboundId.has(riftboundId)) index.byRiftboundId.set(riftboundId, card);

    const cleanName = normalizeKey(card.name.replace(/\s+\(.*?\)$/g, ""));
    addIndexedCard(index.byCleanName, cleanName, card);

    if (card.tcgplayerId) addIndexedCard(index.byTcgplayerId, card.tcgplayerId, card);
  }

  catalogIndexCache.set(catalog, index);
  return index;
}

function addIndexedCard(
  map: Map<string, RiftboundCatalogCard[]>,
  key: string,
  card: RiftboundCatalogCard,
) {
  if (!key) return;
  const cards = map.get(key);
  if (cards) cards.push(card);
  else map.set(key, [card]);
}

function getRiftboundSearchText(card: RiftboundCatalogCard) {
  const cached = searchTextCache.get(card);
  if (cached) return cached;

  const text = [
    card.name,
    card.riftboundId,
    card.setName,
    card.setId,
    card.collectorNumber,
    card.type,
    card.supertype,
    card.rarity,
    card.text,
    card.flavorText,
    ...card.domains,
    ...card.tags,
  ].filter(Boolean).join(" ").toLowerCase();

  searchTextCache.set(card, text);
  return text;
}

function buildCountedOptions(values: Array<string | null | undefined>) {
  const counts = countValues(values);
  return Array.from(counts.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function countValues(values: Array<string | null | undefined>): Map<string, number> {
  const counts = new Map<string, number>();
  const labels = new Map<string, string>();

  for (const value of values) {
    if (!value) continue;
    const normalized = normalizeKey(value);
    labels.set(normalized, value);
    counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
  }

  return new Map(Array.from(counts.entries()).map(([key, count]) => [labels.get(key) ?? key, count]));
}

function filterExact(
  cards: RiftboundCatalogCard[],
  value: string | undefined,
  read: (card: RiftboundCatalogCard) => string | null,
) {
  if (!value) return cards;
  const normalized = normalizeKey(value);
  return cards.filter((card) => normalizeKey(read(card) ?? "") === normalized);
}

function filterIncludes(
  cards: RiftboundCatalogCard[],
  value: string | undefined,
  read: (card: RiftboundCatalogCard) => string[],
) {
  if (!value) return cards;
  const normalized = normalizeKey(value);
  return cards.filter((card) => read(card).some((item) => normalizeKey(item) === normalized));
}

// Hides cards with no in-stock listing when `inStock` is set. A card counts as
// in stock when the lowest-price map (lowest NM in-stock price, keyed by
// lowercased riftboundId) has an entry for it. When no price data is available
// the filter is a no-op so the grid doesn't appear empty.
function filterInStock(
  cards: RiftboundCatalogCard[],
  inStock: boolean | undefined,
  lowestPrices: Map<string, number> | undefined,
) {
  if (!inStock) return cards;
  if (!lowestPrices || lowestPrices.size === 0) return cards;
  return cards.filter((card) => lowestPrices.has(card.riftboundId.toLowerCase()));
}

const NO_RELEASE_DATES = new Map<string, string>();
const releaseDateCache = new WeakMap<RiftboundCatalog, Map<string, string>>();

function releaseDatesFor(catalog: RiftboundCatalog): Map<string, string> {
  let map = releaseDateCache.get(catalog);
  if (!map) {
    map = releaseDateMap(catalog.sets, (s) => s.setId, (s) => s.publishedOn);
    releaseDateCache.set(catalog, map);
  }
  return map;
}

function sortCards(
  cards: RiftboundCatalogCard[],
  sort = NEWEST_SET_SORT,
  released: Map<string, string> = NO_RELEASE_DATES,
): RiftboundCatalogCard[] {
  const sorted = [...cards];

  sorted.sort((a, b) => {
    if (sort === NEWEST_SET_SORT) {
      return compareNewestSet(a, b, (c) => c.setId, released, compareSetThenNumber);
    }
    if (sort === "name_desc") return b.name.localeCompare(a.name);
    if (sort === "name_asc") return a.name.localeCompare(b.name);
    if (sort === "set_asc") return compareSetThenNumber(a, b);
    if (sort === "rarity_asc") return compareNullable(a.rarity, b.rarity) || a.name.localeCompare(b.name);
    if (sort === "collector_desc") return compareSetThenNumber(b, a);
    return compareSetThenNumber(a, b);
  });

  return sorted;
}

function getSortedCatalogCards(
  catalog: RiftboundCatalog,
  sort = NEWEST_SET_SORT,
): RiftboundCatalogCard[] {
  let cachedSorts = sortedCatalogCache.get(catalog);
  if (!cachedSorts) {
    cachedSorts = new Map();
    sortedCatalogCache.set(catalog, cachedSorts);
  }

  const key = sort || NEWEST_SET_SORT;
  let sorted = cachedSorts.get(key);
  if (!sorted) {
    sorted = sortCards(catalog.cards, key, releaseDatesFor(catalog));
    cachedSorts.set(key, sorted);
  }

  return sorted;
}

function compareSetThenNumber(a: RiftboundCatalogCard, b: RiftboundCatalogCard): number {
  return (
    compareNullable(a.setId, b.setId) ||
    compareNumber(a.collectorNumber, b.collectorNumber) ||
    a.name.localeCompare(b.name)
  );
}

function compareNullable(a: string | null, b: string | null): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b);
}

function compareNumber(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

function clampNumber(value: number | undefined, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value ?? fallback)));
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

function readString(value: JsonObject, keys: string[]): string | null {
  for (const key of keys) {
    const found = value[key];
    if (typeof found === "string" && found.trim()) return found;
  }
  return null;
}

function readNumber(value: JsonObject, keys: string[]): number | null {
  for (const key of keys) {
    const found = value[key];
    if (typeof found === "number") return found;
  }
  return null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return typeof value === "string" && value.trim() ? [value] : [];
  return value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
}

function readNestedString(value: JsonObject, path: string[]): string | null {
  let current: unknown = value;
  for (const key of path) {
    if (!isObject(current)) return null;
    current = current[key];
  }
  return typeof current === "string" && current.trim() ? current : null;
}

function readNestedNumber(value: JsonObject, path: string[]): number | null {
  let current: unknown = value;
  for (const key of path) {
    if (!isObject(current)) return null;
    current = current[key];
  }
  return typeof current === "number" ? current : null;
}

function readNestedBoolean(value: JsonObject, path: string[]): boolean {
  let current: unknown = value;
  for (const key of path) {
    if (!isObject(current)) return false;
    current = current[key];
  }
  return current === true;
}

function readNestedStringArray(value: JsonObject, path: string[]): string[] {
  let current: unknown = value;
  for (const key of path) {
    if (!isObject(current)) return [];
    current = current[key];
  }
  return readStringArray(current);
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
