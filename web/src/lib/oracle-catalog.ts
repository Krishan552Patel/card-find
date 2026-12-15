import { getOracleConnection, getOracleDbModule } from "./oracle-client";
import { withCache, TTL } from "./cache";
import { normalizeCardId, parseJsonArray } from "./utils";
import type { Card, FilterOptions, Printing, SearchResult } from "./types";
import type { Connection } from "oracledb";

interface CardRow extends Record<string, unknown> {
  unique_id: string;
  name: string;
  color: string | null;
  pitch: string | null;
  cost: string | null;
  power: string | null;
  defense: string | null;
  health: string | null;
  intelligence: string | null;
  types: string | null;
  traits: string | null;
  card_keywords: string | null;
  functional_text: string | null;
  functional_text_plain: string | null;
  type_text: string | null;
  blitz_legal: number | string | null;
  cc_legal: number | string | null;
  commoner_legal: number | string | null;
  ll_legal: number | string | null;
  image_url: string | null;
}

export interface OraclePrintingPriceMetadata {
  unique_id: string;
  card_id: string;
  foiling: string | null;
  foiling_name: string | null;
  edition: string | null;
  edition_name: string | null;
  rarity: string | null;
  rarity_name: string | null;
  set_name: string | null;
}

export interface OracleDeckPrintingMetadata {
  card_name: string;
  card_unique_id: string;
  printing_unique_id: string;
  image_url: string | null;
  foiling: string | null;
  edition: string | null;
  rarity: string | null;
  set_id: string | null;
  card_id: string | null;
}

export interface OracleCardIndexEntry {
  i: string;
  n: string;
  t: string;
  m: string;
  c: string;
  s: string;
}

export interface OracleCrossFilters {
  keywords?: string[];
  subtypes?: string[];
  talent?: string;
  fusion?: string[];
  specialization?: string;
  class?: string;
  artVariation?: string;
  set?: string;
  edition?: string;
}

interface BrowsePrinting {
  unique_id: string;
  card_unique_id: string;
  card_id: string | null;
  set_id: string | null;
  edition: string | null;
  foiling: string | null;
  rarity: string | null;
  image_url: string | null;
  art_variations: string[];
}

interface BrowseData {
  cards: Card[];
  printings: BrowsePrinting[];
  // lowest_price: any condition (drives "in stock"); lowest_nm_price: Near
  // Mint only (shown on tiles and used for price sort, like Magic/Pokemon/
  // Riftbound). null when the printing has stock but no NM copy.
  // nm_retailers: slugs of stores with an NM copy of the printing in stock;
  // tiles union these across a card's matching printings for "· 3 stores".
  prices: Array<{
    printing_unique_id: string;
    lowest_price: number;
    lowest_nm_price: number | null;
    nm_retailers: string[];
  }>;
}

const RARITY_NAMES: Record<string, string> = {
  C: "Common",
  R: "Rare",
  S: "Super Rare",
  M: "Majestic",
  L: "Legendary",
  F: "Fabled",
  V: "Marvel",
  T: "Token",
  P: "Promo",
  B: "Bronze",
};
const RARITY_ORDER = ["C", "R", "S", "M", "L", "F", "V", "T", "P", "B"];

const FOILING_NAMES: Record<string, string> = {
  S: "Standard",
  R: "Rainbow Foil",
  C: "Cold Foil",
  G: "Gold Cold Foil",
};
const FOILING_ORDER = ["S", "R", "C", "G"];

const EDITION_NAMES: Record<string, string> = {
  A: "Alpha",
  F: "First Edition",
  U: "Unlimited",
  N: "Normal",
};
const EDITION_ORDER = ["A", "F", "U", "N"];

const CLASS_NAMES = [
  "Adjudicator", "Assassin", "Bard", "Brute", "Generic", "Guardian",
  "Illusionist", "Mechanologist", "Merchant", "Necromancer", "Ninja",
  "Pirate", "Ranger", "Runeblade", "Shapeshifter", "Thief", "Warrior", "Wizard",
];
const TALENT_NAMES = [
  "Chaos", "Draconic", "Earth", "Elemental", "Ice",
  "Light", "Lightning", "Mystic", "Revered", "Reviled", "Royal", "Shadow",
];
const FUSION_NAMES = ["Earth", "Ice", "Lightning"];

export async function getOracleCard(uniqueId: string): Promise<Card | null> {
  const rows = await executeOracleRows<CardRow>(
    `
    SELECT
      c.unique_id "unique_id",
      c.name "name",
      c.color "color",
      c.pitch "pitch",
      c.cost "cost",
      c.power "power",
      c.defense "defense",
      c.health "health",
      c.intelligence "intelligence",
      c.types "types",
      c.traits "traits",
      c.card_keywords "card_keywords",
      c.functional_text "functional_text",
      c.functional_text_plain "functional_text_plain",
      c.type_text "type_text",
      c.blitz_legal "blitz_legal",
      c.cc_legal "cc_legal",
      c.commoner_legal "commoner_legal",
      c.ll_legal "ll_legal",
      (
        SELECT p.image_url
        FROM fab_catalog_printings p
        WHERE p.card_unique_id = c.unique_id
          AND p.image_url IS NOT NULL
        ORDER BY p.card_id
        FETCH FIRST 1 ROW ONLY
      ) "image_url"
    FROM fab_catalog_cards c
    WHERE c.unique_id = :uniqueId
    `,
    { uniqueId }
  );
  return rows[0] ? mapCard(rows[0]) : null;
}

export async function getOraclePrintingParent(printingUniqueId: string): Promise<string | null> {
  const rows = await executeOracleRows<{ card_unique_id: string }>(
    `SELECT card_unique_id "card_unique_id"
     FROM fab_catalog_printings
     WHERE unique_id = :printingUniqueId`,
    { printingUniqueId }
  );
  return text(rows[0]?.card_unique_id);
}

export async function getOracleCardPrintings(cardUniqueId: string): Promise<Printing[]> {
  const rows = await executeOracleRows(
    `
    SELECT
      p.unique_id "unique_id",
      p.card_unique_id "card_unique_id",
      p.card_id "card_id",
      p.set_id "set_id",
      s.name "set_name",
      p.edition "edition",
      p.foiling "foiling",
      p.rarity "rarity",
      r.name "rarity_name",
      f.name "foiling_name",
      p.image_url "image_url",
      p.tcgplayer_url "tcgplayer_url",
      p.artists "artists",
      p.flavor_text "flavor_text"
    FROM fab_catalog_printings p
    LEFT JOIN fab_catalog_sets s ON p.set_id = s.set_code
    LEFT JOIN fab_catalog_rarities r ON p.rarity = r.unique_id
    LEFT JOIN fab_catalog_foilings f ON p.foiling = f.unique_id
    WHERE p.card_unique_id = :cardUniqueId
    ORDER BY p.set_id, p.edition, p.foiling
    `,
    { cardUniqueId }
  );

  return rows.map((row) => ({
    unique_id: text(row.unique_id) ?? "",
    card_unique_id: text(row.card_unique_id) ?? "",
    card_id: text(row.card_id) ?? "",
    set_id: text(row.set_id) ?? "",
    set_name: text(row.set_name),
    edition: text(row.edition),
    foiling: text(row.foiling),
    rarity: text(row.rarity),
    rarity_name: text(row.rarity_name),
    foiling_name: text(row.foiling_name),
    image_url: text(row.image_url),
    tcgplayer_url: text(row.tcgplayer_url),
    artists: parseJsonArray(text(row.artists)),
    flavor_text: text(row.flavor_text),
  }));
}

export async function searchOracleCardsQuick(
  query: string,
  limit: number = 20
): Promise<SearchResult[]> {
  const q = query.toLowerCase();
  const rows = await executeOracleRows(
    `
    SELECT
      c.unique_id "unique_id",
      c.name "name",
      c.type_text "type_text",
      (
        SELECT p.image_url
        FROM fab_catalog_printings p
        WHERE p.card_unique_id = c.unique_id
          AND p.image_url IS NOT NULL
        ORDER BY p.card_id
        FETCH FIRST 1 ROW ONLY
      ) "image_url"
    FROM fab_catalog_cards c
    WHERE LOWER(c.name) LIKE :contains
    ORDER BY
      CASE
        WHEN LOWER(c.name) = :exact THEN 0
        WHEN LOWER(c.name) LIKE :prefix THEN 1
        ELSE 2
      END,
      c.name
    FETCH FIRST ${safeLimit(limit, 100)} ROWS ONLY
    `,
    { contains: `%${q}%`, exact: q, prefix: `${q}%` }
  );
  return rows.map(mapSearchResult);
}

export async function lookupOracleCardsByNames(names: string[]) {
  if (names.length === 0) return [];
  const output: Array<{ unique_id: string; name: string; image_url: string | null }> = [];
  const lowered = unique(names.map((name) => name.toLowerCase()));
  const connection = await getOracleConnection();
  try {
    for (const nameChunk of chunks(lowered, 900)) {
      const binds = bindList("name", nameChunk);
      const rows = await executeOracleRowsWithConnection(
        connection,
        `
        SELECT
          c.unique_id "unique_id",
          c.name "name",
          (
            SELECT p.image_url
            FROM fab_catalog_printings p
            WHERE p.card_unique_id = c.unique_id
              AND p.image_url IS NOT NULL
            ORDER BY p.card_id
            FETCH FIRST 1 ROW ONLY
          ) "image_url"
        FROM fab_catalog_cards c
        WHERE LOWER(c.name) IN (${binds.placeholders})
        ORDER BY c.name
        `,
        binds.values
      );
      output.push(...rows.map((row) => ({
        unique_id: text(row.unique_id) ?? "",
        name: text(row.name) ?? "",
        image_url: text(row.image_url),
      })));
    }
  } finally {
    await connection.close();
  }
  return output;
}

export async function getOracleFilterOptions(): Promise<FilterOptions> {
  const connection = await getOracleConnection();
  try {
    const setsRows = await executeOracleRowsWithConnection(connection, `
        SELECT DISTINCT s.set_code "set_code", s.name "name"
        FROM fab_catalog_sets s
        JOIN fab_catalog_printings p ON p.set_id = s.set_code
        ORDER BY s.name
      `);
    const rarityRows = await executeOracleRowsWithConnection(connection, `
        SELECT DISTINCT rarity "code"
        FROM fab_catalog_printings
        WHERE rarity IS NOT NULL
        ORDER BY rarity
      `);
    const foilingRows = await executeOracleRowsWithConnection(connection, `
        SELECT DISTINCT foiling "code"
        FROM fab_catalog_printings
        WHERE foiling IS NOT NULL
        ORDER BY foiling
      `);
    const editionRows = await executeOracleRowsWithConnection(connection, `
        SELECT DISTINCT edition "code"
        FROM fab_catalog_printings
        WHERE edition IS NOT NULL
        ORDER BY edition
      `);
    const retailerRows = await executeOracleRowsWithConnection(connection, `
        SELECT r.slug "slug", r.name "name"
        FROM fab_catalog_retailers r
        WHERE EXISTS (
          SELECT 1
          FROM oracle_shadow_fab_products rp
          WHERE rp.retailer_slug = r.slug
            AND rp.in_stock = 1
            AND rp.condition_code = 'NM'
            AND rp.price_cad > 0
        )
        ORDER BY r.name
      `);
    const colorRows = await executeOracleRowsWithConnection(connection, `
        SELECT DISTINCT color "color"
        FROM fab_catalog_cards
        WHERE color IS NOT NULL
        ORDER BY color
      `);
    const pitchRows = await executeOracleRowsWithConnection(connection, `
        SELECT DISTINCT pitch "pitch"
        FROM fab_catalog_cards
        WHERE pitch IS NOT NULL
        ORDER BY pitch
      `);
    const cardArrayRows = await executeOracleRowsWithConnection(connection, `
        SELECT types "types", traits "traits", card_keywords "card_keywords"
        FROM fab_catalog_cards
      `);
    const artistRows = await executeOracleRowsWithConnection(connection, `
        SELECT artists "artists"
        FROM fab_catalog_printings
        WHERE artists IS NOT NULL
      `);

    const keywords = new Set<string>();
    const subtypes = new Set<string>();
    const traits = new Set<string>();
    const heroes = new Set<string>();
    const artists = new Set<string>();

    for (const row of cardArrayRows) {
      for (const value of parseJsonArray(text(row.types))) subtypes.add(value);
      for (const value of parseJsonArray(text(row.traits))) traits.add(value);
      for (const value of parseJsonArray(text(row.card_keywords))) {
        if (value.endsWith(" Specialization")) {
          heroes.add(value.replace(/ Specialization$/, ""));
          continue;
        }
        const clean = stripKeywordNumber(value);
        if (clean && !["Fusion", "Earth", "Ice", "Lightning"].includes(clean)) {
          keywords.add(clean);
        }
      }
    }

    for (const row of artistRows) {
      for (const value of parseJsonArray(text(row.artists))) artists.add(value);
    }

    return {
      sets: setsRows.map((row) => ({
        set_code: text(row.set_code) ?? "",
        name: text(row.name) ?? "",
      })),
      rarities: mapCodeOptions(rarityRows, RARITY_NAMES, RARITY_ORDER),
      foilings: mapCodeOptions(foilingRows, FOILING_NAMES, FOILING_ORDER),
      editions: mapCodeOptions(editionRows, EDITION_NAMES, EDITION_ORDER),
      retailers: retailerRows.map((row) => ({
        slug: text(row.slug) ?? "",
        name: text(row.name) ?? "",
      })),
      colors: colorRows.map((row) => text(row.color) ?? "").filter(Boolean),
      classes: CLASS_NAMES,
      keywords: sorted(keywords),
      subtypes: sorted(subtypes),
      artists: sorted(artists),
      talents: sorted(traits),
      pitches: pitchRows.map((row) => text(row.pitch) ?? "").filter(Boolean),
      heroes: sorted(heroes),
    };
  } finally {
    await connection.close();
  }
}

export async function browseOracleCards(params: {
  query?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  set?: string;
  rarity?: string;
  foiling?: string;
  edition?: string;
  color?: string;
  class?: string;
  pitch?: string;
  keyword?: string;
  subtype?: string;
  talent?: string;
  fusion?: string;
  specialization?: string;
  artVariation?: string;
  inStockOnly?: boolean;
  power?: string;
  health?: string;
  cost?: string;
  defense?: string;
}): Promise<{ cards: Card[]; total: number }> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  // Tile price = lowest NM copy, so every game's grid shows the same kind of
  // price (FAB used to show the cheapest copy in any condition, e.g. an HP
  // copy at $0.35 when NM started at $0.69). Stock still counts any condition.
  const lowestByPrinting = new Map(
    data.prices.flatMap((row) =>
      row.lowest_nm_price == null ? [] : [[row.printing_unique_id, row.lowest_nm_price] as const]
    )
  );
  const nmRetailersByPrinting = new Map(
    data.prices.map((row) => [row.printing_unique_id, row.nm_retailers] as const)
  );
  const printingsWithStock = new Set(data.prices.map((row) => row.printing_unique_id));
  const cardIdsWithStock = new Set(
    data.printings
      .filter((printing) => printingsWithStock.has(printing.unique_id))
      .map((printing) => printing.card_unique_id)
  );

  const filtered = data.cards.flatMap((card) => {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    const matchingPrintings = printings.filter((printing) =>
      printingMatches(printing, params)
    );
    if (!cardMatches(card, printings, matchingPrintings, cardIdsWithStock, params)) {
      return [];
    }

    const imageUrl = selectBrowseImage(printings, matchingPrintings);
    const lowestPrice = lowestPriceForPrintings(matchingPrintings, lowestByPrinting);
    return [{
      ...card,
      image_url: imageUrl,
      lowest_price: lowestPrice,
      store_count:
        lowestPrice === null ? null : storeCountForPrintings(matchingPrintings, nmRetailersByPrinting),
    }];
  });

  filtered.sort((a, b) => compareBrowseCards(a, b, params.sort ?? "name_asc"));

  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(params.pageSize ?? 24, 100));
  const offset = (page - 1) * pageSize;
  return {
    cards: filtered.slice(offset, offset + pageSize),
    total: filtered.length,
  };
}

export async function getOracleStats() {
  const [cards, printings, products, retailers] = await Promise.all([
    executeOracleRows(`SELECT COUNT(*) "c" FROM fab_catalog_cards`),
    executeOracleRows(`SELECT COUNT(*) "c" FROM fab_catalog_printings`),
    executeOracleRows(`SELECT COUNT(*) "c" FROM oracle_shadow_fab_products`),
    executeOracleRows(`SELECT COUNT(*) "c" FROM fab_catalog_retailers`),
  ]);
  return {
    totalCards: Number(cards[0]?.c ?? 0),
    totalPrintings: Number(printings[0]?.c ?? 0),
    totalRetailerProducts: Number(products[0]?.c ?? 0),
    retailers: Number(retailers[0]?.c ?? 0),
  };
}

export async function getOracleCardIndex(): Promise<OracleCardIndexEntry[]> {
  const rows = await executeOracleRows(
    `
    SELECT
      c.unique_id "unique_id",
      c.name "name",
      c.type_text "type_text",
      MIN(CASE WHEN p.image_url IS NOT NULL THEN p.image_url END) "image_url",
      LISTAGG(DISTINCT p.card_id, ' ') WITHIN GROUP (ORDER BY p.card_id) "card_ids",
      LISTAGG(DISTINCT s.name, ' ') WITHIN GROUP (ORDER BY s.name) "set_names"
    FROM fab_catalog_cards c
    JOIN fab_catalog_printings p ON p.card_unique_id = c.unique_id
    LEFT JOIN fab_catalog_sets s ON p.set_id = s.set_code
    GROUP BY c.unique_id, c.name, c.type_text
    ORDER BY c.name
    `
  );

  return rows.map((row) => ({
    i: text(row.unique_id) ?? "",
    n: text(row.name) ?? "",
    t: text(row.type_text) ?? "",
    m: text(row.image_url) ?? "",
    c: text(row.card_ids) ?? "",
    s: text(row.set_names) ?? "",
  }));
}

export async function getOracleAvailableSubtypes(
  selected: string[],
  crossFilters?: OracleCrossFilters
): Promise<string[]> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  const values = new Set<string>();
  for (const card of data.cards) {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    if (!selected.every((subtype) => card.types.includes(subtype))) continue;
    if (!matchesCrossFilters(card, printings, crossFilters)) continue;
    for (const subtype of card.types) values.add(subtype);
  }
  return sorted(values);
}

export async function getOracleAvailableKeywords(
  selected: string[],
  crossFilters?: OracleCrossFilters
): Promise<string[]> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  const values = new Set<string>();
  for (const card of data.cards) {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    const keywords = card.card_keywords.map(stripKeywordNumber);
    if (!selected.every((keyword) => keywords.includes(keyword))) continue;
    if (!matchesCrossFilters(card, printings, crossFilters)) continue;
    for (const keyword of keywords) {
      if (!keyword || keyword.endsWith("Specialization")) continue;
      if (["Fusion", "Earth", "Ice", "Lightning"].includes(keyword)) continue;
      values.add(keyword);
    }
  }
  return sorted(values);
}

export async function getOracleAvailableTalents(
  crossFilters?: OracleCrossFilters
): Promise<string[]> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  const values = new Set<string>();
  for (const card of data.cards) {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    if (!matchesCrossFilters(card, printings, crossFilters)) continue;
    for (const talent of TALENT_NAMES) {
      if (card.types.includes(talent)) values.add(talent);
    }
  }
  return sorted(values);
}

export async function getOracleAvailableArtVariations(
  crossFilters?: OracleCrossFilters
): Promise<string[]> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  const values = new Set<string>();
  for (const card of data.cards) {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    if (!matchesCardFilters(card, crossFilters)) continue;
    for (const printing of printings) {
      if (!matchesPrintingFilters(printing, crossFilters, { includeArtVariation: false })) continue;
      for (const artVariation of printing.art_variations) values.add(artVariation);
    }
  }
  return sorted(values);
}

export async function getOracleAvailableSets(
  crossFilters?: OracleCrossFilters
): Promise<string[]> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  const values = new Set<string>();
  for (const card of data.cards) {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    if (!matchesCardFilters(card, crossFilters)) continue;
    for (const printing of printings) {
      if (!matchesPrintingFilters(printing, crossFilters, { includeSet: false })) continue;
      if (printing.set_id) values.add(printing.set_id);
    }
  }
  return sorted(values);
}

export async function getOracleAvailableEditions(
  crossFilters?: OracleCrossFilters
): Promise<string[]> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  const values = new Set<string>();
  for (const card of data.cards) {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    if (!matchesCardFilters(card, crossFilters)) continue;
    for (const printing of printings) {
      if (!matchesPrintingFilters(printing, crossFilters, { includeEdition: false })) continue;
      if (printing.edition) values.add(printing.edition);
    }
  }
  return sorted(values);
}

export async function getOracleAvailableFusions(
  crossFilters?: OracleCrossFilters
): Promise<string[]> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  const values = new Set<string>();
  for (const card of data.cards) {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    if (!matchesCrossFilters(card, printings, crossFilters)) continue;
    for (const fusion of FUSION_NAMES) {
      if (card.types.includes(fusion)) values.add(fusion);
    }
  }
  return sorted(values);
}

export async function getOracleAvailableSpecializations(
  crossFilters?: OracleCrossFilters
): Promise<string[]> {
  const data = await loadOracleBrowseData();
  const printingsByCard = groupPrintingsByCard(data.printings);
  const values = new Set<string>();
  for (const card of data.cards) {
    const printings = printingsByCard.get(card.unique_id) ?? [];
    if (!matchesCrossFilters(card, printings, crossFilters)) continue;
    for (const keyword of card.card_keywords) {
      if (keyword.endsWith(" Specialization")) {
        values.add(keyword.replace(/ Specialization$/, ""));
      }
    }
  }
  return sorted(values);
}

export async function getOraclePriceMetadataForCard(
  cardUniqueId: string
): Promise<OraclePrintingPriceMetadata[]> {
  const rows = await executeOracleRows(
    `
    SELECT
      p.unique_id "unique_id",
      p.card_id "card_id",
      p.foiling "foiling",
      p.edition "edition",
      p.rarity "rarity",
      f.name "foiling_name",
      e.name "edition_name",
      r.name "rarity_name",
      s.name "set_name"
    FROM fab_catalog_printings p
    LEFT JOIN fab_catalog_foilings f ON p.foiling = f.unique_id
    LEFT JOIN fab_catalog_editions e ON p.edition = e.unique_id
    LEFT JOIN fab_catalog_rarities r ON p.rarity = r.unique_id
    LEFT JOIN fab_catalog_sets s ON p.set_id = s.set_code
    WHERE p.card_unique_id = :cardUniqueId
    `,
    { cardUniqueId }
  );
  return rows.map((row) => ({
    unique_id: text(row.unique_id) ?? "",
    card_id: text(row.card_id) ?? "",
    foiling: text(row.foiling),
    foiling_name: text(row.foiling_name),
    edition: text(row.edition),
    edition_name: text(row.edition_name),
    rarity: text(row.rarity),
    rarity_name: text(row.rarity_name),
    set_name: text(row.set_name),
  }));
}

/**
 * Printing metadata for every name in a deck list, in one round trip.
 *
 * Pitch is selected rather than filtered: a FAB name has at most three pitch
 * variants, so over-fetching them and splitting in JS costs a rounding error
 * of extra rows and saves one query per deck line.
 */
export async function getOracleDeckPrintingMetadataByNames(
  names: string[]
): Promise<Map<string, OracleDeckPrintingMetadata[]>> {
  const wanted = unique(names.map((name) => name.trim().toLowerCase()).filter(Boolean));
  const byNameAndPitch = new Map<string, OracleDeckPrintingMetadata[]>();
  if (wanted.length === 0) return byNameAndPitch;

  const connection = await getOracleConnection();
  try {
    for (const nameChunk of chunks(wanted, 900)) {
      const binds = bindList("name", nameChunk);
      const rows = await executeOracleRowsWithConnection(
        connection,
        `
        SELECT
          c.name "card_name",
          c.pitch "pitch",
          c.unique_id "card_unique_id",
          p.unique_id "printing_unique_id",
          p.image_url "image_url",
          p.foiling "foiling",
          p.edition "edition",
          p.rarity "rarity",
          p.set_id "set_id",
          p.card_id "card_id"
        FROM fab_catalog_printings p
        JOIN fab_catalog_cards c ON p.card_unique_id = c.unique_id
        WHERE LOWER(c.name) IN (${binds.placeholders})
        `,
        binds.values
      );

      for (const row of rows) {
        const cardName = text(row.card_name) ?? "";
        const entry: OracleDeckPrintingMetadata = {
          card_name: cardName,
          card_unique_id: text(row.card_unique_id) ?? "",
          printing_unique_id: text(row.printing_unique_id) ?? "",
          image_url: text(row.image_url),
          foiling: text(row.foiling),
          edition: text(row.edition),
          rarity: text(row.rarity),
          set_id: text(row.set_id),
          card_id: text(row.card_id),
        };
        // Indexed under both the pitch-specific key and the any-pitch key so a
        // deck line resolves with a single Map lookup either way. Deduped
        // because pitchless cards (heroes, equipment, weapons) collapse both
        // keys into one and would otherwise be listed twice.
        const keys = new Set([deckMetadataKey(cardName, text(row.pitch)), deckMetadataKey(cardName, null)]);
        for (const key of keys) {
          const bucket = byNameAndPitch.get(key);
          if (bucket) bucket.push(entry);
          else byNameAndPitch.set(key, [entry]);
        }
      }
    }
    return byNameAndPitch;
  } finally {
    await connection.close();
  }
}

export function deckMetadataKey(name: string, pitch: string | null) {
  return `${name.trim().toLowerCase()}|${pitch ?? ""}`;
}

export async function getOraclePrintingToCardMap(cardUniqueIds: string[]) {
  const map = new Map<string, string>();
  const ids = unique(cardUniqueIds);
  if (ids.length === 0) return map;

  const connection = await getOracleConnection();
  try {
    for (const idChunk of chunks(ids, 900)) {
      const binds = bindList("card", idChunk);
      const rows = await executeOracleRowsWithConnection(
        connection,
        `
        SELECT unique_id "unique_id", card_unique_id "card_unique_id"
        FROM fab_catalog_printings
        WHERE card_unique_id IN (${binds.placeholders})
        `,
        binds.values
      );
      for (const row of rows) {
        const printingId = text(row.unique_id);
        const cardId = text(row.card_unique_id);
        if (printingId && cardId) map.set(printingId, cardId);
      }
    }
  } finally {
    await connection.close();
  }
  return map;
}

// Retailer slugs/names are a tiny, near-static table — cache the full map
// in-process for 24 h so every price lookup skips a per-request round-trip.
const RETAILER_NAMES_TTL_MS = 24 * 60 * 60 * 1000;
let retailerNamesMemo: {
  expiresAt: number;
  promise: Promise<Record<string, string>>;
} | null = null;

async function loadAllRetailerNames(): Promise<Record<string, string>> {
  const now = Date.now();
  if (retailerNamesMemo && retailerNamesMemo.expiresAt > now) {
    return retailerNamesMemo.promise;
  }

  const promise = (async () => {
    const rows = await executeOracleRows(
      `SELECT slug "slug", name "name" FROM fab_catalog_retailers`
    );
    const result: Record<string, string> = {};
    for (const row of rows) {
      const slug = text(row.slug);
      if (slug) result[slug] = text(row.name) ?? slug;
    }
    return result;
  })().catch((error) => {
    retailerNamesMemo = null;
    throw error;
  });
  retailerNamesMemo = { expiresAt: now + RETAILER_NAMES_TTL_MS, promise };
  return promise;
}

export async function getOracleRetailerNames(slugs: Array<string | null>) {
  const cleanSlugs = unique(slugs.filter((slug): slug is string => Boolean(slug)));
  if (cleanSlugs.length === 0) return {};

  const allNames = await loadAllRetailerNames();
  const result: Record<string, string> = {};
  for (const slug of cleanSlugs) {
    result[slug] = allNames[slug] ?? slug;
  }
  return result;
}

// In-process memo in front of the Redis layer. The browse blob (all cards +
// printings + lowest prices) is multi-MB; without this every CDN-miss on the
// browse page and each filter-option endpoint re-fetches and re-parses it from
// Redis. Same pattern as rawIndexCache in /api/search/index. The short TTL
// bounds staleness on warm instances; Redis/Oracle stay the source between
// processes.
const BROWSE_DATA_MEMORY_TTL_MS = 5 * 60 * 1000;
let browseDataMemo: { expiresAt: number; promise: Promise<BrowseData> } | null = null;

async function loadOracleBrowseData(): Promise<BrowseData> {
  const now = Date.now();
  if (browseDataMemo && browseDataMemo.expiresAt > now) return browseDataMemo.promise;

  const promise = loadOracleBrowseDataUncached().catch((error) => {
    browseDataMemo = null;
    throw error;
  });
  browseDataMemo = { expiresAt: now + BROWSE_DATA_MEMORY_TTL_MS, promise };
  return promise;
}

async function loadOracleBrowseDataUncached(): Promise<BrowseData> {
  // v2: rows carry lowest_nm_price; v3: rows carry nm_retailers. New key each
  // time so no older blob is read back.
  return withCache("oracle:fab:browse-data:v3", TTL.FILTERS, async () => {
    const connection = await getOracleConnection();
    try {
      const cardRows = await executeOracleRowsWithConnection<CardRow>(connection, `
          SELECT
            c.unique_id "unique_id",
            c.name "name",
            c.color "color",
            c.pitch "pitch",
            c.cost "cost",
            c.power "power",
            c.defense "defense",
            c.health "health",
            c.intelligence "intelligence",
            c.types "types",
            c.traits "traits",
            c.card_keywords "card_keywords",
            c.functional_text "functional_text",
            c.functional_text_plain "functional_text_plain",
            c.type_text "type_text",
            c.blitz_legal "blitz_legal",
            c.cc_legal "cc_legal",
            c.commoner_legal "commoner_legal",
            c.ll_legal "ll_legal",
            NULL "image_url"
          FROM fab_catalog_cards c
        `);
      const printingRows = await executeOracleRowsWithConnection(connection, `
          SELECT
            unique_id "unique_id",
            card_unique_id "card_unique_id",
            card_id "card_id",
            set_id "set_id",
            edition "edition",
            foiling "foiling",
            rarity "rarity",
            image_url "image_url",
            art_variations "art_variations"
          FROM fab_catalog_printings
        `);
      const priceRows = await executeOracleRowsWithConnection(connection, `
          SELECT
            printing_unique_id "printing_unique_id",
            MIN(price_cad) "lowest_price",
            MIN(CASE WHEN condition_code = 'NM' THEN price_cad END) "lowest_nm_price",
            LISTAGG(DISTINCT CASE WHEN condition_code = 'NM' THEN retailer_slug END, ',')
              WITHIN GROUP (ORDER BY CASE WHEN condition_code = 'NM' THEN retailer_slug END) "nm_retailers"
          FROM oracle_shadow_fab_products
          WHERE in_stock = 1
            AND price_cad > 0
            AND printing_unique_id IS NOT NULL
          GROUP BY printing_unique_id
        `);

      return {
        cards: cardRows.map(mapCard),
        printings: printingRows.map((row) => ({
          unique_id: text(row.unique_id) ?? "",
          card_unique_id: text(row.card_unique_id) ?? "",
          card_id: text(row.card_id),
          set_id: text(row.set_id),
          edition: text(row.edition),
          foiling: text(row.foiling),
          rarity: text(row.rarity),
          image_url: text(row.image_url),
          art_variations: parseJsonArray(text(row.art_variations)),
        })),
        prices: priceRows.flatMap((row) => {
          const printingId = text(row.printing_unique_id);
          if (!printingId) return [];
          return [{
            printing_unique_id: printingId,
            lowest_price: Number(row.lowest_price),
            lowest_nm_price: row.lowest_nm_price == null ? null : Number(row.lowest_nm_price),
            nm_retailers: (text(row.nm_retailers) ?? "").split(",").map((slug) => slug.trim()).filter(Boolean),
          }];
        }),
      };
    } finally {
      await connection.close();
    }
  });
}

function cardMatches(
  card: Card,
  printings: BrowsePrinting[],
  matchingPrintings: BrowsePrinting[],
  cardIdsWithStock: Set<string>,
  params: Parameters<typeof browseOracleCards>[0]
) {
  if (params.query) {
    const normQuery = normalizeCardId(params.query).toLowerCase();
    const nameMatches = card.name.toLowerCase().includes(normQuery);
    const cardIdMatches = printings.some((printing) =>
      (printing.card_id ?? "").toLowerCase().includes(normQuery)
    );
    if (!nameMatches && !cardIdMatches) return false;
  }

  if (params.color && card.color !== params.color) return false;
  if (params.class && !card.types.includes(params.class)) return false;
  if (params.pitch !== undefined && params.pitch !== null) {
    if (params.pitch === "0") {
      if (card.pitch) return false;
    } else if (card.pitch !== params.pitch) {
      return false;
    }
  }
  if (params.power && card.power !== params.power) return false;
  if (params.health && card.health !== params.health) return false;
  if (params.cost && card.cost !== params.cost) return false;
  if (params.defense && card.defense !== params.defense) return false;

  if (params.keyword) {
    const normalizedKeywords = new Set(card.card_keywords.map(stripKeywordNumber));
    for (const keyword of splitParam(params.keyword)) {
      if (!normalizedKeywords.has(keyword)) return false;
    }
  }
  if (params.subtype) {
    for (const subtype of splitParam(params.subtype)) {
      if (!card.types.includes(subtype)) return false;
    }
  }
  if (params.talent && !card.types.includes(params.talent)) return false;
  if (params.fusion) {
    for (const fusion of splitParam(params.fusion)) {
      if (!card.types.includes(fusion)) return false;
    }
  }
  if (
    params.specialization &&
    !card.card_keywords.includes(`${params.specialization} Specialization`)
  ) {
    return false;
  }

  if (hasPrintingFilters(params) && matchingPrintings.length === 0) return false;
  if (params.inStockOnly && !cardIdsWithStock.has(card.unique_id)) return false;
  return true;
}

function printingMatches(
  printing: BrowsePrinting,
  params: Parameters<typeof browseOracleCards>[0]
) {
  if (params.set && printing.set_id !== params.set) return false;
  if (params.rarity && printing.rarity !== params.rarity) return false;
  if (params.foiling && printing.foiling !== params.foiling) return false;
  if (params.edition && printing.edition !== params.edition) return false;
  if (params.artVariation && !printing.art_variations.includes(params.artVariation)) {
    return false;
  }
  return true;
}

function hasPrintingFilters(params: Parameters<typeof browseOracleCards>[0]) {
  return Boolean(
    params.set ||
    params.rarity ||
    params.foiling ||
    params.edition ||
    params.artVariation
  );
}

function groupPrintingsByCard(printings: BrowsePrinting[]) {
  const grouped = new Map<string, BrowsePrinting[]>();
  for (const printing of printings) {
    const list = grouped.get(printing.card_unique_id) ?? [];
    list.push(printing);
    grouped.set(printing.card_unique_id, list);
  }
  return grouped;
}

function selectBrowseImage(printings: BrowsePrinting[], matchingPrintings: BrowsePrinting[]) {
  return (
    matchingPrintings.find((printing) => printing.image_url)?.image_url ??
    printings.find((printing) => printing.image_url)?.image_url ??
    null
  );
}

function matchesCrossFilters(
  card: Card,
  printings: BrowsePrinting[],
  crossFilters?: OracleCrossFilters
) {
  return matchesCardFilters(card, crossFilters)
    && matchesAnyPrintingForCrossFilters(printings, crossFilters);
}

function matchesCardFilters(card: Card, crossFilters?: OracleCrossFilters) {
  if (!crossFilters) return true;
  const keywords = card.card_keywords.map(stripKeywordNumber);

  if (crossFilters.keywords) {
    for (const keyword of crossFilters.keywords) {
      if (!keywords.includes(keyword)) return false;
    }
  }
  if (crossFilters.subtypes) {
    for (const subtype of crossFilters.subtypes) {
      if (!card.types.includes(subtype)) return false;
    }
  }
  if (crossFilters.talent && !card.types.includes(crossFilters.talent)) return false;
  if (crossFilters.fusion) {
    for (const fusion of crossFilters.fusion) {
      if (!card.types.includes(fusion)) return false;
    }
  }
  if (
    crossFilters.specialization &&
    !card.card_keywords.includes(`${crossFilters.specialization} Specialization`)
  ) {
    return false;
  }
  if (crossFilters.class && !card.types.includes(crossFilters.class)) return false;
  return true;
}

function matchesAnyPrintingForCrossFilters(
  printings: BrowsePrinting[],
  crossFilters?: OracleCrossFilters
) {
  if (!crossFilters) return true;
  if (!crossFilters.artVariation && !crossFilters.set && !crossFilters.edition) {
    return true;
  }
  return printings.some((printing) => matchesPrintingFilters(printing, crossFilters));
}

function matchesPrintingFilters(
  printing: BrowsePrinting,
  crossFilters: OracleCrossFilters | undefined,
  options: {
    includeArtVariation?: boolean;
    includeSet?: boolean;
    includeEdition?: boolean;
  } = {}
) {
  if (!crossFilters) return true;
  const includeArtVariation = options.includeArtVariation !== false;
  const includeSet = options.includeSet !== false;
  const includeEdition = options.includeEdition !== false;

  if (
    includeArtVariation &&
    crossFilters.artVariation &&
    !printing.art_variations.includes(crossFilters.artVariation)
  ) {
    return false;
  }
  if (includeSet && crossFilters.set && printing.set_id !== crossFilters.set) return false;
  if (includeEdition && crossFilters.edition && printing.edition !== crossFilters.edition) {
    return false;
  }
  return true;
}

function lowestPriceForPrintings(
  printings: BrowsePrinting[],
  lowestByPrinting: Map<string, number>
) {
  let lowest: number | null = null;
  for (const printing of printings) {
    const price = lowestByPrinting.get(printing.unique_id);
    if (price === undefined) continue;
    if (lowest === null || price < lowest) lowest = price;
  }
  return lowest;
}

// Distinct stores with NM stock across the given printings, so a store that
// stocks two printings of the same card counts once.
function storeCountForPrintings(
  printings: BrowsePrinting[],
  nmRetailersByPrinting: Map<string, string[]>
) {
  const stores = new Set<string>();
  for (const printing of printings) {
    for (const slug of nmRetailersByPrinting.get(printing.unique_id) ?? []) stores.add(slug);
  }
  return stores.size;
}

function compareBrowseCards(a: Card, b: Card, sort: string) {
  if (sort === "name_desc") return b.name.localeCompare(a.name);
  if (sort === "price_asc") return compareNullablePrice(a.lowest_price, b.lowest_price) || a.name.localeCompare(b.name);
  if (sort === "price_desc") return compareNullablePriceDesc(a.lowest_price, b.lowest_price) || a.name.localeCompare(b.name);
  return a.name.localeCompare(b.name);
}

function compareNullablePrice(a?: number | null, b?: number | null) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b;
}

function compareNullablePriceDesc(a?: number | null, b?: number | null) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return b - a;
}

/**
 * The thin-mode oracledb driver intermittently reads past a received TLS packet
 * buffer (RangeError "Attempt to access memory outside buffer bounds"). After it
 * does, that socket is protocol-misaligned, so it must be dropped from the pool
 * rather than released back for the next query to reuse (otherwise the failure
 * sticks until the connection idles out).
 */
function isBufferBoundsError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    (error as { code?: string }).code === "ERR_BUFFER_OUT_OF_BOUNDS" ||
    /outside buffer bounds/i.test(error.message)
  );
}

async function runOnPooledConnection<T extends Record<string, unknown>>(
  query: string,
  binds: Record<string, string | number | null>
): Promise<T[]> {
  const connection = await getOracleConnection();
  let drop = false;
  try {
    return await executeOracleRowsWithConnection<T>(connection, query, binds);
  } catch (error) {
    if (isBufferBoundsError(error)) drop = true;
    throw error;
  } finally {
    try {
      await (drop ? connection.close({ drop: true }) : connection.close());
    } catch {
      // A poisoned connection can also throw on close — swallow so the original
      // error (or the successful result) is what propagates.
    }
  }
}

async function executeOracleRows<T extends Record<string, unknown> = Record<string, unknown>>(
  query: string,
  binds: Record<string, string | number | null> = {}
): Promise<T[]> {
  try {
    return await runOnPooledConnection<T>(query, binds);
  } catch (error) {
    if (!isBufferBoundsError(error)) throw error;
    // The first attempt dropped its poisoned connection above; retry once on a
    // fresh one — a genuine transient packet glitch clears on a clean socket.
    // ponytail: single retry; a second buffer error isn't transient, surface it.
    return runOnPooledConnection<T>(query, binds);
  }
}

async function executeOracleRowsWithConnection<T extends Record<string, unknown> = Record<string, unknown>>(
  connection: Connection,
  query: string,
  binds: Record<string, string | number | null> = {}
): Promise<T[]> {
  const oracledb = await getOracleDbModule();
  const result = await connection.execute<T>(query, binds, {
    outFormat: oracledb.OUT_FORMAT_OBJECT,
  });
  return (result.rows ?? []) as T[];
}

function mapCard(row: CardRow): Card {
  return {
    unique_id: text(row.unique_id) ?? "",
    name: text(row.name) ?? "",
    color: text(row.color),
    pitch: text(row.pitch),
    cost: text(row.cost),
    power: text(row.power),
    defense: text(row.defense),
    health: text(row.health),
    intelligence: text(row.intelligence),
    types: parseJsonArray(text(row.types)),
    traits: parseJsonArray(text(row.traits)),
    card_keywords: parseJsonArray(text(row.card_keywords)),
    functional_text: text(row.functional_text),
    functional_text_plain: text(row.functional_text_plain),
    type_text: text(row.type_text),
    blitz_legal: number(row.blitz_legal),
    cc_legal: number(row.cc_legal),
    commoner_legal: number(row.commoner_legal),
    ll_legal: number(row.ll_legal),
    image_url: text(row.image_url),
  };
}

function mapSearchResult(row: Record<string, unknown>): SearchResult {
  return {
    unique_id: text(row.unique_id) ?? "",
    name: text(row.name) ?? "",
    type_text: text(row.type_text),
    image_url: text(row.image_url),
    card_ids: null,
    game: "fab",
  };
}

function mapCodeOptions(
  rows: Record<string, unknown>[],
  names: Record<string, string>,
  order: string[]
) {
  return rows
    .map((row) => {
      const code = text(row.code) ?? "";
      return {
        unique_id: code,
        name: names[code] ?? code,
      };
    })
    .sort((a, b) => {
      const ai = order.indexOf(a.unique_id);
      const bi = order.indexOf(b.unique_id);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
}

function splitParam(value: string) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function stripKeywordNumber(value: string) {
  return value.replace(/ \d+$/, "");
}

function sorted(values: Set<string>) {
  return Array.from(values).filter(Boolean).sort((a, b) => a.localeCompare(b));
}

function text(value: unknown) {
  if (value === null || value === undefined) return null;
  const clean = String(value).trim();
  return clean.length > 0 ? clean : null;
}

function number(value: unknown) {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function safeLimit(limit: number, max: number) {
  return Math.max(1, Math.min(Math.floor(limit), max));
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
