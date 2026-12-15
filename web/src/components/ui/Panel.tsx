import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";

/**
 * The workhorse surface: 2px border, 8px radius, panel background.
 * Pass `padding={false}` for panels that manage their own internal padding
 * (e.g. tables that go edge-to-edge).
 */
export default function Panel({
  children,
  className,
  padding = true,
}: {
  children: ReactNode;
  className?: string;
  padding?: boolean;
}) {
  return (
    <div
      className={cx(
        "min-w-0 rounded-lg border border-border-default bg-panel",
        padding && "p-5",
        className,
      )}
    >
      {children}
    </div>
  );
}
