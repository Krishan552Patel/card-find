import expansionData from "@/data/cardtrader-expansions.json";
import type { GameSlug } from "./auth-queries";

/**
 * Turns a user's collection into CSVs CardTrader's bulk importer accepts.
 *
 * CardTrader takes ONE CSV PER GAME (each game has different properties), so
 * this builds a separate file per game rather than one combined sheet.
 *
 * To identify a product a CSV must carry one of these column combinations:
 *   name+expansion_code | name+expansion_name | name+expansion_id
 *   name+collector_number+expansion_* | collector_number+expansion_*
 *   mkm_id | tcgplayer_id | scryfall_id | blueprint_id
 *
 * We pick the strongest identifier each game's catalog can give us:
 *
 *   magic      scryfall_id      exact — our catalog IS the Scryfall snapshot
 *   riftbound  tcgplayer_id     exact — RiftCodex carries tcgplayerId
 *   fab        collector_number + expansion_code
 *                               exact — FAB collector numbers ("WTR004") are
 *                               unique per expansion, and NAME ALONE IS NOT
 *                               SAFE for FAB because the same name exists at
 *                               several pitch values.
 *   pokemon    name + collector_number + expansion_name
 *                               fuzzy — TCGdex gives us no CardTrader-facing
 *                               id, so this leans on TCGdex and CardTrader
 *                               spelling a set the same way. Rows whose set
 *                               name does not match are reported by CardTrader
 *                               as skipped_items rather than mis-imported.
 */

export type CardTraderGame = GameSlug;

export interface CardTraderInputRow {
  game: GameSlug;
  quantity: number;
  condition: string; // our NM / LP / MP / HP / DMG
  name: string | null;
  setId: string | null; // our set code, e.g. "WTR" / "10E" / "swsh3"
  setName: string | null;
  collectorNumber: string | null;
  edition: string | null; // FAB only: A / F / U / N
  foiling: string | null; // FAB: S/R/C/G — other games: the `finish` string
  scryfallId: string | null;
  tcgplayerId: string | null;
}

export interface CardTraderCsv {
  game: GameSlug;
  columns: string[];
  /** The `column_names` value CardTrader's importer expects for this file. */
  columnNames: string;
  csv: string;
  rowCount: number;
  skipped: { name: string; reason: string }[];
}

/** Our condition codes -> CardTrader's `condition` values. */
export const CT_CONDITION: Record<string, string> = {
  NM: "Near Mint",
  LP: "Slightly Played",
  MP: "Moderately Played",
  HP: "Played",
  DMG: "Poor",
};

/** FAB foiling codes -> CardTrader's `fab_foil_new` property values. */
const FAB_FOIL: Record<string, string> = {
  S: "Regular",
  R: "Rainbow Foil",
  C: "Cold Foil",
  G: "Gold Cold Foil",
};

interface ExpansionEntry {
  id: number;
  code: string;
  name: string;
  baseCode: string;
  edition: string | null;
}

const EXPANSIONS = expansionData.expansions as Record<string, ExpansionEntry[]>;

const COLUMNS: Record<GameSlug, string[]> = {
  magic: ["scryfall_id", "quantity", "condition", "foil"],
  riftbound: ["tcgplayer_id", "quantity", "condition"],
  fab: ["expansion_code", "collector_number", "name", "quantity", "condition", "foil"],
  pokemon: ["expansion_name", "collector_number", "name", "quantity", "condition", "foil"],
};

/**
 * Resolve one of our FAB set codes to a CardTrader expansion code.
 *
 * CardTrader splits a set's printings into separate expansions — `arc` is
 * Arcane Rising Unlimited, `arc1` is First — so the edition has to be part of
 * the key. When the set has no edition-specific expansions (most Armory decks,
 * every non-FAB game) the plain code is returned regardless of edition.
 */
export function resolveExpansionCode(
  game: GameSlug,
  setId: string | null,
  edition: string | null,
): string | null {
  if (!setId) return null;
  const base = setId.trim().toLowerCase();
  if (!base) return null;
  const candidates = (EXPANSIONS[game] ?? []).filter((e) => e.baseCode === base);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0].code;

  const exact = candidates.find((e) => e.edition === edition);
  if (exact) return exact.code;
  // Unlimited is the safe default: it is the printing in circulation, and an
  // edition we cannot place should not silently become a First Edition listing.
  return (candidates.find((e) => e.edition === "U") ?? candidates[0]).code;
}

function escapeCsv(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function foilValue(row: CardTraderInputRow): string {
  if (row.game === "fab") return FAB_FOIL[row.foiling ?? "S"] ?? "Regular";
  const finish = (row.foiling ?? "").toLowerCase();
  if (!finish || finish === "regular" || finish === "normal" || finish === "nonfoil") return "false";
  return "true";
}

/**
 * Build the CardTrader CSV for a single game. Rows that cannot be identified
 * are left out and reported in `skipped` rather than emitted half-formed —
 * CardTrader would reject them anyway, and a silently wrong row could list the
 * wrong card for sale.
 */
export function buildCardTraderCsv(game: GameSlug, rows: CardTraderInputRow[]): CardTraderCsv {
  const columns = COLUMNS[game];
  const skipped: { name: string; reason: string }[] = [];
  const lines: string[] = [columns.join(",")];

  for (const row of rows) {
    if (row.game !== game) continue;
    const label = row.name ?? row.setId ?? "(unknown card)";
    const condition = CT_CONDITION[row.condition] ?? CT_CONDITION.NM;
    const quantity = Math.max(1, Math.trunc(row.quantity) || 1);
    let cells: (string | number)[];

    if (game === "magic") {
      if (!row.scryfallId) {
        skipped.push({ name: label, reason: "No Scryfall id on the collection row" });
        continue;
      }
      cells = [row.scryfallId, quantity, condition, foilValue(row)];
    } else if (game === "riftbound") {
      if (!row.tcgplayerId) {
        skipped.push({ name: label, reason: "Riftbound card has no TCGplayer id in the catalog" });
        continue;
      }
      cells = [row.tcgplayerId, quantity, condition];
    } else if (game === "fab") {
      const code = resolveExpansionCode("fab", row.setId, row.edition);
      if (!code) {
        skipped.push({ name: label, reason: `Set "${row.setId ?? "?"}" is not on CardTrader` });
        continue;
      }
      if (!row.collectorNumber) {
        skipped.push({ name: label, reason: "No collector number on the printing" });
        continue;
      }
      cells = [code, row.collectorNumber, row.name ?? "", quantity, condition, foilValue(row)];
    } else {
      if (!row.setName || !row.name) {
        skipped.push({ name: label, reason: "Missing set name or card name" });
        continue;
      }
      cells = [
        row.setName,
        row.collectorNumber ?? "",
        row.name,
        quantity,
        condition,
        foilValue(row),
      ];
    }

    lines.push(cells.map(escapeCsv).join(","));
  }

  return {
    game,
    columns,
    columnNames: columns.join("|"),
    csv: lines.join("\n"),
    rowCount: lines.length - 1,
    skipped,
  };
}
