// Basket optimizer for deck checkout: minimize (card cost + shipping) across
// store subsets. With <= a dozen stores, exhaustive subset enumeration with
// greedy cheapest-in-subset assignment is instant and simple; per-store
// shipping is then applied to the resulting subtotals (free above a
// threshold). Greedy assignment is not provably optimal once thresholds are
// in play, so totals are presented as estimates.
// ponytail: exhaustive subsets + greedy assignment; swap in local-search
// improvement only if real baskets show it leaving money on the table.

export interface ShippingRule {
  /** Flat shipping cost in CAD when the order is below the free threshold. */
  flat: number;
  /** Order subtotal at which shipping becomes free; null = never free. */
  freeOver: number | null;
}

export interface BasketLine {
  /** Stable identifier for the deck line. */
  key: string;
  qty: number;
  /** Lowest eligible unit price per store slug (already filtered upstream). */
  priceByStore: Record<string, number>;
}

export interface BasketPlan {
  /** Store slugs that actually received at least one card. */
  stores: string[];
  cardTotal: number;
  shipping: number;
  total: number;
  /** Lines with no eligible option in this subset. */
  missing: number;
  /** line key -> store slug for every line this plan covers. */
  assignment: Record<string, string>;
}

const MAX_STORES = 12;

function shippingFor(rule: ShippingRule | undefined, subtotal: number) {
  if (!rule || subtotal <= 0) return 0;
  if (rule.freeOver != null && subtotal >= rule.freeOver) return 0;
  return rule.flat;
}

function planForSubset(
  lines: BasketLine[],
  subset: string[],
  rules: Record<string, ShippingRule>,
): BasketPlan {
  const assignment: Record<string, string> = {};
  const subtotals: Record<string, number> = {};
  let cardTotal = 0;
  let missing = 0;

  for (const line of lines) {
    let bestStore: string | null = null;
    let bestPrice = Infinity;
    for (const store of subset) {
      const price = line.priceByStore[store];
      if (price != null && price < bestPrice) {
        bestPrice = price;
        bestStore = store;
      }
    }
    if (bestStore === null) {
      missing += 1;
      continue;
    }
    assignment[line.key] = bestStore;
    const lineCost = bestPrice * line.qty;
    cardTotal += lineCost;
    subtotals[bestStore] = (subtotals[bestStore] ?? 0) + lineCost;
  }

  const usedStores = Object.keys(subtotals).sort();
  const shipping = usedStores.reduce(
    (sum, store) => sum + shippingFor(rules[store], subtotals[store]),
    0,
  );

  return {
    stores: usedStores,
    cardTotal: Math.round(cardTotal * 100) / 100,
    shipping: Math.round(shipping * 100) / 100,
    total: Math.round((cardTotal + shipping) * 100) / 100,
    missing,
    assignment,
  };
}

function betterPlan(a: BasketPlan, b: BasketPlan) {
  if (a.missing !== b.missing) return a.missing < b.missing;
  if (a.total !== b.total) return a.total < b.total;
  return a.stores.length < b.stores.length;
}

/**
 * Best plan for each store-count budget: result[0] = best using at most 1
 * store, result[1] = at most 2, ... Rows are deduplicated so the table stops
 * once adding stores no longer changes the winning plan.
 */
export function optimizeBaskets(
  lines: BasketLine[],
  storeSlugs: string[],
  rules: Record<string, ShippingRule>,
): BasketPlan[] {
  const stores = storeSlugs.slice(0, MAX_STORES);
  if (stores.length === 0 || lines.length === 0) return [];

  // Best plan per exact subset size.
  const bestBySize: (BasketPlan | null)[] = Array(stores.length + 1).fill(null);
  const subsetCount = 1 << stores.length;
  for (let mask = 1; mask < subsetCount; mask++) {
    const subset = stores.filter((_, i) => mask & (1 << i));
    const plan = planForSubset(lines, subset, rules);
    const size = subset.length;
    const current = bestBySize[size];
    if (!current || betterPlan(plan, current)) bestBySize[size] = plan;
  }

  // Convert to "best with at most K stores" and drop rows that stop improving.
  const table: BasketPlan[] = [];
  let best: BasketPlan | null = null;
  for (let size = 1; size <= stores.length; size++) {
    const candidate = bestBySize[size];
    if (candidate && (!best || betterPlan(candidate, best))) {
      best = candidate;
      table.push(candidate);
    }
  }
  return table;
}
