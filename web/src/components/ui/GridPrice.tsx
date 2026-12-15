import { formatPrice } from "@/lib/utils";
import { cx } from "@/lib/design/cx";
import { storeCountLabel } from "@/lib/lowest-price-stats";

// Lowest in-stock Near Mint price on a card grid tile or browse table row. A card with
// no store listing used to show nothing (FAB) or a bare "—" (Magic/Pokémon),
// which read as a broken tile; now it says so.
//
// `stores` (optional) is how many stores have an NM copy in stock; shown as
// "NM CA$0.35 · 3 stores". Left out when unknown so older cached API payloads
// without a count still render the bare price.
export default function GridPrice({
  price,
  stores,
  className,
}: {
  price: number | null | undefined;
  stores?: number | null;
  className?: string;
}) {
  if (typeof price === "number" && Number.isFinite(price)) {
    const storesLabel = storeCountLabel(stores);
    return (
      <span
        className={cx("shrink-0 whitespace-nowrap font-mono text-xs font-black text-tint-teal", className)}
        title={
          storesLabel
            ? `Lowest Near Mint price in stock; ${storesLabel} with NM stock`
            : "Lowest Near Mint price in stock"
        }
      >
        <span className="mr-1 font-sans text-[10px] font-bold text-gray-400">NM</span>
        {formatPrice(price)}
        {storesLabel && (
          <span className="ml-1 font-sans text-[10px] font-bold text-gray-400">· {storesLabel}</span>
        )}
      </span>
    );
  }
  // Tile prices are NM-only in every game, so a card can have played copies
  // in stock and still no price here; say exactly that.
  // Same length as the old "No listings" so the rarity beside it still fits
  // on a phone-width tile; the tooltip spells it out.
  return (
    <span
      className={cx("shrink-0 text-xs font-bold text-gray-500", className)}
      title="No Near Mint copy in stock"
    >
      No NM stock
    </span>
  );
}
