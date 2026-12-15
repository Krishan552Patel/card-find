import { notFound } from "next/navigation";
import RiftboundBrowser from "@/components/RiftboundBrowser";
import RiftboundTrendingPanel from "@/components/RiftboundTrendingPanel";
import {
  fetchRiftboundContentSummary,
  getRiftboundLabAccess,
} from "@/lib/riftbound";

export const dynamic = "force-dynamic";

interface RiftboundLabPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function RiftboundLabPage({ searchParams }: RiftboundLabPageProps) {
  const params = await searchParams;
  const access = getRiftboundLabAccess(params.token);

  if (!access.authorized) notFound();

  const content = await fetchRiftboundContentSummary();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-red-300">
            Internal Lab
          </span>
          <span
            className={`rounded border px-2 py-1 text-xs ${
              content.ok
                ? "border-accent-teal/30 bg-accent-teal/10 text-tint-teal"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            }`}
          >
            {content.ok ? "RiftCodex connected" : "RiftCodex needs attention"}
          </span>
          <span className="rounded border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-gray-300">
            {content.cardCount.toLocaleString()} cards
          </span>
          <span className="rounded border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-gray-300">
            {content.setCount.toLocaleString()} sets
          </span>
        </div>

        <h1 className="text-3xl font-bold text-white">Riftbound Card Database</h1>
      </div>

      {access.mode === "dev-open" && (
        <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          Local dev is open because <code>RIFTBOUND_LAB_SECRET</code> is not set. Add that
          env var before deploying this page anywhere public.
        </div>
      )}

      {content.canUseMockData && (
        <section className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          <h2 className="mb-2 font-semibold text-amber-200">Fallback Path</h2>
          <p>
            The documented RiftCodex API did not return usable data. Keep the lab
            private and use a small local mock file that matches the RiftCodex
            card and set schema until the API is reachable again.
          </p>
        </section>
      )}

      <RiftboundBrowser />
      <RiftboundTrendingPanel token={params.token ?? ""} />

      <details className="mt-8 rounded-lg border border-gray-800 bg-gray-900 p-4 text-sm">
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-gray-400">
          Staging Source
        </summary>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-gray-500">Endpoint</dt>
            <dd className="break-all font-mono text-gray-200">{content.endpoint}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Status</dt>
            <dd className={content.ok ? "text-tint-teal" : "text-amber-300"}>
              {content.status ?? "not requested"}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500">Docs</dt>
            <dd>
              <a
                className="text-blue-300 underline-offset-4 hover:underline"
                href={content.docsUrl}
                rel="noreferrer"
                target="_blank"
              >
                RiftCodex API reference
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-gray-500">Source</dt>
            <dd className="text-gray-300">{content.source}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-gray-500">Message</dt>
            <dd className={content.ok ? "text-gray-300" : "text-amber-200"}>
              {content.message ?? "Content fetched and summarized."}
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}
