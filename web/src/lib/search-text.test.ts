import { describe, expect, it } from "vitest";
import { normalizeSearchText } from "./search-text";

describe("normalizeSearchText", () => {
  it("drops apostrophes so the plain spelling matches", () => {
    expect(normalizeSearchText("Kai'Sa, Daughter of the Void")).toBe("kaisa, daughter of the void");
    expect(normalizeSearchText("kai’sa")).toBe("kaisa"); // curly apostrophe
    expect(normalizeSearchText("kaisa")).toBe("kaisa");
  });

  it("drops accents", () => {
    expect(normalizeSearchText("Pokémon")).toBe("pokemon");
    expect(normalizeSearchText("Lim-Dûl the Necromancer")).toBe("lim-dul the necromancer");
  });

  it("keeps hyphens and card numbers, trims and squashes spaces", () => {
    expect(normalizeSearchText("  OGN-013   Pouty  Poro ")).toBe("ogn-013 pouty poro");
    expect(normalizeSearchText("MST131")).toBe("mst131");
  });
});
