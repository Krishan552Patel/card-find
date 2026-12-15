// Which price-table row gets a "lowest" badge.
//
// The old "BEST" badge went to the cheapest in-stock copy in any condition, so
// a Heavily Played copy was labelled BEST for a buyer who wants Near Mint. Now
// the cheapest in-stock copy is "LOWEST", and when that copy is not NM the
// cheapest in-stock NM copy is also marked "LOWEST NM".

export type PriceBadge = "LOWEST" | "LOWEST NM" | null;

interface BadgeRow {
  in_stock: boolean;
  price_cad: number;
  condition: string;
}

export interface LowestPrices {
  lowest: number | undefined;
  lowestNm: number | undefined;
}

export function lowestPrices(rows: BadgeRow[]): LowestPrices {
  let lowest: number | undefined;
  let lowestNm: number | undefined;
  for (const row of rows) {
    if (!row.in_stock || !Number.isFinite(row.price_cad)) continue;
    if (lowest === undefined || row.price_cad < lowest) lowest = row.price_cad;
    if (row.condition === "NM" && (lowestNm === undefined || row.price_cad < lowestNm)) {
      lowestNm = row.price_cad;
    }
  }
  return { lowest, lowestNm };
}

export function priceBadge(row: BadgeRow, prices: LowestPrices): PriceBadge {
  if (!row.in_stock) return null;
  if (row.price_cad === prices.lowest) return "LOWEST";
  // Only worth a second badge when the overall lowest is a worse condition.
  if (row.condition === "NM" && row.price_cad === prices.lowestNm && prices.lowestNm !== prices.lowest) {
    return "LOWEST NM";
  }
  return null;
}
