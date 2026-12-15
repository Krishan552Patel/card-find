import { describe, expect, it } from "vitest";
import snapshot from "@/data/riftbound-catalog-snapshot.json";
import type { RiftboundCatalogCard } from "./riftbound";
import {
  buildRiftboundSetCsv,
  isValidCondition,
  normalizeQuantity,
  zeroQuantityColumn,
} from "./cardtrader-set-export";

const CARDS = snapshot.cards as unknown as RiftboundCatalogCard[];
const RAD = CARDS.filter((c) => (c.setId ?? "").toUpperCase() === "RAD");

describe("normalizeQuantity", () => {
  it("defaults to 1 when absent or unparseable", () => {
    expect(normalizeQuantity(null)).toBe(1);
    expect(normalizeQuantity("abc")).toBe(1);
  });

  it("keeps 0 so a blank sheet stays blank", () => {
    expect(normalizeQuantity("0")).toBe(0);
  });

  it("clamps negatives up and absurd counts down", () => {
    expect(normalizeQuantity("-5")).toBe(0);
    expect(normalizeQuantity("100000")).toBe(999);
  });
});

describe("isValidCondition", () => {
  it("accepts our codes and rejects CardTrader's own wording", () => {
    expect(isValidCondition("NM")).toBe(true);
    expect(isValidCondition("DMG")).toBe(true);
    expect(isValidCondition("Near Mint")).toBe(false);
    expect(isValidCondition("")).toBe(false);
  });
});

describe("zeroQuantityColumn", () => {
  const columns = ["tcgplayer_id", "quantity", "condition"];

  it("zeroes only the quantity cell", () => {
    const csv = "tcgplayer_id,quantity,condition\n722276,4,Near Mint";
    expect(zeroQuantityColumn(csv, columns)).toBe(
      "tcgplayer_id,quantity,condition\n722276,0,Near Mint",
    );
  });

  it("leaves the header untouched", () => {
    const csv = "tcgplayer_id,quantity,condition";
    expect(zeroQuantityColumn(csv, columns)).toBe(csv);
  });

  it("leaves a row alone when its shape is unexpected", () => {
    const csv = 'tcgplayer_id,quantity,condition\n"a,b",1';
    expect(zeroQuantityColumn(csv, columns)).toBe(csv);
  });

  it("is a no-op when the game has no quantity column", () => {
    const csv = "a,b\n1,2";
    expect(zeroQuantityColumn(csv, ["a", "b"])).toBe(csv);
  });
});

describe("import layout over the real Radiance catalog", () => {
  const IMPORT = { layout: "import" as const };

  it("has Radiance in the bundled snapshot to export", () => {
    expect(RAD.length).toBeGreaterThan(200);
  });

  it("emits the tcgplayer_id columns CardTrader expects for Riftbound", () => {
    const result = buildRiftboundSetCsv(RAD, { condition: "NM", quantity: 1, ...IMPORT });
    expect(result.columns).toEqual(["tcgplayer_id", "quantity", "condition"]);
    expect(result.columnNames).toBe("tcgplayer_id|quantity|condition");
    expect(result.csv.split("\n")[0]).toBe("tcgplayer_id,quantity,condition");
  });

  it("exports every card that has a TCGplayer id and skips the rest", () => {
    const result = buildRiftboundSetCsv(RAD, { condition: "NM", quantity: 1, ...IMPORT });
    const withId = RAD.filter((c) => c.tcgplayerId).length;

    expect(result.rowCount).toBe(withId);
    expect(result.totalInSet).toBe(RAD.length);
    expect(result.skipped).toHaveLength(RAD.length - withId);
    // Accounted for one way or the other — never silently dropped.
    expect(result.rowCount + result.skipped.length).toBe(RAD.length);
  });

  it("names the skipped cards and says why", () => {
    const result = buildRiftboundSetCsv(RAD, { condition: "NM", quantity: 1, ...IMPORT });
    for (const skip of result.skipped) {
      expect(skip.name).toBeTruthy();
      expect(skip.reason).toContain("TCGplayer id");
    }
  });

  it("writes one row per exportable card, with the requested quantity", () => {
    const result = buildRiftboundSetCsv(RAD, { condition: "NM", quantity: 3, ...IMPORT });
    const rows = result.csv.split("\n").slice(1);

    expect(rows).toHaveLength(result.rowCount);
    for (const row of rows) {
      const [id, quantity, condition] = row.split(",");
      expect(id).toMatch(/^\d+$/);
      expect(quantity).toBe("3");
      expect(condition).toBe("Near Mint");
    }
  });

  it("translates our condition codes into CardTrader's wording", () => {
    const result = buildRiftboundSetCsv(RAD, { condition: "LP", quantity: 1, ...IMPORT });
    expect(result.csv.split("\n")[1].endsWith(",Slightly Played")).toBe(true);
  });

  it("produces a blank sheet at quantity 0 instead of flooring to 1", () => {
    const zero = buildRiftboundSetCsv(RAD, { condition: "NM", quantity: 0, ...IMPORT });
    const one = buildRiftboundSetCsv(RAD, { condition: "NM", quantity: 1, ...IMPORT });

    expect(zero.rowCount).toBe(one.rowCount);
    for (const row of zero.csv.split("\n").slice(1)) {
      expect(row.split(",")[1]).toBe("0");
    }
    // Only the quantity column differs from an ordinary sheet.
    expect(zero.csv.replace(/,0,/g, ",1,")).toBe(one.csv);
  });

  it("never emits a row without an identifier", () => {
    const result = buildRiftboundSetCsv(RAD, { condition: "NM", quantity: 1, ...IMPORT });
    for (const row of result.csv.split("\n").slice(1)) {
      expect(row.split(",")[0]).not.toBe("");
    }
  });

  it("does not duplicate a TCGplayer id within one sheet", () => {
    const result = buildRiftboundSetCsv(RAD, { condition: "NM", quantity: 1, ...IMPORT });
    const ids = result.csv.split("\n").slice(1).map((r) => r.split(",")[0]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("review layout", () => {
  const opts = { condition: "NM", quantity: 1, layout: "review" as const };

  it("leads with the columns you read while counting", () => {
    const result = buildRiftboundSetCsv(RAD, opts);
    expect(result.columns).toEqual([
      "name",
      "collector_number",
      "rarity",
      "quantity",
      "tcgplayer_id",
      "condition",
    ]);
    expect(result.csv.split("\n")[0]).toBe(
      "name,collector_number,rarity,quantity,tcgplayer_id,condition",
    );
  });

  it("marks the display columns with _ so CardTrader ignores them", () => {
    const result = buildRiftboundSetCsv(RAD, opts);
    expect(result.columnNames).toBe("_|_|_|quantity|tcgplayer_id|condition");
    // One entry per column, or the importer reads the wrong cell.
    expect(result.columnNames.split("|")).toHaveLength(result.columns.length);
  });

  it("exports the same rows as the import layout", () => {
    const review = buildRiftboundSetCsv(RAD, opts);
    const important = buildRiftboundSetCsv(RAD, { ...opts, layout: "import" });
    expect(review.rowCount).toBe(important.rowCount);
    expect(review.skipped).toEqual(important.skipped);
  });

  it("quotes names containing commas without breaking the row", () => {
    const result = buildRiftboundSetCsv(RAD, opts);
    const ahri = result.csv.split("\n").find((l) => l.startsWith('"Ahri, Confident"'));
    expect(ahri).toBeDefined();
    // Quoted name = one cell, so the row still has six fields.
    expect(parseCsvRow(ahri as string)).toHaveLength(6);
  });

  it("carries a readable name and collector number on every row", () => {
    const result = buildRiftboundSetCsv(RAD, opts);
    for (const line of result.csv.split("\n").slice(1)) {
      const cells = parseCsvRow(line);
      expect(cells[0].length).toBeGreaterThan(0);
      // Runes/tokens have no numeric collector number but are still listable,
      // so an empty cell here is legitimate — a non-numeric one is not.
      expect(cells[1]).toMatch(/^\d*$/);
      expect(cells[4]).toMatch(/^\d+$/);
    }
  });

  it("writes quantity 0 directly, which the post-hoc rewrite could not do", () => {
    const result = buildRiftboundSetCsv(RAD, { ...opts, quantity: 0 });
    const lines = result.csv.split("\n").slice(1);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(parseCsvRow(line)[3]).toBe("0");
    }
  });
});

/** Minimal RFC4180 row reader, enough to assert on quoted cells. */
function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { cells.push(cur); cur = ""; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}
