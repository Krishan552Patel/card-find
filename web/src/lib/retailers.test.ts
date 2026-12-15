import { describe, expect, it } from "vitest";
import { retailerDisplayName, trackedStoreNames } from "./retailers";

describe("retailers", () => {
  it("maps known slugs to display names and passes unknown ones through", () => {
    expect(retailerDisplayName("gobelin")).toBe("Gobelin d'Argent");
    expect(retailerDisplayName("newshop")).toBe("newshop");
  });

  it("dedupes stores across games and sorts them", () => {
    expect(
      trackedStoreNames([["etb", "gobelin", "invasion"], ["invasion", "etb"], [], ["gobelin", ""]]),
    ).toEqual(["Enter the Battlefield", "Gobelin d'Argent", "Invasion Comics"]);
  });
});
