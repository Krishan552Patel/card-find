// Moxfield-style Magic deck list parser.
//
// Accepts these line shapes (case-insensitive on the leading qty token):
//   1 Card Name
//   1x Card Name
//   1 Card Name (SET) 123
//   1 Card Name [SET] 123
//   2 Card Name *F*           (Moxfield foil marker — recorded as a hint)
//   SB: 1 Card Name           (sideboard marker — kept but flagged)
//
// Blank lines, comments (#/// prefixed), and section headers like "Commander",
// "Mainboard", "Sideboard" are ignored. Duplicate entries (same name + set hint)
// are merged into a single line with summed qty.

import { normalizeDeckLine } from "./deck-parser";

export interface ParsedMagicDeckList {
  entries: ParsedMagicDeckEntry[];
  /** Content lines that could not be read as "<qty> <name>" — surfaced to the
   * user instead of silently dropped. Comments and section headers excluded. */
  unparsedLines: string[];
}

export interface ParsedMagicDeckEntry {
  qty: number;
  name: string;
  /** Optional 3-5 char set code from "(SET)" or "[SET]" in the line. */
  setHint: string | null;
  /** Optional collector number trailing the set hint. */
  collectorNumber: string | null;
  /** True when the line included a Moxfield foil marker (*F*, *E*, etc.). */
  foilHint: boolean;
  /** True when the line was inside / prefixed with a sideboard marker. */
  sideboard: boolean;
}

const QTY_RE = /^(\d+)\s*x?\s+(.+?)\s*$/i;
const SET_RE = /\s+[(\[]([A-Za-z0-9]{2,5})[)\]]\s*(\d{0,4}[a-z]?)\s*$/;
const FOIL_RE = /\s*\*[A-Z]+\*\s*$/;
const SB_LINE_RE = /^(?:SB|SIDEBOARD):\s*/i;
const SECTION_HEADERS = new Set([
  "deck",
  "mainboard",
  "main",
  "main board",
  "sideboard",
  "side board",
  "commander",
  "commanders",
  "companion",
  "maybeboard",
  "extras",
  "tokens",
]);

export function parseMagicDeckListDetailed(text: string): ParsedMagicDeckList {
  const entries: ParsedMagicDeckEntry[] = [];
  const unparsedLines: string[] = [];
  const seen = new Map<string, number>();
  let inSideboard = false;

  for (const raw of text.split(/\r?\n/)) {
    let line = normalizeDeckLine(raw.trim());
    if (!line) continue;
    if (line.startsWith("#") || line.startsWith("//")) continue;

    // Standalone section headers flip the sideboard flag for following lines.
    const headerLower = line.toLowerCase().replace(/[:\s]+$/, "");
    if (SECTION_HEADERS.has(headerLower)) {
      inSideboard = headerLower.includes("sideboard") || headerLower.includes("side board");
      continue;
    }

    // Inline sideboard marker like "SB: 1 Foo" — sets the flag for THIS line only.
    let lineSideboard = inSideboard;
    if (SB_LINE_RE.test(line)) {
      lineSideboard = true;
      line = line.replace(SB_LINE_RE, "");
    }

    const foilHint = FOIL_RE.test(line);
    if (foilHint) line = line.replace(FOIL_RE, "").trim();

    let setHint: string | null = null;
    let collectorNumber: string | null = null;
    const setMatch = line.match(SET_RE);
    if (setMatch) {
      setHint = setMatch[1].toUpperCase();
      collectorNumber = setMatch[2] || null;
      line = line.slice(0, setMatch.index).trim();
    }

    const match = line.match(QTY_RE);
    if (!match) {
      unparsedLines.push(line);
      continue;
    }

    const qty = parseInt(match[1], 10);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const name = match[2].trim();
    if (!name) continue;

    const key = `${name.toLowerCase()}|${setHint ?? ""}|${collectorNumber ?? ""}|${lineSideboard ? "sb" : ""}`;
    const existing = seen.get(key);
    if (existing !== undefined) {
      entries[existing].qty += qty;
      // Promote foilHint if any duplicate flagged foil
      if (foilHint) entries[existing].foilHint = true;
    } else {
      seen.set(key, entries.length);
      entries.push({ qty, name, setHint, collectorNumber, foilHint, sideboard: lineSideboard });
    }
  }

  return { entries, unparsedLines };
}

export function parseMagicDeckList(text: string): ParsedMagicDeckEntry[] {
  return parseMagicDeckListDetailed(text).entries;
}
