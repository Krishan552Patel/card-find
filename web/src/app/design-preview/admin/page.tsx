import Link from "next/link";
import { PageHeader } from "../_components/preview-ui";
import { LiveAdminPreview } from "../_components/live-preview";

export default function PreviewAdminPage() {
  return (
    <>
      <PageHeader
        eyebrow="Admin Preview"
        title="Operations dashboard"
        copy="Preview real admin overview, user rows, and scraper freshness data in the new design."
      >
        <div className="flex flex-wrap gap-3">
          <Link href="/design-preview/admin/stores" className="rounded-lg border-2 border-emerald-400 bg-emerald-400 px-4 py-3 text-sm font-black uppercase tracking-wide text-[#07110d] hover:bg-emerald-300">
            Stores
          </Link>
          <Link href="/design-preview/admin/users" className="rounded-lg border-2 border-white/15 bg-[#101827] px-4 py-3 text-sm font-black uppercase tracking-wide text-gray-200 hover:border-emerald-400/45">
            Users
          </Link>
        </div>
      </PageHeader>
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveAdminPreview />
      </div>
    </>
  );
}
