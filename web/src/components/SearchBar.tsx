"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useCardSearch } from "@/hooks/useCardSearch";
import { normalizeCardId } from "@/lib/utils";
import GameBadge from "@/components/ui/GameBadge";
import type { SearchResult, SearchGame } from "@/lib/types";

// Known cards-page params to carry over when submitting a search from /cards.
// Prevents bleeding URL params from other pages (e.g. /trending?period=week).
const CARD_PAGE_PARAMS = new Set([
  "sort", "density", "view",
  "set", "rarity", "foiling", "edition", "color", "class", "pitch",
  "keyword", "subtype", "talent", "fusion", "specialization", "artVariation",
  "inStockOnly", "power", "health", "cost", "defense",
]);

const RIFTBOUND_PAGE_PARAMS = new Set([
  "sort", "density", "view", "set", "rarity", "type", "domain", "tag",
]);

const MAGIC_PAGE_PARAMS = new Set([
  "sort", "set", "rarity", "color", "type", "format",
]);

const POKEMON_PAGE_PARAMS = new Set([
  "sort", "set", "series", "rarity", "supertype", "type", "inStock",
]);

function detailHref(game: SearchGame, id: string): string {
  if (game === "riftbound") return `/riftbound/cards/${encodeURIComponent(id)}`;
  if (game === "magic") return `/magic/cards/${encodeURIComponent(id)}`;
  if (game === "pokemon") return `/pokemon/cards/${encodeURIComponent(id)}`;
  return `/cards/${id}`;
}

function basePathFor(game: SearchGame): string {
  if (game === "riftbound") return "/riftbound";
  if (game === "magic") return "/magic";
  if (game === "pokemon") return "/pokemon";
  return "/cards";
}

function pageParamsFor(game: SearchGame): Set<string> {
  if (game === "riftbound") return RIFTBOUND_PAGE_PARAMS;
  if (game === "magic") return MAGIC_PAGE_PARAMS;
  if (game === "pokemon") return POKEMON_PAGE_PARAMS;
  return CARD_PAGE_PARAMS;
}

// The game whose page the user is currently on, or null on pages that aren't
// game-specific. This only *ranks* results — searching always covers every
// catalog, because scoping the query to one game silently hid the rest (typing
// "char" on /cards returned no Magic and no Pokémon at all).
function readCurrentGameFromLocation(): SearchGame | null {
  if (typeof window === "undefined") return null;

  const path = window.location.pathname;
  if (path === "/magic" || path.startsWith("/magic/")) return "magic";
  if (path === "/riftbound" || path.startsWith("/riftbound/")) return "riftbound";
  if (path === "/pokemon" || path.startsWith("/pokemon/")) return "pokemon";
  if (path === "/cards" || path.startsWith("/cards/")) return "fab";

  if (path === "/trending") {
    const game = new URLSearchParams(window.location.search).get("game");
    if (game === "magic" || game === "riftbound" || game === "pokemon") return game;
  }

  return null;
}

// Floats the current page's game without dropping anything, so browsing Magic
// and searching "char" leads with Magic but still shows Charizard underneath.
function preferGame(results: SearchResult[], game: SearchGame | null): SearchResult[] {
  if (!game || results.length === 0) return results;
  return [
    ...results.filter((result) => result.game === game),
    ...results.filter((result) => result.game !== game),
  ];
}

export default function SearchBar({ large = false }: { large?: boolean }) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [currentGame, setCurrentGame] = useState<SearchGame | null>(null);
  const router = useRouter();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Always search every game — one cache key per query, and nothing hidden.
  const { results: rawResults, isLoading } = useCardSearch(query);
  const results = useMemo(
    () => preferGame(rawResults, currentGame),
    [rawResults, currentGame],
  );

  function refreshCurrentGame() {
    setCurrentGame(readCurrentGameFromLocation());
  }

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Reset highlight when results change, and reveal the dropdown as soon as
  // the debounced query resolves.
  useEffect(() => {
    setHighlightedIndex(-1);
    if (results.length > 0) setIsOpen(true);
  }, [results]);

  function handleChange(value: string) {
    refreshCurrentGame();
    setQuery(value);
    if (value.length < 2) setIsOpen(false);
  }

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      if (query.trim()) {
        setIsOpen(false);
        // Pick destination game: use the top result's game, but if the top
        // result is FAB and the user is browsing Magic/Riftbound, stay on
        // their current game. Empty results → stay on current page.
        const path = window.location.pathname;
        const pageGame = readCurrentGameFromLocation() ?? "fab";
        const firstGame = results[0]?.game;
        const targetGame: SearchGame =
          firstGame === undefined
            ? pageGame
            : firstGame === "fab" && pageGame !== "fab"
            ? pageGame
            : firstGame;

        const newParams = new URLSearchParams();
        const basePath = basePathFor(targetGame);
        if (path === basePath) {
          // Carry over filter params when the user is already on the browse page.
          const current = new URLSearchParams(window.location.search);
          const allowed = pageParamsFor(targetGame);
          for (const [key, value] of current.entries()) {
            if (allowed.has(key)) newParams.set(key, value);
          }
        }
        // Normalise short FAB card-ID queries before navigating so the browse
        // page gets "WTR001" instead of "WTR01" for the ILIKE match.
        const trimmed = query.trim();
        const q = targetGame === "fab" ? normalizeCardId(trimmed) : trimmed;
        newParams.set("q", q);
        router.push(`${basePath}?${newParams.toString()}`);
      }
    },
    [query, results, router]
  );

  function handleSelect(result: SearchResult) {
    setIsOpen(false);
    setQuery("");
    router.push(detailHref(result.game, result.unique_id));
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!isOpen || results.length === 0) return;

    // Total items = results + 1 "see all" button
    const totalItems = results.length + 1;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < totalItems - 1 ? prev + 1 : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : totalItems - 1
      );
    } else if (e.key === "Enter" && highlightedIndex >= 0) {
      e.preventDefault();
      if (highlightedIndex < results.length) {
        handleSelect(results[highlightedIndex]);
      } else {
        // "See all results" item
        handleSubmit();
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
      inputRef.current?.blur();
    }
  }

  return (
    <div ref={wrapperRef} className="relative w-full">
      <form onSubmit={handleSubmit}>
        {/* Hero (large): surface box, borderless input, pink Search button inside.
            Phones: input and a full-width button stacked. */}
        <div
          className={
            large
              ? "flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2 sm:rounded-[14px] sm:border sm:border-border-strong sm:bg-surface sm:p-1.5 sm:transition sm:focus-within:border-accent-pink"
              : undefined
          }
        >
        <div className={large ? "relative flex-1" : "relative"}>
          {/* Search icon */}
          <svg
            className={`absolute left-3 top-1/2 -translate-y-1/2 text-text-muted ${large ? "w-5 h-5" : "w-4 h-4"}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              refreshCurrentGame();
              if (results.length > 0) setIsOpen(true);
            }}
            placeholder="Search cards, sets, card numbers..."
            className={`w-full border border-border-strong bg-surface text-white placeholder-text-muted transition focus:border-accent-pink focus:outline-none ${
              large
                ? "h-12 rounded-[14px] pl-11 pr-4 text-base sm:h-11 sm:rounded-[10px] sm:border-0 sm:bg-transparent sm:text-lg"
                : "rounded-[10px] pl-9 pr-12 py-2 text-sm"
            }`}
          />
          {/* Header search: hint that Ctrl/Cmd+K opens the command palette. */}
          {!large && !isLoading && !query && (
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-border-strong px-1.5 py-0.5 font-mono text-[11px] text-text-muted">
              ⌘K
            </kbd>
          )}
          {isLoading && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              <div className="w-4 h-4 border-2 border-white/15 border-t-accent-pink rounded-full animate-spin" />
            </div>
          )}
        </div>
        {large && (
          <button
            type="submit"
            className="h-12 w-full shrink-0 rounded-[10px] bg-primary px-6 text-base font-semibold text-primary-fg transition hover:bg-tint-pink sm:h-11 sm:w-auto"
          >
            Search
          </button>
        )}
        </div>
      </form>

      {isOpen && results.length > 0 && (
        <div className="absolute top-full mt-2 w-full overflow-hidden rounded-[14px] border border-border-default bg-surface z-50 max-h-[400px] overflow-y-auto">
          {results.map((result, index) => (
            <button
              key={`${result.game}-${result.unique_id}`}
              onClick={() => handleSelect(result)}
              onMouseEnter={() => setHighlightedIndex(index)}
              className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${
                highlightedIndex === index
                  ? "bg-white/[0.06]"
                  : "hover:bg-white/[0.04]"
              }`}
            >
              {/* Thumbnail */}
              <div className="h-11 w-8 shrink-0 overflow-hidden rounded-md bg-inset">
                {result.image_url ? (
                  <img
                    src={result.image_url}
                    alt=""
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-text-muted">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <div className="truncate text-sm font-bold text-white">
                    {result.name}
                  </div>
                  <GameBadge game={result.game} className="shrink-0" />
                </div>
                <div className="truncate text-xs text-gray-400">
                  {result.type_text || ""}
                  {result.card_ids && (
                    <span className="ml-1 font-mono text-text-muted">
                      {result.card_ids.split(" ")[0]}
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))}
          <button
            onClick={() => handleSubmit()}
            onMouseEnter={() => setHighlightedIndex(results.length)}
            className={`w-full border-t border-border-default px-3 py-2.5 text-left text-xs font-semibold text-tint-teal transition ${
              highlightedIndex === results.length
                ? "bg-white/[0.06]"
                : "hover:bg-white/[0.04]"
            }`}
          >
            See all results for &ldquo;{query}&rdquo;
          </button>
        </div>
      )}
    </div>
  );
}
