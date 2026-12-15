import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import GameBadge from "@/components/ui/GameBadge";
import { GAME_THEMES, type GameId } from "@/lib/design/theme";
import { cx } from "@/lib/design/cx";
import { fetchRiftboundCatalog } from "@/lib/riftbound";
import { getStats } from "@/lib/queries";
import { fetchMagicContentSummary } from "@/lib/magic";
import { fetchPokemonContentSummary } from "@/lib/pokemon";
import { getOracleMagicPriceFreshness, oracleMagicPriceReadsEnabled } from "@/lib/oracle-magic-prices";
import { getOraclePokemonPriceFreshness, oraclePokemonPriceReadsEnabled } from "@/lib/oracle-pokemon-prices";
import { getOracleRiftboundPriceFreshness } from "@/lib/oracle-riftbound-prices";
import { getTcgplayerFreshness, priceStatusLabel } from "@/lib/scrape-status";


export const metadata: Metadata = {
  title: "Choose a game",
  description: "Pick a card game to browse its catalog and compare Canadian store prices.",
};

export const revalidate = 3600;

interface GameCardData {
  href: string;
  name: string;
  kicker: string;
  description: string;
  stats: string[];
  status: string;
}

// Publisher logos, saved locally (Wikimedia; Magic's wordmark lightened for
// the dark panel, Riftbound's black backdrop made transparent). Used only to
// identify each game.
const GAME_LOGOS: Record<GameId, { src: string; width: number; height: number }> = {
  fab: { src: "/logos/fab.png", width: 436, height: 223 },
  magic: { src: "/logos/magic.png", width: 480, height: 161 },
  pokemon: { src: "/logos/pokemon.png", width: 480, height: 246 },
  riftbound: { src: "/logos/riftbound.png", width: 400, height: 175 },
};

export default async function GamesPage() {
  const [fabGame, riftboundGame, magicGame, pokemonGame] = await Promise.all([
    getFabGameData(),
    getRiftboundGameData(),
    getMagicGameData(),
    getPokemonGameData(),
  ]);

  return (
    <div className="mx-auto max-w-[1200px] px-5 py-10 sm:px-8">
      <div className="mb-8">
        <p className="mb-2 font-mono text-xs text-text-muted">Card libraries</p>
        <h1 className="font-display text-4xl font-bold tracking-[-1px] text-white sm:text-[46px] sm:tracking-[-1.5px]">Choose a game</h1>
        <p className="mt-3 max-w-2xl text-base text-text-secondary">
          Pick the card database you want to search, then use that game&apos;s filters and card views.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <GameCard game={fabGame} />
        <GameCard game={riftboundGame} />
        <GameCard game={magicGame} />
        <GameCard game={pokemonGame} />
      </div>
    </div>
  );
}

interface PriceStatus {
  label: string;
  inStock: number;
}

// Real price status for a game: store listings first, TCGplayer as fallback.
// Both lookups are cached and this page revalidates hourly, so it adds no
// per-visit server work. Any failure falls back to "coming soon".
async function getPriceStatus(
  game: "magic" | "pokemon" | "riftbound",
  loadFreshness: () => Promise<{ inStockNmRows: number; stale: boolean }>,
): Promise<PriceStatus> {
  const [freshness, tcgplayer] = await Promise.all([
    loadFreshness().catch(() => ({ inStockNmRows: 0, stale: true })),
    getTcgplayerFreshness(game).catch(() => null),
  ]);
  return { label: priceStatusLabel({ ...freshness, tcgplayer }), inStock: freshness.inStockNmRows };
}

function priceStat(status: PriceStatus): string {
  return status.inStock > 0 ? `${status.inStock.toLocaleString()} in stock` : status.label;
}

const noStoreReads = async () => ({ inStockNmRows: 0, stale: true });

async function getFabGameData(): Promise<GameCardData> {
  try {
    const stats = await getStats();

    return {
      href: "/cards",
      name: "Flesh and Blood",
      kicker: "Live price tracker",
      description: "Browse the current FAB database, filter printings, and compare Canadian retailer prices.",
      stats: [
        `${stats.totalCards.toLocaleString()} cards`,
        `${stats.totalPrintings.toLocaleString()} printings`,
        `${stats.retailers} stores`,
      ],
      status: "Prices live",
    };
  } catch {
    return {
      href: "/cards",
      name: "Flesh and Blood",
      kicker: "Live price tracker",
      description: "Browse the current FAB database, filter printings, and compare Canadian retailer prices.",
      stats: ["Card search", "Price tables", "Trending"],
      status: "Prices live",
    };
  }
}

async function getMagicGameData(): Promise<GameCardData> {
  const price = await getPriceStatus(
    "magic",
    oracleMagicPriceReadsEnabled() ? getOracleMagicPriceFreshness : noStoreReads,
  );
  try {
    const content = await fetchMagicContentSummary();
    return {
      href: "/magic",
      name: "Magic: The Gathering",
      kicker: "Scryfall catalog",
      description: "Browse every Magic set and compare Canadian retailer prices.",
      stats: [
        `${content.cardCount.toLocaleString()} cards`,
        `${content.setCount.toLocaleString()} sets`,
        priceStat(price),
      ],
      status: price.label,
    };
  } catch {
    return {
      href: "/magic",
      name: "Magic: The Gathering",
      kicker: "Scryfall catalog",
      description: "Browse every Magic set and compare Canadian retailer prices.",
      stats: ["Card search", "Set filters", priceStat(price)],
      status: price.label,
    };
  }
}

async function getPokemonGameData(): Promise<GameCardData> {
  const price = await getPriceStatus(
    "pokemon",
    oraclePokemonPriceReadsEnabled() ? getOraclePokemonPriceFreshness : noStoreReads,
  );
  try {
    const content = await fetchPokemonContentSummary();
    return {
      href: "/pokemon",
      name: "Pokémon TCG",
      kicker: "TCGdex catalog",
      description: "Browse the Pokémon TCG catalog by set, series, and rarity. Price tracking via Canadian retailer feeds.",
      stats: [
        `${content.cardCount.toLocaleString()} cards`,
        `${content.setCount.toLocaleString()} sets`,
        priceStat(price),
      ],
      status: price.label,
    };
  } catch {
    return {
      href: "/pokemon",
      name: "Pokémon TCG",
      kicker: "TCGdex catalog",
      description: "Browse the Pokémon TCG catalog by set, series, and rarity. Price tracking via Canadian retailer feeds.",
      stats: ["Card search", "Set filters", priceStat(price)],
      status: price.label,
    };
  }
}

async function getRiftboundGameData(): Promise<GameCardData> {
  const price = await getPriceStatus("riftbound", getOracleRiftboundPriceFreshness);
  try {
    const catalog = await fetchRiftboundCatalog();

    return {
      href: "/riftbound",
      name: "Riftbound",
      kicker: "Public card library",
      description: "Search Riftbound cards by set, rarity, type, domain, and tags, with Canadian prices as they land.",
      stats: [
        `${catalog.cards.length.toLocaleString()} cards`,
        `${catalog.sets.length.toLocaleString()} sets`,
        priceStat(price),
      ],
      status: price.label,
    };
  } catch {
    return {
      href: "/riftbound",
      name: "Riftbound",
      kicker: "Public card library",
      description: "Search Riftbound cards by set, rarity, type, domain, and tags, with Canadian prices as they land.",
      stats: ["Card search", "Set filters", priceStat(price)],
      status: price.label,
    };
  }
}

function GameCard({ game }: { game: GameCardData }) {
  const gameId: GameId =
    game.href === "/magic"
      ? "magic"
      : game.href === "/pokemon"
      ? "pokemon"
      : game.href === "/riftbound"
      ? "riftbound"
      : "fab";
  const theme = GAME_THEMES[gameId];

  return (
    <Link
      href={game.href}
      className="group grid overflow-hidden rounded-2xl border border-border-default bg-surface transition hover:border-border-strong md:grid-cols-[230px_1fr]"
    >
      {/* Game logo (local file in /public/logos, so no new image hosts). */}
      <div className="flex min-h-[160px] items-center justify-center bg-inset px-6 py-8 md:min-h-[220px]">
        <Image
          src={GAME_LOGOS[gameId].src}
          alt={`${game.name} logo`}
          width={GAME_LOGOS[gameId].width}
          height={GAME_LOGOS[gameId].height}
          sizes="(max-width: 768px) 60vw, 185px"
          className="h-auto max-h-24 w-full max-w-[220px] object-contain transition duration-200 group-hover:scale-105 md:max-w-[185px]"
        />
      </div>

      <div className="flex flex-col justify-between p-6">
        <div>
          <span className={cx("block h-1 w-9 rounded-full", theme.bg)} aria-hidden="true" />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <GameBadge game={gameId} />
            <span className="rounded-full border border-border-default px-2.5 py-0.5 text-xs text-text-secondary">
              {game.kicker}
            </span>
            <span className="rounded-full border border-border-default px-2.5 py-0.5 text-xs text-text-secondary">
              {game.status}
            </span>
          </div>
          <h2 className="mt-3 font-display text-xl font-semibold text-white">{game.name}</h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">{game.description}</p>
        </div>

        <p className="mt-5 font-mono text-xs leading-5 text-text-muted">{game.stats.join(" · ")}</p>
      </div>
    </Link>
  );
}
