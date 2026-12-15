import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";

/**
 * Red-tinted error panel. Use for failed loads / fatal states.
 */
export default function ErrorState({
  title = "Something went wrong",
  message,
  action,
  className,
}: {
  title?: ReactNode;
  message?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("rounded-lg border-2 border-red-500/30 bg-red-500/10 p-5", className)}>
      <p className="text-xs font-mono font-medium text-red-300">{title}</p>
      {message ? <p className="mt-2 text-sm font-medium text-red-100/75">{message}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
