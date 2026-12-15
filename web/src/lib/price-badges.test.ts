import { describe, expect, it } from "vitest";
import { lowestPrices, priceBadge } from "./price-badges";

const hp = { in_stock: true, price_cad: 0.35, condition: "HP" };
const mp = { in_stock: true, price_cad: 0.44, condition: "MP" };
const nm = { in_stock: true, price_cad: 0.69, condition: "NM" };
const nm2 = { in_stock: true, price_cad: 0.75, condition: "NM" };
const soldOutNm = { in_stock: false, price_cad: 0.1, condition: "NM" };

describe("price badges", () => {
  it("marks the cheapest copy LOWEST and the cheapest NM copy LOWEST NM", () => {
    const rows = [hp, mp, nm, nm2, soldOutNm];
    const prices = lowestPrices(rows);
    expect(prices).toEqual({ lowest: 0.35, lowestNm: 0.69 });
    expect(rows.map((r) => priceBadge(r, prices))).toEqual(["LOWEST", null, "LOWEST NM", null, null]);
  });

  it("gives only LOWEST when the cheapest copy is already NM", () => {
    const rows = [nm, nm2, { ...mp, price_cad: 1 }];
    const prices = lowestPrices(rows);
    expect(rows.map((r) => priceBadge(r, prices))).toEqual(["LOWEST", null, null]);
  });

  it("ignores sold-out rows and does not depend on row order", () => {
    const rows = [nm2, soldOutNm, hp];
    const prices = lowestPrices(rows);
    expect(prices).toEqual({ lowest: 0.35, lowestNm: 0.75 });
    expect(rows.map((r) => priceBadge(r, prices))).toEqual(["LOWEST NM", null, "LOWEST"]);
  });

  it("returns no badges when nothing is in stock", () => {
    const prices = lowestPrices([soldOutNm]);
    expect(prices).toEqual({ lowest: undefined, lowestNm: undefined });
    expect(priceBadge(soldOutNm, prices)).toBeNull();
  });
});
