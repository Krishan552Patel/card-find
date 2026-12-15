import "server-only";

import { getOracleConnection, getOracleDbModule } from "./oracle-client";
import type { LowestPriceStat } from "./lowest-price-stats";

export interface PokemonRetailerPrice {
  retailer_slug: string;
  retailer_name: string;
  product_title: string | null;
  variant_title: string | null;
  price_cad: number;
  compare_at_price_cad: number | null;
  in_stock: boolean;
  product_url: string | null;
  tcgdex_id: string;
  condition: string;
  finish: string | null;
  updated_at: string;
}

export interface PokemonPriceHistoryPoint {
  scraped_date: string;
  price_cad: number;
  in_stock: boolean;
  retailer_slug: string;
  retailer_name: string;
  tcgdex_id: string;
  condition: string;
  finish: string | null;
}

// Populated at runtime from POKEMON_RETAILER_NAMES env var (JSON object, optional).
// The scraper writes retailer_slug; this map provides the display name.
const RETAILER_NAMES: Record<string, string> = (() => {
  try {
    const raw = process.env.POKEMON_RETAILER_NAMES;
    if (raw) return JSON.parse(raw) as Record<string, string>;
  } catch {
    // ignore
  }
  return {};
})();

export function oraclePokemonPriceReadsEnabled() {
  return process.env.ORACLE_POKEMON_PRICE_READS !== "0";
}

/**
 * Returns the lowest NM in-stock price per card and how many distinct stores
 * have an NM copy in stock, keyed by lowercased tcgdex_id.
 * Used to show prices (and "· 3 stores") in the card grid.
 */
export async function getOraclePokemonLowestPriceStats(): Promise<Map<string, LowestPriceStat>> {
  const rows = await executeOracleRows(
    `
    SELECT
      LOWER(tcgdex_id) "tcgdex_id",
      MIN(price_cad) "price_cad",
      COUNT(DISTINCT retailer_slug) "stores"
    FROM oracle_shadow_pokemon_products
    WHERE in_stock = 1
      AND price_cad > 0
      AND condition_code = 'NM'
    GROUP BY LOWER(tcgdex_id)
    `,
  );
  return statsFromRows(rows);
}

export async function getOraclePokemonLowestPriceStatsForIds(
  tcgdexIds: string[],
): Promise<Map<string, LowestPriceStat>> {
  if (tcgdexIds.length === 0) return new Map();

  const binds: Record<string, string> = {};
  const placeholders = tcgdexIds.map((id, idx) => {
    const key = `id${idx}`;
    binds[key] = id.toLowerCase();
    return `:${key}`;
  });

  const rows = await executeOracleRows(
    `
    SELECT
      LOWER(tcgdex_id) "tcgdex_id",
      MIN(price_cad) "price_cad",
      COUNT(DISTINCT retailer_slug) "stores"
    FROM oracle_shadow_pokemon_products
    WHERE LOWER(tcgdex_id) IN (${placeholders.join(", ")})
      AND in_stock = 1
      AND price_cad > 0
      AND condition_code = 'NM'
    GROUP BY LOWER(tcgdex_id)
    `,
    binds,
  );
  return statsFromRows(rows);
}

function statsFromRows(rows: Record<string, unknown>[]): Map<string, LowestPriceStat> {
  const map = new Map<string, LowestPriceStat>();
  for (const row of rows) {
    const id = text(row.tcgdex_id)?.toLowerCase();
    const price = money(row.price_cad);
    if (id && Number.isFinite(price) && price > 0) {
      map.set(id, { price, stores: Number(row.stores) || 0 });
    }
  }
  return map;
}

/**
 * Returns all current retailer listings for a single TCGdex card id.
 */
export async function getOraclePokemonCardPrices(
  tcgdexId: string,
): Promise<PokemonRetailerPrice[]> {
  const rows = await executeOracleRows(
    `
    SELECT
      retailer_slug           "retailer_slug",
      product_title           "product_title",
      variant_title           "variant_title",
      price_cad               "price_cad",
      compare_at_price_cad    "compare_at_price_cad",
      in_stock                "in_stock",
      product_url             "product_url",
      tcgdex_id               "tcgdex_id",
      condition_code          "condition",
      raw_tags                "finish",
      source_updated_at       "updated_at"
    FROM oracle_shadow_pokemon_products
    WHERE LOWER(tcgdex_id) = LOWER(:tcgdexId)
    ORDER BY in_stock DESC, price_cad ASC, source_updated_at DESC
    `,
    { tcgdexId },
  );

  return rows.map((row) => {
    const retailerSlug = text(row.retailer_slug) ?? "";
    return {
      retailer_slug: retailerSlug,
      retailer_name: RETAILER_NAMES[retailerSlug] ?? retailerSlug,
      product_title: text(row.product_title),
      variant_title: text(row.variant_title),
      price_cad: money(row.price_cad),
      compare_at_price_cad:
        row.compare_at_price_cad == null ? null : money(row.compare_at_price_cad),
      in_stock: bool(row.in_stock),
      product_url: text(row.product_url),
      tcgdex_id: text(row.tcgdex_id) ?? tcgdexId,
      condition: text(row.condition) ?? "NM",
      finish: text(row.finish),
      updated_at: timestamp(row.updated_at),
    };
  });
}

/**
 * Returns today's in-stock listings as pseudo price-history points. A proper
 * multi-day history view is built by the R2 set files populated by the
 * scraper's sync_pokemon_oracle_price_sets_to_r2() call.
 */
export async function getOraclePokemonPriceHistory(
  tcgdexId: string,
): Promise<PokemonPriceHistoryPoint[]> {
  const rows = await executeOracleRows(
    `
    SELECT
      TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') "scraped_date",
      MIN(price_cad)                       "price_cad",
      1                                    "in_stock",
      retailer_slug                        "retailer_slug",
      tcgdex_id                            "tcgdex_id",
      condition_code                       "condition",
      NULL                                 "finish"
    FROM oracle_shadow_pokemon_products
    WHERE LOWER(tcgdex_id) = LOWER(:tcgdexId)
      AND in_stock = 1
      AND price_cad > 0
    GROUP BY retailer_slug, tcgdex_id, condition_code
    ORDER BY retailer_slug, condition_code
    `,
    { tcgdexId },
  );

  return rows.map((row) => {
    const retailerSlug = text(row.retailer_slug) ?? "";
    return {
      scraped_date: text(row.scraped_date) ?? "",
      price_cad: money(row.price_cad),
      in_stock: bool(row.in_stock),
      retailer_slug: retailerSlug,
      retailer_name: RETAILER_NAMES[retailerSlug] ?? retailerSlug,
      tcgdex_id: text(row.tcgdex_id) ?? tcgdexId,
      condition: text(row.condition) ?? "NM",
      finish: text(row.finish),
    };
  });
}

export interface PokemonPriceFreshness {
  lastScrapeAt: string | null;
  lastListingUpdateAt: string | null;
  totalRows: number;
  inStockNmRows: number;
  stale: boolean;
  hoursSinceLastScrape: number | null;
  recentRuns: Array<{
    retailer: string;
    rowsWritten: number;
    durationSeconds: number;
    createdAt: string;
  }>;
}

export async function getOraclePokemonPriceFreshness(): Promise<PokemonPriceFreshness> {
  const [summaryRows, countRows, runRows] = await Promise.all([
    executeOracleRows<Record<string, unknown>>(
      `SELECT
        (SELECT MAX(created_at)
         FROM oracle_shadow_run_log
         WHERE source_name LIKE 'pokemon-%'
           AND rows_read > 0
        ) "last_scrape_at",
        (SELECT MAX(source_updated_at)
         FROM oracle_shadow_pokemon_products
        ) "last_listing_update_at"
       FROM dual`,
    ),
    executeOracleRows<Record<string, unknown>>(
      `SELECT
        COUNT(*) "total_rows",
        SUM(CASE WHEN in_stock = 1 AND condition_code = 'NM' THEN 1 ELSE 0 END) "in_stock_nm_rows"
       FROM oracle_shadow_pokemon_products`,
    ),
    executeOracleRows<Record<string, unknown>>(
      `SELECT retailer_slug "retailer_slug",
              rows_written "rows_written",
              duration_seconds "duration_seconds",
              created_at "created_at"
       FROM (
         SELECT retailer_slug, rows_written, duration_seconds, created_at
         FROM oracle_shadow_run_log
         WHERE source_name LIKE 'pokemon-%'
         ORDER BY created_at DESC
       )
       WHERE ROWNUM <= 5`,
    ),
  ]);

  const summary = summaryRows[0] ?? {};
  const counts  = countRows[0]  ?? {};

  const lastScrapeAt        = summary.last_scrape_at instanceof Date
    ? summary.last_scrape_at.toISOString()
    : text(summary.last_scrape_at);
  const lastListingUpdateAt = summary.last_listing_update_at instanceof Date
    ? summary.last_listing_update_at.toISOString()
    : text(summary.last_listing_update_at);

  const anchor = lastScrapeAt || lastListingUpdateAt;
  const hoursSinceLastScrape = anchor
    ? (Date.now() - new Date(anchor).getTime()) / (1000 * 60 * 60)
    : null;

  return {
    lastScrapeAt,
    lastListingUpdateAt,
    totalRows:      Number(counts.total_rows   ?? 0),
    inStockNmRows:  Number(counts.in_stock_nm_rows ?? 0),
    stale: hoursSinceLastScrape === null || hoursSinceLastScrape > 8,
    hoursSinceLastScrape,
    recentRuns: runRows.map((r) => ({
      retailer:        text(r.retailer_slug)   ?? "unknown",
      rowsWritten:     Number(r.rows_written   ?? 0),
      durationSeconds: Number(r.duration_seconds ?? 0),
      createdAt:       r.created_at instanceof Date
        ? r.created_at.toISOString()
        : text(r.created_at) ?? "",
    })),
  };
}

// ── Internal helpers ──────────────────────────────────────────────────────────

async function executeOracleRows<T extends Record<string, unknown> = Record<string, unknown>>(
  query: string,
  binds: Record<string, string | number | null> = {},
): Promise<T[]> {
  const connection = await getOracleConnection();
  try {
    const oracledb = await getOracleDbModule();
    const result = await connection.execute<T>(query, binds, {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
    });
    return (result.rows ?? []) as T[];
  } finally {
    await connection.close();
  }
}

function text(value: unknown) {
  if (value === null || value === undefined) return null;
  const clean = String(value).trim();
  return clean.length > 0 ? clean : null;
}

function money(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function bool(value: unknown) {
  return value === true || value === 1 || value === "1";
}

function timestamp(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  return text(value) ?? "";
}
