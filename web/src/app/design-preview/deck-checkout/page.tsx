import { PageHeader } from "../_components/preview-ui";
import { LiveDeckCheckoutPreview } from "../_components/live-preview";

export default function PreviewDeckCheckoutPage() {
  return (
    <>
      <PageHeader
        eyebrow="Checkout Preview"
        title="Deck checkout"
        copy="Preview checkout layout using real catalog rows, while leaving checkout estimate POST endpoints untouched."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveDeckCheckoutPreview />
      </div>
    </>
  );
}
