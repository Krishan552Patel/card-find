// Shared deck list parser for FaBrary-style export format.
// Line format:  <qty>[x] <Name> [(red|yellow|blue)]
// e.g.  "3x Dawnblade (red)"  or  "3 Dawnblade (red)"

export interface ParsedDeckEntry {
  qty: number;
  name: string;
  pitch: string | null; // "1" | "2" | "3" | null
}

export interface ParsedDeckList {
  entries: ParsedDeckEntry[];
  /** Content lines that could not be read as "<qty> <name>" — surfaced to the
   * user instead of silently dropped. Comments and section headers excluded. */
  unparsedLines: string[];
}

const PITCH_MAP: Record<string, string> = {
  red: "1",
  yellow: "2",
  blue: "3",
};

// Phone keyboards produce curly quotes; catalogs store straight ones.
export function normalizeDeckLine(line: string) {
  return line.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');
}

const SECTION_LINE_RE = /^[A-Za-z][A-Za-z ']*:/; // "Hero:", "Equipment:", ...

export function parseDeckListDetailed(text: string): ParsedDeckList {
  const cards: ParsedDeckEntry[] = [];
  const unparsedLines: string[] = [];
  const seen = new Map<string, number>();

  for (const raw of text.split(/\r?\n/)) {
    const line = normalizeDeckLine(raw.trim());
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;
    if (SECTION_LINE_RE.test(line)) continue;

    const m = line.match(/^(\d+)\s*x?\s+(.+?)(?:\s+\((red|yellow|blue)\))?$/i);
    if (!m) {
      unparsedLines.push(line);
      continue;
    }

    const qty = parseInt(m[1], 10);
    const name = m[2].trim();
    const pitch = m[3] ? PITCH_MAP[m[3].toLowerCase()] : null;
    const key = `${name.toLowerCase()}|${pitch ?? ""}`;

    if (seen.has(key)) {
      cards[seen.get(key)!].qty += qty;
    } else {
      seen.set(key, cards.length);
      cards.push({ qty, name, pitch });
    }
  }

  return { entries: cards, unparsedLines };
}

export function parseDeckList(text: string): ParsedDeckEntry[] {
  return parseDeckListDetailed(text).entries;
}
