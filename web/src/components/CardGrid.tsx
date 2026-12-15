import GridPrice from "@/components/ui/GridPrice";
import Link from "next/link";
import CardImage from "./CardImage";
import CardClickOverlay from "./CardClickOverlay";
import { PitchDot } from "./Badge";
import WatchlistButton from "./WatchlistButton";
import { GAME_THEMES } from "@/lib/design/theme";
import type { Card } from "@/lib/types";

type Density = "few" | "regular" | "many" | "most";

const densityClasses: Record<Density, string> = {
  few: "grid-cols-2 lg:grid-cols-3",
  regular: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
  many: "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6",
  most: "grid-cols-4 sm:grid-cols-5 lg:grid-cols-8",
};

// FAB browse: every tile carries the Flesh and Blood category cue (red border + glow).
const theme = GAME_THEMES.fab;

export default function CardGrid({
  cards,
  density = "regular",
}: {
  cards: Card[];
  density?: Density;
}) {
  const compact = density === "many" || density === "most";
  const imageSizes = compact
    ? "(max-width: 640px) 31vw, (max-width: 1024px) 22vw, 140px"
    : "(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 180px";

  if (cards.length === 0) {
    return (
      <div className="rounded-lg border border-border-default bg-panel py-16 text-center">
        <p className="text-lg font-semibold text-white">No cards found</p>
        <p className="mt-2 text-sm font-bold text-gray-400">Try adjusting your search or filters</p>
      </div>
    );
  }

  return (
    <div className={`grid ${densityClasses[density]} gap-3`}>
      {cards.map((card) => (
        <div
          key={card.unique_id}
          className={`group relative rounded-lg border-2 ${theme.border} ${theme.glow} bg-panel p-2 transition hover:-translate-y-1`}
        >
          <Link href={`/cards/${card.unique_id}`} prefetch={false} className="block">
            <CardClickOverlay />
            <div className="relative aspect-[5/7] overflow-hidden rounded-md bg-inset">
              <CardImage
                src={card.image_url}
                alt={card.name}
                width={250}
                height={350}
                sizes={imageSizes}
                className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-signature" aria-hidden="true" />
            </div>
            {compact ? (
              /* Compact mode: just pitch dot + price */
              <div className="flex items-center gap-1.5 px-1 pt-2">
                <PitchDot pitch={card.pitch} />
                <GridPrice price={card.lowest_price} className="ml-auto" />
              </div>
            ) : (
              /* Normal mode: full info */
              <div className="px-1 pt-3">
                <h3 className="truncate text-sm font-bold text-white transition-colors group-hover:text-tint-teal">
                  {card.name}
                </h3>
                <p className="mt-0.5 truncate text-xs font-bold text-gray-500">
                  {card.type_text}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <PitchDot pitch={card.pitch} />
                  <GridPrice price={card.lowest_price} stores={card.store_count} className="ml-auto" />
                </div>
              </div>
            )}
          </Link>
          {/* Watchlist button — positioned over the card image */}
          <div className="absolute top-3 right-3 z-10">
            <WatchlistButton
              cardUniqueId={card.unique_id}
              cardName={card.name}
              imageUrl={card.image_url}
              priceAtAdd={card.lowest_price ?? null}
              variant="icon"
            />
          </div>
        </div>
      ))}
    </div>
  );
}
