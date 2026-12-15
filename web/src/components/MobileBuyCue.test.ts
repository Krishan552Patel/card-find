import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MobileBuyCue from "./MobileBuyCue";

describe("MobileBuyCue", () => {
  it("says Buy for in-stock rows and View otherwise", () => {
    expect(renderToStaticMarkup(createElement(MobileBuyCue, { inStock: true }))).toContain(">Buy<");
    expect(renderToStaticMarkup(createElement(MobileBuyCue, { inStock: false }))).toContain(">View<");
  });

  it("is a span, so it can sit inside the row's link", () => {
    const html = renderToStaticMarkup(createElement(MobileBuyCue, { inStock: true }));
    expect(html.startsWith("<span")).toBe(true);
    expect(html).not.toContain("<a");
    expect(html).not.toContain("<button");
  });
});
