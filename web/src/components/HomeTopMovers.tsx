import Link from "next/link";
import CardImage from "@/components/CardImage";
import { cx } from "@/lib/design/cx";
import { formatPercent, formatPrice } from "@/lib/utils";
import type { TrendingCard } from "@/lib/types";

// Home page "biggest moves" strip. Server component fed by the home page's
// hourly ISR render (getTrendingCards is Redis-cached), so it adds no work per
// visit. Shows nothing when there is no trending data.
export default function HomeTopMovers({ cards }: { cards: TrendingCard[] }) {
  if (cards.length === 0) return null;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-white">Biggest moves this week</h2>
          <p className="text-sm text-gray-400">Flesh and Blood, lowest Canadian price now vs 7 days ago.</p>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold">
          <Link href="/trending" className="text-tint-teal hover:text-tint-teal">All FAB trends</Link>
          <Link href="/trending?game=magic" className="text-gray-300 hover:text-white">Magic</Link>
          <Link href="/trending?game=pokemon" className="text-gray-300 hover:text-white">Pokémon</Link>
          <Link href="/trending?game=riftbound" className="text-gray-300 hover:text-white">Riftbound</Link>
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((card, i) => {
          const up = card.price_change > 0;
          return (
            // Phones show four (two rows); six big tiles was a long scroll.
            <li key={`${card.printing_unique_id}-${card.card_unique_id}`} className={i >= 4 ? "hidden sm:block" : undefined}>
              <Link
                href={`/cards/${card.printing_unique_id || card.card_unique_id}`}
                prefetch={false}
                className="flex h-full flex-col gap-2 rounded-lg border border-border-default bg-inset p-2 transition hover:border-accent-teal/40"
              >
                <CardImage
                  src={card.image_url}
                  alt={card.card_name}
                  width={160}
                  height={223}
                  className="w-full rounded-md"
                />
                <span className="truncate text-sm font-bold text-white" title={card.card_name}>
                  {card.card_name}
                </span>
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-sm font-black text-white">{formatPrice(card.current_price)}</span>
                  <span className={cx("font-mono text-xs font-bold", up ? "text-price-up" : "text-price-down")}>
                    {formatPercent(card.percent_change)}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-gray-500">was {formatPrice(card.past_price)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
