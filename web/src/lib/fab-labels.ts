// Plain-English names for FAB printing codes shown on card pages. The data
// carries only the codes (edition_name is null), and "N" / "RF" read as
// jargon to most buyers.

const EDITION_LABELS: Record<string, string> = {
  A: "Alpha",
  F: "1st Edition",
  U: "Unlimited",
  N: "Standard", // sets printed without separate editions
};

const FOILING_LABELS: Record<string, string> = {
  S: "Non-foil",
  R: "Rainbow Foil",
  C: "Cold Foil",
  G: "Gold Cold Foil",
};

export function fabEditionLabel(code: string | null | undefined): string {
  if (!code) return "—";
  return EDITION_LABELS[code] ?? code;
}

export function fabFoilingLabel(code: string | null | undefined, name?: string | null): string {
  return (code && FOILING_LABELS[code]) || name || code || "";
}
