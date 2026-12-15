import { describe, expect, it } from "vitest";
import { fabEditionLabel, fabFoilingLabel } from "./fab-labels";

describe("fab labels", () => {
  it("names editions and passes unknown codes through", () => {
    expect(fabEditionLabel("F")).toBe("1st Edition");
    expect(fabEditionLabel("N")).toBe("Standard");
    expect(fabEditionLabel("X")).toBe("X");
    expect(fabEditionLabel(null)).toBe("—");
  });

  it("names foilings, falling back to the data's name", () => {
    expect(fabFoilingLabel("R")).toBe("Rainbow Foil");
    expect(fabFoilingLabel("S")).toBe("Non-foil");
    expect(fabFoilingLabel("Z", "Mystery Foil")).toBe("Mystery Foil");
  });
});

describe("PriceLegend", () => {
  it("lists conditions everywhere and FAB foilings only when asked", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { default: PriceLegend } = await import("@/components/PriceLegend");
    const plain = renderToStaticMarkup(createElement(PriceLegend));
    const fab = renderToStaticMarkup(createElement(PriceLegend, { fabFoiling: true }));
    expect(plain).toContain("HP Heavily Played");
    expect(plain).not.toContain("Rainbow Foil");
    expect(fab).toContain("RF Rainbow Foil");
    expect(fab).toContain("sm:hidden");
  });
});
