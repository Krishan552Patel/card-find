"use client";

import { useLinkStatus } from "next/link";

/**
 * Instant click feedback for a card link. Render it as a descendant of a
 * <Link>; it reads that link's navigation state via useLinkStatus() and shows a
 * spinner only while the click's navigation is pending. Native <Link> behavior
 * (prefetch, streaming, the route-level loading.tsx) is fully preserved — this
 * just bridges the gap between click and the route skeleton appearing.
 *
 *  - "overlay" (default): an absolute spinner over an image tile. Needs a
 *    positioned ancestor (the wrapping card/link is `relative`).
 *  - "inline": a small spinner appended after a text link (e.g. table rows).
 */
export default function CardClickOverlay({ variant = "overlay" }: { variant?: "overlay" | "inline" }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  if (variant === "inline") {
    return (
      <span
        role="status"
        aria-label="Loading"
        className="ml-1.5 inline-block h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-accent-teal align-[-1px]"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-md bg-bg/65 backdrop-blur-[1px]"
    >
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/25 border-t-accent-teal" />
    </span>
  );
}
