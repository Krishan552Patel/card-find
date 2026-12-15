import "server-only";

import { buildR2ObjectKey, fetchPrivateR2Json } from "./r2-object";

/**
 * The FAB search index entries are the small `{i,n,t,m,c,s}` shape that both
 * /api/cards/index and /api/search/index return to the browser. We mirror the
 * same shape here so the routes can swap their loader for an R2 read without
 * changing the response wire format.
 */
export interface FabSearchIndexEntry {
  i: string;  // unique_id
  n: string;  // name
  t: string;  // type_text
  m: string;  // image_url
  c: string;  // card_ids
  s: string;  // set_names
}

interface FabSearchIndexDocument {
  schemaVersion?: number;
  game?: string;
  generatedAt?: string;
  cards?: FabSearchIndexEntry[];
}

const SEARCH_INDEX_CACHE_TAG = "prices";
const FAB_SUBPATH = "search-index/fab.json";
const MAGIC_SUBPATH = "search-index/magic.json";
const POKEMON_SUBPATH = "search-index/pokemon.json";

/**
 * Returns the precomputed FAB search index from R2.
 *
 *  • Returns `null` when no R2 source is configured, the object doesn't exist
 *    yet (the scraper hasn't uploaded one), or the schema is wrong.
 *  • Throws on transient network errors so the caller can decide whether to
 *    fall back to live DB queries.
 */
export async function fetchR2FabSearchIndex(): Promise<FabSearchIndexEntry[] | null> {
  return fetchR2SearchIndex(FAB_SUBPATH);
}

/**
 * Returns the precomputed Magic search index from R2 (same {i,n,t,m,c,s} shape
 * as FAB). When the file doesn't exist yet, returns `null` and the caller
 * should fall back to building from `fetchMagicCatalog()`.
 */
export async function fetchR2MagicSearchIndex(): Promise<FabSearchIndexEntry[] | null> {
  return fetchR2SearchIndex(MAGIC_SUBPATH);
}

/**
 * Returns the precomputed Pokémon search index from R2 (same {i,n,t,m,c,s}
 * shape as FAB). When the file doesn't exist yet, returns `null` and the caller
 * should fall back to building from `fetchPokemonCatalog()`.
 */
export async function fetchR2PokemonSearchIndex(): Promise<FabSearchIndexEntry[] | null> {
  return fetchR2SearchIndex(POKEMON_SUBPATH);
}

async function fetchR2SearchIndex(subpath: string): Promise<FabSearchIndexEntry[] | null> {
  if (!searchIndexReadsEnabled()) return null;

  const key = buildR2ObjectKey(subpath);
  const publicUrl = buildPublicSearchIndexUrl(key);

  let doc: FabSearchIndexDocument | null;
  try {
    doc = publicUrl
      ? await fetchPublicSearchIndex(publicUrl)
      : await fetchPrivateR2Json<FabSearchIndexDocument>(key, SEARCH_INDEX_CACHE_TAG);
  } catch (error) {
    const message = (error as Error | null)?.message ?? "";
    // Missing object = scraper hasn't run yet; treat as "no R2 data" so the
    // caller falls back to the live query.
    if (message.includes("404")) return null;
    throw error;
  }

  if (!doc || !Array.isArray(doc.cards)) return null;
  return doc.cards;
}

export function searchIndexReadsEnabled() {
  return process.env.SEARCH_INDEX_R2_READS !== "0";
}

async function fetchPublicSearchIndex(url: string): Promise<FabSearchIndexDocument | null> {
  const response = await fetch(url, {
    cache: "force-cache",
    next: { tags: [SEARCH_INDEX_CACHE_TAG] },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Search-index R2 fetch failed for ${url}: HTTP ${response.status}`);
  }
  return (await response.json()) as FabSearchIndexDocument;
}

function buildPublicSearchIndexUrl(key: string): string | null {
  const baseUrl = process.env.SEARCH_INDEX_BASE_URL?.trim()
    || process.env.PRICE_DATA_BASE_URL?.trim();
  if (!baseUrl) return null;
  return `${baseUrl.replace(/\/+$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`;
}
