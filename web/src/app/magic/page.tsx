import type { Metadata } from "next";
import { Suspense } from "react";
import MagicBrowser from "@/components/MagicBrowser";
import MagicScraperStatus from "@/components/MagicScraperStatus";
import { fetchMagicContentSummary } from "@/lib/magic";


export const metadata: Metadata = {
  title: "Magic: The Gathering card prices",
  description: "Browse Magic: The Gathering cards by set and compare prices across Canadian stores.",
};

// ISR: the unfiltered `/magic` URL becomes cacheable. Filtered URLs that
// carry searchParams (`?set=…&rarity=…`) still render dynamically because
// Next.js treats searchParams reads as dynamic input.
export const revalidate = 3600;

export default async function MagicPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const params = await searchParams;
  const query = params.q;
  const content = await fetchMagicContentSummary();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white sm:text-4xl">
            {query ? `Magic results for "${query}"` : "Magic: The Gathering"}
          </h1>
          <p className="mt-1 text-sm text-gray-400">
            {content.cardCount.toLocaleString()} unique cards across{" "}
            {content.setCount.toLocaleString()} sets · Scryfall catalog
          </p>
        </div>
        <MagicScraperStatus detailed />
      </div>

      {!content.ok && (
        <section className="mb-6 rounded-lg border-2 border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          {content.message ?? "Magic catalog is temporarily unavailable."}
        </section>
      )}

      <Suspense
        fallback={
          <div className="rounded-lg border border-border-default bg-panel p-6 text-sm font-bold text-gray-400">
            Loading Magic cards...
          </div>
        }
      >
        <MagicBrowser
          apiPath="/api/magic/cards"
          basePath="/magic"
          cardBasePath="/magic/cards"
        />
      </Suspense>
    </div>
  );
}
