import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CardImage from "@/components/CardImage";
import GameCardActions from "@/components/GameCardActions";
import JsonLd from "@/components/JsonLd";
import RecordCardView from "@/components/RecordCardView";
import LoggedInGate from "@/components/LoggedInGate";
import { LazyMagicPriceChart } from "@/components/LazyPriceCharts";
import MagicPriceTable from "@/components/MagicPriceTable";
import TcgplayerListings, { type TcgplayerRow } from "@/components/TcgplayerListings";
import { coverageBySlug, getRetailerCoverage } from "@/lib/scrape-status";
import { getMagicTcgplayerPrices, tcgplayerSearchUrl } from "@/lib/tcgplayer-prices";
import {
  fetchMagicCatalog,
  fetchScryfallCardLive,
  findMagicCard,
  findRelatedMagicPrintings,
  type MagicCatalogCard,
} from "@/lib/magic";
import {
  getMagicCardPrices,
  priceMagicReadsEnabled,
  type MagicRetailerPrice,
} from "@/lib/magic-prices";
import { cardPageTitle, magicCardCode } from "@/lib/card-meta";

// ISR: cache each Magic card detail for 1h. Same rationale as the FAB/Riftbound
// detail pages — scraper cadence is 2-4x/day so 1h staleness is acceptable.
export const revalidate = 3600;

// Required for `revalidate` to engage on a dynamic-segment route: without
// generateStaticParams the page is rendered per-request (no-store). Empty
// list = no build-time prerender, render-once-and-cache on demand.
export async function generateStaticParams() {
  return [];
}

interface MagicCardPageProps {
  params: Promise<{ id: string }>;
}

const FORMAT_LABELS: Record<string, string> = {
  standard: "Standard",
  modern: "Modern",
  pioneer: "Pioneer",
  commander: "Commander",
};

const COLOR_PIP_STYLES: Record<string, string> = {
  W: "bg-yellow-100/20 text-yellow-200 border-yellow-300/40",
  U: "bg-blue-500/20 text-blue-200 border-blue-400/50",
  B: "bg-gray-700 text-gray-200 border-gray-500",
  R: "bg-red-500/20 text-red-200 border-red-400/50",
  G: "bg-green-500/20 text-green-200 border-green-400/50",
};

export async function generateMetadata({ params }: MagicCardPageProps): Promise<Metadata> {
  const { id } = await params;
  const catalog = await fetchMagicCatalog();
  const card = findMagicCard(catalog, id);
  if (!card) return { title: "Card not found" };

  const detail = [card.typeLine, card.setName && `${card.setName} (${card.setCode})`]
    .filter(Boolean)
    .join(" · ");
  const description = `${card.name}${detail ? ` — ${detail}` : ""}. Compare Magic: The Gathering prices across Canadian stores, in CA$.`;

  return {
    title: cardPageTitle(card.name, magicCardCode(card.setCode, card.collectorNumber)),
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

export default async function MagicCardPage({ params }: MagicCardPageProps) {
  const { id } = await params;
  const catalog = await fetchMagicCatalog();
  const card = findMagicCard(catalog, id);

  if (!card) notFound();

  // Pull rich data (oracle text, flavor, per-face images) live from Scryfall.
  // Cached 24 h. If Scryfall is unavailable the page still renders from the
  // snapshot, just without the rules text.
  const [live, prices, tcgPrices, coverage] = await Promise.all([
    fetchScryfallCardLive(card.id),
    priceMagicReadsEnabled() ? getMagicCardPrices(card.id) : Promise.resolve([] as MagicRetailerPrice[]),
    // A failure here only hides the TCGplayer section, never the page.
    getMagicTcgplayerPrices(card.id).catch(() => []),
    // Feed coverage only adds a "partial feed" badge; unknown shows nothing.
    getRetailerCoverage("magic").then(coverageBySlug).catch(() => ({})),
  ]);
  const tcgplayerProductUrl = card.tcgplayerId
    ? `https://www.tcgplayer.com/product/${card.tcgplayerId}`
    : tcgplayerSearchUrl(card.name);
  const tcgplayerDetail = card.setName ? `${card.setName} #${card.collectorNumber ?? ""}` : null;
  // One row per priced finish; with no price, still one row linking to TCGplayer.
  const tcgplayerRows: TcgplayerRow[] = tcgPrices.length
    ? tcgPrices.map((t) => ({
        id: t.sub_type_name,
        title: `${card.name} · ${t.sub_type_name}`,
        detail: tcgplayerDetail,
        url: t.url ?? tcgplayerProductUrl,
        marketCad: t.market_cad,
        marketUsd: t.market_usd,
        lowCad: null,
        lowUsd: null,
        priceDate: t.price_date,
      }))
    : [{
        id: card.id,
        title: card.name,
        detail: tcgplayerDetail,
        url: tcgplayerProductUrl,
        marketCad: null,
        marketUsd: null,
        lowCad: null,
        lowUsd: null,
        priceDate: null,
      }];
  const relatedPrintings = findRelatedMagicPrintings(catalog, card);

  const inStockPrices = prices.filter((p) => p.in_stock);
  const lowestPrice = inStockPrices.length
    ? Math.min(...inStockPrices.map((p) => p.price_cad))
    : null;
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: card.name,
    category: "Trading Card Game",
    brand: { "@type": "Brand", name: "Magic: The Gathering" },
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
      <RecordCardView game="magic" href={`/magic/cards/${id}`} name={card.name} imageUrl={card.imageUrl ?? null} />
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
            {card.rarity && <StatPill label="Rarity" value={capitalize(card.rarity)} />}
            {typeof card.cmc === "number" && (
              <StatPill label="Mana Value" value={String(card.cmc)} />
            )}
            {card.setCode && <StatPill label="Set" value={card.setCode} />}
            {card.collectorNumber && (
              <StatPill label="#" value={card.collectorNumber} />
            )}
          </div>
        </div>

        {/* CENTER COLUMN — Price comparison + history + other printings */}
        <div className="min-w-0">
          {/* Mobile-only: name header */}
          {/* Name at the top of the middle column on every screen. */}
          <div className="mb-6">
            <CardHeader card={card} size="lg" />
          </div>

          {/* Mobile-only: collection + alert actions */}
          <div className="mb-4 lg:hidden">
            <LoggedInGate fallback={
              <Link href="/login" className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-medium text-gray-400 transition hover:border-white/30 hover:text-white">
                Login to track collection &amp; alerts
              </Link>
            }>
              <GameCardActions game="magic" cardIdExternal={card.id} cardName={card.name}
                imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice}
                accentClass="bg-primary text-primary-fg hover:bg-tint-pink" />
            </LoggedInGate>
          </div>

          {/* Price comparison */}
          <section className="mb-8">
            <h2 className="mb-4 text-xl font-bold text-white">
              Price Comparison ({prices.length} listing{prices.length !== 1 ? "s" : ""})
            </h2>
            <MagicPriceTable prices={prices} coverage={coverage} />
            <TcgplayerListings rows={tcgplayerRows} />
          </section>

          {/* Price history chart */}
          <section className="mb-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-white">Price History</h2>
              <span className="text-xs text-gray-500">Oracle current prices</span>
            </div>
            <div className="rounded-lg border border-border-default bg-panel p-4">
              <LazyMagicPriceChart cardId={card.id} setId={card.setCode} />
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
                    href={`/magic/cards/${buildSlug(related)}`}
                    prefetch={false}
                    className="rounded-lg border border-border-default bg-panel p-3 transition hover:-translate-y-1 hover:border-accent-teal/45"
                  >
                    <p className="font-bold text-white">{related.name}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {related.setName} · #{related.collectorNumber}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT COLUMN — name + login + card text + metadata */}
        <div>
          {/* Desktop: name + type + color pips + collection/alert actions */}
          <div className="mb-6 hidden lg:block">
            <div>
              <LoggedInGate fallback={
                <Link href="/login" className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-medium text-gray-400 transition hover:border-white/30 hover:text-white">
                  Login to track collection &amp; alerts
                </Link>
              }>
                <GameCardActions game="magic" cardIdExternal={card.id} cardName={card.name}
                  imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice}
                  accentClass="bg-primary text-primary-fg hover:bg-tint-pink" />
              </LoggedInGate>
            </div>
          </div>

          {/* Card text — pulled live from Scryfall */}
          {live && (
            <div className="mb-4 rounded-lg border border-border-default bg-panel p-4">
              {live.card_faces && live.card_faces.length > 1 ? (
                <div className="space-y-5">
                  {live.card_faces.map((face, idx) => (
                    <div key={idx} className={idx > 0 ? "border-t border-white/10 pt-5" : ""}>
                      <div className="mb-2 flex items-baseline justify-between gap-3">
                        <h3 className="text-base font-bold text-white">{face.name}</h3>
                        {face.mana_cost && (
                          <span className="font-mono text-xs text-gray-400">{face.mana_cost}</span>
                        )}
                      </div>
                      {face.type_line && (
                        <p className="text-xs text-gray-400">{face.type_line}</p>
                      )}
                      {face.oracle_text && (
                        <p className="mt-2 whitespace-pre-wrap text-sm text-gray-300">
                          {face.oracle_text}
                        </p>
                      )}
                      {face.flavor_text && (
                        <p className="mt-3 border-t border-white/10 pt-3 text-sm italic text-gray-500">
                          {face.flavor_text}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {live.oracle_text && (
                    <p className="whitespace-pre-wrap text-sm text-gray-300">{live.oracle_text}</p>
                  )}
                  {live.flavor_text && (
                    <p className="mt-4 border-t border-white/10 pt-4 text-sm italic text-gray-500">
                      {live.flavor_text}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* Format Legalities */}
          {Object.keys(card.legalities).length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Format Legalities</h3>
              <div className="space-y-1.5">
                {Object.entries(FORMAT_LABELS).map(([key, label]) => {
                  const status = card.legalities[key as keyof typeof card.legalities];
                  if (!status) return null;
                  const legal = status === "legal";
                  return (
                    <div
                      key={key}
                      className={`flex items-center justify-between rounded-md border-2 px-2.5 py-1 text-xs ${
                        legal
                          ? "border-accent-teal/30 bg-accent-teal/10 text-tint-teal"
                          : "border-white/10 bg-control text-gray-500"
                      }`}
                    >
                      <span>{label}</span>
                      <span className="font-mono">{legal ? "Legal" : capitalize(status)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Set */}
          {card.setName && card.setCode && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Set</h3>
              <Link
                href={`/magic?set=${encodeURIComponent(card.setCode)}`}
                className="inline-block rounded bg-white/5 px-2 py-1 text-xs font-bold text-tint-teal transition hover:text-tint-teal"
              >
                {card.setName} ({card.setCode})
              </Link>
            </div>
          )}

          {/* Artist */}
          {card.artist && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Artist</h3>
              <p className="text-sm text-gray-300">{card.artist}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CardHeader({ card, size }: { card: MagicCatalogCard; size: "lg" | "sm" }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className={size === "lg" ? "font-display text-3xl font-bold tracking-[-1px] text-white lg:text-[44px] lg:leading-[1.05]" : "text-2xl font-semibold text-white"}>{card.name}</h1>
        <ColorPips colors={card.colors} />
      </div>
      <p className={`mt-1 text-gray-400 ${size === "sm" ? "text-sm" : ""}`}>
        {card.typeLine || "Magic card"}
        {card.manaCost && (
          <span className="ml-3 font-mono text-sm text-gray-500">{card.manaCost}</span>
        )}
      </p>
    </>
  );
}

function ColorPips({ colors }: { colors: string[] }) {
  if (colors.length === 0) return null;
  return (
    <div className="flex gap-1">
      {colors.map((symbol) => (
        <span
          key={symbol}
          className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold ${
            COLOR_PIP_STYLES[symbol] ?? "bg-gray-700 text-gray-200 border-gray-500"
          }`}
          title={symbol}
        >
          {symbol}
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

function buildSlug(card: MagicCatalogCard): string {
  if (card.setCode && card.collectorNumber) {
    return `${card.setCode.toLowerCase()}-${card.collectorNumber}`;
  }
  return card.id;
}

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}
