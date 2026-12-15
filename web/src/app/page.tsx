import type { Metadata } from "next";
import SearchBar from "@/components/SearchBar";
import { getStats, getTrendingCards } from "@/lib/queries";
import HomeTopMovers from "@/components/HomeTopMovers";
import { fetchMagicContentSummary } from "@/lib/magic";
import { fetchRiftboundCatalog } from "@/lib/riftbound";
import { fetchPokemonContentSummary } from "@/lib/pokemon";
import RecentlyViewed from "@/components/RecentlyViewed";
import StatCard from "@/components/ui/StatCard";
import { GAME_THEMES, type GameId } from "@/lib/design/theme";
import { cx } from "@/lib/design/cx";
import Link from "next/link";
import { getRetailerCoverage, type StatusGame } from "@/lib/scrape-status";
import { trackedStoreNames } from "@/lib/retailers";
import { getOracleMagicPriceFreshness, oracleMagicPriceReadsEnabled } from "@/lib/oracle-magic-prices";
import { getOraclePokemonPriceFreshness, oraclePokemonPriceReadsEnabled } from "@/lib/oracle-pokemon-prices";
import { getOracleRiftboundPriceFreshness } from "@/lib/oracle-riftbound-prices";
import { isThinMove } from "@/lib/trend-trust";


export const metadata: Metadata = {
  title: { absolute: "Card Find — compare Canadian TCG card prices" },
  description: "Compare Flesh and Blood, Magic: The Gathering, Pokémon and Riftbound card prices across Canadian stores.",
};

// Stats change at most 4× daily with the scraper. Revalidate hourly so the page
// is CDN-cacheable for longer.
export const revalidate = 3600;

interface GameCardData {
  game: GameId;
  name: string;
  href: string;
  trendingHref: string;
  blurb: string;
  cards: number;
  secondary: string;
}

const STATUS_GAMES: StatusGame[] = ["fab", "magic", "pokemon", "riftbound"];

// Store listing rows for the non-FAB games (FAB's come from getStats). These
// run only when this hourly ISR page regenerates, never per visit.
async function otherGameListingRows(): Promise<number> {
  const totals = await Promise.all([
    oracleMagicPriceReadsEnabled() ? getOracleMagicPriceFreshness().then((f) => f.totalRows) : 0,
    oraclePokemonPriceReadsEnabled() ? getOraclePokemonPriceFreshness().then((f) => f.totalRows) : 0,
    getOracleRiftboundPriceFreshness().then((f) => f.totalRows),
  ].map((p) => Promise.resolve(p).catch(() => 0)));
  return totals.reduce((sum, n) => sum + n, 0);
}

export default async function HomePage() {
  const [fab, magic, riftbound, pokemon] = await Promise.all([
    getStats().catch(() => ({
      totalCards: 0,
      totalPrintings: 0,
      totalRetailerProducts: 0,
      retailers: 0,
    })),
    // Content summaries read the tiny *-catalog-meta.json companions, so the
    // homepage never pays the multi-MB snapshot parse just for these counts.
    fetchMagicContentSummary()
      .then((c) => ({ cards: c.cardCount, sets: c.setCount }))
      .catch(() => ({ cards: 0, sets: 0 })),
    fetchRiftboundCatalog()
      .then((c) => ({ cards: c.cards.length, sets: c.sets.length }))
      .catch(() => ({ cards: 0, sets: 0 })),
    fetchPokemonContentSummary()
      .then((c) => ({ cards: c.cardCount, sets: c.setCount }))
      .catch(() => ({ cards: 0, sets: 0 })),
  ]);

  // Stores across every game (coverage is Redis-cached for 30 min), so the
  // count stays right when one game adds a store the others do not have.
  const [storeNames, otherListings, topMovers] = await Promise.all([
    Promise.all(
      STATUS_GAMES.map((game) =>
        getRetailerCoverage(game)
          .then((coverage) => coverage.map((c) => c.retailer))
          .catch(() => [] as string[]),
      ),
    ).then(trackedStoreNames),
    otherGameListingRows(),
    // Redis-cached trending list; runs only on the hourly regeneration.
    // CA$1+ so penny cards jumping 2c don't fill the strip; one-store swings
    // of 50%+ are left out (they're flagged on /trending instead).
    getTrendingCards({ days: 7, minPrice: 1, sortBy: "dollar" })
      .then((cards) => cards.filter((card) => !isThinMove(card)).slice(0, 6))
      .catch(() => []),
  ]);
  const storeCount = storeNames.length || fab.retailers;
  const totalListings = fab.totalRetailerProducts + otherListings;

  const combinedCards = fab.totalCards + magic.cards + riftbound.cards + pokemon.cards;

  const games: GameCardData[] = [
    {
      game: "fab",
      name: "Flesh & Blood",
      href: "/cards",
      trendingHref: "/trending",
      blurb: "Compare prices across Canadian shops.",
      cards: fab.totalCards,
      secondary: `${fab.totalPrintings.toLocaleString()} printings`,
    },
    {
      game: "magic",
      name: "Magic: The Gathering",
      href: "/magic",
      trendingHref: "/trending?game=magic",
      blurb: "Browse every set and compare Canadian prices.",
      cards: magic.cards,
      secondary: `${magic.sets.toLocaleString()} sets`,
    },
    {
      game: "pokemon",
      name: "Pokémon TCG",
      href: "/pokemon",
      trendingHref: "/trending?game=pokemon",
      blurb: "Find Pokémon cards and compare Canadian prices.",
      cards: pokemon.cards,
      secondary: `${pokemon.sets.toLocaleString()} sets`,
    },
    {
      game: "riftbound",
      name: "Riftbound",
      href: "/riftbound",
      trendingHref: "/trending?game=riftbound",
      blurb: "Track the newest TCG as prices land.",
      cards: riftbound.cards,
      secondary: `${riftbound.sets.toLocaleString()} sets`,
    },
  ];

  return (
    <div>
      {/* Hero: big tight headline, Live pill, search with the signature
          gradient line under it (Neon Minimal). */}
      <section className="px-5 pt-16 pb-16 sm:px-8 sm:pt-24 sm:pb-20">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-border-default px-3 py-1 font-mono text-xs text-text-secondary">
            <span className="h-[7px] w-[7px] rounded-full bg-accent-teal" aria-hidden="true" />
            Live market data
          </span>
          <h1 className="mt-6 font-display text-[40px] font-bold leading-[1.02] tracking-[-1px] text-white sm:text-[72px] sm:tracking-[-2px]">
            Every Canadian card price, one search.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-[1.5] text-text-secondary sm:text-lg">
            Compare Flesh and Blood, Magic, Pokémon and Riftbound singles across Canadian
            stores, and see the cheapest copy before you buy.
          </p>
          <div className="mx-auto mt-8 max-w-2xl text-left">
            <SearchBar large />
            <div className="mx-auto mt-3 h-[2px] w-full rounded-full bg-signature" aria-hidden="true" />
          </div>
          {combinedCards > 0 && (
            <p className="mt-4 font-mono text-xs text-text-muted">
              Tracking {combinedCards.toLocaleString()} cards across 4 games
            </p>
          )}
        </div>
      </section>

      {/* Game cards: flat surface, accent bar in the game colour, whole card is
          a link. Phones: a list with a chevron. */}
      <section className="mx-auto max-w-[1200px] px-5 pb-16 sm:px-8">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          {games.map((game) => {
            const theme = GAME_THEMES[game.game];
            return (
              <Link
                key={game.name}
                href={game.href}
                className="group flex items-center gap-4 rounded-2xl border border-border-default bg-surface p-5 transition hover:border-border-strong sm:block sm:p-6"
              >
                <div className="min-w-0 flex-1">
                  <span className={cx("block h-1 w-9 rounded-full", theme.bg)} aria-hidden="true" />
                  <h2 className="mt-4 font-display text-lg font-semibold text-white sm:text-xl">{game.name}</h2>
                  <p className="mt-1 text-sm text-text-secondary">{game.blurb}</p>
                  <p className="mt-3 font-mono text-xs text-text-muted">
                    {game.cards.toLocaleString()} cards · {game.secondary}
                  </p>
                </div>
                <svg className="h-5 w-5 shrink-0 text-text-muted transition group-hover:text-white sm:hidden" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Combined platform stats */}
      <section className="mx-auto max-w-[1200px] px-5 pb-16 sm:px-8">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Cards tracked" value={combinedCards.toLocaleString()} />
          <StatCard label="Games" value="4" />
          <StatCard label="Store listings" value={totalListings.toLocaleString()} />
          <StatCard label="Stores" value={storeCount.toString()} />
        </div>
        {storeNames.length > 0 && (
          <p className="mt-4 text-sm text-text-secondary">
            Prices from{" "}
            <span className="font-medium text-white">
              {storeNames.slice(0, -1).join(", ")}
              {storeNames.length > 1 ? " and " : ""}
              {storeNames[storeNames.length - 1]}
            </span>
            , updated daily. Shipping is not included.
          </p>
        )}
      </section>

      {/* Biggest FAB moves this week (renders nothing without data) */}
      <section className="mx-auto max-w-[1200px] px-5 pb-16 sm:px-8">
        <HomeTopMovers cards={topMovers} />
      </section>

      {/* Recently viewed (from localStorage; renders nothing if empty) */}
      <section className="mx-auto max-w-[1200px] px-5 pb-16 sm:px-8">
        <RecentlyViewed />
      </section>
    </div>
  );
}
