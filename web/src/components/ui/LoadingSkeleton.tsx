import { cx } from "@/lib/design/cx";
import { Skeleton as ShadcnSkeleton } from "@/components/shadcn/skeleton";

/** Single pulsing skeleton block (shadcn-backed). Compose to mirror the final layout. */
export function Skeleton({ className }: { className?: string }) {
  // bg-white/10 overrides shadcn's bg-accent to keep the site skeleton shade.
  return <ShadcnSkeleton className={cx("bg-white/10", className)} />;
}

/**
 * Generic multi-line loading panel. Prefer purpose-built skeletons that mirror
 * the final layout (same column counts / aspect ratios) to avoid layout shift.
 */
export default function LoadingSkeleton({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div className={cx("space-y-3 rounded-lg border border-border-default bg-panel p-5", className)}>
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton key={index} className={cx("h-4", index === 0 ? "w-1/3" : "w-full")} />
      ))}
    </div>
  );
}
