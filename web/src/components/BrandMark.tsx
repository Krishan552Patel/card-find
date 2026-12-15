import { cx } from "@/lib/design/cx";

// Card Find logo: outline palm icon in pink + the name in Space Grotesk.
// Thin 2px strokes with round caps, like every icon in the Neon Minimal theme.
export function PalmIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* curved trunk */}
      <path d="M13 9c-1.6 4-1.8 8.4-1 13" />
      {/* four arching fronds from the crown */}
      <path d="M13 9C10 5.4 5.6 5.2 2.6 8.4" />
      <path d="M13 9c3-3.4 7-3.4 9.4-.4" />
      <path d="M13 9c-.8-3.4-3.4-5.6-6.6-5.8" />
      <path d="M13 9c1-3 3.4-4.8 6.4-4.8" />
    </svg>
  );
}

export default function BrandMark({ className, size = "md" }: { className?: string; size?: "md" | "lg" }) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <PalmIcon className={cx("text-accent-pink", size === "lg" ? "h-8 w-8" : "h-7 w-7")} />
      <span
        className={cx(
          "font-display font-semibold tracking-tight text-white",
          size === "lg" ? "text-2xl" : "text-lg",
        )}
      >
        Card Find
      </span>
    </span>
  );
}
