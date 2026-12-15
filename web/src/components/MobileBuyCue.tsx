// Visible "Buy" / "View" label on the phone price rows. The whole row is
// already a link to the store, but nothing said so, and the desktop table's
// Buy button is hidden below the sm breakpoint. A span, not a button, because
// it sits inside that <a>.
// Pink only on the cheapest row (one main action per view); other in-stock
// rows get the neutral #2a2a3a button, out-of-stock rows an outline.
export default function MobileBuyCue({ inStock, primary = false }: { inStock: boolean; primary?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center gap-1 rounded-[10px] border px-3 py-1 text-xs font-semibold ${
        inStock && primary
          ? "border-primary bg-primary text-primary-fg"
          : inStock
          ? "border-border-strong bg-control-hover text-white"
          : "border-border-default text-text-secondary"
      }`}
    >
      {inStock ? "Buy" : "View"}
      <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
        />
      </svg>
    </span>
  );
}
