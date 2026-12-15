"use client";

import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";

export type SegmentItem<T extends string> = {
  value: T;
  label: ReactNode;
  title?: string;
};

/**
 * Controlled segmented control. Active segment is the selected style; inactive segments are
 * muted with a hover. Use for grid/table toggles, density, trend windows, etc.
 */
export default function SegmentedControl<T extends string>({
  items,
  value,
  onChange,
  className,
  size = "md",
  ariaLabel,
}: {
  items: SegmentItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: "sm" | "md";
  ariaLabel?: string;
}) {
  const pad = size === "sm" ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2 text-xs";
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cx("flex overflow-hidden rounded-lg border border-border-default bg-control", className)}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            title={item.title}
            aria-pressed={active}
            onClick={() => onChange(item.value)}
            className={cx(
              // Neon Minimal segmented toggle: selected #2a2a3a + white, others muted.
              "font-medium transition",
              pad,
              active
                ? "bg-control-hover text-white"
                : "text-text-muted hover:bg-white/5 hover:text-white",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
