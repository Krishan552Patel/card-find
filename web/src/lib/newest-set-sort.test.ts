import { describe, expect, it } from "vitest";
import { compareNewestSet, releaseDateMap } from "./newest-set-sort";

type Card = { set: string; n: number };
const released = releaseDateMap(
  [
    { code: "OLD", date: "1999-01-01" },
    { code: "new", date: "2026-11-14" },
    { code: "MID", date: "2015-06-01" },
    { code: "NODATE", date: null },
  ],
  (s) => s.code,
  (s) => s.date,
  "2026-12-06",
);
const sort = (cards: Card[]) =>
  [...cards].sort((a, b) => compareNewestSet(a, b, (c) => c.set, released, (x, y) => x.n - y.n));

describe("compareNewestSet", () => {
  it("puts the newest set first and keeps collector order inside a set", () => {
    const out = sort([
      { set: "OLD", n: 1 },
      { set: "NEW", n: 2 },
      { set: "MID", n: 5 },
      { set: "new", n: 1 },
    ]);
    expect(out.map((c) => `${c.set.toUpperCase()}${c.n}`)).toEqual(["NEW1", "NEW2", "MID5", "OLD1"]);
  });

  it("sends sets without a release date to the end", () => {
    const out = sort([
      { set: "NODATE", n: 1 },
      { set: "UNKNOWN", n: 1 },
      { set: "OLD", n: 1 },
    ]);
    expect(out[0].set).toBe("OLD");
  });
});

describe("releaseDateMap", () => {
  it("leaves out sets that are not released yet", () => {
    const map = releaseDateMap(
      [
        { code: "OUT", date: "2026-11-14" },
        { code: "SOON", date: "2027-02-05" },
        { code: "TODAY", date: "2026-12-06T00:00:00Z" },
      ],
      (s) => s.code,
      (s) => s.date,
      "2026-12-06",
    );
    expect([...map.keys()].sort()).toEqual(["out", "today"]);
  });
});
