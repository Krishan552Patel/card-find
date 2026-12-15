// Shared "Newest set" ordering for the Magic, Pokémon and Riftbound browsers:
// newest set release first, cards in a set by collector number. The default
// sort for all three (Name A-Z opened Magic on Un-set "____" cards and Pokémon
// on "_______'s Pikachu" promos, none with prices).
export const NEWEST_SET_SORT = "newest";

/**
 * set code (case-insensitive) → ISO release date, from the catalog's sets.
 * Sets not released yet (date after `today`) are left out, so they sort with
 * the undated sets at the end: Scryfall lists upcoming sets months ahead, and
 * their spoiler cards have no store prices.
 */
export function releaseDateMap<S>(
  sets: readonly S[],
  codeOf: (set: S) => string | null | undefined,
  dateOf: (set: S) => string | null | undefined,
  today: string = new Date().toISOString().slice(0, 10),
): Map<string, string> {
  const map = new Map<string, string>();
  for (const set of sets) {
    const code = codeOf(set);
    const date = dateOf(set)?.slice(0, 10).replaceAll("/", "-");
    if (code && date && date <= today) map.set(code.toLowerCase(), date);
  }
  return map;
}

/**
 * Compare two cards newest set first. Sets without a release date sort after
 * dated ones; ties (same date or both undated) fall back to `within`.
 */
export function compareNewestSet<C>(
  a: C,
  b: C,
  setOf: (card: C) => string | null | undefined,
  released: Map<string, string>,
  within: (a: C, b: C) => number,
): number {
  const ad = released.get((setOf(a) ?? "").toLowerCase()) ?? "";
  const bd = released.get((setOf(b) ?? "").toLowerCase()) ?? "";
  if (ad !== bd) {
    if (!ad) return 1;
    if (!bd) return -1;
    return bd.localeCompare(ad); // ISO dates: later string = newer
  }
  return within(a, b);
}
