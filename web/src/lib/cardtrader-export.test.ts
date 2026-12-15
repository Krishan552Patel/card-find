import { describe, expect, it } from "vitest";

import {
  buildCardTraderCsv,
  resolveExpansionCode,
  type CardTraderInputRow,
} from "./cardtrader-export";

function row(overrides: Partial<CardTraderInputRow> = {}): CardTraderInputRow {
  return {
    game: "fab",
    quantity: 1,
    condition: "NM",
    name: "Scabskin Leathers",
    setId: "WTR",
    setName: "Welcome to Rathe",
    collectorNumber: "WTR004",
    edition: "U",
    foiling: "S",
    scryfallId: null,
    tcgplayerId: null,
    ...overrides,
  };
}

describe("resolveExpansionCode", () => {
  it("maps a FAB set to the Unlimited expansion by default", () => {
    expect(resolveExpansionCode("fab", "ARC", "U")).toBe("arc");
  });

  it("maps First Edition to CardTrader's separate expansion", () => {
    // The whole reason the edition is part of the key: `arc` and `arc1` are
    // different expansions holding different printings.
    expect(resolveExpansionCode("fab", "ARC", "F")).toBe("arc1");
  });

  it("handles Welcome to Rathe, where the non-Unlimited printing is Alpha", () => {
    expect(resolveExpansionCode("fab", "WTR", "A")).toBe("wtr1");
    expect(resolveExpansionCode("fab", "WTR", "U")).toBe("wtr");
  });

  it("falls back to Unlimited rather than guessing First for an unknown edition", () => {
    // Listing an Unlimited card as First Edition would misprice a real sale.
    expect(resolveExpansionCode("fab", "MON", "N")).toBe("mon");
  });

  it("returns the only expansion when a set has no edition split", () => {
    expect(resolveExpansionCode("riftbound", "OGN", null)).toBe("ogn");
  });

  it("returns null for a set CardTrader does not carry", () => {
    expect(resolveExpansionCode("fab", "NOPE", "U")).toBeNull();
    expect(resolveExpansionCode("fab", null, "U")).toBeNull();
  });
});

describe("buildCardTraderCsv", () => {
  it("emits FAB rows keyed by expansion code and collector number", () => {
    const out = buildCardTraderCsv("fab", [row({ quantity: 3, condition: "LP", foiling: "R" })]);
    expect(out.columnNames).toBe("expansion_code|collector_number|name|quantity|condition|foil");
    expect(out.csv.split("\n")[1]).toBe("wtr,WTR004,Scabskin Leathers,3,Slightly Played,Rainbow Foil");
    expect(out.rowCount).toBe(1);
    expect(out.skipped).toEqual([]);
  });

  it("keys Magic on scryfall_id alone", () => {
    const out = buildCardTraderCsv("magic", [
      row({ game: "magic", scryfallId: "7a5cd03c-4227-4551-aa4b-7d119f0468b5", foiling: null }),
    ]);
    expect(out.csv.split("\n")[1]).toBe("7a5cd03c-4227-4551-aa4b-7d119f0468b5,1,Near Mint,false");
  });

  it("marks a Magic foil finish as foil", () => {
    const out = buildCardTraderCsv("magic", [
      row({ game: "magic", scryfallId: "abc", foiling: "foil" }),
    ]);
    expect(out.csv.split("\n")[1]).toBe("abc,1,Near Mint,true");
  });

  it("keys Riftbound on tcgplayer_id", () => {
    const out = buildCardTraderCsv("riftbound", [
      row({ game: "riftbound", name: "Fury Rune", tcgplayerId: "662900" }),
    ]);
    expect(out.csv.split("\n")[1]).toBe("662900,1,Near Mint");
  });

  it("skips rows it cannot identify instead of emitting a wrong listing", () => {
    const out = buildCardTraderCsv("riftbound", [
      row({ game: "riftbound", name: "Fury Rune", tcgplayerId: null }),
    ]);
    expect(out.rowCount).toBe(0);
    expect(out.skipped).toEqual([
      { name: "Fury Rune", reason: "Riftbound card has no TCGplayer id in the catalog" },
    ]);
  });

  it("skips a FAB set CardTrader has never heard of", () => {
    const out = buildCardTraderCsv("fab", [row({ setId: "ZZZ" })]);
    expect(out.rowCount).toBe(0);
    expect(out.skipped[0].reason).toContain("not on CardTrader");
  });

  it("ignores rows belonging to another game", () => {
    const out = buildCardTraderCsv("fab", [row(), row({ game: "magic", scryfallId: "abc" })]);
    expect(out.rowCount).toBe(1);
    expect(out.skipped).toEqual([]);
  });

  it("quotes names containing a comma", () => {
    const out = buildCardTraderCsv("fab", [row({ name: "Rhinar, Reckless Rampage" })]);
    expect(out.csv).toContain('"Rhinar, Reckless Rampage"');
  });

  it("emits a header even when nothing matched, so the upload is still valid", () => {
    const out = buildCardTraderCsv("magic", []);
    expect(out.csv).toBe("scryfall_id,quantity,condition,foil");
    expect(out.rowCount).toBe(0);
  });
});
