"use client";

/**
 * useWatchlist — auth-only watchlist hook.
 *
 * Watchlist requires sign-in. Guests receive empty state and no-op functions.
 */

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import type { WatchlistEntry } from "@/lib/types";

// ── Server API helpers ─────────────────────────────────────────────────────

async function fetchServerEntries(): Promise<WatchlistEntry[]> {
  try {
    const res = await fetch("/api/account/watchlist");
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

async function serverAdd(cardUniqueId: string, priceAtAdd: number | null) {
  await fetch("/api/account/watchlist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cardUniqueId, priceAtAdd }),
  });
}

async function serverRemove(cardUniqueId: string) {
  await fetch("/api/account/watchlist", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cardUniqueId }),
  });
}

// ── Hook ──────────────────────────────────────────────────────────────────

export interface AddToWatchlistArgs {
  cardUniqueId: string;
  cardName: string;
  imageUrl: string | null;
  priceAtAdd: number | null;
}

let sharedUserId: string | null = null;
let sharedEntries: WatchlistEntry[] = [];
let sharedLoaded = false;
let sharedLoadPromise: Promise<WatchlistEntry[]> | null = null;
const listeners = new Set<(entries: WatchlistEntry[], loaded: boolean) => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener(sharedEntries, sharedLoaded);
  }
}

function resetSharedWatchlist(userId: string | null) {
  sharedUserId = userId;
  sharedEntries = [];
  sharedLoaded = false;
  sharedLoadPromise = null;
  notifyListeners();
}

function loadSharedWatchlist(userId: string) {
  if (sharedUserId !== userId) resetSharedWatchlist(userId);
  if (sharedLoaded) return Promise.resolve(sharedEntries);
  if (sharedLoadPromise) return sharedLoadPromise;

  sharedLoadPromise = fetchServerEntries()
    .then((entries) => {
      if (sharedUserId === userId) {
        sharedEntries = entries;
        sharedLoaded = true;
        notifyListeners();
      }
      return entries;
    })
    .finally(() => {
      if (sharedUserId === userId) sharedLoadPromise = null;
    });

  return sharedLoadPromise;
}

export function useWatchlist() {
  const { data: session, status } = useSession();
  const isAuth = status === "authenticated";
  const userId = session?.user?.id ?? null;

  const [entries, setEntries] = useState<WatchlistEntry[]>(sharedEntries);
  const [isLoaded, setIsLoaded] = useState(sharedLoaded);

  useEffect(() => {
    const listener = (nextEntries: WatchlistEntry[], loaded: boolean) => {
      setEntries(nextEntries);
      setIsLoaded(loaded);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (status === "loading") return;

    if (!isAuth) {
      if (sharedUserId !== null) resetSharedWatchlist(null);
      setEntries([]);
      setIsLoaded(true);
      return;
    }

    if (!userId) return;
    if (sharedUserId !== userId) resetSharedWatchlist(userId);
    setEntries(sharedEntries);
    setIsLoaded(sharedLoaded);
    loadSharedWatchlist(userId);
  }, [isAuth, status, userId]);

  const isWatching = useCallback(
    (cardUniqueId: string) => entries.some((e) => e.cardUniqueId === cardUniqueId),
    [entries]
  );

  const addToWatchlist = useCallback(
    ({ cardUniqueId, cardName, imageUrl, priceAtAdd }: AddToWatchlistArgs) => {
      if (!isAuth) return;
      const newEntry: WatchlistEntry = {
        cardUniqueId,
        cardName,
        imageUrl,
        priceAtAdd,
        addedAt: new Date().toISOString(),
      };
      if (!sharedEntries.some((e) => e.cardUniqueId === cardUniqueId)) {
        sharedEntries = [...sharedEntries, newEntry];
        sharedLoaded = true;
        notifyListeners();
      }
      serverAdd(cardUniqueId, priceAtAdd);
    },
    [isAuth]
  );

  const removeFromWatchlist = useCallback(
    (cardUniqueId: string) => {
      if (!isAuth) return;
      sharedEntries = sharedEntries.filter((e) => e.cardUniqueId !== cardUniqueId);
      sharedLoaded = true;
      notifyListeners();
      serverRemove(cardUniqueId);
    },
    [isAuth]
  );

  return { entries, isWatching, addToWatchlist, removeFromWatchlist, isLoaded, isAuth };
}
