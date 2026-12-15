// Lowest in-stock Near Mint price for a card plus how many stores have an NM
// copy in stock. Shared by the server price maps and the client grids, so it
// must stay free of server-only imports.
export interface LowestPriceStat {
  price: number;
  stores: number;
}

export type LowestPriceStatEntry = [string, LowestPriceStat];

/** "1 store" / "3 stores"; null when there is no usable count. */
export function storeCountLabel(stores: number | null | undefined): string | null {
  if (typeof stores !== "number" || !Number.isFinite(stores) || stores < 1) return null;
  const n = Math.trunc(stores);
  return n === 1 ? "1 store" : `${n} stores`;
}

/** Price-only view of a stats map, for callers that sort or filter by price. */
export function pricesFromStats(stats: Map<string, LowestPriceStat>): Map<string, number> {
  const prices = new Map<string, number>();
  for (const [id, stat] of stats) prices.set(id, stat.price);
  return prices;
}

/**
 * Folds per-listing rows into one stat per id: the lowest price and the number
 * of distinct retailers. Rows with a non-positive or non-finite price are skipped.
 */
export function statsFromListings(
  listings: Iterable<{ id: string; price: number; retailer: string }>,
): Map<string, LowestPriceStat> {
  const lowest = new Map<string, number>();
  const retailers = new Map<string, Set<string>>();
  for (const { id, price, retailer } of listings) {
    if (!id || !Number.isFinite(price) || price <= 0) continue;
    const current = lowest.get(id);
    if (current === undefined || price < current) lowest.set(id, price);
    let set = retailers.get(id);
    if (!set) retailers.set(id, (set = new Set()));
    if (retailer) set.add(retailer);
  }
  const stats = new Map<string, LowestPriceStat>();
  for (const [id, price] of lowest) {
    stats.set(id, { price, stores: retailers.get(id)?.size ?? 0 });
  }
  return stats;
}
