import {
  buildCardTraderCsv,
  CT_CONDITION,
  type CardTraderCsv,
  type CardTraderInputRow,
} from "./cardtrader-export";
import type { GameSlug } from "./auth-queries";
import type { RiftboundCatalogCard } from "./riftbound";

/**
 * Turns a whole set's catalog rows into a CardTrader upload sheet.
 *
 * Sibling of the collection export: that one answers "what do I own", this one
 * answers "give me every card in a set so I can price up a case I just opened".
 *
 * Two layouts, both uploadable:
 *
 *   review (default)  name, collector_number, rarity, quantity, tcgplayer_id,
 *                     condition — readable enough to count against while
 *                     filling in quantities. CardTrader ignores a column whose
 *                     column_names entry is "_", so the three display columns
 *                     ride along without taking part in matching:
 *                     `_|_|_|quantity|tcgplayer_id|condition`.
 *   import            tcgplayer_id, quantity, condition — the minimal sheet,
 *                     kept as an escape hatch if the "_" columns ever upset
 *                     the importer.
 *
 * Matching is on tcgplayer_id in BOTH layouts. `name` and `rarity` are real
 * CardTrader column names, but feeding them alongside an exact id invites the
 * importer to disagree with itself, so they stay inert.
 *
 * Kept separate from the route so the sheet can be tested without a session.
 */

export const SET_EXPORT_GAMES: GameSlug[] = ["riftbound"];
export const MAX_SET_EXPORT_QUANTITY = 999;

export type SetExportLayout = "review" | "import";

/** Display columns, then the ones CardTrader actually reads. */
const REVIEW_COLUMNS = [
  "name",
  "collector_number",
  "rarity",
  "quantity",
  "tcgplayer_id",
  "condition",
];
/** "_" = a column CardTrader skips. Must line up with REVIEW_COLUMNS. */
const REVIEW_COLUMN_NAMES = "_|_|_|quantity|tcgplayer_id|condition";

export interface SetExportOptions {
  /** Our condition code (NM / LP / MP / HP / DMG). */
  condition: string;
  /** Copies per card. 0 is honoured as "blank sheet I will fill in by hand". */
  quantity: number;
  layout?: SetExportLayout;
}

export function isValidCondition(condition: string): boolean {
  return condition in CT_CONDITION;
}

export function isValidLayout(layout: string): layout is SetExportLayout {
  return layout === "review" || layout === "import";
}

/** Clamp a user-supplied quantity into range, defaulting to 1 when unparseable. */
export function normalizeQuantity(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? "1", 10);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(MAX_SET_EXPORT_QUANTITY, Math.max(0, parsed));
}

export function riftboundSetExportRows(
  cards: RiftboundCatalogCard[],
  options: SetExportOptions,
): CardTraderInputRow[] {
  return cards.map((card) => ({
    game: "riftbound",
    // buildCardTraderCsv floors quantity at 1; a 0 request is honoured by
    // rewriting the column afterwards, not by sneaking a 0 through here.
    quantity: Math.max(1, options.quantity),
    condition: options.condition,
    name: card.name,
    setId: card.setId,
    setName: card.setName,
    collectorNumber: card.collectorNumber === null ? null : String(card.collectorNumber),
    edition: null,
    foiling: null,
    scryfallId: null,
    tcgplayerId: card.tcgplayerId,
  }));
}

/**
 * Set every `quantity` cell to 0, leaving the rest of each row untouched.
 *
 * Only safe on the import layout, whose cells never need quoting. The review
 * layout carries card names ("Ahri, Confident") that quote, so it writes its
 * quantity directly instead of coming through here.
 */
export function zeroQuantityColumn(csv: string, columns: string[]): string {
  const index = columns.indexOf("quantity");
  if (index < 0) return csv;

  return csv
    .split("\n")
    .map((line, i) => {
      if (i === 0 || !line) return line;
      // A quoted field can contain commas, which would make a plain split land
      // on the wrong cell and corrupt the row.
      if (line.includes('"')) return line;
      const cells = line.split(",");
      if (cells.length !== columns.length) return line;
      cells[index] = "0";
      return cells.join(",");
    })
    .join("\n");
}

function escapeCsv(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface SetExportResult extends CardTraderCsv {
  totalInSet: number;
  layout: SetExportLayout;
}

/** Build the finished sheet for one Riftbound set. */
export function buildRiftboundSetCsv(
  cards: RiftboundCatalogCard[],
  options: SetExportOptions,
): SetExportResult {
  const layout = options.layout ?? "review";
  // Run the shared builder regardless: it is the authority on which rows are
  // exportable and why, so the review layout cannot drift from the import one.
  const base = buildCardTraderCsv("riftbound", riftboundSetExportRows(cards, options));

  if (layout === "import") {
    return {
      ...base,
      csv: options.quantity === 0 ? zeroQuantityColumn(base.csv, base.columns) : base.csv,
      totalInSet: cards.length,
      layout,
    };
  }

  const lines = [REVIEW_COLUMNS.join(",")];

  for (const card of cards) {
    // The same exclusion the shared builder applies for Riftbound: no
    // tcgplayer_id, no listing. Deliberately NOT matched against base.skipped
    // by name — names repeat across printings ("Body Rune" is rad-r04, r04a
    // and r04b), so one skipped printing would take its siblings with it.
    // The "same rows as the import layout" test holds the two in step.
    if (!card.tcgplayerId) continue;
    lines.push(
      [
        card.name,
        card.collectorNumber ?? "",
        card.rarity ?? "",
        options.quantity,
        card.tcgplayerId,
        CT_CONDITION[options.condition] ?? CT_CONDITION.NM,
      ]
        .map(escapeCsv)
        .join(","),
    );
  }

  return {
    ...base,
    columns: REVIEW_COLUMNS,
    columnNames: REVIEW_COLUMN_NAMES,
    csv: lines.join("\n"),
    rowCount: lines.length - 1,
    totalInSet: cards.length,
    layout,
  };
}
