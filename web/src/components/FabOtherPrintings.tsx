import Link from "next/link";
import type { Printing } from "@/lib/types";

/**
 * "Other Printings" grid for a FAB card — styled to match the Magic/Pokemon
 * "Other Printings" section: clean text tiles (name + set · id · foiling), no
 * images. FAB nests every printing in one card record, so each tile links to
 * that printing's detail view; the currently-viewed printing is excluded.
 */
export default function FabOtherPrintings({
  printings,
  cardName,
  currentPrintingId,
}: {
  printings: Printing[];
  cardName: string;
  currentPrintingId?: string;
}) {
  const others = printings.filter((p) => p.unique_id !== currentPrintingId);
  if (others.length === 0) return null;

  return (
    <section className="mb-8">
      <h2 className="mb-4 text-xl font-bold text-white">Other Printings</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {others.map((p) => (
          <Link
            key={p.unique_id}
            href={`/cards/${p.unique_id}`}
            prefetch={false}
            className="rounded-lg border border-border-default bg-panel p-3 transition hover:-translate-y-1 hover:border-accent-teal/45"
          >
            <p className="font-bold text-white">{cardName}</p>
            <p className="mt-1 text-xs text-gray-500">
              {[p.set_name || p.set_id, p.card_id, p.foiling_name || p.foiling]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
