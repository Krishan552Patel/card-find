"use client";

import { useEffect } from "react";
import { recordView, type ViewedCard } from "@/lib/recently-viewed";

/**
 * Invisible client component — records a "recently viewed" entry on mount.
 * Drop it into any card detail page.
 */
export default function RecordCardView(card: Omit<ViewedCard, "ts">) {
  useEffect(() => {
    recordView(card);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.href]);
  return null;
}
