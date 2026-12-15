import Link from "next/link";
import { PageHeader } from "../../_components/preview-ui";
import { LiveAdminStoresPreview } from "../../_components/live-preview";

export default function PreviewAdminStoresPage() {
  return (
    <>
      <PageHeader
        eyebrow="Admin / Stores"
        title="Store operations"
        copy="Preview real scraper/store freshness status using the admin preview design."
      >
        <Link href="/design-preview/admin" className="rounded-lg border-2 border-white/15 bg-[#101827] px-4 py-3 text-sm font-black uppercase tracking-wide text-gray-200 hover:border-emerald-400/45">
          Admin Home
        </Link>
      </PageHeader>
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveAdminStoresPreview />
      </div>
    </>
  );
}
