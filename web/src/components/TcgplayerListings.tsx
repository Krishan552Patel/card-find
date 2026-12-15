import { formatPrice } from "@/lib/utils";

// One TCGplayer reference row. Shown for every printing/finish, even when
// TCGplayer has no price for it, so the card always links to TCGplayer.
export interface TcgplayerRow {
  id: string; // printing_unique_id (FAB) or finish (Riftbound); used for the printing filter
  title: string;
  detail: string | null;
  url: string;
  marketCad: number | null;
  marketUsd: number | null;
  lowCad: number | null;
  lowUsd: number | null;
  priceDate: string | null;
}

export default function TcgplayerListings({
  rows,
  selectedId,
}: {
  rows: TcgplayerRow[];
  selectedId?: string;
}) {
  const visible = selectedId && rows.some((r) => r.id === selectedId)
    ? rows.filter((r) => r.id === selectedId)
    : rows;
  if (visible.length === 0) return null;
  const priced = visible.filter((r) => r.marketCad !== null || r.lowCad !== null).length;
  const asOf = visible.map((r) => r.priceDate).filter(Boolean).sort().at(-1) ?? null;

  return (
    <div className="mt-6">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-white">
          TCGplayer <span className="text-xs font-bold text-gray-500">({priced} of {visible.length} priced)</span>
        </h3>
        <p className="text-[11px] text-gray-500">
          US market price converted to CAD{asOf ? ` · updated ${formatDay(asOf)}` : ""} · reference only, not a store listing
        </p>
      </div>
      <div className="overflow-hidden rounded-lg border border-border-default bg-panel">
        <ul className="divide-y divide-white/10">
          {visible.map((row) => (
            <li key={`${row.id}-${row.detail ?? ""}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-bold leading-tight text-sky-300">{row.title}</div>
                {row.detail && <div className="mt-1 text-[11px] text-gray-500">{row.detail}</div>}
              </div>
              <div className="text-right">
                {row.marketCad !== null ? (
                  <>
                    <div className="font-display text-base font-bold text-white">
                      {formatPrice(row.marketCad)} <span className="text-xs font-normal text-gray-500">market</span>
                    </div>
                    <div className="text-[11px] text-gray-500">
                      US${(row.marketUsd ?? 0).toFixed(2)}
                      {row.lowCad !== null ? ` · low ${formatPrice(row.lowCad)}` : ""}
                    </div>
                  </>
                ) : row.lowCad !== null ? (
                  <div className="font-mono text-sm font-bold text-gray-300">
                    low {formatPrice(row.lowCad)}
                  </div>
                ) : (
                  <div className="text-xs font-medium text-gray-500">No TCGplayer price yet</div>
                )}
              </div>
              <a
                href={row.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-control px-3 py-1.5 text-xs font-semibold text-gray-300 transition hover:border-sky-400/50 hover:text-white"
              >
                View
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function formatDay(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-CA", { month: "short", day: "numeric" }).format(date);
}
