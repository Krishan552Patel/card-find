import { describe, expect, it } from "vitest";
import { pricesFromStats, statsFromListings, storeCountLabel } from "./lowest-price-stats";

describe("storeCountLabel", () => {
  it("pluralises", () => {
    expect(storeCountLabel(1)).toBe("1 store");
    expect(storeCountLabel(3)).toBe("3 stores");
  });

  it("returns null for missing or unusable counts", () => {
    expect(storeCountLabel(undefined)).toBeNull();
    expect(storeCountLabel(null)).toBeNull();
    expect(storeCountLabel(0)).toBeNull();
    expect(storeCountLabel(Number.NaN)).toBeNull();
  });
});

describe("statsFromListings", () => {
  it("keeps the lowest price and counts each store once", () => {
    const stats = statsFromListings([
      { id: "a", price: 1.5, retailer: "etb" },
      { id: "a", price: 0.35, retailer: "gobelin" },
      { id: "a", price: 0.4, retailer: "etb" }, // second ETB listing: still one store
      { id: "a", price: 2, retailer: "invasion" },
      { id: "b", price: 9.99, retailer: "etb" },
    ]);
    expect(stats.get("a")).toEqual({ price: 0.35, stores: 3 });
    expect(stats.get("b")).toEqual({ price: 9.99, stores: 1 });
  });

  it("skips non-positive and non-finite prices", () => {
    const stats = statsFromListings([
      { id: "a", price: 0, retailer: "etb" },
      { id: "a", price: Number.NaN, retailer: "gobelin" },
    ]);
    expect(stats.has("a")).toBe(false);
  });
});

describe("pricesFromStats", () => {
  it("drops the store counts", () => {
    const prices = pricesFromStats(new Map([["a", { price: 0.35, stores: 3 }]]));
    expect(Array.from(prices.entries())).toEqual([["a", 0.35]]);
  });
});
