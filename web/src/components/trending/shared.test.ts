import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MobileTrendSummary } from "./shared";

const base = {
  pastPrice: 208.25,
  currentPrice: 72.25,
  priceChange: -136,
  percentChange: -65.3,
  changeColor: "text-red-300",
  changeBg: "bg-red-500/10",
  formatPrice: (n: number) => `CA$${n.toFixed(2)}`,
  formatDelta: (n: number) => `${n < 0 ? "-" : "+"}CA$${Math.abs(n).toFixed(2)}`,
};

describe("MobileTrendSummary", () => {
  it("shows the one-store note only for thin moves", () => {
    expect(renderToStaticMarkup(createElement(MobileTrendSummary, { ...base, thinMove: true })))
      .toContain("1 store only · check before buying");
    expect(renderToStaticMarkup(createElement(MobileTrendSummary, base)))
      .not.toContain("1 store only");
  });
});
