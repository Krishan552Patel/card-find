import { emptyListingsState } from "@/lib/empty-listings";

// Empty state for the store price tables. "No listings match your filters"
// used to show on cards that simply had nothing in stock (the default tab),
// which read like a filter bug; now the message says why and offers the fix.
export default function EmptyListings({
  totalRows,
  matchingAnyStock,
  stockFilter,
  onShowAll,
  onClearFilters,
}: {
  totalRows: number;
  matchingAnyStock: number;
  stockFilter: string;
  onShowAll: () => void;
  onClearFilters: () => void;
}) {
  const state = emptyListingsState(totalRows, matchingAnyStock, stockFilter);
  const button =
    "mt-3 rounded-lg border border-border-default bg-control px-3 py-2 text-xs font-bold text-gray-200 transition hover:border-white/25 hover:text-white";

  return (
    <div className="py-8 text-center text-sm font-bold text-gray-400">
      {state === "no-listings" && <p>No store listings for this card yet.</p>}
      {state === "none-in-stock" && (
        <>
          <p>None in stock right now.</p>
          <button type="button" onClick={onShowAll} className={button}>
            Show {matchingAnyStock} sold-out {matchingAnyStock === 1 ? "listing" : "listings"}
          </button>
        </>
      )}
      {state === "filtered" && (
        <>
          <p>No listings match your filters.</p>
          <button type="button" onClick={onClearFilters} className={button}>
            Clear filters
          </button>
        </>
      )}
    </div>
  );
}
