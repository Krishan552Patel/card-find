import { describe, it, expect } from "vitest";
import {
  browseMagicCatalog,
  type MagicCatalog,
  type MagicCatalogCard,
} from "./magic";

function makeCard(
  partial: Partial<MagicCatalogCard> & { id: string; name: string },
): MagicCatalogCard {
  return {
    oracleId: null,
    setCode: "TST",
    setName: "Test Set",
    collectorNumber: "1",
    manaCost: null,
    cmc: 0,
    typeLine: "Creature",
    colors: [],
    colorIdentity: [],
    rarity: "common",
    imageUrl: null,
    legalities: {},
    tcgplayerId: null,
    cardmarketId: null,
    artist: null,
    layout: null,
    hasMultipleFaces: false,
    ...partial,
  };
}

const cards: MagicCatalogCard[] = [
  makeCard({ id: "mono-w", name: "Mono White", colors: ["W"] }),
  makeCard({ id: "mono-u", name: "Mono Blue", colors: ["U"] }),
  makeCard({ id: "wb", name: "Orzhov Two", colors: ["W", "B"] }),
  makeCard({ id: "wbr", name: "Mardu Three", colors: ["W", "B", "R"] }),
  makeCard({ id: "five", name: "Five Color", colors: ["W", "U", "B", "R", "G"] }),
  makeCard({ id: "colorless", name: "No Color", colors: [] }),
];

const catalog: MagicCatalog = {
  source: "test",
  generatedAt: "2026-01-01",
  cards,
  sets: [],
  options: { sets: [], rarities: [], colors: [], types: [], formats: [] },
};

const names = (r: { cards: MagicCatalogCard[] }) =>
  r.cards.map((c) => c.name).sort();

describe("browseMagicCatalog — exact color matching", () => {
  it("a single color returns only the mono card of that color", () => {
    expect(names(browseMagicCatalog(catalog, { color: "W" }))).toEqual([
      "Mono White",
    ]);
  });

  it("two colors return only the exact two-color card (not mono or 3-color)", () => {
    expect(names(browseMagicCatalog(catalog, { color: "W,B" }))).toEqual([
      "Orzhov Two",
    ]);
  });

  it("all five colors return only the true five-color card", () => {
    expect(
      names(browseMagicCatalog(catalog, { color: "W,U,B,R,G" })),
    ).toEqual(["Five Color"]);
  });

  it("C returns only colorless cards", () => {
    expect(names(browseMagicCatalog(catalog, { color: "C" }))).toEqual([
      "No Color",
    ]);
  });

  it("accepts concatenated symbols like 'WB'", () => {
    expect(names(browseMagicCatalog(catalog, { color: "WB" }))).toEqual([
      "Orzhov Two",
    ]);
  });

  it("no color filter returns every card", () => {
    expect(browseMagicCatalog(catalog, {}).total).toBe(cards.length);
  });
});

describe("browseMagicCatalog — in-stock filter", () => {
  const prices = new Map<string, number>([
    ["mono-w", 5],
    ["wb", 10],
  ]);

  it("hides cards with no price entry when inStock is set", () => {
    expect(
      names(browseMagicCatalog(catalog, { inStock: true }, prices)),
    ).toEqual(["Mono White", "Orzhov Two"]);
  });

  it("is a no-op when no price map is provided", () => {
    expect(browseMagicCatalog(catalog, { inStock: true }).total).toBe(
      cards.length,
    );
  });
});

describe("browseMagicCatalog — price sort", () => {
  const prices = new Map<string, number>([
    ["mono-w", 5],
    ["mono-u", 50],
    ["wb", 1],
  ]);

  it("price_desc orders high→low with unpriced cards last", () => {
    const r = browseMagicCatalog(catalog, { sort: "price_desc" }, prices);
    expect(r.cards.slice(0, 3).map((c) => c.id)).toEqual([
      "mono-u",
      "mono-w",
      "wb",
    ]);
    expect(r.cards.slice(3).every((c) => !prices.has(c.id))).toBe(true);
  });

  it("price_asc orders low→high with unpriced cards last", () => {
    const r = browseMagicCatalog(catalog, { sort: "price_asc" }, prices);
    expect(r.cards.slice(0, 3).map((c) => c.id)).toEqual([
      "wb",
      "mono-w",
      "mono-u",
    ]);
    expect(r.cards.slice(3).every((c) => !prices.has(c.id))).toBe(true);
  });
});
