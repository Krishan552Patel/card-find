import "server-only";

import { buildR2ObjectKey, fetchPrivateR2Json } from "./r2-object";
import type { TrendingCard } from "@/lib/types";

const VALID_DAYS = new Set([1, 7, 14, 30, 90]);
const PUBLIC_TRENDING_REVALIDATE_SECONDS = 60 * 30;

interface R2FabTrendingRow extends TrendingCard {
  card_types?: string[];
  retailers?: string[];
  retailer_count?: number;
}

export interface R2RiftboundTrendingRow {
  riftbound_id: string;
  current_price: number;
  past_price: number;
  price_change: number;
  percent_change: number;
  retailer_count: number;
  retailers?: string[];
  finish?: string;
}

export interface R2MagicTrendingRow {
  scryfall_id: string;
  current_price: number;
  past_price: number;
  price_change: number;
  percent_change: number;
  retailer_count: number;
  retailers?: string[];
  // Which finish the movement is for (foil/regular) — trending compares
  // like-for-like finish, so the row is tagged with the finish it tracked.
  finish?: string;
}

export interface R2PokemonTrendingRow {
  tcgdex_id: string;
  current_price: number;
  past_price: number;
  price_change: number;
  percent_change: number;
  retailer_count: number;
  retailers?: string[];
  // Which variant the movement is for (regular/holo/reverse).
  finish?: string;
}

type R2TrendingDocument<T> =
  | T[]
  | {
      schemaVersion?: number;
      game?: string;
      days?: number;
      generatedAt?: string;
      cards?: T[];
    };

export function priceTrendingReadsEnabled() {
  return process.env.PRICE_TRENDING_READS !== "0";
}

export function logPriceTrendingError(surface: string, error: unknown): never {
  console.error(`[price-trending-r2] ${surface} failed`, error);
  throw error;
}

export async function fetchR2FabTrending(params: {
  days: number;
  direction?: "up" | "down" | "both";
  minMove?: number;
  minPrice?: number;
  maxPrice?: number;
  rarity?: string;
  foiling?: string;
  set?: string;
  edition?: string;
  retailer?: string;
  class?: string;
  sortBy?: "dollar" | "percent";
}): Promise<TrendingCard[]> {
  const rows = await fetchR2TrendingDocument<R2FabTrendingRow>("fab", params.days);
  if (!rows) return [];

  const {
    direction = "both",
    minMove = 0,
    minPrice = 0,
    maxPrice = 999999,
    sortBy = "dollar",
  } = params;

  return rows
    .filter((row) => {
      if (direction === "up" && row.price_change <= 0) return false;
      if (direction === "down" && row.price_change >= 0) return false;
      if (Math.abs(row.price_change) < minMove) return false;
      if (row.current_price < minPrice || row.current_price > maxPrice) return false;
      if (params.rarity && row.rarity !== params.rarity) return false;
      if (params.foiling && row.foiling !== params.foiling) return false;
      if (params.set && row.set_id !== params.set) return false;
      if (params.edition && row.edition !== params.edition) return false;
      if (params.retailer && !(row.retailers ?? []).includes(params.retailer)) return false;
      if (params.class && !(row.card_types ?? []).includes(params.class)) return false;
      return true;
    })
    .sort((a, b) => {
      const aMove = sortBy === "percent" ? a.percent_change : a.price_change;
      const bMove = sortBy === "percent" ? b.percent_change : b.price_change;
      return Math.abs(bMove) - Math.abs(aMove);
    })
    .slice(0, 200)
    .map((row) => ({
      card_unique_id: row.card_unique_id,
      card_name: row.card_name,
      type_text: row.type_text,
      image_url: row.image_url,
      printing_unique_id: row.printing_unique_id,
      card_id: row.card_id,
      set_id: row.set_id,
      set_name: row.set_name,
      rarity: row.rarity,
      foiling: row.foiling,
      edition: row.edition,
      current_price: Number(row.current_price),
      past_price: Number(row.past_price),
      price_change: Number(row.price_change),
      percent_change: Number(row.percent_change),
      ...(row.retailer_count == null ? {} : { retailer_count: Number(row.retailer_count) }),
    }));
}

export async function fetchR2RiftboundTrending(
  days: number,
  direction: "up" | "down" | "both",
): Promise<R2RiftboundTrendingRow[] | null> {
  const rows = await fetchR2TrendingDocument<R2RiftboundTrendingRow>("riftbound", days);
  if (!rows) return null;

  return rows
    .filter((row) => {
      if (direction === "up") return row.price_change > 0;
      if (direction === "down") return row.price_change < 0;
      return true;
    })
    .slice(0, 50);
}

export async function fetchR2MagicTrending(
  days: number,
  direction: "up" | "down" | "both",
): Promise<R2MagicTrendingRow[] | null> {
  const rows = await fetchR2TrendingDocument<R2MagicTrendingRow>("magic", days);
  if (!rows) return null;

  return rows
    .filter((row) => {
      if (direction === "up") return row.price_change > 0;
      if (direction === "down") return row.price_change < 0;
      return true;
    })
    .slice(0, 50);
}

export async function fetchR2PokemonTrending(
  days: number,
  direction: "up" | "down" | "both",
): Promise<R2PokemonTrendingRow[] | null> {
  const rows = await fetchR2TrendingDocument<R2PokemonTrendingRow>("pokemon", days);
  if (!rows) return null;

  return rows
    .filter((row) => {
      if (direction === "up") return row.price_change > 0;
      if (direction === "down") return row.price_change < 0;
      return true;
    })
    .slice(0, 50);
}

async function fetchR2TrendingDocument<T>(
  gameSlug: string,
  days: number,
): Promise<T[] | null> {
  if (!VALID_DAYS.has(days)) return null;

  const url = buildTrendingUrl(gameSlug, days);
  const key = buildTrendingKey(gameSlug, days);

  let doc: R2TrendingDocument<T> | null;
  try {
    doc = url
      ? await fetchPublicTrendingJson<R2TrendingDocument<T>>(url)
      : await fetchPrivateR2Json<R2TrendingDocument<T>>(key, "prices", { cache: "no-store" });
  } catch (err) {
    // Missing files (HTTP 404) mean the game hasn't been scraped yet —
    // treat as "no data" rather than a hard error so the page renders.
    const message = (err as Error | null)?.message ?? "";
    if (message.includes("404")) return null;
    throw err;
  }
  if (!doc) return null;
  const rows = Array.isArray(doc) ? doc : doc.cards;
  return Array.isArray(rows) ? rows : null;
}

async function fetchPublicTrendingJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    next: {
      revalidate: PUBLIC_TRENDING_REVALIDATE_SECONDS,
      tags: ["prices"],
    },
  });
  if (!response.ok) {
    throw new Error(`R2 trending fetch failed for ${url}: HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

function buildTrendingKey(gameSlug: string, days: number) {
  return buildR2ObjectKey(
    [
      "prices",
      gameSlug,
      "trending",
      `${days}d.json`,
    ].join("/"),
  );
}

function buildTrendingUrl(gameSlug: string, days: number) {
  const baseUrl = process.env.PRICE_TRENDING_BASE_URL?.trim()
    || process.env.PRICE_DATA_BASE_URL?.trim();
  if (!baseUrl) return null;

  const key = buildTrendingKey(gameSlug, days);
  return `${baseUrl.replace(/\/+$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`;
}
