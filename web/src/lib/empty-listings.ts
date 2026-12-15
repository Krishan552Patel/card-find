export type EmptyListingsState = "no-listings" | "none-in-stock" | "filtered";

/**
 * Why a price table is empty.
 * - no-listings: the card has no store rows at all
 * - none-in-stock: only the In Stock filter hides rows (show sold-out instead)
 * - filtered: condition / printing filters hide everything
 */
export function emptyListingsState(
  totalRows: number,
  matchingAnyStock: number,
  stockFilter: string,
): EmptyListingsState {
  if (totalRows === 0) return "no-listings";
  if (stockFilter === "in_stock" && matchingAnyStock > 0) return "none-in-stock";
  return "filtered";
}
