"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CardImage from "@/components/CardImage";
import { getRecentlyViewed, type ViewedCard } from "@/lib/recently-viewed";

const GAME_BADGE: Record<ViewedCard["game"], string> = {
  fab: "bg-red-900/40 text-red-300",
  magic: "bg-sky-900/40 text-sky-300",
  pokemon: "bg-amber-900/40 text-amber-300",
  riftbound: "bg-purple-900/40 text-purple-300",
};

/**
 * Horizontal strip of the user's recently viewed cards (from localStorage).
 * Renders nothing if there's no history. `limit` caps how many show.
 */
export default function RecentlyViewed({ limit = 8, title = "Recently viewed" }: { limit?: number; title?: string }) {
  const [cards, setCards] = useState<ViewedCard[]>([]);

  useEffect(() => {
    setCards(getRecentlyViewed().slice(0, limit));
  }, [limit]);

  if (cards.length === 0) return null;

  return (
    <section className="mb-8">
      <h2 className="mb-3 text-xs font-bold text-gray-500">{title}</h2>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {cards.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className="group shrink-0 w-20"
            title={c.name}
          >
            <div className="aspect-[5/7] w-full overflow-hidden rounded-md border border-border-default bg-panel transition group-hover:border-accent-teal/40">
              <CardImage src={c.imageUrl} alt={c.name} width={80} height={112} className="h-full w-full object-cover" />
            </div>
            <div className="mt-1 flex items-center gap-1">
              <span className={`text-[9px] font-bold uppercase rounded px-1 py-0.5 ${GAME_BADGE[c.game]}`}>{c.game}</span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-gray-400">{c.name}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
