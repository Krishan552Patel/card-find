import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";

/** Small teal eyebrow label. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "text-xs font-mono font-medium text-tint-teal",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Pill-style kicker with a teal dot (used in page headers). */
export function Kicker({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-2 rounded-lg border-2 border-accent-teal/30 bg-control/80 px-3 py-2 text-xs font-mono font-medium text-tint-teal",
        className,
      )}
    >
      <span className="h-2.5 w-2.5 rounded-full bg-accent-teal" />
      {children}
    </span>
  );
}

/**
 * Section heading: optional teal eyebrow over a section title,
 * with an optional right-side slot for controls.
 */
export default function SectionHeading({
  eyebrow,
  title,
  children,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <h2 className="mt-2 max-w-4xl text-3xl font-bold leading-none text-white sm:text-4xl">
          {title}
        </h2>
      </div>
      {children}
    </div>
  );
}
