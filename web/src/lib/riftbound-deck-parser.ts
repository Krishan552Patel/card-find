import { normalizeDeckLine } from "./deck-parser";

export interface ParsedRiftboundDeckEntry {
  qty: number;
  name: string;
  section: string;
  sideboard: boolean;
}

export interface ParsedRiftboundDeckList {
  entries: ParsedRiftboundDeckEntry[];
  unparsedLines: string[];
}

const SECTION_LABELS: Record<string, string> = {
  legend: "Legend",
  champion: "Champion",
  maindeck: "MainDeck",
  "main deck": "MainDeck",
  battlefields: "Battlefields",
  battlefield: "Battlefields",
  "rune pool": "Rune Pool",
  runepool: "Rune Pool",
  sideboard: "Sideboard",
};

export function parseRiftboundDeckListDetailed(text: string): ParsedRiftboundDeckList {
  const entries: ParsedRiftboundDeckEntry[] = [];
  const unparsedLines: string[] = [];
  const seen = new Map<string, number>();
  let section = "MainDeck";

  for (const raw of text.split(/\r?\n/)) {
    const line = normalizeDeckLine(raw.trim());
    if (!line || line.startsWith("#") || line.startsWith("//")) continue;

    const header = line.match(/^([A-Za-z ]+):$/);
    if (header) {
      section = SECTION_LABELS[header[1].trim().toLowerCase()] ?? header[1].trim();
      continue;
    }

    const match = line.match(/^(\d+)\s*x?\s+(.+?)\s*$/i);
    if (!match) {
      unparsedLines.push(line);
      continue;
    }

    const qty = Number.parseInt(match[1], 10);
    const name = match[2].trim();
    if (!Number.isFinite(qty) || qty <= 0 || !name) continue;

    const sideboard = section.toLowerCase() === "sideboard";
    const key = `${section.toLowerCase()}|${name.toLowerCase()}`;
    const existing = seen.get(key);
    if (existing !== undefined) {
      entries[existing].qty += qty;
    } else {
      seen.set(key, entries.length);
      entries.push({ qty, name, section, sideboard });
    }
  }

  return { entries, unparsedLines };
}

export function parseRiftboundDeckList(text: string): ParsedRiftboundDeckEntry[] {
  return parseRiftboundDeckListDetailed(text).entries;
}
