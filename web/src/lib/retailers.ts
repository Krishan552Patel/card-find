// Display names for the retailer slugs the scrapers write. Same list as the
// per-game maps in oracle-magic-prices.ts / oracle-riftbound-prices.ts.
export const RETAILER_DISPLAY_NAMES: Record<string, string> = {
  invasion: "Invasion Comics",
  gobelin: "Gobelin d'Argent",
  etb: "Enter the Battlefield",
};

export function retailerDisplayName(slug: string): string {
  return RETAILER_DISPLAY_NAMES[slug] ?? slug;
}

/** Unique store display names across every game's retailer slugs, A→Z. */
export function trackedStoreNames(slugLists: string[][]): string[] {
  const names = new Set(slugLists.flat().filter(Boolean).map(retailerDisplayName));
  return [...names].sort((a, b) => a.localeCompare(b));
}
