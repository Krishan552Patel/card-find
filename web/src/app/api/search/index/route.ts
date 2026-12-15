import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { getOracleCardIndex } from "@/lib/oracle-catalog";
import { fetchRiftboundCatalog } from "@/lib/riftbound";
import { fetchMagicCatalog } from "@/lib/magic";
import { fetchPokemonCatalog } from "@/lib/pokemon";
import { TTL, withCache } from "@/lib/cache";
import { fuzzyNameMatches } from "@/lib/fuzzy-name-match";
import { normalizeCardId } from "@/lib/utils";
import { normalizeSearchText } from "@/lib/search-text";
import {
  fetchR2FabSearchIndex,
  fetchR2MagicSearchIndex,
  fetchR2PokemonSearchIndex,
} from "@/lib/data/fetch-search-index";

interface CombinedIndexEntry {
  i: string;  // unique_id (or riftboundId / scryfall_id)
  n: string;  // name
  t: string;  // type_text / typeLine
  m: string;  // image_url
  c: string;  // card_ids (FAB) / riftboundId / set-collector (Magic)
  s: string;  // set_names / setName setCode
  g: "fab" | "riftbound" | "magic" | "pokemon";  // game
}

type SearchIndexGame = CombinedIndexEntry["g"];
type SearchIndexScope = SearchIndexGame | "all";

interface FabIndexEntry {
  i: string;
  n: string;
  t: string;
  m: string;
  c: string;
  s: string;
}

interface NormalizedIndexEntry {
  entry: CombinedIndexEntry;
  nameLower: string;
  cardIdsLower: string;
  cardIdTokens: string[];
  compactCardIdsLower: string;
  setsLower: string;
  typeLower: string;
}

// Memoize each half so a CDN cache miss serves cards from RAM instead of
// fanning out heavy aggregation queries to the DB.
const getCachedOracleFabIndex = unstable_cache(
  async () => getOracleCardIndex(),
  ["public-search-fab-index-oracle-v1"],
  { revalidate: 60 * 60 },
);

// Bump whenever ranking changes, or Redis keeps serving the previous
// algorithm's results for a full TTL (1 h) after the deploy.
const SEARCH_CACHE_VERSION = "v7-riftbound-image-schema";
const RAW_INDEX_MEMORY_TTL_MS = 5 * 60 * 1000;
const rawIndexCache = new Map<
  SearchIndexScope,
  { expiresAt: number; promise: Promise<CombinedIndexEntry[]> }
>();
const normalizedIndexCache = new WeakMap<CombinedIndexEntry[], NormalizedIndexEntry[]>();

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const scope = parseScope(params.get("game"));
  const query = params.get("q")?.trim() ?? "";
  const limit = clampLimit(Number(params.get("limit")));

  // The full dump used to be the default response and the browser downloaded
  // it to search locally — ~27 MB of JSON for an eight-row dropdown. Searching
  // happens here now, so a query is required rather than optional.
  if (query.length < 2) {
    return NextResponse.json(
      { error: "q is required (2+ characters)" },
      { status: 400, headers: { "Cache-Control": "public, max-age=3600" } },
    );
  }

  const results = await loadSearchResults(scope, query, limit);
  return cardIndexResponse(results);
}

async function loadSearchResults(
  scope: SearchIndexScope,
  query: string,
  limit: number,
): Promise<CombinedIndexEntry[]> {
  return withCache(
    searchQueryCacheKey(scope, query, limit),
    TTL.SEARCH_QUERY,
    async () => {
      const index = await loadScopedIndex(scope);
      return searchRawIndex(index, query, limit);
    },
  );
}

async function loadScopedIndex(scope: SearchIndexScope): Promise<CombinedIndexEntry[]> {
  const now = Date.now();
  const cached = rawIndexCache.get(scope);
  if (cached && cached.expiresAt > now) return cached.promise;

  const promise = (scope === "all" ? loadCombinedIndex() : loadGameIndex(scope)).catch((error) => {
    rawIndexCache.delete(scope);
    throw error;
  });

  rawIndexCache.set(scope, {
    expiresAt: now + RAW_INDEX_MEMORY_TTL_MS,
    promise,
  });

  return promise;
}

async function loadCombinedIndex(): Promise<CombinedIndexEntry[]> {
  const [fabIndex, riftboundIndex, magicIndex, pokemonIndex] = await Promise.all([
    loadScopedIndex("fab"),
    loadScopedIndex("riftbound"),
    loadScopedIndex("magic"),
    loadScopedIndex("pokemon"),
  ]);

  return [
    ...fabIndex,
    ...riftboundIndex,
    ...magicIndex,
    ...pokemonIndex,
  ];
}

async function loadGameIndex(game: SearchIndexGame): Promise<CombinedIndexEntry[]> {
  if (game === "fab") {
    const fabIndex = await loadFabIndex();
    return fabIndex.map((entry) => ({ ...entry, g: "fab" as const }));
  }
  if (game === "riftbound") return loadRiftboundIndex();
  if (game === "magic") return loadMagicIndex();
  return loadPokemonIndex();
}

function cardIndexResponse(index: CombinedIndexEntry[]) {
  return NextResponse.json(index, {
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "Vercel-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

function parseScope(value: string | null): SearchIndexScope {
  if (value === "fab" || value === "riftbound" || value === "magic" || value === "pokemon") {
    return value;
  }
  return "all";
}

function searchRawIndex(
  index: CombinedIndexEntry[],
  query: string,
  limit: number,
): CombinedIndexEntry[] {
  const queryVariants = uniqueStrings([
    normalizeSearchText(query),
    normalizeSearchText(normalizeSearchQuery(query)),
  ]);
  const compactQueryVariants = uniqueStrings(queryVariants.map(compactSearchText));
  const cardIdQueryVariants = uniqueStrings(
    queryVariants.map((variant) => normalizeCardId(variant).toLowerCase()),
  );
  const compactCardIdQueryVariants = uniqueStrings(cardIdQueryVariants.map(compactSearchText));
  const normalizedIndex = getNormalizedSearchIndex(index);
  const matches: Array<{ entry: CombinedIndexEntry; score: number; index: number }> = [];
  const seen = new Set<string>();

  for (let indexPosition = 0; indexPosition < normalizedIndex.length; indexPosition += 1) {
    const normalizedEntry = normalizedIndex[indexPosition];
    const entry = normalizedEntry.entry;
    const key = `${entry.g}:${entry.i}`;
    if (seen.has(key)) continue;

    const score = scoreSearchEntry(
      normalizedEntry,
      queryVariants,
      compactQueryVariants,
      cardIdQueryVariants,
      compactCardIdQueryVariants,
    );
    if (score === null) continue;

    seen.add(key);
    matches.push({ entry, score, index: indexPosition });
  }

  // Typo rescue ("lightnig" → Lightning Bolt) only when the strict pass found
  // nothing. The result is cached for an hour like any other query. Fuzzy hits
  // go through the same dedupe/interleave so a typo doesn't return one card
  // three times either — over-fetch first so there's something to spread.
  const ranked: ScoredMatch[] =
    matches.length > 0
      ? matches
      : fuzzyNameMatches(normalizedIndex, queryVariants, limit * 8).map((match) => ({
          entry: match.entry,
          score: match.distance,
          index: match.index,
        }));

  ranked.sort((a, b) => a.score - b.score || a.index - b.index);
  return interleaveGames(dedupeByName(ranked), limit).map((match) => match.entry);
}

type ScoredMatch = { entry: CombinedIndexEntry; score: number; index: number };

/**
 * Collapses repeated printings of the same card to their best-scoring row.
 *
 * Every printing carries its own unique_id, so "char" used to spend four of
 * eight dropdown slots on the same Magic card and three more on one FAB card.
 * Deduping on name instead leaves room for actual alternatives; the card page
 * (and "see all results") still exposes every printing.
 */
function dedupeByName(matches: ScoredMatch[]): ScoredMatch[] {
  const seen = new Set<string>();
  const deduped: ScoredMatch[] = [];
  for (const match of matches) {
    const key = `${match.entry.g}:${normalizeSearchText(match.entry.n)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(match);
  }
  return deduped;
}

/**
 * Round-robins across games so one catalog can't monopolise the dropdown.
 *
 * Matches are concatenated fab → riftbound → magic → pokemon, and equal scores
 * used to break by that position, so Pokémon was unreachable at any limit —
 * "char" never surfaced Charizard. Games are still ordered by their best match,
 * so an exact hit keeps the top slot.
 */
function interleaveGames(matches: ScoredMatch[], limit: number): ScoredMatch[] {
  const byGame = new Map<SearchIndexGame, ScoredMatch[]>();
  for (const match of matches) {
    const queue = byGame.get(match.entry.g);
    if (queue) queue.push(match);
    else byGame.set(match.entry.g, [match]);
  }

  const queues = Array.from(byGame.values()).sort(
    (a, b) => a[0].score - b[0].score || a[0].index - b[0].index,
  );

  const ordered: ScoredMatch[] = [];
  for (let round = 0; ordered.length < limit; round += 1) {
    let progressed = false;
    for (const queue of queues) {
      if (round >= queue.length) continue;
      ordered.push(queue[round]);
      progressed = true;
      if (ordered.length >= limit) break;
    }
    if (!progressed) break;
  }
  return ordered;
}

function scoreSearchEntry(
  entry: NormalizedIndexEntry,
  queryVariants: string[],
  compactQueryVariants: string[],
  cardIdQueryVariants: string[],
  compactCardIdQueryVariants: string[],
): number | null {
  if (
    queryVariants.some((variant) => entry.nameLower === variant || entry.cardIdTokens.includes(variant)) ||
    cardIdQueryVariants.some((variant) => entry.cardIdTokens.includes(variant)) ||
    compactCardIdQueryVariants.some((variant) => entry.compactCardIdsLower === variant)
  ) {
    return 0;
  }

  if (
    queryVariants.some((variant) => entry.nameLower.startsWith(variant) || entry.cardIdsLower.startsWith(variant)) ||
    compactQueryVariants.some((variant) => entry.compactCardIdsLower.startsWith(variant)) ||
    cardIdQueryVariants.some((variant) => entry.cardIdsLower.startsWith(variant)) ||
    compactCardIdQueryVariants.some((variant) => entry.compactCardIdsLower.startsWith(variant))
  ) {
    return 1;
  }

  if (
    queryVariants.some((variant) => entry.nameLower.includes(variant) || entry.cardIdsLower.includes(variant)) ||
    compactQueryVariants.some((variant) => entry.compactCardIdsLower.includes(variant)) ||
    cardIdQueryVariants.some((variant) => entry.cardIdsLower.includes(variant)) ||
    compactCardIdQueryVariants.some((variant) => entry.compactCardIdsLower.includes(variant))
  ) {
    return 2;
  }

  if (queryVariants.some((variant) => entry.setsLower.includes(variant))) return 3;
  if (queryVariants.some((variant) => entry.typeLower.includes(variant))) return 4;

  return null;
}

function getNormalizedSearchIndex(index: CombinedIndexEntry[]): NormalizedIndexEntry[] {
  const cached = normalizedIndexCache.get(index);
  if (cached) return cached;

  const normalized = index.map((entry) => {
    const cardIdsLower = normalizeSearchText(entry.c);
    return {
      entry,
      nameLower: normalizeSearchText(entry.n),
      cardIdsLower,
      cardIdTokens: cardIdsLower.split(" ").filter(Boolean),
      compactCardIdsLower: compactSearchText(entry.c),
      setsLower: normalizeSearchText(entry.s),
      typeLower: normalizeSearchText(entry.t),
    };
  });

  normalizedIndexCache.set(index, normalized);
  return normalized;
}

function normalizeSearchQuery(query: string) {
  return query
    .trim()
    .replace(/\b([A-Za-z0-9]{2,5})\s+(\d{1,3})\b/g, (_, prefix, digits) =>
      prefix.toUpperCase() + digits.padStart(3, "0")
    );
}

function compactSearchText(value: string) {
  return normalizeSearchText(value).replace(/[\s-]+/g, "");
}

function uniqueStrings(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function searchQueryCacheKey(scope: SearchIndexScope, query: string, limit: number) {
  const normalized = encodeURIComponent(
    normalizeSearchText(query).slice(0, 128),
  );
  return `search:index:query:${SEARCH_CACHE_VERSION}:${scope}:${limit}:${normalized}`;
}

function clampLimit(value: number) {
  return Number.isFinite(value) ? Math.min(20, Math.max(1, Math.trunc(value))) : 8;
}

async function loadFabIndex(): Promise<FabIndexEntry[]> {
  // Prefer the precomputed R2 object — zero DB work on the request path.
  try {
    const r2Index = await fetchR2FabSearchIndex();
    if (r2Index) return r2Index;
  } catch (error) {
    console.warn("[GET /api/search/index] R2 read failed; falling back to Oracle", error);
  }

  return getCachedOracleFabIndex();
}

async function loadRiftboundIndex(): Promise<CombinedIndexEntry[]> {
  try {
    const catalog = await fetchRiftboundCatalog();
    return catalog.cards.map((card) => ({
      i: card.riftboundId,
      n: card.name,
      t: [card.supertype, card.type].filter(Boolean).join(" ") || "",
      m: card.imageUrl || "",
      c: card.riftboundId,
      s: card.setName || card.setId || "",
      g: "riftbound" as const,
    }));
  } catch (error) {
    console.warn("Failed to load Riftbound catalog for search index:", error);
    return [];
  }
}

async function loadMagicIndex(): Promise<CombinedIndexEntry[]> {
  // Prefer the precomputed R2 object — saves the 19 MB snapshot parse on cold
  // starts where /api/search/index gets hit before any Magic page does.
  try {
    const r2 = await fetchR2MagicSearchIndex();
    if (r2) return r2.map((entry) => ({ ...entry, g: "magic" as const }));
  } catch (error) {
    console.warn("[GET /api/search/index] Magic R2 read failed; falling back to snapshot", error);
  }

  try {
    const catalog = await fetchMagicCatalog();
    return catalog.cards.map((card) => {
      const setCode = (card.setCode || "").toUpperCase();
      const collectorNumber = card.collectorNumber || "";
      return {
        i: card.id,
        n: card.name,
        t: card.typeLine || "",
        m: card.imageUrl || "",
        c: setCode && collectorNumber ? `${setCode}-${collectorNumber}` : card.id,
        s: [card.setName, setCode].filter(Boolean).join(" "),
        g: "magic" as const,
      };
    });
  } catch (error) {
    console.warn("Failed to load Magic catalog for search index:", error);
    return [];
  }
}

async function loadPokemonIndex(): Promise<CombinedIndexEntry[]> {
  // Prefer the precomputed R2 object — saves parsing the bundled snapshot on
  // cold starts where /api/search/index runs before any Pokémon page.
  try {
    const r2 = await fetchR2PokemonSearchIndex();
    if (r2) return r2.map((entry) => ({ ...entry, g: "pokemon" as const }));
  } catch (error) {
    console.warn("[GET /api/search/index] Pokémon R2 read failed; falling back to snapshot", error);
  }

  try {
    const catalog = await fetchPokemonCatalog();
    return catalog.cards.map((card) => ({
      i: card.id,
      n: card.name,
      t: card.series || "",
      m: card.imageUrl || "",
      c: card.setId && card.localId ? `${card.setId}-${card.localId}` : card.id,
      s: [card.setName, card.setId].filter(Boolean).join(" "),
      g: "pokemon" as const,
    }));
  } catch (error) {
    console.warn("Failed to load Pokémon catalog for search index:", error);
    return [];
  }
}
