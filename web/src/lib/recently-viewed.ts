// Lightweight localStorage-backed "recently viewed cards" list.
// Works for guests and logged-in users alike (client-only).

export interface ViewedCard {
  game: "fab" | "magic" | "pokemon" | "riftbound";
  href: string;
  name: string;
  imageUrl: string | null;
  ts: number;
}

const KEY = "recently-viewed-cards";
const MAX = 12;

export function recordView(card: Omit<ViewedCard, "ts">): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getRecentlyViewed();
    // De-dupe by href; newest first; cap at MAX.
    const next: ViewedCard[] = [
      { ...card, ts: Date.now() },
      ...existing.filter((c) => c.href !== card.href),
    ].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // ignore quota / serialization errors
  }
}

export function getRecentlyViewed(): ViewedCard[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
