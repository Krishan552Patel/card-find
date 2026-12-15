import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CardImage from "@/components/CardImage";
import GameCardActions from "@/components/GameCardActions";
import JsonLd from "@/components/JsonLd";
import RecordCardView from "@/components/RecordCardView";
import LoggedInGate from "@/components/LoggedInGate";
import { LazyPokemonPriceChart } from "@/components/LazyPriceCharts";
import PokemonPriceTable from "@/components/PokemonPriceTable";
import TcgplayerListings from "@/components/TcgplayerListings";
import { coverageBySlug, getRetailerCoverage } from "@/lib/scrape-status";
import { buildPokemonTcgplayerRows, getPokemonTcgplayerPrices } from "@/lib/tcgplayer-prices";
import {
  fetchPokemonCatalog,
  fetchTcgdexCardLive,
  findPokemonCard,
  findRelatedPokemonPrintings,
  type PokemonCatalogCard,
} from "@/lib/pokemon";
import {
  getPokemonCardPrices,
  pricePokemonReadsEnabled,
  type PokemonRetailerPrice,
} from "@/lib/pokemon-prices";
import { cardPageTitle, pokemonCardCode } from "@/lib/card-meta";

// ISR: cache each Pokémon card detail for 1h. Same rationale as the Magic/FAB
// detail pages — scraper cadence is 2-4x/day so 1h staleness is acceptable.
export const revalidate = 3600;

// Required for `revalidate` to engage on a dynamic-segment route: without
// generateStaticParams the page is rendered per-request (no-store). Empty
// list = no build-time prerender, render-once-and-cache on demand.
export async function generateStaticParams() {
  return [];
}

interface PokemonCardPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PokemonCardPageProps): Promise<Metadata> {
  const { id } = await params;
  const catalog = await fetchPokemonCatalog();
  const card = findPokemonCard(catalog, id);
  if (!card) return { title: "Card not found" };

  const detail = [card.supertype, card.setName && `${card.setName} (#${card.localId})`]
    .filter(Boolean)
    .join(" · ");
  const description = `${card.name}${detail ? ` — ${detail}` : ""}. Compare Pokémon TCG prices across Canadian stores, in CA$.`;

  return {
    title: cardPageTitle(card.name, pokemonCardCode(card.setName, card.localId)),
    description,
    openGraph: {
      title: `${card.name} · Card Find`,
      description,
      images: card.imageUrl ? [{ url: card.imageUrl, alt: card.name }] : undefined,
      type: "website",
    },
    twitter: {
      card: card.imageUrl ? "summary_large_image" : "summary",
      title: card.name,
      description,
    },
  };
}

export default async function PokemonCardPage({ params }: PokemonCardPageProps) {
  const { id } = await params;
  const catalog = await fetchPokemonCatalog();
  const card = findPokemonCard(catalog, id);

  if (!card) notFound();

  // Pull rich data (attacks, weaknesses, legality, illustrator) live from
  // TCGdex. Cached 24 h. If TCGdex is unavailable the page still renders from
  // the snapshot, just without the rules text.
  const [live, prices, tcgPrices, coverage] = await Promise.all([
    fetchTcgdexCardLive(card.id),
    pricePokemonReadsEnabled() ? getPokemonCardPrices(card.id) : Promise.resolve([] as PokemonRetailerPrice[]),
    // TCGplayer reference prices and feed coverage are optional context: a
    // failure in either only hides its section or badge, never the page.
    getPokemonTcgplayerPrices(card.id).catch(() => []),
    getRetailerCoverage("pokemon").then(coverageBySlug).catch(() => ({})),
  ]);
  // One row per priced finish; with no price, still one row linking to TCGplayer.
  const tcgplayerRows = buildPokemonTcgplayerRows(card, tcgPrices);
  const relatedPrintings = findRelatedPokemonPrintings(catalog, card);

  const hp = live?.hp ?? card.hp;
  const rarity = live?.rarity ?? card.rarity;
  const types = (live?.types && live.types.length ? live.types : card.types) ?? [];
  const category = live?.category ?? card.supertype;

  const inStockPrices = prices.filter((p) => p.in_stock);
  const lowestPrice = inStockPrices.length
    ? Math.min(...inStockPrices.map((p) => p.price_cad))
    : null;
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: card.name,
    category: "Trading Card Game",
    brand: { "@type": "Brand", name: "Pokémon TCG" },
    ...(card.imageUrl ? { image: card.imageUrl } : {}),
    ...(lowestPrice !== null
      ? {
          offers: {
            "@type": "Offer",
            price: lowestPrice.toFixed(2),
            priceCurrency: "CAD",
            availability: "https://schema.org/InStock",
          },
        }
      : {}),
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <JsonLd data={jsonLd} />
      <RecordCardView game="pokemon" href={`/pokemon/cards/${id}`} name={card.name} imageUrl={card.imageUrl ?? null} />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[300px_1fr_280px]">
        {/* LEFT COLUMN — Card image + stat pills (sticky on desktop) */}
        <div className="lg:sticky lg:top-20 lg:self-start">
          <CardImage
            src={card.imageUrl}
            alt={card.name}
            width={300}
            height={420}
            className="w-full rounded-lg border border-border-default"
            priority
          />

          <div className="mt-4 flex flex-wrap gap-2">
            {rarity && <StatPill label="Rarity" value={rarity} />}
            {typeof hp === "number" && <StatPill label="HP" value={String(hp)} />}
            {card.setName && <StatPill label="Set" value={card.setName} />}
            {card.localId && <StatPill label="#" value={card.localId} />}
          </div>
        </div>

        {/* CENTER COLUMN — Price comparison + history + other printings */}
        <div className="min-w-0">
          {/* Mobile-only: name header */}
          {/* Name at the top of the middle column on every screen. */}
          <div className="mb-6">
            <CardHeader card={card} types={types} category={category} size="lg" />
          </div>

          {/* Mobile-only: collection + alert actions */}
          <div className="mb-4 lg:hidden">
            <LoggedInGate fallback={
              <Link href="/login" className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-medium text-gray-400 transition hover:border-white/30 hover:text-white">
                Login to track collection &amp; alerts
              </Link>
            }>
              <GameCardActions game="pokemon" cardIdExternal={card.id} cardName={card.name}
                imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice}
                accentClass="bg-primary text-primary-fg hover:bg-tint-pink" />
            </LoggedInGate>
          </div>

          {/* Price comparison */}
          <section className="mb-8">
            <h2 className="mb-4 text-xl font-bold text-white">
              Price Comparison ({prices.length} listing{prices.length !== 1 ? "s" : ""})
            </h2>
            <PokemonPriceTable prices={prices} coverage={coverage} />
            <TcgplayerListings rows={tcgplayerRows} />
          </section>

          {/* Price history chart */}
          <section className="mb-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-white">Price History</h2>
              <span className="text-xs text-gray-500">Retailer price history</span>
            </div>
            <div className="rounded-lg border border-border-default bg-panel p-4">
              <LazyPokemonPriceChart cardId={card.id} setId={card.setId} />
            </div>
          </section>

          {/* Related printings of the same card */}
          {relatedPrintings.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-4 text-xl font-bold text-white">Other Printings</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {relatedPrintings.map((related) => (
                  <Link
                    key={related.id}
                    href={`/pokemon/cards/${encodeURIComponent(related.id)}`}
                    prefetch={false}
                    className="rounded-lg border border-border-default bg-panel p-3 transition hover:-translate-y-1 hover:border-accent-teal/45"
                  >
                    <p className="font-bold text-white">{related.name}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {related.setName} · #{related.localId}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT COLUMN — name + login + card text + metadata */}
        <div>
          {/* Desktop: name + type + collection/alert actions */}
          <div className="mb-6 hidden lg:block">
            <div>
              <LoggedInGate fallback={
                <Link href="/login" className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-medium text-gray-400 transition hover:border-white/30 hover:text-white">
                  Login to track collection &amp; alerts
                </Link>
              }>
                <GameCardActions game="pokemon" cardIdExternal={card.id} cardName={card.name}
                  imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice}
                  accentClass="bg-primary text-primary-fg hover:bg-tint-pink" />
              </LoggedInGate>
            </div>
          </div>

          {/* Card text — pulled live from TCGdex */}
          {live && (
            <div className="mb-4 space-y-4 rounded-lg border border-border-default bg-panel p-4">
              {(live.stage || live.evolveFrom) && (
                <p className="text-xs text-gray-400">
                  {live.stage}
                  {live.evolveFrom ? ` · evolves from ${live.evolveFrom}` : ""}
                </p>
              )}

              {live.attacks && live.attacks.length > 0 && (
                <div className="space-y-3">
                  {live.attacks.map((attack, idx) => (
                    <div key={idx} className="border-t border-white/10 pt-3 first:border-t-0 first:pt-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-sm font-bold text-white">{attack.name}</h3>
                        {attack.damage != null && attack.damage !== "" && (
                          <span className="font-mono text-sm text-amber-300">{attack.damage}</span>
                        )}
                      </div>
                      {attack.cost && attack.cost.length > 0 && (
                        <p className="mt-0.5 text-xs text-gray-500">{attack.cost.join(" · ")}</p>
                      )}
                      {attack.effect && (
                        <p className="mt-1 whitespace-pre-wrap text-sm text-gray-300">{attack.effect}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {live.weaknesses && live.weaknesses.length > 0 && (
                <p className="text-xs text-gray-400">
                  <span className="text-gray-500">Weakness: </span>
                  {live.weaknesses.map((w) => `${w.type ?? ""} ${w.value ?? ""}`.trim()).join(", ")}
                </p>
              )}
              {live.resistances && live.resistances.length > 0 && (
                <p className="text-xs text-gray-400">
                  <span className="text-gray-500">Resistance: </span>
                  {live.resistances.map((r) => `${r.type ?? ""} ${r.value ?? ""}`.trim()).join(", ")}
                </p>
              )}
              {typeof live.retreat === "number" && (
                <p className="text-xs text-gray-400">
                  <span className="text-gray-500">Retreat cost: </span>
                  {live.retreat}
                </p>
              )}
              {live.description && (
                <p className="border-t border-white/10 pt-3 text-sm italic text-gray-500">
                  {live.description}
                </p>
              )}
            </div>
          )}

          {/* Format Legalities */}
          {live?.legal && (live.legal.standard || live.legal.expanded) && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Format Legalities</h3>
              <div className="space-y-1.5">
                {([
                  ["Standard", live.legal.standard],
                  ["Expanded", live.legal.expanded],
                ] as const).map(([label, legal]) => (
                  <div
                    key={label}
                    className={`flex items-center justify-between rounded-md border-2 px-2.5 py-1 text-xs ${
                      legal
                        ? "border-accent-teal/30 bg-accent-teal/10 text-tint-teal"
                        : "border-white/10 bg-control text-gray-500"
                    }`}
                  >
                    <span>{label}</span>
                    <span className="font-mono">{legal ? "Legal" : "Not legal"}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Set */}
          {card.setName && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Set</h3>
              <Link
                href={`/pokemon?set=${encodeURIComponent(card.setId)}`}
                className="inline-block rounded bg-white/5 px-2 py-1 text-xs font-bold text-tint-teal transition hover:text-tint-teal"
              >
                {card.setName}
                {card.series ? ` · ${card.series}` : ""}
              </Link>
            </div>
          )}

          {/* Illustrator */}
          {live?.illustrator && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Illustrator</h3>
              <p className="text-sm text-gray-300">{live.illustrator}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CardHeader({
  card,
  types,
  category,
  size,
}: {
  card: PokemonCatalogCard;
  types: string[];
  category: string | null;
  size: "lg" | "sm";
}) {
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className={size === "lg" ? "font-display text-3xl font-bold tracking-[-1px] text-white lg:text-[44px] lg:leading-[1.05]" : "text-2xl font-semibold text-white"}>{card.name}</h1>
        <TypePills types={types} />
      </div>
      <p className={`mt-1 text-gray-400 ${size === "sm" ? "text-sm" : ""}`}>
        {category || "Pokémon card"}
        {card.setName && (
          <span className="ml-3 text-sm text-gray-500">
            {card.setName} · #{card.localId}
          </span>
        )}
      </p>
    </>
  );
}

function TypePills({ types }: { types: string[] }) {
  if (types.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {types.map((type) => (
        <span
          key={type}
          className="inline-flex items-center rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-200"
        >
          {type}
        </span>
      ))}
    </div>
  );
}

function StatPill({ label, value }: { label: string; value: string }) {
  return (
    <span className="rounded bg-white/5 px-2 py-1 font-mono text-xs font-bold text-gray-200">
      {label}: {value}
    </span>
  );
}
