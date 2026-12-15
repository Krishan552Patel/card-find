import { describe, expect, it } from "vitest";
import { cardPageTitle, magicCardCode, pokemonCardCode, riftboundCardCode } from "./card-meta";

describe("cardPageTitle", () => {
  it("adds the printing code when there is one", () => {
    expect(cardPageTitle("Lightning Bolt", "M10 146")).toBe("Lightning Bolt (M10 146) price in Canada");
    expect(cardPageTitle("Enlightened Strike")).toBe("Enlightened Strike price in Canada");
    expect(cardPageTitle("Gold", "  ")).toBe("Gold price in Canada");
  });
});

describe("card codes", () => {
  it("formats each game's printing code", () => {
    expect(magicCardCode("m10", "146")).toBe("M10 146");
    expect(pokemonCardCode("Mega Evolution", "012")).toBe("Mega Evolution 012");
    expect(riftboundCardCode("ogn", 13)).toBe("OGN-013");
    expect(riftboundCardCode("ogn", null)).toBe("OGN");
    expect(magicCardCode(null, "1")).toBeNull();
  });
});
