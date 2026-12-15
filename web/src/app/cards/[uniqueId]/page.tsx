import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  getCard,
  getCardPrintings,
  getCardPrices,
  getPrintingParent,
} from "@/lib/queries";
import CardImage from "@/components/CardImage";
import JsonLd from "@/components/JsonLd";
import RecordCardView from "@/components/RecordCardView";
import { ColorBadge, LegalBadge, PitchDot } from "@/components/Badge";
import { LazyFabPriceChart } from "@/components/LazyPriceCharts";
import CardPrintingsAndPrices from "@/components/CardPrintingsAndPrices";
import { formatPrice } from "@/lib/utils";
import FabOtherPrintings from "@/components/FabOtherPrintings";
import WatchlistButton from "@/components/WatchlistButton";
import CardActions from "@/components/CardActions";
import LoggedInGate from "@/components/LoggedInGate";
import PriceFreshnessStatus from "@/components/PriceFreshnessStatus";
import { cardPageTitle } from "@/lib/card-meta";

// ISR: cache each card detail page for 1h. The scraper runs 2-4x/day,
// so 1h staleness is acceptable. Switching off force-dynamic means cached
// pages are served from the CDN instead of running the full Oracle round-trip
// on every request.
export const revalidate = 3600;

// Required for `revalidate` to actually engage on a dynamic-segment route:
// without generateStaticParams, Next renders the page per-request
// (cache-control: no-store) and every visit pays the full Oracle round-trip.
// An empty list = prerender nothing at build time, but render-once-and-cache
// each visited card on demand.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ uniqueId: string }>;
}): Promise<Metadata> {
  const { uniqueId } = await params;
  let card = await getCard(uniqueId);
  if (!card) {
    const parentId = await getPrintingParent(uniqueId);
    if (parentId) card = await getCard(parentId);
  }
  if (!card) return { title: "Card not found" };

  const description = `${card.name}${card.type_text ? ` — ${card.type_text}` : ""}. Compare Flesh and Blood prices across Canadian stores, in CA$.`;
  return {
    title: cardPageTitle(card.name),
    description,
    // Printing URLs (/cards/<printingId>, linked from trending and "Other
    // printings") render the same card; point search engines at one page.
    alternates: { canonical: `/cards/${card.unique_id}` },
    openGraph: {
      title: `${card.name} · Card Find`,
      description,
      images: card.image_url ? [{ url: card.image_url, alt: card.name }] : undefined,
      type: "website",
    },
    twitter: {
      card: card.image_url ? "summary_large_image" : "summary",
      title: card.name,
      description,
    },
  };
}

export default async function CardDetailPage({
  params,
}: {
  params: Promise<{ uniqueId: string }>;
}) {
  const { uniqueId } = await params;

  // 1. Try to find the card directly
  let card = await getCard(uniqueId);
  let preSelectedPrintingId: string | undefined;
  // Tracks the printing the URL actually points to — used for the display image.
  // preSelectedPrintingId may be overridden to an in-stock printing for the price
  // table, but we always want to show the image the user explicitly navigated to.
  let urlPrintingId: string | undefined;

  // 2. If not found, check if it's a printing ID
  if (!card) {
    const parentId = await getPrintingParent(uniqueId);
    if (parentId) {
      card = await getCard(parentId);
      preSelectedPrintingId = uniqueId;
      urlPrintingId = uniqueId;
    }
  }

  // 3. If still not found, 404
  if (!card) notFound();

  // 4. Fetch related data in parallel. We no longer call auth() here — the
  //    page is ISR-cached and the logged-in branch resolves client-side via
  //    <LoggedInGate>, so the same HTML can serve every visitor.
  const [printings, prices] = await Promise.all([
    getCardPrintings(card.unique_id),
    getCardPrices(card.unique_id, false), // false = include out of stock
  ]);

  // If a specific printing was requested but has no in-stock prices,
  // override preSelectedPrintingId for the price table (but keep urlPrintingId
  // pointing at the original so the image stays correct).
  const inStockPrices = prices.filter((p) => p.in_stock);
  if (preSelectedPrintingId) {
    const hasInStockForSelected = inStockPrices.some(
      (p) => p.printing_unique_id === preSelectedPrintingId
    );
    if (!hasInStockForSelected && inStockPrices.length > 0) {
      // Redirect price table to first in-stock printing, but image stays on URL printing
      preSelectedPrintingId = inStockPrices[0].printing_unique_id;
    }
  }

  // Resolve the image: prefer the URL-requested printing's image, fall back to card default
  const urlPrinting = urlPrintingId
    ? printings.find((p) => p.unique_id === urlPrintingId)
    : null;
  const displayImageUrl = urlPrinting?.image_url || card.image_url;

  // Lowest NM in-stock price (for watchlist snapshot + alert)
  const lowestNMPrice = prices
    .filter((p) => p.in_stock && p.condition === "NM")
    .reduce<number | null>((min, p) => (min === null || p.price_cad < min ? p.price_cad : min), null);

  // Extract unique artists from all printings. The `?? []` guards are for
  // stale Redis entries cached by an older deploy whose shape predates a
  // field — a missing array here must degrade, not crash the whole page.
  const artists = Array.from(
    new Set(printings.flatMap((p) => p.artists ?? []).filter(Boolean))
  );
  const cardKeywords = card.card_keywords ?? [];

  // Extract unique sets from printings for quick links
  const sets = Array.from(
    new Map(
      printings
        .filter((p) => p.set_name && p.set_id)
        .map((p) => [p.set_id, { code: p.set_id, name: p.set_name! }])
    ).values()
  );

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: card.name,
    category: "Trading Card Game",
    brand: { "@type": "Brand", name: "Flesh and Blood" },
    ...(displayImageUrl ? { image: displayImageUrl } : {}),
    ...(lowestNMPrice !== null
      ? {
          offers: {
            "@type": "Offer",
            price: lowestNMPrice.toFixed(2),
            priceCurrency: "CAD",
            availability: "https://schema.org/InStock",
          },
        }
      : {}),
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <JsonLd data={jsonLd} />
      <RecordCardView game="fab" href={`/cards/${card.unique_id}`} name={card.name} imageUrl={displayImageUrl} />
      {/* 3-column layout: Image | Prices | Metadata */}
      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr_280px] gap-8">
        {/* LEFT COLUMN — Card Image + Stats (sticky on desktop) */}
        <div className="lg:sticky lg:top-20 lg:self-start">
          <CardImage
            src={displayImageUrl}
            alt={card.name}
            width={300}
            height={420}
            className="w-full rounded-lg border border-border-default"
            priority
          />

          {/* Stat pills */}
          <div className="flex flex-wrap gap-2 mt-4">
            <PitchDot pitch={card.pitch} />
            <ColorBadge color={card.color} />
            {card.pitch !== null && card.pitch !== "" && (
              <StatPill label="Pitch" value={card.pitch} />
            )}
            {card.cost !== null && card.cost !== "" && (
              <StatPill label="Cost" value={card.cost} />
            )}
            {card.power !== null && card.power !== "" && (
              <StatPill label="Power" value={card.power} />
            )}
            {card.defense !== null && card.defense !== "" && (
              <StatPill label="Defense" value={card.defense} />
            )}
            {card.health !== null && card.health !== "" && (
              <StatPill label="Health" value={card.health} />
            )}
            {card.intelligence !== null && card.intelligence !== "" && (
              <StatPill label="Intelligence" value={card.intelligence} />
            )}
          </div>
        </div>

        {/* CENTER COLUMN — Printings + Prices + Chart */}
        <div className="min-w-0">
          {/* Card name + cheapest NM price at the top of the middle column on
              every screen (it used to sit in the right column on desktop). */}
          <div className="mb-6">
            <h1 className="font-display text-3xl font-bold tracking-[-1px] text-white lg:text-[44px] lg:leading-[1.05]">{card.name}</h1>
            {card.type_text && <p className="mt-1 text-text-secondary">{card.type_text}</p>}
            {lowestNMPrice !== null && (
              <p className="mt-3 text-sm text-text-secondary">
                From{" "}
                <span className="font-display text-2xl font-bold text-accent-teal">{formatPrice(lowestNMPrice)}</span>{" "}
                Near Mint
              </p>
            )}
          </div>

          {/* Printings + Price Comparison (click a printing row to filter prices) */}
          <CardPrintingsAndPrices
            printings={printings}
            prices={prices}
            initialPrintingId={preSelectedPrintingId}
          />

          {/* Price History Chart */}
          <section className="mb-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-white">Price History</h2>
              <PriceFreshnessStatus />
            </div>
            <div className="rounded-lg border border-border-default bg-panel p-4">
              <LazyFabPriceChart cardUniqueId={card.unique_id} />
            </div>
          </section>

          {/* Other printings of the same card (trial — mirrors Magic/Pokemon) */}
          <FabOtherPrintings printings={printings} cardName={card.name} currentPrintingId={urlPrintingId} />
        </div>

        {/* RIGHT COLUMN — Metadata */}
        <div>
          {/* Desktop: watchlist + action buttons (the name is in the middle column) */}
          <div className="hidden lg:block mb-6">
            <div>
              <WatchlistButton
                cardUniqueId={card.unique_id}
                cardName={card.name}
                imageUrl={displayImageUrl}
                priceAtAdd={lowestNMPrice}
                variant="pill"
              />
            </div>
            {/* Collection + Alert actions — logged-in users only (gate is client-side so the page stays ISR-cacheable) */}
            <LoggedInGate
              fallback={
                <div className="mt-2">
                  <Link
                    href="/login"
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-medium text-gray-400 transition hover:border-white/30 hover:text-white"
                  >
                    Login to track collection &amp; alerts
                  </Link>
                </div>
              }
            >
              <CardActions
                printings={printings}
                cardUniqueId={card.unique_id}
                cardName={card.name}
                imageUrl={displayImageUrl}
                currentNMPrice={lowestNMPrice}
              />
            </LoggedInGate>
          </div>

          {/* Mobile: Watchlist + action buttons */}
          <div className="lg:hidden mb-4 space-y-2">
            <WatchlistButton
              cardUniqueId={card.unique_id}
              cardName={card.name}
              imageUrl={displayImageUrl}
              priceAtAdd={lowestNMPrice}
              variant="pill"
            />
            <LoggedInGate
              fallback={
                <Link
                  href="/login"
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-default bg-control px-3 py-2 text-sm font-medium text-gray-400 transition hover:border-white/30 hover:text-white"
                >
                  Login to track collection &amp; alerts
                </Link>
              }
            >
              <CardActions
                printings={printings}
                cardUniqueId={card.unique_id}
                cardName={card.name}
                imageUrl={displayImageUrl}
                currentNMPrice={lowestNMPrice}
              />
            </LoggedInGate>
          </div>

          {/* Card Text */}
          {card.functional_text_plain && (
            <div className="mb-4 rounded-lg border border-border-default bg-panel p-4">
              <p className="text-sm text-gray-300 whitespace-pre-wrap">
                {card.functional_text_plain}
              </p>
            </div>
          )}

          {/* Legality */}
          <div className="mb-4">
            <h3 className="mb-2 text-[10px] font-bold text-gray-500">
              Legality
            </h3>
            <div className="flex flex-wrap gap-2">
              <LegalBadge label="Blitz" legal={!!card.blitz_legal} />
              <LegalBadge label="CC" legal={!!card.cc_legal} />
              <LegalBadge label="Commoner" legal={!!card.commoner_legal} />
              <LegalBadge label="LL" legal={!!card.ll_legal} />
            </div>
          </div>

          {/* Keywords */}
          {cardKeywords.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">
                Keywords
              </h3>
              <div className="flex flex-wrap gap-2">
                {cardKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded bg-white/5 px-2 py-1 text-xs text-gray-300"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Sets */}
          {sets.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">
                Sets
              </h3>
              <div className="flex flex-wrap gap-2">
                {sets.map((s) => (
                  <Link
                    key={s.code}
                    href={`/cards?set=${s.code}`}
                    className="rounded bg-white/5 px-2 py-1 text-xs font-bold text-tint-teal transition hover:text-tint-teal"
                  >
                    {s.name}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Artist Credits */}
          {artists.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">
                {artists.length === 1 ? "Artist" : "Artists"}
              </h3>
              <div className="flex flex-wrap gap-2">
                {artists.map((artist) => (
                  <span key={artist} className="text-sm text-gray-300">
                    {artist}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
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
