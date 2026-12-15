import { describe, expect, it } from "vitest";
import { boundedEditDistance, fuzzyNameMatches } from "@/lib/fuzzy-name-match";

function candidate(name: string) {
  return { entry: name, nameLower: name.toLowerCase() };
}

// fuzzyNameMatches returns {entry, distance, index} so callers can re-rank;
// these assertions only care about which cards came back, in order.
function names(
  index: ReturnType<typeof candidate>[],
  queryVariants: string[],
  limit: number,
) {
  return fuzzyNameMatches(index, queryVariants, limit).map((match) => match.entry);
}

const INDEX = [
  candidate("Lightning Bolt"),
  candidate("Brothers in Arms"),
  candidate("Command and Conquer"),
];

describe("boundedEditDistance", () => {
  it("returns the distance when within budget", () => {
    expect(boundedEditDistance("lightnin", "lightnin", 2)).toBe(0);
    expect(boundedEditDistance("lightnig", "lightnin", 2)).toBe(1);
  });

  it("bails out once the budget is exceeded", () => {
    expect(boundedEditDistance("lightning", "commandxx", 2)).toBeNull();
    expect(boundedEditDistance("abc", "abcdefgh", 2)).toBeNull();
  });
});

describe("fuzzyNameMatches", () => {
  it("rescues a one-character typo", () => {
    expect(names(INDEX, ["lightnig"], 8)).toEqual(["Lightning Bolt"]);
  });

  it("matches on a mistyped first word of a multi-word name", () => {
    expect(names(INDEX, ["brothrs"], 8)).toEqual(["Brothers in Arms"]);
  });

  it("ignores queries too short to typo-correct safely", () => {
    expect(names(INDEX, ["lig"], 8)).toEqual([]);
  });

  it("returns nothing when the query resembles no card", () => {
    expect(names(INDEX, ["zzzzzzzz"], 8)).toEqual([]);
  });

  it("honours the limit", () => {
    const many = [candidate("Sunder"), candidate("Sunden"), candidate("Sundew")];
    expect(fuzzyNameMatches(many, ["sunder"], 2)).toHaveLength(2);
  });
});
