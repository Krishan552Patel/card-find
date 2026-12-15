import { describe, expect, it } from "vitest";

import { cdnResizedSrc } from "./CardImage";

const SANITY =
  "https://cmsassets.rgpub.io/sanity/images/dsfx7636/game_data_live/db48f8c1-744x1039.png?accountingTag=RB";

describe("cdnResizedSrc", () => {
  it("asks Sanity for webp at 2x the render width", () => {
    const out = new URL(cdnResizedSrc(SANITY, 250));
    expect(out.searchParams.get("w")).toBe("500"); // 2x for retina
    expect(out.searchParams.get("fm")).toBe("webp");
    expect(out.searchParams.get("q")).toBe("80");
  });

  it("keeps query params it did not set", () => {
    const out = new URL(cdnResizedSrc(SANITY, 250));
    expect(out.searchParams.get("accountingTag")).toBe("RB");
  });

  it("leaves already-right-sized hosts untouched", () => {
    // Measured: scryfall normal is 116 KB @488x680 and legendstory /large/ is
    // 45 KB @546x763. Their small variants are 146x204 / 180x252 — too small
    // for a 250px slot at 2x, so rewriting these would cost visible sharpness.
    const scryfall =
      "https://cards.scryfall.io/normal/front/7/a/7a5cd03c.jpg?1783943085";
    const legendstory =
      "https://legendstory-production-s3-public.s3.amazonaws.com/media/cards/large/OMN243.webp";
    const gcs =
      "https://storage.googleapis.com/fabmaster/cardfaces/2024-MST/EN/MST131.png";

    expect(cdnResizedSrc(scryfall, 250)).toBe(scryfall);
    expect(cdnResizedSrc(legendstory, 250)).toBe(legendstory);
    expect(cdnResizedSrc(gcs, 250)).toBe(gcs);
  });

  it("returns malformed input unchanged rather than throwing", () => {
    expect(cdnResizedSrc("not a url", 250)).toBe("not a url");
    expect(cdnResizedSrc("/local/card.png", 250)).toBe("/local/card.png");
  });
});

describe("placeholderStyle", () => {
  it("lets w-full classes size the placeholder and only adds the aspect ratio", async () => {
    const { placeholderStyle } = await import("./CardImage");
    expect(placeholderStyle("aspect-[5/7] w-full rounded-md", 240, 336)).toEqual({ aspectRatio: "240 / 336" });
    expect(placeholderStyle("w-full h-full object-cover", 250, 350)).toEqual({ aspectRatio: "250 / 350" });
  });

  it("keeps fixed pixel sizes for thumbnails without w-full", async () => {
    const { placeholderStyle } = await import("./CardImage");
    expect(placeholderStyle("h-full w-24", 120, 168)).toEqual({ width: 120, height: 168 });
    expect(placeholderStyle("", 40, 56)).toEqual({ width: 40, height: 56 });
  });
});
