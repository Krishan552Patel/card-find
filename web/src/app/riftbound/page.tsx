import type { Metadata } from "next";
import { Suspense } from "react";
import RiftboundBrowser from "@/components/RiftboundBrowser";
import RiftboundScraperStatus from "@/components/RiftboundScraperStatus";
import { fetchRiftboundContentSummary } from "@/lib/riftbound";


export const metadata: Metadata = {
  title: "Riftbound card prices",
  description: "Browse Riftbound cards and compare prices across Canadian stores.",
};

// ISR: the unfiltered `/riftbound` URL becomes cacheable. Filtered URLs
// (`?set=…`) still render dynamically due to searchParams.
export const revalidate = 3600;

export default async function RiftboundPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  const params = await searchParams;
  const query = params.q;
  const content = await fetchRiftboundContentSummary();

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-white sm:text-4xl">
            {query ? `Riftbound results for "${query}"` : "Riftbound Card Database"}
          </h1>
          <div className="mt-2">
            <RiftboundScraperStatus />
          </div>
        </div>
      </div>

      {content.canUseMockData && (
        <section className="mb-6 rounded-lg border-2 border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          RiftCodex did not return usable data. The public page is still available, but card
          search will be empty until the catalog endpoint is reachable again.
        </section>
      )}

      <Suspense fallback={<div className="rounded-lg border border-border-default bg-panel p-6 text-sm font-bold text-gray-400">Loading Riftbound cards...</div>}>
        <RiftboundBrowser
          apiPath="/api/riftbound/cards"
          basePath="/riftbound"
          cardBasePath="/riftbound/cards"
          includeToken={false}
          priceLabel="No NM stock"
        />
      </Suspense>
    </div>
  );
}
