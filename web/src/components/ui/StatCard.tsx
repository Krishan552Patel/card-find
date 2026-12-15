import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";

export type StatTone = "default" | "positive" | "info" | "warning" | "negative";

// Neon Minimal: numbers are white; teal only for a lowest price / good value.
const TONE_CLASSES: Record<StatTone, string> = {
  default: "text-white",
  positive: "text-accent-teal",
  info: "text-white",
  warning: "text-accent-amber",
  negative: "text-accent-pink",
};

/**
 * Recessed stat tile: micro-label over a big mono value, optional sub-line.
 * Money/positive values use the `positive` tone (teal).
 */
export default function StatCard({
  label,
  value,
  sub,
  tone = "default",
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: StatTone;
  className?: string;
}) {
  return (
    <div className={cx("rounded-2xl border border-border-default bg-surface p-5", className)}>
      <div className="text-sm text-text-muted">{label}</div>
      <div className={cx("mt-2 font-display text-[30px] font-bold leading-none tracking-tight sm:text-4xl", TONE_CLASSES[tone])}>{value}</div>
      {sub ? <div className="mt-2 text-xs text-text-muted">{sub}</div> : null}
    </div>
  );
}
