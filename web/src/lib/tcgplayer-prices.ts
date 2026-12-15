import { cache } from "react";
import type { TcgplayerRow } from "@/components/TcgplayerListings";
import { getOracleConnection, getOracleDbModule } from "./oracle-client";
import { withCache, TTL } from "./cache";
import { isMissingSchemaError } from "./scrape-status";

// TCGplayer reference prices from the pricing pipeline (USD converted at the stored
// Bank of Canada rate). They are NOT store listings: never feed them into
// cheapest-price, watchlist, basket or alert logic. Only the Magic and Pokémon
// card pages show them, as a reference section under the store prices.
export interface TcgplayerPrice {
  key: string; // scryfall_id
  sub_type_name: string; // finish: "Normal", "Foil", "Etched"
  product_id: number;
  name: string | null;
  url: string | null;
  market_usd: number | null;
  low_usd: number | null;
  market_cad: number | null;
  low_cad: number | null;
  price_date: string | null;
}

export function tcgplayerSearchUrl(name: string): string {
  return `https://www.tcgplayer.com/search/all/product?q=${encodeURIComponent(name)}`;
}

// Magic: Scryfall's TCGplayer market price per printing (v_tcg_prices_magic),
// one row per finish that has a price. Scryfall republishes about once a day.
export const getMagicTcgplayerPrices = cache(async (scryfallId: string) =>
  withCache(`magic:tcgplayer:v1:${scryfallId.toLowerCase()}`, TTL.PRICE_STANDARD, () =>
    fetchMagicTcgplayerPrices(scryfallId),
  ),
);

const MAGIC_FINISHES = [
  ["Normal", "usd", "normal_cad"],
  ["Foil", "usd_foil", "foil_cad"],
  ["Etched", "usd_etched", "etched_cad"],
] as const;

async function fetchMagicTcgplayerPrices(scryfallId: string): Promise<TcgplayerPrice[]> {
  const oracledb = await getOracleDbModule();
  const connection = await getOracleConnection();
  try {
    const result = await connection.execute<Record<string, unknown>>(
      `SELECT scryfall_id "key", tcgplayer_id "product_id", name "name", usd "usd", usd_foil "usd_foil",
              usd_etched "usd_etched", normal_cad "normal_cad", foil_cad "foil_cad", etched_cad "etched_cad",
              price_date "price_date"
       FROM v_tcg_prices_magic
       WHERE scryfall_id = LOWER(:id)`,
      { id: scryfallId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT },
    );
    const row = result.rows?.[0];
    if (!row) return [];
    return MAGIC_FINISHES.filter(([, usd]) => price(row[usd]) !== null).map(([finish, usd, cad]) => ({
      key: String(row.key ?? ""),
      sub_type_name: finish,
      product_id: Number(row.product_id),
      name: text(row.name),
      url: row.product_id ? `https://www.tcgplayer.com/product/${row.product_id}` : null,
      market_usd: price(row[usd]),
      low_usd: null,
      market_cad: price(row[cad]),
      low_cad: null,
      price_date: row.price_date instanceof Date ? row.price_date.toISOString() : text(row.price_date),
    }));
  } catch (error) {
    // ORA-942 / ORA-904: the pricing pipeline hasn't created or updated the view yet.
    if (isMissingSchemaError(error)) return [];
    throw error;
  } finally {
    await connection.close();
  }
}

// ── Pokémon ─────────────────────────────────────────────────────────────────

// the pricing pipeline maps TCGdex ids onto TCGplayer products (TCGCSV category 3)
// and exposes them as v_tcg_prices_pokemon, one row per TCGplayer finish
// ("Normal", "Holofoil", "Reverse Holofoil", older sets "1st Edition Holofoil").
export interface PokemonTcgplayerPrice {
  key: string; // tcgdex_id
  finish: string;
  product_id: number;
  name: string | null;
  group_name: string | null;
  card_number: string | null;
  url: string | null;
  market_usd: number | null;
  low_usd: number | null;
  mid_usd: number | null;
  market_cad: number | null;
  low_cad: number | null;
  price_date: string | null;
}

export const getPokemonTcgplayerPrices = cache(async (tcgdexId: string) =>
  withCache(`pokemon:tcgplayer:v1:${tcgdexId.toLowerCase()}`, TTL.PRICE_STANDARD, () =>
    fetchPokemonTcgplayerPrices(tcgdexId),
  ),
);

async function fetchPokemonTcgplayerPrices(tcgdexId: string): Promise<PokemonTcgplayerPrice[]> {
  const oracledb = await getOracleDbModule();
  const connection = await getOracleConnection();
  try {
    const result = await connection.execute<Record<string, unknown>>(
      `SELECT tcgdex_id "key", finish "finish", product_id "product_id", name "name",
              group_name "group_name", card_number "card_number", url "url",
              market_usd "market_usd", low_usd "low_usd", mid_usd "mid_usd",
              market_cad "market_cad", low_cad "low_cad", price_date "price_date"
       FROM v_tcg_prices_pokemon
       WHERE LOWER(tcgdex_id) = LOWER(:id)
       ORDER BY finish`,
      { id: tcgdexId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT },
    );
    return (result.rows ?? []).map((row) => ({
      key: String(row.key ?? ""),
      finish: text(row.finish) ?? "Normal",
      product_id: Number(row.product_id),
      name: text(row.name),
      group_name: text(row.group_name),
      card_number: text(row.card_number),
      url: text(row.url) ?? (row.product_id ? `https://www.tcgplayer.com/product/${row.product_id}` : null),
      market_usd: price(row.market_usd),
      low_usd: price(row.low_usd),
      mid_usd: price(row.mid_usd),
      market_cad: price(row.market_cad),
      low_cad: price(row.low_cad),
      price_date: row.price_date instanceof Date ? row.price_date.toISOString() : text(row.price_date),
    }));
  } catch (error) {
    // ORA-942 / ORA-904: the Pokémon view is not provisioned yet.
    if (isMissingSchemaError(error)) return [];
    throw error;
  } finally {
    await connection.close();
  }
}

/** TCGplayer's sub type names are already readable; just tidy whitespace. */
export function pokemonTcgplayerFinishLabel(finish: string | null | undefined): string {
  const clean = (finish ?? "").trim().replace(/\s+/g, " ");
  return clean || "Normal";
}

/**
 * Rows for the TCGplayer reference section of a Pokémon card page: one per
 * finish that the pricing pipeline priced, or a single unpriced row that still links
 * to TCGplayer so the card is never a dead end.
 */
export function buildPokemonTcgplayerRows(
  card: { name: string; setName: string | null; localId: string | null },
  prices: PokemonTcgplayerPrice[],
): TcgplayerRow[] {
  const detail = card.setName
    ? card.localId
      ? `${card.setName} #${card.localId}`
      : card.setName
    : null;
  const fallbackUrl = tcgplayerSearchUrl(card.name);

  if (prices.length === 0) {
    return [{
      id: "unpriced",
      title: card.name,
      detail,
      url: fallbackUrl,
      marketCad: null,
      marketUsd: null,
      lowCad: null,
      lowUsd: null,
      priceDate: null,
    }];
  }

  return prices.map((entry) => ({
    id: entry.finish,
    title: `${card.name} · ${pokemonTcgplayerFinishLabel(entry.finish)}`,
    detail,
    url: entry.url ?? fallbackUrl,
    marketCad: entry.market_cad,
    marketUsd: entry.market_usd,
    lowCad: entry.low_cad,
    lowUsd: entry.low_usd,
    priceDate: entry.price_date,
  }));
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const clean = String(value).trim();
  return clean.length > 0 ? clean : null;
}

function price(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
}
