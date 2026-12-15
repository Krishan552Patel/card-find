import "server-only";

import { getOracleConnection, getOracleDbModule } from "./oracle-client";
import type { LowestPriceStat } from "./lowest-price-stats";
import type {
  RiftboundPriceHistoryPoint,
  RiftboundRetailerPrice,
} from "./riftbound-prices";

const RETAILER_NAMES: Record<string, string> = {
  invasion: "Invasion Comics",
  gobelin: "Gobelin d'Argent",
  etb: "Enter the Battlefield",
};

/**
 * Lowest NM in-stock price per card plus how many distinct stores have an NM
 * copy in stock, keyed by lowercased riftbound_id.
 */
export async function getOracleRiftboundLowestPriceStats(): Promise<Map<string, LowestPriceStat>> {
  const rows = await executeOracleRows(
    `
    SELECT
      LOWER(riftbound_id) "riftbound_id",
      MIN(price_cad) "price_cad",
      COUNT(DISTINCT retailer_slug) "stores"
    FROM oracle_shadow_riftbound_products
    WHERE in_stock = 1
      AND price_cad > 0
      AND condition_code = 'NM'
    GROUP BY LOWER(riftbound_id)
    `,
  );

  const map = new Map<string, LowestPriceStat>();
  for (const row of rows) {
    const id = text(row.riftbound_id)?.toLowerCase();
    const price = money(row.price_cad);
    if (id && Number.isFinite(price) && price > 0) {
      map.set(id, { price, stores: Number(row.stores) || 0 });
    }
  }
  return map;
}

export async function getOracleRiftboundCardPrices(
  riftboundId: string,
): Promise<RiftboundRetailerPrice[]> {
  const rows = await executeOracleRows(
    `
    SELECT
      retailer_slug "retailer_slug",
      external_variant_id "external_variant_id",
      product_title "product_title",
      variant_title "variant_title",
      price_cad "price_cad",
      compare_at_price_cad "compare_at_price_cad",
      in_stock "in_stock",
      product_url "product_url",
      riftbound_id "riftbound_id",
      condition_code "condition",
      source_updated_at "updated_at"
    FROM oracle_shadow_riftbound_products
    WHERE LOWER(riftbound_id) = LOWER(:riftboundId)
    ORDER BY in_stock DESC, price_cad ASC, source_updated_at DESC
    `,
    { riftboundId },
  );

  return rows.map((row) => {
    const retailerSlug = text(row.retailer_slug) ?? "";
    return {
      retailer_slug: retailerSlug,
      external_variant_id: text(row.external_variant_id),
      retailer_name: RETAILER_NAMES[retailerSlug] ?? retailerSlug,
      product_title: text(row.product_title),
      variant_title: text(row.variant_title),
      price_cad: money(row.price_cad),
      compare_at_price_cad:
        row.compare_at_price_cad == null ? null : money(row.compare_at_price_cad),
      in_stock: bool(row.in_stock),
      product_url: text(row.product_url),
      riftbound_id: text(row.riftbound_id) ?? riftboundId,
      condition: text(row.condition) ?? "NM",
      updated_at: timestamp(row.updated_at),
    };
  });
}

export async function getOracleRiftboundPriceHistory(
  riftboundId: string,
): Promise<RiftboundPriceHistoryPoint[]> {
  const rows = await executeOracleRows(
    `
    SELECT
      TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') "scraped_date",
      MIN(price_cad) "price_cad",
      1 "in_stock",
      retailer_slug "retailer_slug",
      riftbound_id "riftbound_id",
      condition_code "condition"
    FROM oracle_shadow_riftbound_products
    WHERE LOWER(riftbound_id) = LOWER(:riftboundId)
      AND in_stock = 1
      AND price_cad > 0
    GROUP BY retailer_slug, riftbound_id, condition_code
    ORDER BY retailer_slug, condition_code
    `,
    { riftboundId },
  );

  return rows.map((row) => {
    const retailerSlug = text(row.retailer_slug) ?? "";
    return {
      scraped_date: text(row.scraped_date) ?? "",
      price_cad: money(row.price_cad),
      in_stock: bool(row.in_stock),
      retailer_slug: retailerSlug,
      external_variant_id: text(row.external_variant_id),
      retailer_name: RETAILER_NAMES[retailerSlug] ?? retailerSlug,
      riftbound_id: text(row.riftbound_id) ?? riftboundId,
      condition: text(row.condition) ?? "NM",
    };
  });
}

export interface RiftboundPriceFreshness {
  lastScrapeAt: string | null;      // last oracle_shadow_run_log row for riftbound-*
  lastListingUpdateAt: string | null; // MAX(source_updated_at) in shadow products table
  totalRows: number;                 // all rows in oracle_shadow_riftbound_products
  inStockNmRows: number;             // in_stock=1 AND condition_code='NM' rows
  stale: boolean;                    // true if > 8 h since last scrape
  hoursSinceLastScrape: number | null;
  recentRuns: Array<{               // up to 5 most recent scraper runs
    retailer: string;
    rowsWritten: number;
    durationSeconds: number;
    createdAt: string;
  }>;
}

export async function getOracleRiftboundPriceFreshness(): Promise<RiftboundPriceFreshness> {
  // Run three queries: freshness summary, row counts, recent run log
  const [summaryRows, countRows, runRows] = await Promise.all([
    executeOracleRows<Record<string, unknown>>(
      `SELECT
        (SELECT MAX(created_at)
         FROM oracle_shadow_run_log
         WHERE source_name LIKE 'riftbound-%'
           AND rows_read > 0
        ) "last_scrape_at",
        (SELECT MAX(source_updated_at)
         FROM oracle_shadow_riftbound_products
        ) "last_listing_update_at"
       FROM dual`,
    ),
    executeOracleRows<Record<string, unknown>>(
      `SELECT
        COUNT(*) "total_rows",
        SUM(CASE WHEN in_stock = 1 AND condition_code = 'NM' THEN 1 ELSE 0 END) "in_stock_nm_rows"
       FROM oracle_shadow_riftbound_products`,
    ),
    executeOracleRows<Record<string, unknown>>(
      `SELECT retailer_slug "retailer_slug",
              rows_written "rows_written",
              duration_seconds "duration_seconds",
              created_at "created_at"
       FROM (
         SELECT retailer_slug, rows_written, duration_seconds, created_at
         FROM oracle_shadow_run_log
         WHERE source_name LIKE 'riftbound-%'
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
