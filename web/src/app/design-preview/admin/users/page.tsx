import Link from "next/link";
import { PageHeader } from "../../_components/preview-ui";
import { LiveAdminUsersPreview } from "../../_components/live-preview";

export default function PreviewAdminUsersPage() {
  return (
    <>
      <PageHeader
        eyebrow="Admin / Users"
        title="User management"
        copy="Preview real user rows in the redesigned admin table styling."
      >
        <Link href="/design-preview/admin" className="rounded-lg border-2 border-white/15 bg-[#101827] px-4 py-3 text-sm font-black uppercase tracking-wide text-gray-200 hover:border-emerald-400/45">
          Admin Home
        </Link>
      </PageHeader>
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveAdminUsersPreview />
      </div>
    </>
  );
}
