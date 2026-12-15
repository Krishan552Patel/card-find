import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import CardImage from "@/components/CardImage";
import LoggedInGate from "@/components/LoggedInGate";
import {
  LazyFabPriceChart,
  LazyMagicPriceChart,
  LazyPokemonPriceChart,
  LazyRiftboundPriceChart,
} from "@/components/LazyPriceCharts";

// FAB
import { getCard, getCardPrintings, getCardPrices, getPrintingParent } from "@/lib/queries";
import CardPrintingsAndPrices from "@/components/CardPrintingsAndPrices";
import CardActions from "@/components/CardActions";
import WatchlistButton from "@/components/WatchlistButton";
// Magic
import { fetchMagicCatalog, findMagicCard } from "@/lib/magic";
import { getMagicCardPrices, priceMagicReadsEnabled, type MagicRetailerPrice } from "@/lib/magic-prices";
import MagicPriceTable from "@/components/MagicPriceTable";
// Pokemon
import { fetchPokemonCatalog, findPokemonCard } from "@/lib/pokemon";
import { getPokemonCardPrices, pricePokemonReadsEnabled, type PokemonRetailerPrice } from "@/lib/pokemon-prices";
import PokemonPriceTable from "@/components/PokemonPriceTable";
// Riftbound
import { fetchRiftboundCatalog, findRiftboundCard } from "@/lib/riftbound";
import { getRiftboundCardPrices } from "@/lib/riftbound-prices";
import RiftboundPriceTable from "@/components/RiftboundPriceTable";

import GameCardActions from "@/components/GameCardActions";
import { Panel, GameBadge } from "../../../_components/preview-ui";
import type { GameId } from "../../../_data";

const VALID_GAMES: GameId[] = ["fab", "magic", "pokemon", "riftbound"];

type Params = { params: Promise<{ game: string; id: string }> };

/** New-design detail chrome shared across all four games. Heavy data widgets
 *  (price table, history chart, collection/alert/watchlist actions) are the
 *  real production components, so functionality is identical to the live site. */
function DetailShell({
  game,
  name,
  subtitle,
  imageUrl,
  statPills,
  priceTable,
  chart,
  actions,
  metadata,
}: {
  game: GameId;
  name: string;
  subtitle: string;
  imageUrl: string | null;
  statPills: ReactNode;
  priceTable: ReactNode;
  chart: ReactNode;
  actions: ReactNode;
  metadata?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <Link
        href={`/design-preview/cards?game=${game}`}
        className="mb-6 inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-gray-400 transition hover:text-emerald-300"
      >
        ← Back to browse
      </Link>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_1fr_300px]">
        {/* LEFT — image + stat pills */}
        <div className="space-y-4 lg:sticky lg:top-28 lg:self-start">
          <Panel className="p-3">
            <CardImage src={imageUrl} alt={name} width={300} height={420} className="w-full rounded-md" priority />
          </Panel>
          {statPills}
        </div>

        {/* CENTER — header + prices + chart */}
        <div className="min-w-0 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <GameBadge gameId={game} />
              <h1 className="text-3xl font-black uppercase leading-none tracking-normal text-white sm:text-4xl">{name}</h1>
            </div>
            <p className="mt-2 text-sm font-bold text-gray-500">{subtitle}</p>
          </div>

          <Panel>
            <h2 className="mb-4 text-xs font-black uppercase tracking-[0.22em] text-emerald-300">Price Comparison</h2>
            {priceTable}
          </Panel>

          <Panel>
            <h2 className="mb-4 text-xs font-black uppercase tracking-[0.22em] text-emerald-300">Price History</h2>
            {chart}
          </Panel>
        </div>

        {/* RIGHT — actions + metadata */}
        <div className="space-y-4">
          <Panel>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Track this card</h2>
            <LoggedInGate
              fallback={
                <Link
                  href="/design-preview/auth"
                  className="flex items-center justify-center gap-1.5 rounded-lg border-2 border-white/10 bg-[#060a12] px-3 py-2.5 text-sm font-black uppercase tracking-wide text-gray-400 transition hover:border-emerald-400/50 hover:text-white"
                >
                  Sign in to track collection &amp; alerts
                </Link>
              }
            >
              {actions}
            </LoggedInGate>
          </Panel>
          {metadata}
        </div>
      </div>
    </div>
  );
}

function StatPills({ items }: { items: Array<[string, string | number | null | undefined]> }) {
  const visible = items.filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (visible.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {visible.map(([label, value]) => (
        <span key={label} className="rounded-md border-2 border-white/10 bg-[#060a12] px-2.5 py-1.5 text-xs font-bold text-gray-300">
          <span className="text-gray-500">{label}:</span> {String(value)}
        </span>
      ))}
    </div>
  );
}

function MetaPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel>
      <h3 className="mb-2 text-xs font-black uppercase tracking-[0.22em] text-gray-500">{title}</h3>
      {children}
    </Panel>
  );
}

export default async function PreviewCardDetailPage({ params }: Params) {
  const { game: rawGame, id: rawId } = await params;
  if (!VALID_GAMES.includes(rawGame as GameId)) notFound();
  const game = rawGame as GameId;
  const id = decodeURIComponent(rawId);

  if (game === "fab") {
    let card = await getCard(id);
    let preSelectedPrintingId: string | undefined;
    let urlPrintingId: string | undefined;
    if (!card) {
      const parentId = await getPrintingParent(id);
      if (parentId) {
        card = await getCard(parentId);
        preSelectedPrintingId = id;
        urlPrintingId = id;
      }
    }
    if (!card) notFound();

    const [printings, prices] = await Promise.all([
      getCardPrintings(card.unique_id),
      getCardPrices(card.unique_id, false),
    ]);
    const inStockPrices = prices.filter((p) => p.in_stock);
    if (preSelectedPrintingId) {
      const hasInStock = inStockPrices.some((p) => p.printing_unique_id === preSelectedPrintingId);
      if (!hasInStock && inStockPrices.length > 0) preSelectedPrintingId = inStockPrices[0].printing_unique_id;
    }
    const urlPrinting = urlPrintingId ? printings.find((p) => p.unique_id === urlPrintingId) : null;
    const displayImageUrl = urlPrinting?.image_url || card.image_url;
    const lowestNMPrice = prices
      .filter((p) => p.in_stock && p.condition === "NM")
      .reduce<number | null>((min, p) => (min === null || p.price_cad < min ? p.price_cad : min), null);

    return (
      <DetailShell
        game="fab"
        name={card.name}
        subtitle={card.type_text || "Flesh and Blood card"}
        imageUrl={displayImageUrl}
        statPills={
          <StatPills
            items={[
              ["Pitch", card.pitch],
              ["Cost", card.cost],
              ["Power", card.power],
              ["Defense", card.defense],
              ["Health", card.health],
            ]}
          />
        }
        priceTable={<CardPrintingsAndPrices printings={printings} prices={prices} initialPrintingId={preSelectedPrintingId} />}
        chart={<LazyFabPriceChart cardUniqueId={card.unique_id} />}
        actions={
          <div className="space-y-2">
            <WatchlistButton cardUniqueId={card.unique_id} cardName={card.name} imageUrl={displayImageUrl} priceAtAdd={lowestNMPrice} variant="pill" />
            <CardActions printings={printings} cardUniqueId={card.unique_id} cardName={card.name} imageUrl={displayImageUrl} currentNMPrice={lowestNMPrice} />
          </div>
        }
        metadata={
          card.functional_text_plain ? (
            <MetaPanel title="Card Text">
              <p className="whitespace-pre-wrap text-sm text-gray-300">{card.functional_text_plain}</p>
            </MetaPanel>
          ) : undefined
        }
      />
    );
  }

  if (game === "magic") {
    const catalog = await fetchMagicCatalog();
    const card = findMagicCard(catalog, id);
    if (!card) notFound();
    const prices = priceMagicReadsEnabled() ? await getMagicCardPrices(card.id) : ([] as MagicRetailerPrice[]);
    const inStock = prices.filter((p) => p.in_stock);
    const lowestPrice = inStock.length ? Math.min(...inStock.map((p) => p.price_cad)) : null;

    return (
      <DetailShell
        game="magic"
        name={card.name}
        subtitle={card.typeLine || "Magic card"}
        imageUrl={card.imageUrl ?? null}
        statPills={
          <StatPills items={[["Rarity", card.rarity], ["Mana Value", card.cmc], ["Set", card.setCode], ["#", card.collectorNumber]]} />
        }
        priceTable={<MagicPriceTable prices={prices} />}
        chart={<LazyMagicPriceChart cardId={card.id} setId={card.setCode} />}
        actions={
          <GameCardActions game="magic" cardIdExternal={card.id} cardName={card.name} imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice} accentClass="bg-sky-600 hover:bg-sky-700" />
        }
        metadata={
          card.setName ? (
            <MetaPanel title="Set">
              <p className="text-sm text-gray-300">{card.setName} {card.setCode ? `(${card.setCode})` : ""}</p>
            </MetaPanel>
          ) : undefined
        }
      />
    );
  }

  if (game === "pokemon") {
    const catalog = await fetchPokemonCatalog();
    const card = findPokemonCard(catalog, id);
    if (!card) notFound();
    const prices = pricePokemonReadsEnabled() ? await getPokemonCardPrices(card.id) : ([] as PokemonRetailerPrice[]);
    const inStock = prices.filter((p) => p.in_stock);
    const lowestPrice = inStock.length ? Math.min(...inStock.map((p) => p.price_cad)) : null;

    return (
      <DetailShell
        game="pokemon"
        name={card.name}
        subtitle={card.supertype || "Pokémon card"}
        imageUrl={card.imageUrl ?? null}
        statPills={
          <StatPills items={[["Rarity", card.rarity], ["HP", card.hp], ["Set", card.setName], ["#", card.localId]]} />
        }
        priceTable={<PokemonPriceTable prices={prices} />}
        chart={<LazyPokemonPriceChart cardId={card.id} setId={card.setId} />}
        actions={
          <GameCardActions game="pokemon" cardIdExternal={card.id} cardName={card.name} imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice} accentClass="bg-amber-600 hover:bg-amber-700" />
        }
        metadata={
          card.setName ? (
            <MetaPanel title="Set">
              <p className="text-sm text-gray-300">{card.setName}{card.series ? ` · ${card.series}` : ""}</p>
            </MetaPanel>
          ) : undefined
        }
      />
    );
  }

  // riftbound
  const catalog = await fetchRiftboundCatalog();
  const card = findRiftboundCard(catalog, id);
  if (!card) notFound();
  const prices = await getRiftboundCardPrices(card.riftboundId);
  const inStock = prices.filter((p) => p.in_stock);
  const lowestPrice = inStock.length ? Math.min(...inStock.map((p) => p.price_cad)) : null;

  return (
    <DetailShell
      game="riftbound"
      name={card.name}
      subtitle={[card.supertype, card.type].filter(Boolean).join(" ") || "Riftbound card"}
      imageUrl={card.imageUrl ?? null}
      statPills={
        <StatPills items={[["Energy", card.energy], ["Might", card.might], ["Power", card.power], ["Rarity", card.rarity]]} />
      }
      priceTable={<RiftboundPriceTable prices={prices} card={card} />}
      chart={<LazyRiftboundPriceChart riftboundId={card.riftboundId} />}
      actions={
        <GameCardActions game="riftbound" cardIdExternal={card.riftboundId} cardName={card.name} imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice} accentClass="bg-purple-600 hover:bg-purple-700" />
      }
      metadata={
        card.text ? (
          <MetaPanel title="Card Text">
            <p className="whitespace-pre-wrap text-sm text-gray-300">{card.text}</p>
          </MetaPanel>
        ) : undefined
      }
    />
  );
}
