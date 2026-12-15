import {
  deckMetadataKey,
  getOracleDeckPrintingMetadataByNames,
  getOraclePriceMetadataForCard,
  getOraclePrintingToCardMap,
  getOracleRetailerNames,
  type OraclePrintingPriceMetadata,
} from "./oracle-catalog";
import { getOracleConnection, getOracleDbModule } from "./oracle-client";
import type { CardCondition, PriceFreshness, RetailerPrice } from "./types";
import type { Connection } from "oracledb";

interface OracleCurrentRow {
  [key: string]: unknown;
  retailer_slug: string | null;
  external_variant_id: string | null;
  product_title: string | null;
  variant_title: string | null;
  price_cad: number | string | null;
  compare_at_price_cad: number | string | null;
  in_stock: number | boolean | string | null;
  product_url: string | null;
  printing_unique_id: string | null;
  condition: string | null;
  source_updated_at: string | Date | null;
}

export interface DeckPriceRow {
  card_name: string;
  card_unique_id: string;
  image_url: string | null;
  retailer_slug: string;
  retailer_name: string;
  shopify_variant_id: string;
  price_cad: number;
  product_url: string;
  foiling: string | null;
  edition: string | null;
  rarity: string | null;
  set_id: string | null;
  card_id: string | null;
}

export async function getOracleCardPrices(
  cardUniqueId: string,
  inStockOnly: boolean
): Promise<RetailerPrice[]> {
  const metadataRows = await getPriceMetadataForCard(cardUniqueId);
  const printingIds = metadataRows.map((row) => row.unique_id);
  if (printingIds.length === 0) return [];

  const rows = await fetchOracleCurrentRowsByPrintings(printingIds, {
    inStockOnly,
    nmOnly: false,
  });
  const retailerNames = await getRetailerNames(rows.map((row) => text(row.retailer_slug)));
  const metadata = new Map(metadataRows.map((row) => [row.unique_id, row]));

  return rows.flatMap((row) => {
    const printingId = text(row.printing_unique_id);
    const printing = printingId ? metadata.get(printingId) : undefined;
    const retailerSlug = text(row.retailer_slug);
    const variantId = text(row.external_variant_id);
    if (!printing || !retailerSlug || !variantId) return [];

    return [{
      retailer_slug: retailerSlug,
      retailer_name: retailerNames[retailerSlug] ?? retailerSlug,
      product_title: text(row.product_title) ?? "",
      variant_title: text(row.variant_title) ?? "",
      price_cad: money(row.price_cad),
      compare_at_price_cad:
        row.compare_at_price_cad === null || row.compare_at_price_cad === undefined
          ? null
          : money(row.compare_at_price_cad),
      in_stock: bool(row.in_stock),
      product_url: text(row.product_url) ?? "",
      printing_unique_id: printing.unique_id,
      card_id: printing.card_id,
      foiling: printing.foiling,
      foiling_name: printing.foiling_name,
      edition: printing.edition,
      edition_name: printing.edition_name,
      rarity: printing.rarity,
      rarity_name: printing.rarity_name,
      set_name: printing.set_name,
      condition: normalizeCondition(row.condition),
      updated_at: timestamp(row.source_updated_at),
    }];
  }).sort(compareRetailerPrices);
}

export async function getOracleLowestNMPricesByPrinting(
  printingUniqueIds: string[]
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  const connection = await getOracleConnection();
  try {
    for (const idChunk of chunks(unique(printingUniqueIds), 900)) {
      const binds = bindList("printing", idChunk);
      const query = `
        SELECT
          printing_unique_id "printing_unique_id",
          MIN(price_cad) "lowest_price"
        FROM oracle_shadow_fab_products
        WHERE in_stock = 1
          AND condition_code = 'NM'
          AND price_cad > 0
          AND printing_unique_id IN (${binds.placeholders})
        GROUP BY printing_unique_id
      `;
      const rows = await executeOracleRows(connection, query, binds.values);
      for (const row of rows) {
        const printingId = text(row.printing_unique_id);
        if (printingId) result[printingId] = money(row.lowest_price);
      }
    }
  } finally {
    await connection.close();
  }
  return result;
}

export async function getOracleLowestNMPricesByCard(
  cardUniqueIds: string[]
): Promise<Record<string, number>> {
  const printingToCard = await getPrintingToCardMap(cardUniqueIds);
  const printingPrices = await getOracleLowestNMPricesByPrinting(
    Array.from(printingToCard.keys())
  );

  const result: Record<string, number> = {};
  for (const [printingId, price] of Object.entries(printingPrices)) {
    const cardId = printingToCard.get(printingId);
    if (!cardId) continue;
    if (result[cardId] === undefined || price < result[cardId]) {
      result[cardId] = price;
    }
  }
  return result;
}

export interface DeckCardRequest {
  name: string;
  pitch: string | null;
}

/**
 * Prices every line of a deck list in three round trips — one for printing
 * metadata, one for current listings, one (memoised) for retailer names —
 * instead of three per card.
 *
 * Returns one entry per request, positionally aligned with `requests`, so
 * duplicate lines each get their own copy.
 */
export async function getOracleDeckCardAllPricesBatch(
  requests: DeckCardRequest[]
): Promise<DeckPriceRow[][]> {
  if (requests.length === 0) return [];

  const metadataByKey = await getOracleDeckPrintingMetadataByNames(
    requests.map((request) => request.name)
  );

  const perRequestMetadata = requests.map((request) =>
    metadataByKey.get(deckMetadataKey(request.name, request.pitch)) ?? []
  );
  const allPrintingIds = perRequestMetadata.flatMap((rows) =>
    rows.map((row) => row.printing_unique_id)
  );
  if (allPrintingIds.length === 0) return requests.map(() => []);

  const priceRows = await fetchOracleCurrentRowsByPrintings(allPrintingIds, {
    inStockOnly: true,
    nmOnly: true,
  });
  const retailerNames = await getRetailerNames(priceRows.map((row) => text(row.retailer_slug)));

  // Listings grouped by printing, so each deck line just reads its own keys.
  const listingsByPrinting = new Map<string, OracleCurrentRow[]>();
  for (const row of priceRows) {
    const printingId = text(row.printing_unique_id);
    if (!printingId) continue;
    const bucket = listingsByPrinting.get(printingId);
    if (bucket) bucket.push(row);
    else listingsByPrinting.set(printingId, [row]);
  }

  return perRequestMetadata.map((metadataRows) =>
    metadataRows
      .flatMap((printing) =>
        (listingsByPrinting.get(printing.printing_unique_id) ?? []).flatMap((row) => {
          const retailerSlug = text(row.retailer_slug);
          const variantId = text(row.external_variant_id);
          if (!retailerSlug || !variantId) return [];

          return [{
            card_name: printing.card_name,
            card_unique_id: printing.card_unique_id,
            image_url: printing.image_url,
            retailer_slug: retailerSlug,
            retailer_name: retailerNames[retailerSlug] ?? retailerSlug,
            shopify_variant_id: variantId,
            price_cad: money(row.price_cad),
            product_url: text(row.product_url) ?? "",
            foiling: printing.foiling,
            edition: printing.edition,
            rarity: printing.rarity,
            set_id: printing.set_id,
            card_id: printing.card_id,
          }];
        })
      )
      .sort((a, b) =>
        (a.foiling ?? "").localeCompare(b.foiling ?? "") ||
        a.price_cad - b.price_cad
      )
  );
}

export async function getOracleDeckCardAllPrices(
  name: string,
  pitch: string | null
): Promise<DeckPriceRow[]> {
  const [rows] = await getOracleDeckCardAllPricesBatch([{ name, pitch }]);
  return rows ?? [];
}

export async function getOraclePriceFreshness(): Promise<PriceFreshness> {
  const connection = await getOracleConnection();
  try {
    const rows = await executeOracleRows(
      connection,
      `
      SELECT
        (
          SELECT MAX(created_at)
          FROM oracle_shadow_run_log
          WHERE source_name LIKE 'fab-%'
            AND rows_read > 0
        ) "last_successful_scrape_at",
        (
          SELECT MAX(source_updated_at)
          FROM oracle_shadow_fab_products
        ) "last_listing_update_at",
        (
          SELECT MAX(shadow_updated_at)
          FROM oracle_shadow_fab_products
        ) "last_shadow_update_at"
      FROM dual
      `,
      {},
    );

    const row = rows[0] ?? {};
    const lastSuccessfulScrapeAt = timestamp(row.last_successful_scrape_at);
    const lastListingUpdateAt =
      timestamp(row.last_listing_update_at) || timestamp(row.last_shadow_update_at);
    const freshnessSource = lastSuccessfulScrapeAt || lastListingUpdateAt;
    const hoursSinceLastUpdate = freshnessSource
      ? (Date.now() - new Date(freshnessSource).getTime()) / (1000 * 60 * 60)
      : null;

    return {
      lastSuccessfulScrapeAt,
      lastListingUpdateAt,
      lastHistoryWriteAt: null,
      latestHistoryDate: null,
      stale: hoursSinceLastUpdate === null || hoursSinceLastUpdate > 8,
      hoursSinceLastUpdate,
    };
  } finally {
    await connection.close();
  }
}

async function fetchOracleCurrentRowsByPrintings(
  printingIds: string[],
  options: { inStockOnly: boolean; nmOnly: boolean }
) {
  const connection = await getOracleConnection();
  try {
    const output: OracleCurrentRow[] = [];
    for (const idChunk of chunks(unique(printingIds), 900)) {
      const binds = bindList("printing", idChunk);
      const stockFilter = options.inStockOnly ? "AND in_stock = 1" : "";
      const conditionFilter = options.nmOnly ? "AND condition_code = 'NM'" : "";
      const rows = await executeOracleRows<OracleCurrentRow>(
        connection,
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
          printing_unique_id "printing_unique_id",
          condition_code "condition",
          source_updated_at "source_updated_at"
        FROM oracle_shadow_fab_products
        WHERE printing_unique_id IN (${binds.placeholders})
          ${stockFilter}
          ${conditionFilter}
          AND price_cad > 0
        ORDER BY in_stock DESC, price_cad ASC, retailer_slug, external_variant_id
        `,
        binds.values
      );
      output.push(...rows);
    }
    return output;
  } finally {
    await connection.close();
  }
}

async function getPriceMetadataForCard(
  cardUniqueId: string
): Promise<OraclePrintingPriceMetadata[]> {
  return getOraclePriceMetadataForCard(cardUniqueId);
}

async function getPrintingToCardMap(cardUniqueIds: string[]) {
  return getOraclePrintingToCardMap(cardUniqueIds);
}

async function getRetailerNames(slugs: Array<string | null>) {
  return getOracleRetailerNames(slugs);
}

async function executeOracleRows<T extends Record<string, unknown> = Record<string, unknown>>(
  connection: Connection,
  query: string,
  binds: Record<string, string>
): Promise<T[]> {
  const oracledb = await getOracleDbModule();
  const result = await connection.execute<T>(query, binds, {
    outFormat: oracledb.OUT_FORMAT_OBJECT,
  });
  return (result.rows ?? []) as T[];
}

function bindList(prefix: string, values: string[]) {
  const binds: Record<string, string> = {};
  const placeholders = values.map((value, index) => {
    const key = `${prefix}_${index}`;
    binds[key] = value;
    return `:${key}`;
  });
  return {
    placeholders: placeholders.join(", "),
    values: binds,
  };
}

function chunks<T>(items: T[], size: number) {
  const output: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    output.push(items.slice(index, index + size));
  }
  return output;
}

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function compareRetailerPrices(a: RetailerPrice, b: RetailerPrice) {
  if (a.in_stock !== b.in_stock) return a.in_stock ? -1 : 1;
  return (
    a.price_cad - b.price_cad ||
    a.retailer_slug.localeCompare(b.retailer_slug)
  );
}

function normalizeCondition(value: unknown): CardCondition {
  const clean = text(value);
  if (
    clean === "NM" ||
    clean === "LP" ||
    clean === "MP" ||
    clean === "HP" ||
    clean === "DMG"
  ) {
    return clean;
  }
  return "NM";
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
