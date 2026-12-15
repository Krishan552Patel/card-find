import { describe, expect, it } from "vitest";
import {
  cappedRetailers,
  coverageBySlug,
  coverageFromRunRows,
  isMissingSchemaError,
  isStoreScrapePaused,
  mergeCoverageIntoRuns,
  oracleErrorNum,
  parsePausedGames,
  priceStatusLabel,
  tcgplayerFreshnessFrom,
  TCGPLAYER_STALE_HOURS,
} from "./scrape-status";

const NOW = Date.parse("2026-11-08T22:00:00Z");

describe("parsePausedGames / isStoreScrapePaused", () => {
  it("splits, trims and lowercases the env list", () => {
    expect([...parsePausedGames(" Pokemon, magic ,,")]).toEqual(["pokemon", "magic"]);
    expect(parsePausedGames(undefined).size).toBe(0);
    expect(parsePausedGames("").size).toBe(0);
  });

  it("reads the game from the given env", () => {
    const env = { STORE_SCRAPE_PAUSED_GAMES: "pokemon" };
    expect(isStoreScrapePaused("pokemon", env)).toBe(true);
    expect(isStoreScrapePaused("magic", env)).toBe(false);
    expect(isStoreScrapePaused("magic", {})).toBe(false);
  });
});

describe("tcgplayerFreshnessFrom", () => {
  it("is null with no date (view missing or empty)", () => {
    expect(tcgplayerFreshnessFrom(null, NOW)).toBeNull();
    expect(tcgplayerFreshnessFrom("", NOW)).toBeNull();
    expect(tcgplayerFreshnessFrom("not a date", NOW)).toBeNull();
  });

  it("is fresh inside the stale window and stale past it", () => {
    const fresh = tcgplayerFreshnessFrom(new Date(NOW - 2 * 3_600_000), NOW);
    expect(fresh).toMatchObject({ stale: false });
    expect(fresh?.hoursSince).toBeCloseTo(2, 5);
    expect(fresh?.priceDate).toBe(new Date(NOW - 2 * 3_600_000).toISOString());

    const stale = tcgplayerFreshnessFrom(
      new Date(NOW - (TCGPLAYER_STALE_HOURS + 1) * 3_600_000).toISOString(),
      NOW,
    );
    expect(stale?.stale).toBe(true);
  });
});

describe("coverage helpers", () => {
  const created = new Date("2026-11-08T18:35:00Z");
  const rows = [
    { retailer_slug: "gobelin", created_at: created, pages: 100, feed_complete: 0, feed_capped: 1, tier: "cold" },
    { retailer_slug: "invasion", created_at: created.toISOString(), pages: "28", feed_complete: 1, feed_capped: 0, tier: "hot" },
    // Scraper has not recorded coverage yet: every field unknown.
    { retailer_slug: "etb", created_at: created, pages: null, feed_complete: null, feed_capped: null, tier: null },
    // Unusable rows are dropped rather than guessed at.
    { retailer_slug: null, created_at: created },
    { retailer_slug: "ghost", created_at: null },
  ];

  it("maps Oracle rows to coverage entries", () => {
    const coverage = coverageFromRunRows(rows);
    expect(coverage).toHaveLength(3);
    expect(coverage[0]).toEqual({
      retailer: "gobelin",
      createdAt: created.toISOString(),
      pages: 100,
      feedComplete: false,
      feedCapped: true,
      tier: "cold",
    });
    expect(coverage[1]).toMatchObject({ retailer: "invasion", pages: 28, feedComplete: true, feedCapped: false });
    expect(coverage[2]).toMatchObject({ retailer: "etb", pages: null, feedComplete: null, feedCapped: null, tier: null });
  });

  it("indexes by slug and lists capped retailers only", () => {
    const coverage = coverageFromRunRows(rows);
    expect(Object.keys(coverageBySlug(coverage)).sort()).toEqual(["etb", "gobelin", "invasion"]);
    expect(cappedRetailers(coverage)).toEqual(["gobelin"]);
  });

  it("merges coverage into the matching recent run and leaves others alone", () => {
    const coverage = coverageFromRunRows(rows);
    const runs = [
      { retailer: "gobelin", createdAt: created.toISOString(), rowsWritten: 5 },
      { retailer: "gobelin", createdAt: "2026-11-08T12:35:00.000Z", rowsWritten: 7 },
      { retailer: "nobody", createdAt: created.toISOString(), rowsWritten: 1 },
    ];
    const merged = mergeCoverageIntoRuns(runs, coverage);
    expect(merged[0]).toMatchObject({ rowsWritten: 5, feedCapped: true, pages: 100, tier: "cold" });
    expect("feedCapped" in merged[1]).toBe(false);
    expect("feedCapped" in merged[2]).toBe(false);
  });
});

describe("oracle error classification", () => {
  it("reads errorNum or an ORA- code string", () => {
    expect(oracleErrorNum({ errorNum: 942 })).toBe(942);
    expect(oracleErrorNum({ code: "ORA-00904" })).toBe(904);
    expect(oracleErrorNum({ code: "ETIMEDOUT" })).toBeNull();
    expect(oracleErrorNum(new Error("boom"))).toBeNull();
    expect(oracleErrorNum(null)).toBeNull();
  });

  it("treats only missing table/view and missing column as 'not provisioned'", () => {
    expect(isMissingSchemaError({ errorNum: 942 })).toBe(true);
    expect(isMissingSchemaError({ code: "ORA-00904" })).toBe(true);
    expect(isMissingSchemaError({ errorNum: 1017 })).toBe(false);
  });
});

describe("priceStatusLabel", () => {
  const freshTcg = { priceDate: "2026-11-08T00:00:00Z", hoursSince: 3, stale: false };
  it("says live when there are fresh in-stock store listings", () => {
    expect(priceStatusLabel({ inStockNmRows: 43032, stale: false, tcgplayer: null })).toBe("Prices live");
  });
  it("says delayed when listings exist but the store scrape is stale", () => {
    expect(priceStatusLabel({ inStockNmRows: 10, stale: true, tcgplayer: freshTcg })).toBe("Prices delayed");
  });
  it("falls back to TCGplayer when there are no store listings", () => {
    expect(priceStatusLabel({ inStockNmRows: 0, stale: true, tcgplayer: freshTcg })).toBe("TCGplayer prices");
  });
  it("says coming soon with no listings and no fresh TCGplayer data", () => {
    expect(priceStatusLabel({ inStockNmRows: 0, stale: true, tcgplayer: null })).toBe("Prices coming soon");
    expect(priceStatusLabel({ inStockNmRows: 0, stale: true, tcgplayer: { ...freshTcg, stale: true } })).toBe("Prices coming soon");
  });
});
