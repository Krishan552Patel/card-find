import { config } from "dotenv";
import { beforeAll, describe, expect, it } from "vitest";

config({ path: ".env.local" });

// Needs real Oracle credentials, so it no-ops in CI and runs locally for
// anyone with .env.local. The batched path is what every deck estimate goes
// through — worth checking against the single-card path it replaced.
describe.skipIf(!process.env.ORACLE_USER)("getOracleDeckCardAllPricesBatch (live Oracle)", () => {
  let batch: typeof import("./oracle-current-prices").getOracleDeckCardAllPricesBatch;
  let single: typeof import("./oracle-current-prices").getOracleDeckCardAllPrices;

  beforeAll(async () => {
    const mod = await import("./oracle-current-prices");
    batch = mod.getOracleDeckCardAllPricesBatch;
    single = mod.getOracleDeckCardAllPrices;
  });

  it("matches the single-card path for each line", async () => {
    const requests = [
      { name: "Wounding Blow", pitch: "1" },
      { name: "Wounding Blow", pitch: "2" },
      { name: "Wounding Blow", pitch: null },
      { name: "Sink Below", pitch: "3" },
      // Pitchless card — its pitch-specific and any-pitch map keys collapse
      // into one, so this is the case that catches double-listing.
      { name: "Rhinar, Reckless Rampage", pitch: null },
      { name: "Definitely Not A Real Card", pitch: null },
    ];

    const batched = await batch(requests);
    expect(batched).toHaveLength(requests.length);
    console.log("rows per line:", batched.map((rows) => rows.length));

    // Guard against a vacuously-passing comparison of five empty arrays.
    expect(batched.some((rows) => rows.length > 0)).toBe(true);
    expect(batched[batched.length - 1]).toEqual([]);  // unknown card stays empty

    const fingerprint = (rows: Awaited<ReturnType<typeof single>>) =>
      rows.map((row) =>
        [row.card_unique_id, row.retailer_slug, row.shopify_variant_id, row.price_cad, row.foiling].join("|"),
      );

    for (let i = 0; i < requests.length; i += 1) {
      const expected = await single(requests[i].name, requests[i].pitch);
      expect(fingerprint(batched[i])).toEqual(fingerprint(expected));
      // No line may list the same retailer variant twice.
      const prints = fingerprint(batched[i]);
      expect(new Set(prints).size).toBe(prints.length);
    }
  }, 120_000);

  it("keeps pitch variants distinct and unfiltered lines a superset", async () => {
    const [red, yellow, anyPitch] = await batch([
      { name: "Wounding Blow", pitch: "1" },
      { name: "Wounding Blow", pitch: "2" },
      { name: "Wounding Blow", pitch: null },
    ]);

    const ids = (rows: typeof red) => new Set(rows.map((row) => row.shopify_variant_id));
    const anyIds = ids(anyPitch);

    for (const id of ids(red)) expect(anyIds.has(id)).toBe(true);
    for (const id of ids(yellow)) expect(anyIds.has(id)).toBe(true);
    expect(anyPitch.length).toBeGreaterThanOrEqual(Math.max(red.length, yellow.length));
  }, 120_000);
});

// Same rationale as above: the Magic deck path was rewritten to one listings
// query for the whole list, and nothing had exercised it against real data.
describe.skipIf(!process.env.ORACLE_USER)("getMagicDeckCardOptionsBatch (live Oracle)", () => {
  let batch: typeof import("./magic-prices").getMagicDeckCardOptionsBatch;
  let single: typeof import("./magic-prices").getMagicDeckCardOptions;

  beforeAll(async () => {
    const mod = await import("./magic-prices");
    batch = mod.getMagicDeckCardOptionsBatch;
    single = mod.getMagicDeckCardOptions;
  });

  // Mirrors the front-face fallback the route used to do per entry.
  async function singleWithFallback(input: { name: string; setHint?: string | null; collectorNumber?: string | null }) {
    const full = await single(input);
    if (full.matched.length > 0 || !input.name.includes("//")) return full;
    return single({ ...input, name: input.name.split("//")[0].trim() });
  }

  it("matches the per-card path for a real deck list", async () => {
    const inputs = [
      { name: "Lightning Bolt", setHint: null, collectorNumber: null },
      { name: "Opt", setHint: null, collectorNumber: null },
      { name: "Island", setHint: null, collectorNumber: null },
      // Double-faced card pasted with both faces — exercises the "//" fallback.
      { name: "Fable of the Mirror-Breaker // Reflection of Kiki-Jiki", setHint: null, collectorNumber: null },
      // Explicit set + collector hint should narrow to one printing.
      { name: "Disruptor Flute", setHint: "MH3", collectorNumber: "209" },
      { name: "Definitely Not A Real Magic Card", setHint: null, collectorNumber: null },
    ];

    const batched = await batch(inputs);
    expect(batched).toHaveLength(inputs.length);
    console.log(
      "magic listings per line:",
      batched.map((r) => `${r.matched.length}m/${r.listings.length}l`).join(" "),
    );

    // Guard against a vacuously-passing comparison of empty results.
    expect(batched.some((r) => r.matched.length > 0)).toBe(true);
    expect(batched[batched.length - 1].matched).toEqual([]);

    const fingerprint = (r: Awaited<ReturnType<typeof single>>) =>
      r.listings
        .map((l) => [l.retailer_slug, l.scryfall_id, l.price_cad, l.finish, l.condition].join("|"))
        .sort();

    for (let i = 0; i < inputs.length; i += 1) {
      const expected = await singleWithFallback(inputs[i]);
      expect(fingerprint(batched[i]), `line ${i}: ${inputs[i].name}`).toEqual(fingerprint(expected));
      expect(
        batched[i].matched.map((c) => c.id).sort(),
        `matched ids for ${inputs[i].name}`,
      ).toEqual(expected.matched.map((c) => c.id).sort());
    }
  }, 180_000);

  it("keeps each line's listings scoped to that line's cards", async () => {
    const [bolt, opt] = await batch([
      { name: "Lightning Bolt", setHint: null, collectorNumber: null },
      { name: "Opt", setHint: null, collectorNumber: null },
    ]);

    // The batch shares one query across lines; a grouping bug would leak
    // Opt's listings into Lightning Bolt's options.
    const boltIds = new Set(bolt.matched.map((c) => c.id.toLowerCase()));
    const optIds = new Set(opt.matched.map((c) => c.id.toLowerCase()));
    for (const l of bolt.listings) expect(boltIds.has(l.scryfall_id.toLowerCase())).toBe(true);
    for (const l of opt.listings) expect(optIds.has(l.scryfall_id.toLowerCase())).toBe(true);
  }, 180_000);
});
