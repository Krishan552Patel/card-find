import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";

/**
 * Shared table styling. Compose with these class constants so
 * complex/sortable tables keep their own <thead>/<tbody> markup but match the
 * dense market-data look.
 */
export const tableHeadClass =
  "border-b border-border-default bg-table-head text-xs font-semibold text-gray-500";
export const tableBodyClass = "divide-y divide-white/10";
export const tableRowHoverClass = "transition-colors hover:bg-white/[0.03]";
export const tableCellClass = "px-5 py-4";

/**
 * Bordered, horizontally-scrollable table container. Render <thead>/<tbody> as
 * children. Use `minWidth` (e.g. "min-w-[620px]") to force horizontal scroll on
 * small screens instead of cramping columns.
 */
export default function TableFrame({
  children,
  className,
  minWidth,
}: {
  children: ReactNode;
  className?: string;
  minWidth?: string;
}) {
  return (
    <div
      className={cx(
        "min-w-0 overflow-hidden rounded-lg border border-border-default bg-panel",
        className,
      )}
    >
      <div className="overflow-x-auto">
        <table className={cx("w-full text-left text-sm", minWidth)}>{children}</table>
      </div>
    </div>
  );
}
