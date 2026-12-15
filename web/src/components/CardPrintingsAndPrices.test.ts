import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Printing } from "@/lib/types";
import CardPrintingsAndPrices from "./CardPrintingsAndPrices";

const printing = (over: Partial<Printing>): Printing => ({
  unique_id: "u1", card_unique_id: "c1", card_id: "MST131", set_id: "MST",
  set_name: "Part the Mistveil", edition: "N", foiling: "S", rarity: "C",
  rarity_name: "Common", foiling_name: null, image_url: null, tcgplayer_url: null,
  artists: [], flavor_text: null, ...over,
});

function renderPrintings(printings: Printing[]) {
  return renderToStaticMarkup(createElement(CardPrintingsAndPrices, { printings, prices: [] }));
}

describe("CardPrintingsAndPrices on phones", () => {
  it("hides the Set and Edition columns below sm and shows them under the card ID", () => {
    const html = renderPrintings([printing({})]);
    expect(html).toContain('class="hidden text-left py-3 px-3 sm:table-cell">Set<');
    expect(html).toContain('class="hidden text-left py-3 px-3 sm:table-cell">Edition<');
    expect(html).toMatch(/sm:hidden">Part the Mistveil · Standard</);
  });

  it("leaves out the edition on the phone line when there is none", () => {
    const html = renderPrintings([printing({ edition: null })]);
    expect(html).toMatch(/sm:hidden">Part the Mistveil</);
    expect(html).not.toContain("Mistveil · ");
  });
});
