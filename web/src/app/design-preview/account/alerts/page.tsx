import Link from "next/link";
import { PageHeader } from "../../_components/preview-ui";
import { LiveAlertsPreview } from "../../_components/live-preview";

export default function PreviewAlertsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Account / Alerts"
        title="Signal manager"
        copy="Preview your actual alert rules in the redesigned read-only alert surface."
      >
        <Link href="/design-preview/account" className="rounded-lg border-2 border-white/15 bg-[#101827] px-4 py-3 text-sm font-black uppercase tracking-wide text-gray-200 hover:border-emerald-400/45">
          Account Home
        </Link>
      </PageHeader>
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveAlertsPreview />
      </div>
    </>
  );
}
