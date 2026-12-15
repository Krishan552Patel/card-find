"use client";

import { fabEditionLabel } from "@/lib/fab-labels";
import { useState } from "react";
import type { Printing, RetailerPrice } from "@/lib/types";
import { FoilingBadge, RarityBadge } from "./Badge";
import PriceTable from "./PriceTable";

export default function CardPrintingsAndPrices({
  printings,
  prices,
  initialPrintingId,
}: {
  printings: Printing[];
  prices: RetailerPrice[];
  initialPrintingId?: string;
}) {
  const [selectedId, setSelectedId] = useState<string | undefined>(initialPrintingId);

  function handleRowClick(printingId: string) {
    setSelectedId((prev) => (prev === printingId ? undefined : printingId));
  }

  return (
    <>
      {printings.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-4 text-xl font-bold text-white">Printings ({printings.length})</h2>
          <div className="overflow-hidden rounded-lg border border-border-default bg-panel">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border-default bg-table-head text-xs font-semibold text-gray-500">
                  <tr>
                    <th className="text-left py-3 px-3">Card ID</th>
                    {/* Phones: Set and Edition move under the card ID so
                        Foiling and Rarity fit without sideways scrolling. */}
                    <th className="hidden text-left py-3 px-3 sm:table-cell">Set</th>
                    <th className="hidden text-left py-3 px-3 sm:table-cell">Edition</th>
                    <th className="text-left py-3 px-3">Foiling</th>
                    <th className="text-left py-3 px-3">Rarity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {printings.map((p) => (
                    <tr
                      key={p.unique_id}
                      onClick={() => handleRowClick(p.unique_id)}
                      className={`cursor-pointer select-none transition-colors hover:bg-white/[0.03] ${
                        selectedId === p.unique_id ? "bg-accent-teal/[0.06] ring-1 ring-inset ring-accent-teal/40" : ""
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <span className="font-mono text-tint-teal">{p.card_id}</span>
                        <span className="mt-0.5 block text-xs text-gray-400 sm:hidden">
                          {p.set_name || p.set_id}
                          {p.edition ? ` · ${fabEditionLabel(p.edition)}` : ""}
                        </span>
                      </td>
                      <td className="hidden py-2.5 px-3 text-gray-300 sm:table-cell">{p.set_name || p.set_id}</td>
                      <td className="hidden py-2.5 px-3 text-gray-300 sm:table-cell" title={p.edition ? `Edition code ${p.edition}` : undefined}>{fabEditionLabel(p.edition)}</td>
                      <td className="py-2.5 px-3">
                        <FoilingBadge foiling={p.foiling} foilingName={p.foiling_name} />
                      </td>
                      <td className="py-2.5 px-3">
                        <RarityBadge rarity={p.rarity} rarityName={p.rarity_name} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {selectedId && (
            <p className="mt-2 text-xs text-gray-500">
              Showing prices for selected printing.{" "}
              <button
                onClick={() => setSelectedId(undefined)}
                className="font-bold text-tint-teal underline hover:text-tint-teal"
              >
                Show all
              </button>
            </p>
          )}
        </section>
      )}

      <section className="mb-8">
        <h2 className="mb-4 text-xl font-bold text-white">
          Price Comparison ({prices.length} listing{prices.length !== 1 ? "s" : ""})
        </h2>
        <PriceTable prices={prices} initialPrintingId={selectedId} />
      </section>
    </>
  );
}
