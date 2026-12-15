import { describe, expect, it } from "vitest";
import { isThinMove } from "./trend-trust";

describe("isThinMove", () => {
  it("flags big swings backed by one store", () => {
    expect(isThinMove({ retailer_count: 1, percent_change: -65.3 })).toBe(true);
    expect(isThinMove({ retailer_count: 1, percent_change: 176.7 })).toBe(true);
    expect(isThinMove({ retailer_count: 1, percent_change: 50 })).toBe(true);
  });

  it("leaves small moves and multi-store moves alone", () => {
    expect(isThinMove({ retailer_count: 1, percent_change: -20 })).toBe(false);
    expect(isThinMove({ retailer_count: 2, percent_change: -65 })).toBe(false);
  });

  it("does not guess when the store count is unknown", () => {
    expect(isThinMove({ percent_change: -90 })).toBe(false);
    expect(isThinMove({ retailer_count: null, percent_change: -90 })).toBe(false);
  });
});
