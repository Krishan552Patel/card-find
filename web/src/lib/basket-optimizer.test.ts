import { describe, expect, it } from "vitest";
import { optimizeBaskets, type BasketLine, type ShippingRule } from "./basket-optimizer";

const RULES: Record<string, ShippingRule> = {
  a: { flat: 5, freeOver: 100 },
  b: { flat: 15, freeOver: null },
  c: { flat: 10, freeOver: 50 },
};

function line(key: string, qty: number, prices: Record<string, number>): BasketLine {
  return { key, qty, priceByStore: prices };
}

describe("optimizeBaskets", () => {
  it("single store: picks the cheapest landed total, not the cheapest cards", () => {
    // Store b has cheaper cards ($40) but $15 flat shipping; store c costs $45
    // in cards yet ships free above $50 once qty pushes it past the threshold.
    const lines = [
      line("x", 2, { b: 20, c: 27 }), // b: 40 + 15 ship = 55; c: 54, free ship = 54
    ];
    const [plan] = optimizeBaskets(lines, ["b", "c"], RULES);
    expect(plan.stores).toEqual(["c"]);
    expect(plan.total).toBe(54);
  });

  it("adds rows only while an extra store improves the landed total", () => {
    const lines = [
      line("x", 1, { a: 10, b: 8 }),
      line("y", 1, { a: 12, b: 30 }),
    ];
    // 1 store: a = 22 + 5 = 27 (b = 38 + 15 = 53)
    // 2 stores: split = 8 + 12 cards, but shipping 5 + 15 = 20 -> 40. Worse.
    const table = optimizeBaskets(lines, ["a", "b"], RULES);
    expect(table).toHaveLength(1);
    expect(table[0].stores).toEqual(["a"]);
    expect(table[0].total).toBe(27);
  });

  it("splits when the card savings beat the extra shipping", () => {
    const lines = [
      line("x", 1, { a: 10, b: 60 }),
      line("y", 1, { a: 90, b: 20 }),
    ];
    // 1 store: a = 100 cards, free ship = 100; b = 80 + 15 = 95
    // 2 stores: 10@a + 20@b = 30 cards + 5 + 15 ship = 50
    const table = optimizeBaskets(lines, ["a", "b"], RULES);
    expect(table.at(-1)?.total).toBe(50);
    expect(table.at(-1)?.stores).toEqual(["a", "b"]);
  });

  it("prefers covering more lines over a cheaper partial basket", () => {
    const lines = [
      line("x", 1, { a: 5 }),
      line("y", 1, { b: 5 }),
    ];
    const table = optimizeBaskets(lines, ["a", "b"], RULES);
    const best = table.at(-1)!;
    expect(best.missing).toBe(0);
    expect(Object.keys(best.assignment)).toHaveLength(2);
  });

  it("returns empty for no lines or no stores", () => {
    expect(optimizeBaskets([], ["a"], RULES)).toEqual([]);
    expect(optimizeBaskets([line("x", 1, { a: 1 })], [], RULES)).toEqual([]);
  });
});
