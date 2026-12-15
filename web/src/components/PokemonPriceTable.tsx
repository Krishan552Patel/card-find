"use client";

import { useState } from "react";
import { lowestPrices, priceBadge } from "@/lib/price-badges";
import EmptyListings from "./EmptyListings";
import PriceLegend from "./PriceLegend";
import type { PokemonRetailerPrice } from "@/lib/pokemon-prices";
import type { RetailerCoverage } from "@/lib/scrape-status";
import { formatPrice } from "@/lib/utils";
import { StockBadge, ConditionBadge, PartialFeedBadge } from "./Badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shadcn/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/shadcn/toggle-group";
import MobileBuyCue from "./MobileBuyCue";
import StoreName from "./StoreName";

type StockFilter = "all" | "in_stock";
type ConditionFilter = "all" | "NM" | "LP" | "MP" | "HP" | "DMG";

const CONDITIONS: ConditionFilter[] = ["all", "NM", "LP", "MP", "HP", "DMG"];
const stockToggleItem =
  "rounded-none px-3 py-1.5 text-xs font-medium text-gray-400 hover:bg-white/5 hover:text-white data-[state=on]:bg-control-hover data-[state=on]:text-white";
const filterSelectTrigger =
  "h-auto rounded-lg border border-border-default bg-control px-2 py-1.5 text-xs font-bold text-white focus-visible:border-accent-pink focus-visible:ring-accent-pink/40 data-[size=default]:h-auto";
const filterSelectItem = "text-xs font-bold text-gray-200 focus:bg-white/5 focus:text-white";

function finishLabel(finish: string | null): string {
  if (!finish) return "Regular";
  return finish.charAt(0).toUpperCase() + finish.slice(1);
}

export default function PokemonPriceTable({
  prices,
  coverage,
}: {
  prices: PokemonRetailerPrice[];
  /** Latest scrape coverage per retailer slug; a capped feed gets a "partial feed" badge. */
  coverage?: Record<string, Pick<RetailerCoverage, "feedCapped">>;
}) {
  const [stockFilter, setStockFilter] = useState<StockFilter>("in_stock");
  const [conditionFilter, setConditionFilter] = useState<ConditionFilter>("all");
  const [finishFilter, setFinishFilter] = useState<string>("all");

  if (prices.length === 0) {
    return (
      <div className="py-8 text-center text-sm font-bold text-gray-500">
        <p>No price data available for this card</p>
      </div>
    );
  }

  const uniqueFinishes = Array.from(
    new Map(
      prices.map((p) => {
        const key = p.finish || "regular";
        return [key, { id: key, label: finishLabel(p.finish) }];
      })
    ).values()
  );

  // Every filter except stock, so the empty state can tell "nothing in
  // stock" apart from "your filters hide everything".
  const matchingOtherFilters = prices.filter((p) => {
    if (finishFilter !== "all" && (p.finish || "regular") !== finishFilter) return false;
    if (conditionFilter !== "all" && p.condition !== conditionFilter) return false;
    return true;
  });
  const filtered = matchingOtherFilters.filter((p) => stockFilter !== "in_stock" || p.in_stock);

  const inStockCount = prices.filter((p) => p.in_stock).length;
  const outOfStockCount = prices.length - inStockCount;
  const lowest = lowestPrices(filtered);

  return (
    <div>
      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        {/* Stock */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-gray-500">Stock</span>
          <ToggleGroup
            type="single"
            value={stockFilter}
            onValueChange={(value) => value && setStockFilter(value as StockFilter)}
            className="overflow-hidden rounded-lg border border-border-default bg-control"
            aria-label="Stock filter"
          >
            <ToggleGroupItem value="in_stock" className={stockToggleItem}>
              In Stock ({inStockCount})
            </ToggleGroupItem>
            <ToggleGroupItem value="all" className={stockToggleItem}>
              All ({prices.length})
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        {/* Condition */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-gray-500">Cond</span>
          <Select
            value={conditionFilter}
            onValueChange={(value) => setConditionFilter(value as ConditionFilter)}
          >
            <SelectTrigger className={`${filterSelectTrigger} w-auto`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-lg border border-border-default bg-panel">
              {CONDITIONS.map((c) => (
                <SelectItem key={c} value={c} className={filterSelectItem}>
                  {c === "all" ? "All" : c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Finish */}
        {uniqueFinishes.length > 1 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-gray-500">Finish</span>
            <Select value={finishFilter} onValueChange={setFinishFilter}>
              <SelectTrigger className={`${filterSelectTrigger} max-w-[180px]`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-w-[280px] rounded-lg border border-border-default bg-panel">
                <SelectItem value="all" className={filterSelectItem}>
                  All ({uniqueFinishes.length})
                </SelectItem>
                {uniqueFinishes.map((f) => (
                  <SelectItem key={f.id} value={f.id} className={filterSelectItem}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <span className="ml-auto text-xs font-medium text-gray-500">
          {filtered.length} listing{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      {stockFilter === "all" && outOfStockCount > 0 && (
        <p className="mb-3 text-xs text-gray-500">
          Out-of-stock listings show the last seen price from the retailer.
        </p>
      )}

      {filtered.length > 0 && <PriceLegend />}

      {filtered.length === 0 ? (
        <EmptyListings
          totalRows={prices.length}
          matchingAnyStock={matchingOtherFilters.length}
          stockFilter={stockFilter}
          onShowAll={() => setStockFilter("all")}
          onClearFilters={() => {
            setConditionFilter("all");
            setFinishFilter("all");
          }}
        />
      ) : (
        <>
          {/* Mobile card list (< sm) */}
          <div className="sm:hidden space-y-2">
            {filtered.map((price, i) => {
              const badge = priceBadge(price, lowest);
              const isCheapest = badge === "LOWEST";
              const lastSeen = formatLastSeen(price.updated_at);
              return (
                <a
                  key={i}
                  href={price.product_url ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`block rounded-lg border-2 bg-inset p-3 transition hover:border-accent-teal/40 ${
                    !price.in_stock ? "opacity-50 border-white/5" : "border-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <StoreName slug={price.retailer_slug} name={price.retailer_name} />
                      {coverage?.[price.retailer_slug]?.feedCapped && <PartialFeedBadge />}
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-display text-base font-bold ${
                          isCheapest ? "text-tint-teal" : price.in_stock ? "text-white" : "text-gray-300"
                        }`}
                      >
                        {!price.in_stock && (
                          <span className="mr-1 text-xs font-normal text-gray-500">Last seen</span>
                        )}
                        {formatPrice(price.price_cad)}
                      </span>
                      {badge && (
                        <span className="rounded border border-accent-teal/40 bg-accent-teal/15 px-1.5 py-0.5 text-[10px] font-black text-tint-teal">
                          {badge}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-gray-300">
                      {finishLabel(price.finish)}
                    </span>
                    <ConditionBadge condition={price.condition} />
                    <StockBadge inStock={price.in_stock} />
                    {!price.in_stock && lastSeen && (
                      <span className="text-[10px] text-gray-500">Updated {lastSeen}</span>
                    )}
                  </div>
                  <div className="mt-2 flex justify-end">
                    <MobileBuyCue inStock={Boolean(price.in_stock)} primary={isCheapest} />
                  </div>
                </a>
              );
            })}
          </div>

          {/* Desktop table (≥ sm) */}
          <div className="hidden sm:block overflow-hidden rounded-[14px] border border-border-default bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-sm table-fixed">
                <thead className="border-b border-border-default bg-table-head text-xs font-medium text-text-muted">
                  <tr>
                    <th className="text-left py-4 px-3 w-[22%]">Store</th>
                    <th className="text-left py-4 px-3 w-[20%]">Finish</th>
                    <th className="text-center py-4 px-3 w-[12%]">Cond.</th>
                    <th className="text-right py-4 px-3 w-[16%]">Price (CAD)</th>
                    <th className="text-center py-4 px-3 w-[12%]">Stock</th>
                    <th className="text-right py-4 px-3 w-[18%]"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {filtered.map((price, i) => {
                    const badge = priceBadge(price, lowest);
              const isCheapest = badge === "LOWEST";
                    const lastSeen = formatLastSeen(price.updated_at);
                    return (
                      <tr
                        key={i}
                        className={`transition-colors hover:bg-white/[0.03] ${!price.in_stock ? "opacity-50" : ""}`}
                      >
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StoreName slug={price.retailer_slug} name={price.retailer_name} />
                            {coverage?.[price.retailer_slug]?.feedCapped && <PartialFeedBadge />}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="rounded bg-white/5 px-1.5 py-0.5 text-xs text-gray-300">
                            {finishLabel(price.finish)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <ConditionBadge condition={price.condition} />
                        </td>
                        <td className="py-3 px-3 text-right">
                          {price.in_stock ? (
                            <>
                              <span className={`font-display text-base font-bold ${isCheapest ? "text-accent-teal" : "text-white"}`}>
                                {formatPrice(price.price_cad)}
                              </span>
                              {badge && (
                                <span className="ml-1 text-xs font-black text-accent-teal">{badge}</span>
                              )}
                            </>
                          ) : (
                            <div>
                              <span className="text-xs text-gray-500">Last seen</span>{" "}
                              <span className="font-mono font-bold text-gray-300">
                                {formatPrice(price.price_cad)}
                              </span>
                              {lastSeen && (
                                <div className="text-xs text-text-muted">Updated {lastSeen}</div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <StockBadge inStock={price.in_stock} />
                        </td>
                        <td className="py-3 px-3 text-right">
                          {price.product_url ? (
                            <a
                              href={price.product_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex min-h-9 items-center gap-1 rounded-[10px] border px-3 py-1.5 text-xs font-semibold transition ${
                                isCheapest && price.in_stock
                                  ? "border-primary bg-primary text-primary-fg hover:bg-tint-pink"
                                  : price.in_stock
                                  ? "border-border-strong bg-control-hover text-white hover:bg-border-strong/70"
                                  : "border-border-default bg-transparent text-text-secondary hover:border-white/30 hover:text-white"
                              }`}
                            >
                              {price.in_stock ? "Buy" : "View"}
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                              </svg>
                            </a>
                          ) : (
                            <span className="text-xs text-text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function formatLastSeen(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat("en-CA", {
    month: "short",
    day: "numeric",
  }).format(date);
}
