import type { ReactNode } from "react";
import { cx } from "@/lib/design/cx";
import { Kicker } from "./SectionHeading";

/**
 * Flat page header (Neon Minimal: no colour wash) with a kicker eyebrow, a
 * Space Grotesk page title, and an optional right-side slot (stats, controls).
 */
export default function PageHeader({
  eyebrow,
  title,
  copy,
  children,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  copy?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cx(
        "relative isolate overflow-hidden border-b border-border-default px-4 py-12",
        className,
      )}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-4xl">
          {eyebrow ? <Kicker>{eyebrow}</Kicker> : null}
          <h1
            className={cx(
              "text-4xl font-bold leading-none tracking-[-1.5px] text-white sm:text-5xl",
              eyebrow && "mt-5",
            )}
          >
            {title}
          </h1>
          {copy ? (
            <p className="mt-4 max-w-2xl text-sm leading-7 text-text-secondary sm:text-base">
              {copy}
            </p>
          ) : null}
        </div>
        {children}
      </div>
    </section>
  );
}
