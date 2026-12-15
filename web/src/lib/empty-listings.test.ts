import { describe, expect, it } from "vitest";
import { emptyListingsState } from "./empty-listings";

describe("emptyListingsState", () => {
  it("says there are no listings when the card has none", () => {
    expect(emptyListingsState(0, 0, "in_stock")).toBe("no-listings");
  });

  it("says none in stock when only the In Stock filter hides rows", () => {
    // /magic/cards/afr-1: In Stock (0), All (5)
    expect(emptyListingsState(5, 5, "in_stock")).toBe("none-in-stock");
  });

  it("blames the other filters when they hide everything", () => {
    expect(emptyListingsState(5, 0, "in_stock")).toBe("filtered");
    expect(emptyListingsState(5, 0, "all")).toBe("filtered");
  });
});

describe("EmptyListings component", () => {
  // createElement instead of JSX: the test glob is *.test.ts.
  it("renders the right message and button for each state", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { default: EmptyListings } = await import("@/components/EmptyListings");
    const render = (totalRows: number, matchingAnyStock: number, stockFilter: string) =>
      renderToStaticMarkup(
        createElement(EmptyListings, {
          totalRows,
          matchingAnyStock,
          stockFilter,
          onShowAll: () => {},
          onClearFilters: () => {},
        }),
      );
    expect(render(5, 5, "in_stock")).toContain("Show 5 sold-out listings");
    expect(render(1, 1, "in_stock")).toContain("Show 1 sold-out listing<");
    expect(render(5, 0, "in_stock")).toContain("Clear filters");
    expect(render(0, 0, "in_stock")).toContain("No store listings for this card yet.");
  });
});
