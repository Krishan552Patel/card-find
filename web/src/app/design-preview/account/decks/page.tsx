import Link from "next/link";
import { PageHeader } from "../../_components/preview-ui";
import { LiveDeckCheckoutPreview } from "../../_components/live-preview";

export default function PreviewDecksPage() {
  return (
    <>
      <PageHeader
        eyebrow="Account / Decks"
        title="Deck workspace"
        copy="Preview deck and checkout styling with real catalog rows while keeping estimate actions read-only."
      >
        <Link href="/design-preview/deck-checkout" className="rounded-lg border-2 border-emerald-400 bg-emerald-400 px-4 py-3 text-sm font-black uppercase tracking-wide text-[#07110d] hover:bg-emerald-300">
          Checkout Preview
        </Link>
      </PageHeader>
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveDeckCheckoutPreview />
      </div>
    </>
  );
}
