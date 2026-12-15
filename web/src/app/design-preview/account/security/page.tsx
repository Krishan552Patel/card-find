import Link from "next/link";
import { PageHeader } from "../../_components/preview-ui";
import { LiveSecurityPreview } from "../../_components/live-preview";

export default function PreviewSecurityPage() {
  return (
    <>
      <PageHeader
        eyebrow="Account / Security"
        title="Security settings"
        copy="Preview real account profile metadata inside the security layout without saving password or email changes."
      >
        <Link href="/design-preview/account" className="rounded-lg border-2 border-white/15 bg-[#101827] px-4 py-3 text-sm font-black uppercase tracking-wide text-gray-200 hover:border-emerald-400/45">
          Account Home
        </Link>
      </PageHeader>
      <div className="mx-auto max-w-6xl px-4 py-10">
        <LiveSecurityPreview />
      </div>
    </>
  );
}
