/**
 * Typo rescue for card-name search.
 *
 * The search index scan is exact/prefix/substring only, which is fast but
 * returns nothing for "lightnig". This runs as a last resort when that scan
 * found no matches at all, so the cost lands only on queries that would
 * otherwise render an empty dropdown.
 */

export interface FuzzyCandidate<T> {
  entry: T;
  nameLower: string;
}

/**
 * Ranks candidates whose name is within a small edit distance of the query.
 *
 * Compares the query against the same-length *prefix* of each name rather than
 * the whole name, so a mistyped first word still matches a multi-word card
 * ("brothrs" → "Brothers in Arms").
 *
 * ponytail: O(n) scan of the whole index (~200k entries, ~200ms) on every
 * distinct miss, and misses bypass the CDN. Fine at current traffic; add a
 * rate limit or a trigram prefilter if junk queries ever show up in the logs.
 */
export function fuzzyNameMatches<T>(
  candidates: ReadonlyArray<FuzzyCandidate<T>>,
  queryVariants: readonly string[],
  limit: number,
): Array<{ entry: T; distance: number; index: number }> {
  const matches: Array<{ entry: T; distance: number; index: number }> = [];

  for (const variant of queryVariants) {
    // Below 4 characters, one or two edits matches near-arbitrary cards.
    if (variant.length < 4) continue;
    const maxDistance = variant.length <= 6 ? 1 : 2;

    for (let position = 0; position < candidates.length; position += 1) {
      const { nameLower } = candidates[position];
      if (nameLower.length + maxDistance < variant.length) continue;
      const distance = boundedEditDistance(variant, nameLower.slice(0, variant.length), maxDistance);
      if (distance === null) continue;
      matches.push({ entry: candidates[position].entry, distance, index: position });
    }

    if (matches.length > 0) break;
  }

  matches.sort((a, b) => a.distance - b.distance || a.index - b.index);
  return matches.slice(0, limit);
}

/** Levenshtein distance between `a` and `b`, or null once it exceeds `max`. */
export function boundedEditDistance(a: string, b: string, max: number): number | null {
  if (Math.abs(a.length - b.length) > max) return null;

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
      current.push(value);
      if (value < rowMin) rowMin = value;
    }
    // Every later row is >= this row's minimum, so the budget can never recover.
    if (rowMin > max) return null;
    previous = current;
  }

  const distance = previous[b.length];
  return distance > max ? null : distance;
}
