import { describe, expect, it } from "vitest";

import { parseDeckListDetailed } from "./deck-parser";
import { parseMagicDeckListDetailed } from "./magic-deck-parser";
import { parseRiftboundDeckListDetailed } from "./riftbound-deck-parser";

/**
 * The decks page shows a live "N lines / M cards / these won't be read" preview
 * before the user submits. It is only useful if it agrees with the parser the
 * estimate endpoint will actually run — a preview that disagrees is worse than
 * none, because it either hides a broken line or condemns a good one.
 *
 * These lock in the two properties the preview depends on:
 *   1. each game's parser accepts that game's real-world format
 *   2. section headers and comments are never reported as unreadable
 */
describe("deck preview parsers", () => {
  it("reads a FaBrary-style list, pitch included", () => {
    const { entries, unparsedLines } = parseDeckListDetailed(
      "2x Brothers in Arms (red)\n1x Blade Beckoner Helm"
    );
    expect(unparsedLines).toEqual([]);
    expect(entries).toHaveLength(2);
    expect(entries.reduce((n, e) => n + e.qty, 0)).toBe(3);
  });

  it("merges duplicate lines so the preview count matches what gets priced", () => {
    // Two lines, one card. A naive line count would say 2 and disagree with
    // the estimate, which prices 4 copies of one card.
    const { entries } = parseDeckListDetailed("2x Dawnblade (red)\n2x Dawnblade (red)");
    expect(entries).toHaveLength(1);
    expect(entries[0].qty).toBe(4);
  });

  it("reads a plain Magic list", () => {
    const { entries, unparsedLines } = parseMagicDeckListDetailed("4 Opt\n4 Lightning Bolt\n7 Island");
    expect(unparsedLines).toEqual([]);
    expect(entries.reduce((n, e) => n + e.qty, 0)).toBe(15);
  });

  it("reads a sectioned Riftbound list without condemning the section headers", () => {
    const { entries, unparsedLines } = parseRiftboundDeckListDetailed(
      "Legend:\n1 Sivir, Battle Mistress\n\nMainDeck:\n3 Flurry of Blades"
    );
    expect(unparsedLines).toEqual([]);
    expect(entries.reduce((n, e) => n + e.qty, 0)).toBe(4);
  });

  it("ignores comments rather than flagging them", () => {
    const { unparsedLines } = parseDeckListDetailed("// sideboard\n# notes\n2x Dawnblade (red)");
    expect(unparsedLines).toEqual([]);
  });

  it("still reports a genuinely malformed line", () => {
    // No leading quantity — this is the case the warning exists for.
    const { unparsedLines } = parseDeckListDetailed("Dawnblade\n2x Blade Beckoner Helm");
    expect(unparsedLines).toEqual(["Dawnblade"]);
  });

  it("every game's sample placeholder parses cleanly", () => {
    // The empty state offers these as one-click samples; a sample that trips
    // its own "won't be read" warning would be an embarrassing first run.
    const cases = [
      [parseDeckListDetailed, "2x Brothers in Arms (red)\n1x Blade Beckoner Helm"],
      [parseMagicDeckListDetailed, "4 Opt\n4 Lightning Bolt\n7 Island"],
      [
        parseRiftboundDeckListDetailed,
        "Legend:\n1 Sivir, Battle Mistress\n\nMainDeck:\n3 Flurry of Blades",
      ],
    ] as const;

    for (const [parse, sample] of cases) {
      const result = parse(sample as string);
      expect(result.unparsedLines).toEqual([]);
      expect(result.entries.length).toBeGreaterThan(0);
    }
  });
});
