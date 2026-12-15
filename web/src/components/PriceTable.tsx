"use client";

import { useState, useEffect } from "react";
import { lowestPrices, priceBadge } from "@/lib/price-badges";
import EmptyListings from "./EmptyListings";
import PriceLegend from "./PriceLegend";
import type { RetailerPrice } from "@/lib/types";
import { formatPrice } from "@/lib/utils";
import { StockBadge, FoilingBadge, ConditionBadge } from "./Badge";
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
// Shared shadcn control styling that matches the Neon Minimal filter look.
const stockToggleItem =
  "rounded-none px-3 py-1.5 text-xs font-medium text-gray-400 hover:bg-white/5 hover:text-white data-[state=on]:bg-control-hover data-[state=on]:text-white";
const filterSelectTrigger =
  "h-auto rounded-lg border border-border-default bg-control px-2 py-1.5 text-xs font-bold text-white focus-visible:border-accent-pink focus-visible:ring-accent-pink/40 data-[size=default]:h-auto";
const filterSelectItem = "text-xs font-bold text-gray-200 focus:bg-white/5 focus:text-white";

export default function PriceTable({
  prices,
  initialPrintingId,
}: {
  prices: RetailerPrice[];
  initialPrintingId?: string;
}) {
  const initialHasStock = initialPrintingId
    ? prices.some((p) => p.printing_unique_id === initialPrintingId && p.in_stock)
    : false;

  const [stockFilter, setStockFilter] = useState<StockFilter>("in_stock");
  const [conditionFilter, setConditionFilter] = useState<ConditionFilter>("all");
  const [printingFilter, setPrintingFilter] = useState<string>(
    initialPrintingId && initialHasStock ? initialPrintingId : "all"
  );

  // Sync printing filter when parent selects a printing from the table
  useEffect(() => {
    setPrintingFilter(initialPrintingId ?? "all");
  }, [initialPrintingId]);

  if (prices.length === 0) {
    return (
      <div className="py-8 text-center text-sm font-bold text-gray-500">
        <p>No price data available for this card</p>
      </div>
    );
  }

  const uniquePrintings = Array.from(
    new Map(
      prices.map((p) => [
        p.printing_unique_id,
        {
          id: p.printing_unique_id,
          label: [
            p.card_id,
            p.set_name || "",
            p.edition_name || p.edition || "",
            p.foiling_name || p.foiling || "",
          ]
            .filter(Boolean)
            .join(" · "),
        },
      ])
    ).values()
  );

  // Every filter except stock, so the empty state can tell "nothing in
  // stock" apart from "your filters hide everything".
  const matchingOtherFilters = prices.filter((p) => {
    if (printingFilter !== "all" && p.printing_unique_id !== printingFilter) return false;
    if (conditionFilter !== "all" && p.condition !== conditionFilter) return false;
    return true;
  });
  const filtered = matchingOtherFilters.filter((p) => stockFilter !== "in_stock" || p.in_stock);
  // Set name + card code on each row only when the listings span several sets
  // (the printings table above already lists them).
  const multiSet = new Set(filtered.map((p) => p.set_name || p.card_id)).size > 1;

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

        {/* Printing */}
        {uniquePrintings.length > 1 && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-gray-500">Print</span>
            <Select value={printingFilter} onValueChange={setPrintingFilter}>
              <SelectTrigger className={`${filterSelectTrigger} max-w-[180px]`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-w-[280px] rounded-lg border border-border-default bg-panel">
                <SelectItem value="all" className={filterSelectItem}>
                  All ({uniquePrintings.length})
                </SelectItem>
                {uniquePrintings.map((p) => (
                  <SelectItem key={p.id} value={p.id} className={filterSelectItem}>
                    {p.label}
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

      {filtered.length > 0 && <PriceLegend fabFoiling />}

      {filtered.length === 0 ? (
        <EmptyListings
          totalRows={prices.length}
          matchingAnyStock={matchingOtherFilters.length}
          stockFilter={stockFilter}
          onShowAll={() => setStockFilter("all")}
          onClearFilters={() => {
            setConditionFilter("all");
            setPrintingFilter("all");
          }}
        />
      ) : (
        <>
          {/* Set name, card code and rarity are in the printings table above;
              repeating them on every row crowded the table. Show the set and
              code only when the listings span more than one set. */}
          {/* ── Mobile card list (< sm) ── */}
          <div className="sm:hidden space-y-2">
            {filtered.map((price, i) => {
              const badge = priceBadge(price, lowest);
              const isCheapest = badge === "LOWEST";
              const lastSeen = formatLastSeen(price.updated_at);
              return (
                <a
                  key={i}
                  href={price.product_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`block rounded-lg border-2 bg-inset p-3 transition hover:border-accent-teal/40 ${
                    !price.in_stock ? "opacity-50 border-white/5" : "border-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <StoreName slug={price.retailer_slug} name={price.retailer_name} />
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
                    {multiSet && (
                      <span className="text-xs text-text-muted font-mono">{price.set_name ? `${price.set_name} · ` : ""}{price.card_id}</span>
                    )}
                    {editionLabel(price.edition, price.edition_name) && (
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-gray-300">
                        {editionLabel(price.edition, price.edition_name)}
                      </span>
                    )}
                    {(price.foiling_name || price.foiling) && (
                      <FoilingBadge foiling={price.foiling} foilingName={price.foiling_name} />
                    )}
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

          {/* ── Desktop table (≥ sm) ── */}
          <div className="hidden sm:block overflow-hidden rounded-[14px] border border-border-default bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border-default bg-table-head text-xs font-medium text-text-muted">
                  <tr>
                    <th className="text-left py-3.5 px-4">Store</th>
                    <th className="text-left py-3.5 px-4">Printing</th>
                    <th className="text-center py-3.5 px-3">Cond.</th>
                    <th className="text-right py-3.5 px-4">Price (CAD)</th>
                    <th className="py-3.5 px-4"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {filtered.map((price, i) => {
                    const badge = priceBadge(price, lowest);
              const isCheapest = badge === "LOWEST";
                    const lastSeen = formatLastSeen(price.updated_at);
                    const edition = editionLabel(price.edition, price.edition_name);
                    return (
                      <tr
                        key={i}
                        className={`transition-colors hover:bg-white/[0.03] ${!price.in_stock ? "opacity-50" : ""}`}
                      >
                        <td className="py-3.5 px-4 align-top">
                          <StoreName slug={price.retailer_slug} name={price.retailer_name} />
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          {multiSet && (
                            <div className="mb-1.5 leading-tight text-white">
                              {price.set_name || price.card_id}
                              {price.set_name && (
                                <span className="ml-1.5 font-mono text-[11px] text-text-muted">{price.card_id}</span>
                              )}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(price.foiling_name || price.foiling) && (
                              <FoilingBadge foiling={price.foiling} foilingName={price.foiling_name} />
                            )}
                            {edition && (
                              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-gray-300">
                                {edition}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-center align-top">
                          <ConditionBadge condition={price.condition} />
                        </td>
                        <td className="py-3.5 px-4 text-right align-top">
                          {price.in_stock ? (
                            <div className="flex items-center justify-end gap-2">
                              <span className={`font-display text-base font-bold ${isCheapest ? "text-tint-teal" : "text-white"}`}>
                                {formatPrice(price.price_cad)}
                              </span>
                              {badge && (
                                <span className="rounded border border-accent-teal/40 bg-accent-teal/15 px-1.5 py-0.5 text-[10px] font-black text-tint-teal">
                                  {badge}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div>
                              <span className="font-mono font-bold text-gray-300">
                                {formatPrice(price.price_cad)}
                              </span>
                              <div className="text-[10px] uppercase tracking-wide text-text-muted">
                                Out of stock{lastSeen ? ` · ${lastSeen}` : ""}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right align-top">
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

// FAB edition codes (A/F = 1st, U = Unlimited, N = Regular) arrive raw when the
// catalog has no edition_name, so the table showed cryptic single letters. Decode
// to readable labels and drop the default "Regular" edition (it's just noise — it
// only matters when a card has a 1st-Edition / Unlimited split).
function editionLabel(edition: string | null, editionName?: string | null): string | null {
  const raw = (editionName || edition || "").trim();
  const v = raw.toLowerCase();
  if (!raw || v === "n" || v === "regular" || v === "normal" || v === "standard") return null;
  if (v === "a" || v === "f" || v === "alpha" || v.includes("1st") || v.includes("first")) return "1st Edition";
  if (v === "u" || v.includes("unlimited")) return "Unlimited";
  return raw;
}

function formatLastSeen(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat("en-CA", {
    month: "short",
    day: "numeric",
  }).format(date);
}
