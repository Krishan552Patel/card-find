import Link from "next/link";
import { PageHeader } from "../../_components/preview-ui";
import { LiveNotificationsPreview } from "../../_components/live-preview";

export default function PreviewNotificationsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Account / Notifications"
        title="Notification controls"
        copy="Preview your real notification preferences in the new account settings treatment."
      >
        <Link href="/design-preview/account" className="rounded-lg border-2 border-white/15 bg-[#101827] px-4 py-3 text-sm font-black uppercase tracking-wide text-gray-200 hover:border-emerald-400/45">
          Account Home
        </Link>
      </PageHeader>
      <div className="mx-auto max-w-5xl px-4 py-10">
        <LiveNotificationsPreview />
      </div>
    </>
  );
}
