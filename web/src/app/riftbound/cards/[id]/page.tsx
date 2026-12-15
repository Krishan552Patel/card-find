import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import CardImage from "@/components/CardImage";
import GameCardActions from "@/components/GameCardActions";
import JsonLd from "@/components/JsonLd";
import RecordCardView from "@/components/RecordCardView";
import LoggedInGate from "@/components/LoggedInGate";
import { LazyRiftboundPriceChart } from "@/components/LazyPriceCharts";
import RiftboundPriceTable from "@/components/RiftboundPriceTable";
import {
  fetchRiftboundCatalog,
  findRelatedRiftboundCards,
  findRiftboundCard,
  type RiftboundCatalogCard,
} from "@/lib/riftbound";
import { getRiftboundCardPrices } from "@/lib/riftbound-prices";
import { cardPageTitle, riftboundCardCode } from "@/lib/card-meta";

// ISR: cache each card detail for 1h. The logged-in CTA branch resolves
// client-side via <LoggedInGate> so the same HTML serves every visitor.
export const revalidate = 3600;

// Required for `revalidate` to engage on a dynamic-segment route: without
// generateStaticParams the page is rendered per-request (no-store). Empty
// list = no build-time prerender, render-once-and-cache on demand.
export async function generateStaticParams() {
  return [];
}

interface RiftboundPublicCardPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: RiftboundPublicCardPageProps): Promise<Metadata> {
  const { id } = await params;
  const catalog = await fetchRiftboundCatalog();
  const card = findRiftboundCard(catalog, id);
  if (!card) return { title: "Card not found" };

  const detail = [
    [card.supertype, card.type].filter(Boolean).join(" "),
    card.setName ?? card.setId,
  ]
    .filter(Boolean)
    .join(" · ");
  const description = `${card.name}${detail ? ` — ${detail}` : ""}. Compare Riftbound prices across Canadian stores, in CA$.`;

  return {
    title: cardPageTitle(card.name, riftboundCardCode(card.setId, card.collectorNumber)),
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

export default async function RiftboundPublicCardPage({ params }: RiftboundPublicCardPageProps) {
  const { id } = await params;
  const catalog = await fetchRiftboundCatalog();
  const card = findRiftboundCard(catalog, id);

  if (!card) notFound();

  const prices = await getRiftboundCardPrices(card.riftboundId);
  const relatedCards = findRelatedRiftboundCards(catalog, card);
  const setHref = card.setId ? buildRiftboundHref({ set: card.setId }) : null;

  const inStockPrices = prices.filter((p) => p.in_stock);
  const lowestPrice = inStockPrices.length
    ? Math.min(...inStockPrices.map((p) => p.price_cad))
    : null;
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: card.name,
    category: "Trading Card Game",
    brand: { "@type": "Brand", name: "Riftbound" },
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
    <div className="max-w-7xl mx-auto px-4 py-8">
      <JsonLd data={jsonLd} />
      <RecordCardView game="riftbound" href={`/riftbound/cards/${card.riftboundId}`} name={card.name} imageUrl={card.imageUrl ?? null} />
      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr_280px] gap-8">
        <div className="lg:sticky lg:top-20 lg:self-start">
          <CardImage
            src={card.imageUrl}
            alt={card.name}
            width={300}
            height={420}
            className="w-full rounded-lg border border-border-default"
            priority
          />

          <div className="flex flex-wrap gap-2 mt-4">
            {card.energy !== null && <StatPill label="Energy" value={String(card.energy)} />}
            {card.might !== null && <StatPill label="Might" value={String(card.might)} />}
            {card.power !== null && <StatPill label="Power" value={String(card.power)} />}
            {card.rarity && <StatPill label="Rarity" value={card.rarity} />}
          </div>
        </div>

        <div className="min-w-0">
          {/* Name at the top of the middle column on every screen. */}
          <div className="mb-6">
            <h1 className="mb-1 font-display text-3xl font-bold tracking-[-1px] text-white lg:text-[44px] lg:leading-[1.05]">{card.name}</h1>
            <p className="text-text-secondary">
              {[card.supertype, card.type].filter(Boolean).join(" ") || "Riftbound card"}
            </p>
          </div>

          <div className="lg:hidden mb-4 space-y-2">
            <LoggedInGate fallback={
              <Link href="/login" className="flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg text-sm font-bold bg-control border border-border-default text-gray-400 hover:text-white hover:border-white/30 transition">
                Login to track collection &amp; alerts
              </Link>
            }>
              <GameCardActions game="riftbound" cardIdExternal={card.riftboundId} cardName={card.name}
                imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice} />
            </LoggedInGate>
          </div>

          <section className="mb-8">
            <h2 className="mb-4 text-xl font-bold text-white">
              Price Comparison ({prices.length} listing{prices.length !== 1 ? "s" : ""})
            </h2>
            <RiftboundPriceTable prices={prices} card={card} />
          </section>

          <section className="mb-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-white">Price History</h2>
              <span className="text-xs text-gray-500">R2 history, Oracle current prices</span>
            </div>
            <div className="rounded-lg border border-border-default bg-panel p-4">
              <LazyRiftboundPriceChart riftboundId={card.riftboundId} />
            </div>
          </section>

          {relatedCards.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-4 text-xl font-bold text-white">Related Printings</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {relatedCards.map((related) => (
                  <Link
                    key={related.id}
                    href={buildRiftboundCardHref(related)}
                    prefetch={false}
                    className="rounded-lg border border-border-default bg-panel p-3 transition hover:border-purple-500/40 hover:-translate-y-0.5"
                  >
                    <p className="font-bold text-white">{related.name}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {[related.setName ?? related.setId, related.riftboundId].filter(Boolean).join(" - ")}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        <div>
          <div className="hidden lg:block mb-6">
            <LoggedInGate fallback={
              <div className="mt-2">
                <Link href="/login" className="flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg text-sm font-bold bg-control border border-border-default text-gray-400 hover:text-white hover:border-white/30 transition">
                  Login to track collection &amp; alerts
                </Link>
              </div>
            }>
              <GameCardActions game="riftbound" cardIdExternal={card.riftboundId} cardName={card.name}
                imageUrl={card.imageUrl ?? null} currentNMPrice={lowestPrice} />
            </LoggedInGate>
          </div>

          {card.text && (
            <div className="rounded-lg border border-border-default bg-panel p-4 mb-4">
              <p className="text-sm text-gray-300 whitespace-pre-wrap">{card.text}</p>
              {card.flavorText && (
                <p className="mt-4 border-t border-white/10 pt-4 text-sm italic text-gray-500">
                  {card.flavorText}
                </p>
              )}
            </div>
          )}

          {card.domains.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Domains</h3>
              <div className="flex flex-wrap gap-2">
                {card.domains.map((value) => (
                  <Link
                    key={value}
                    href={buildRiftboundHref({ domain: value })}
                    className="bg-white/5 text-purple-300 hover:text-purple-200 text-xs px-2 py-1 rounded transition"
                  >
                    {value}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {card.tags.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Tags</h3>
              <div className="flex flex-wrap gap-2">
                {card.tags.map((value) => (
                  <span
                    key={value}
                    className="bg-white/5 text-gray-300 text-xs px-2 py-1 rounded"
                  >
                    {value}
                  </span>
                ))}
              </div>
            </div>
          )}

          {setHref && (card.setName || card.setId) && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Sets</h3>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={setHref}
                  className="bg-white/5 text-purple-300 hover:text-purple-200 text-xs px-2 py-1 rounded transition"
                >
                  {card.setName ?? card.setId}
                </Link>
              </div>
            </div>
          )}

          {card.artist && (
            <div className="mb-4">
              <h3 className="mb-2 text-[10px] font-bold text-gray-500">Artist</h3>
              <div className="flex flex-wrap gap-2">
                <span className="text-sm text-gray-300">{card.artist}</span>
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
    <span className="bg-white/5 text-gray-300 text-xs px-2 py-1 rounded font-mono">
      {label}: {value}
    </span>
  );
}

function buildRiftboundCardHref(card: RiftboundCatalogCard) {
  return `/riftbound/cards/${encodeURIComponent(card.riftboundId)}`;
}

function buildRiftboundHref(filters: Record<string, string | null | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return `/riftbound${query ? `?${query}` : ""}`;
}
