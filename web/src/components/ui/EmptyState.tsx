import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";

/**
 * Neutral empty state inside a panel. Keep copy terse and operational.
 */
export default function EmptyState({
  title,
  message,
  icon,
  action,
  className,
}: {
  title?: ReactNode;
  message?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-border-default bg-panel px-6 py-12 text-center",
        className,
      )}
    >
      {icon}
      {title ? (
        <p className="text-lg font-semibold text-white">{title}</p>
      ) : null}
      {message ? <p className="max-w-md text-sm font-bold text-gray-400">{message}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
