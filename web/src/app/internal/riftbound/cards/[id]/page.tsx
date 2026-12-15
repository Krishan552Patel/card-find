import Link from "next/link";
import { notFound } from "next/navigation";
import CardImage from "@/components/CardImage";
import RiftboundPriceChart from "@/components/RiftboundPriceChart";
import RiftboundPriceTable from "@/components/RiftboundPriceTable";
import {
  fetchRiftboundCatalog,
  findRelatedRiftboundCards,
  findRiftboundCard,
  getRiftboundLabAccess,
  type RiftboundCatalogCard,
} from "@/lib/riftbound";
import {
  getRiftboundCardPrices,
} from "@/lib/riftbound-prices";
import { fetchRiftboundCardHistory } from "@/lib/data/fetch-prices";

export const dynamic = "force-dynamic";

interface RiftboundCardDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}

export default async function RiftboundCardDetailPage({
  params,
  searchParams,
}: RiftboundCardDetailPageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const access = getRiftboundLabAccess(query.token);

  if (!access.authorized) notFound();

  const catalog = await fetchRiftboundCatalog();
  const card = findRiftboundCard(catalog, id);

  if (!card) notFound();

  const [prices, priceHistory] = await Promise.all([
    getRiftboundCardPrices(card.riftboundId),
    fetchRiftboundCardHistory(card.riftboundId),
  ]);
  const relatedCards = findRelatedRiftboundCards(catalog, card);
  const backHref = buildRiftboundHref(query.token);
  const setHref = card.setId ? buildRiftboundHref(query.token, { set: card.setId }) : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6">
        <Link href={backHref} className="text-sm text-purple-400 transition hover:text-purple-300">
          Back to Riftbound cards
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[300px_1fr_280px]">
        <div className="lg:sticky lg:top-20 lg:self-start">
          <CardImage
            src={card.imageUrl}
            alt={card.name}
            width={300}
            height={420}
            className="w-full rounded-lg"
          />

          <div className="mt-4 flex flex-wrap gap-2">
            {card.energy !== null && <StatPill label="Energy" value={String(card.energy)} />}
            {card.might !== null && <StatPill label="Might" value={String(card.might)} />}
            {card.power !== null && <StatPill label="Power" value={String(card.power)} />}
            {card.rarity && <StatPill label="Rarity" value={card.rarity} />}
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-6 lg:hidden">
            <CardHeader card={card} setHref={setHref} />
          </div>

          <section className="mb-8 rounded-lg border border-gray-800 bg-gray-900 p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">Printings & Price Comparison</h2>
              <span className="rounded bg-gray-800 px-2 py-1 text-xs text-gray-500">
                Riftbound retailer feeds
              </span>
            </div>

            <RiftboundPriceTable prices={prices} card={card} />
          </section>

          <section className="mb-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">Price History</h2>
              <span className="text-xs text-gray-500">R2 history, Oracle current prices</span>
            </div>
            <div className="rounded-lg border border-gray-800 bg-gray-900 p-6 text-sm text-gray-400">
              <RiftboundPriceChart
                riftboundId={card.riftboundId}
                token={query.token ?? ""}
                initialData={priceHistory}
              />
            </div>
          </section>

          {relatedCards.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-4 text-xl font-bold">Related Printings</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {relatedCards.map((related) => (
                  <Link
                    key={related.id}
                    href={buildRiftboundCardHref(related, query.token)}
                    prefetch={false}
                    className="rounded-lg border border-gray-800 bg-gray-900 p-3 transition hover:border-gray-600"
                  >
                    <p className="font-medium text-white">{related.name}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {[related.setName ?? related.setId, related.riftboundId].filter(Boolean).join(" - ")}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside>
          <div className="mb-6 hidden lg:block">
            <CardHeader card={card} setHref={setHref} />
          </div>

          {card.text && (
            <section className="mb-4 rounded-lg border border-gray-800 bg-gray-900 p-4">
              <h2 className="mb-2 text-sm font-semibold text-gray-400">
                Card Text
              </h2>
              <p className="whitespace-pre-wrap text-sm text-gray-300">{card.text}</p>
              {card.flavorText && (
                <p className="mt-3 border-t border-gray-800 pt-3 text-sm italic text-gray-500">
                  {card.flavorText}
                </p>
              )}
            </section>
          )}

          <MetadataSection title="Domains" values={card.domains} token={query.token} filterKey="domain" />
          <MetadataSection title="Tags" values={card.tags} token={query.token} filterKey="tag" />

          <section className="mb-4">
            <h2 className="mb-2 text-sm font-semibold text-gray-400">
              Details
            </h2>
            <div className="space-y-2 text-sm">
              <DetailRow label="Riftbound ID" value={card.riftboundId} />
              <DetailRow label="Collector" value={card.collectorNumber ? `#${card.collectorNumber}` : null} />
              <DetailRow label="RiftCodex ID" value={card.id} />
              <DetailRow label="TCGplayer ID" value={card.tcgplayerId} />
              <DetailRow label="Artist" value={card.artist} />
              <DetailRow label="Updated" value={card.updatedOn?.slice(0, 10) ?? null} />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function CardHeader({
  card,
  setHref,
}: {
  card: RiftboundCatalogCard;
  setHref: string | null;
}) {
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold text-white">{card.name}</h1>
      <p className="text-sm text-gray-400">
        {[card.supertype, card.type].filter(Boolean).join(" ") || "Riftbound card"}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {setHref ? (
          <Link
            href={setHref}
            className="rounded bg-gray-800 px-2 py-1 text-xs text-purple-400 transition hover:text-purple-300"
          >
            {card.setName ?? card.setId}
          </Link>
        ) : null}
        {card.rarity && <span className="rounded bg-gray-800 px-2 py-1 text-xs text-gray-300">{card.rarity}</span>}
        {card.type && <span className="rounded bg-gray-800 px-2 py-1 text-xs text-gray-300">{card.type}</span>}
      </div>
    </>
  );
}

function MetadataSection({
  title,
  values,
  token,
  filterKey,
}: {
  title: string;
  values: string[];
  token?: string;
  filterKey: "domain" | "tag";
}) {
  if (values.length === 0) return null;

  return (
    <section className="mb-4">
      <h2 className="mb-2 text-sm font-semibold text-gray-400">
        {title}
      </h2>
      <div className="flex flex-wrap gap-2">
        {values.map((value) => (
          <Link
            key={value}
            href={buildRiftboundHref(token, { [filterKey]: value })}
            className="rounded bg-gray-800 px-2 py-1 text-xs text-purple-400 transition hover:text-purple-300"
          >
            {value}
          </Link>
        ))}
      </div>
    </section>
  );
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;

  return (
    <div className="flex justify-between gap-3 border-b border-gray-800 pb-2">
      <span className="text-gray-500">{label}</span>
      <span className="break-all text-right text-gray-300">{value}</span>
    </div>
  );
}

function StatPill({ label, value }: { label: string; value: string }) {
  return (
    <span className="rounded bg-gray-800 px-2 py-1 text-xs text-gray-300">
      {label}: {value}
    </span>
  );
}

function buildRiftboundCardHref(card: RiftboundCatalogCard, token?: string) {
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  const query = params.toString();
  return `/internal/riftbound/cards/${encodeURIComponent(card.riftboundId)}${query ? `?${query}` : ""}`;
}

function buildRiftboundHref(token?: string, filters: Record<string, string | null | undefined> = {}) {
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return `/internal/riftbound${query ? `?${query}` : ""}`;
}
