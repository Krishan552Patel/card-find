import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";

export type BadgeTone =
  | "neutral"
  | "primary"
  | "positive"
  | "negative"
  | "warning"
  | "info";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-white/5 text-gray-300",
  primary: "bg-accent-teal/10 text-tint-teal",
  positive: "bg-accent-teal/15 text-tint-teal",
  negative: "bg-red-500/15 text-red-300",
  warning: "bg-amber-500/10 text-amber-300",
  info: "bg-cyan-400/10 text-cyan-300",
};

/**
 * Generic status pill (UPPERCASE, wide-tracked, mono-friendly). For the
 * per-game category tag use <GameBadge> instead.
 */
export default function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
