"use client";

import { useEffect, useState } from "react";
import type { PriceFreshness } from "@/lib/types";

interface PriceFreshnessStatusProps {
  className?: string;
  compact?: boolean;
}

const UNKNOWN_FRESHNESS: PriceFreshness = {
  lastSuccessfulScrapeAt: null,
  lastListingUpdateAt: null,
  lastHistoryWriteAt: null,
  latestHistoryDate: null,
  stale: true,
  hoursSinceLastUpdate: null,
};

export default function PriceFreshnessStatus({
  className = "",
  compact = false,
}: PriceFreshnessStatusProps) {
  const [freshness, setFreshness] = useState<PriceFreshness | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/status/prices", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : UNKNOWN_FRESHNESS))
      .then((data: PriceFreshness) => setFreshness(data))
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setFreshness(UNKNOWN_FRESHNESS);
      });

    return () => controller.abort();
  }, []);

  if (!freshness) {
    return (
      <span className={`inline-flex items-center gap-2 text-xs text-gray-500 ${className}`}>
        <span className="h-2 w-2 rounded-full bg-gray-600" />
        Checking price freshness
      </span>
    );
  }

  const updatedAt =
    freshness.lastSuccessfulScrapeAt ??
    freshness.lastListingUpdateAt ??
    freshness.lastHistoryWriteAt;
  const relative = updatedAt ? formatRelativeTime(updatedAt) : "unknown";
  const label = freshness.stale ? "Prices may be stale" : "Prices updated";
  const title = updatedAt
    ? `Latest price update: ${new Date(updatedAt).toLocaleString()}`
    : "Latest price update is unknown";

  return (
    <span
      className={`inline-flex items-center gap-2 rounded border px-2.5 py-1 text-xs ${
        freshness.stale
          ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
          : "border-accent-teal/20 bg-accent-teal/10 text-tint-teal"
      } ${compact ? "border-transparent bg-transparent px-0 py-0" : ""} ${className}`}
      title={title}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          freshness.stale ? "bg-amber-400" : "bg-accent-teal"
        }`}
      />
      <span>
        {label}
        {updatedAt ? ` ${relative}` : ""}
      </span>
    </span>
  );
}

function formatRelativeTime(value: string): string {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "recently";

  const diffMs = Date.now() - timestamp;
  const diffMinutes = Math.max(0, Math.round(diffMs / 60_000));

  if (diffMinutes < 1) return "just now";
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 48) return `${diffHours}h ago`;

  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}d ago`;
}
