"use client";

import { useWatchlist } from "@/hooks/useWatchlist";

interface Props {
  cardUniqueId: string;
  cardName: string;
  imageUrl: string | null;
  priceAtAdd: number | null;
  /** "icon" = compact button for card grid overlays, "pill" = full label button */
  variant?: "icon" | "pill";
  className?: string;
}

export default function WatchlistButton({
  cardUniqueId,
  cardName,
  imageUrl,
  priceAtAdd,
  variant = "icon",
  className = "",
}: Props) {
  const { isWatching, addToWatchlist, removeFromWatchlist, isLoaded, isAuth } =
    useWatchlist();

  if (!isLoaded) {
    if (variant === "icon") {
      return (
        <span
          aria-hidden="true"
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border-default bg-inset text-gray-700 ${className}`}
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 3a2 2 0 00-2 2v16l9-4 9 4V5a2 2 0 00-2-2H5z" />
          </svg>
        </span>
      );
    }
    return (
      <span
        aria-hidden="true"
        className={`inline-flex h-10 w-36 shrink-0 items-center rounded-lg border border-border-default bg-inset ${className}`}
      />
    );
  }
  if (!isAuth) return null;

  const watching = isWatching(cardUniqueId);

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (watching) {
      removeFromWatchlist(cardUniqueId);
    } else {
      addToWatchlist({ cardUniqueId, cardName, imageUrl, priceAtAdd });
    }
  }

  if (variant === "icon") {
    return (
      <button
        onClick={toggle}
        aria-label={watching ? "Remove from watchlist" : "Add to watchlist"}
        title={watching ? "Remove from watchlist" : "Add to watchlist"}
        className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition
          ${watching
            ? "border-primary bg-primary text-primary-fg hover:bg-tint-pink"
            : "border-white/10 bg-bg/80 text-gray-300 hover:border-white/30 hover:text-white"
          } ${className}`}
      >
        {watching ? (
          /* Filled bookmark */
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M5 3a2 2 0 00-2 2v16l9-4 9 4V5a2 2 0 00-2-2H5z" />
          </svg>
        ) : (
          /* Outline bookmark */
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 3a2 2 0 00-2 2v16l9-4 9 4V5a2 2 0 00-2-2H5z" />
          </svg>
        )}
      </button>
    );
  }

  // pill variant
  return (
    <button
      onClick={toggle}
      className={`flex items-center gap-2 rounded-lg border-2 px-3 py-2 text-sm font-medium transition
        ${watching
          ? "border-accent-teal/50 bg-accent-teal/15 text-tint-teal hover:bg-accent-teal/20"
          : "border-white/10 bg-control text-gray-300 hover:border-white/30 hover:text-white"
        } ${className}`}
    >
      {watching ? (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 3a2 2 0 00-2 2v16l9-4 9 4V5a2 2 0 00-2-2H5z" />
        </svg>
      ) : (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 3a2 2 0 00-2 2v16l9-4 9 4V5a2 2 0 00-2-2H5z" />
        </svg>
      )}
      {watching ? "Watching" : "Add to Watchlist"}
    </button>
  );
}
