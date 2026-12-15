import type { Metadata } from "next";
import { Suspense } from "react";
import PokemonBrowser from "@/components/PokemonBrowser";
import PokemonScraperStatus from "@/components/PokemonScraperStatus";
import { fetchPokemonContentSummary } from "@/lib/pokemon";


export const metadata: Metadata = {
  title: "Pokémon TCG card prices",
  description: "Browse Pokémon TCG cards by set and compare prices across Canadian stores.",
};

// ISR: the unfiltered `/pokemon` URL becomes cacheable. Filtered URLs that
// carry searchParams (`?set=…&rarity=…`) still render dynamically because
// Next.js treats searchParams reads as dynamic input.
export const revalidate = 3600;

export default async function PokemonPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const params = await searchParams;
  const query = params.q;
  const content = await fetchPokemonContentSummary();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white sm:text-4xl">
            {query ? `Pokémon results for "${query}"` : "Pokémon TCG"}
          </h1>
          <p className="mt-1 text-sm text-gray-400">
            {content.cardCount.toLocaleString()} cards across{" "}
            {content.setCount.toLocaleString()} sets · TCGdex catalog
          </p>
        </div>
        <PokemonScraperStatus detailed />
      </div>

      {!content.ok && (
        <section className="mb-6 rounded-lg border-2 border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          {content.message ?? "Pokémon catalog is temporarily unavailable."}
        </section>
      )}

      <Suspense
        fallback={
          <div className="rounded-lg border border-border-default bg-panel p-6 text-sm font-bold text-gray-400">
            Loading Pokémon cards...
          </div>
        }
      >
        <PokemonBrowser
          apiPath="/api/pokemon/cards"
          basePath="/pokemon"
          cardBasePath="/pokemon/cards"
        />
      </Suspense>
    </div>
  );
}
