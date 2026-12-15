"use client";

import { useEffect, useState } from "react";
import type { SearchResult, SearchGame } from "@/lib/types";

export type SearchScope = SearchGame | "all";

interface IndexEntry {
  i: string;  // unique_id
  n: string;  // name
  t: string;  // type_text
  m: string;  // image_url
  c: string;  // card_ids
  g?: SearchGame;
}

const DEBOUNCE_MS = 120;

// ponytail: unbounded Map — a single tab never types enough distinct queries
// to matter. Swap for an LRU if a long-lived session ever shows growth.
const memo = new Map<string, SearchResult[]>();

function toResult(entry: IndexEntry): SearchResult {
  return {
    unique_id: entry.i,
    name: entry.n,
    type_text: entry.t || null,
    image_url: entry.m || null,
    card_ids: entry.c || null,
    game: entry.g ?? "fab",
  };
}

/**
 * One-shot server search. The whole index lives on the server; the browser
 * only ever receives the handful of rows it renders.
 */
export async function fetchCardSearch(
  query: string,
  { scope = "all", limit = 8, signal }: { scope?: SearchScope; limit?: number; signal?: AbortSignal } = {},
): Promise<SearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const key = `${scope}:${limit}:${trimmed.toLowerCase()}`;
  const cached = memo.get(key);
  if (cached) return cached;

  const params = new URLSearchParams({ q: trimmed, limit: String(limit) });
  if (scope !== "all") params.set("game", scope);

  const response = await fetch(`/api/search/index?${params}`, { signal });
  if (!response.ok) throw new Error(`Search failed: ${response.status}`);

  const results = ((await response.json()) as IndexEntry[]).map(toResult);
  memo.set(key, results);
  return results;
}

/**
 * Debounced card search against the server index.
 *
 * The combined index is ~27 MB of JSON across four games, so it stays on the
 * server and the request path returns only the rows that get rendered.
 * Responses are CDN-cached per query and memoised per tab, so retyping — and
 * every repeat of a popular query — is instant.
 */
export function useCardSearch(
  query: string,
  {
    scope = "all",
    limit = 8,
    enabled = true,
  }: { scope?: SearchScope; limit?: number; enabled?: boolean } = {},
): { results: SearchResult[]; isLoading: boolean; error: string | null } {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || query.trim().length < 2) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    const handle = window.setTimeout(() => {
      fetchCardSearch(query, { scope, limit, signal: controller.signal })
        .then((hits) => {
          setResults(hits);
          setError(null);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setError(err instanceof Error ? err.message : "Search failed");
        })
        .finally(() => setIsLoading(false));
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(handle);
      controller.abort();
    };
  }, [query, scope, limit, enabled]);

  return { results, isLoading, error };
}
