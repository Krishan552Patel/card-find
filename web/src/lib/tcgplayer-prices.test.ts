import { describe, expect, it } from "vitest";
import {
  buildPokemonTcgplayerRows,
  pokemonTcgplayerFinishLabel,
  tcgplayerSearchUrl,
  type PokemonTcgplayerPrice,
} from "./tcgplayer-prices";

const CARD = { name: "Alolan Diglett", setName: "Surging Sparks", localId: "122" };

function priced(finish: string, overrides: Partial<PokemonTcgplayerPrice> = {}): PokemonTcgplayerPrice {
  return {
    key: "sv08-122",
    finish,
    product_id: 589855,
    name: "Alolan Diglett",
    group_name: "SV08: Surging Sparks",
    card_number: "122/191",
    url: "https://www.tcgplayer.com/product/589855",
    market_usd: 0.1,
    low_usd: 0.05,
    mid_usd: 0.12,
    market_cad: 0.14,
    low_cad: 0.07,
    price_date: "2026-11-08T20:05:45.000Z",
    ...overrides,
  };
}

describe("pokemonTcgplayerFinishLabel", () => {
  it("keeps TCGplayer's sub type names and tidies whitespace", () => {
    expect(pokemonTcgplayerFinishLabel("Reverse  Holofoil ")).toBe("Reverse Holofoil");
    expect(pokemonTcgplayerFinishLabel("1st Edition Holofoil")).toBe("1st Edition Holofoil");
    expect(pokemonTcgplayerFinishLabel("")).toBe("Normal");
    expect(pokemonTcgplayerFinishLabel(null)).toBe("Normal");
  });
});

describe("buildPokemonTcgplayerRows", () => {
  it("gives one row per finish, linking to the product and carrying both currencies", () => {
    const rows = buildPokemonTcgplayerRows(CARD, [priced("Normal"), priced("Reverse Holofoil", { market_cad: 0.5, market_usd: 0.36 })]);
    expect(rows.map((r) => r.id)).toEqual(["Normal", "Reverse Holofoil"]);
    expect(rows[0]).toMatchObject({
      title: "Alolan Diglett · Normal",
      detail: "Surging Sparks #122",
      url: "https://www.tcgplayer.com/product/589855",
      marketCad: 0.14,
      marketUsd: 0.1,
      lowCad: 0.07,
      lowUsd: 0.05,
      priceDate: "2026-11-08T20:05:45.000Z",
    });
    expect(rows[1]).toMatchObject({ title: "Alolan Diglett · Reverse Holofoil", marketCad: 0.5 });
  });

  it("falls back to a TCGplayer search link when the row has no url", () => {
    const [row] = buildPokemonTcgplayerRows(CARD, [priced("Holofoil", { url: null })]);
    expect(row.url).toBe(tcgplayerSearchUrl("Alolan Diglett"));
  });

  it("still returns one unpriced row with a search link when nothing is mapped", () => {
    const rows = buildPokemonTcgplayerRows(CARD, []);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "unpriced",
      title: "Alolan Diglett",
      detail: "Surging Sparks #122",
      marketCad: null,
      lowCad: null,
      priceDate: null,
    });
    expect(rows[0].url).toContain("tcgplayer.com/search");
  });

  it("omits the collector number from the detail when the card has none", () => {
    const [row] = buildPokemonTcgplayerRows({ name: "Pikachu", setName: "Promo", localId: null }, []);
    expect(row.detail).toBe("Promo");
    const [noSet] = buildPokemonTcgplayerRows({ name: "Pikachu", setName: null, localId: "1" }, []);
    expect(noSet.detail).toBeNull();
  });
});
