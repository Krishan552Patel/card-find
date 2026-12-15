import { PageHeader } from "../_components/preview-ui";
import { LiveCardDetailPreview } from "../_components/live-preview";

export default function PreviewCardDetailPage() {
  return (
    <>
      <PageHeader
        eyebrow="Card Detail Preview"
        title="Live card detail surface"
        copy="Preview card detail composition using a real catalog row from the selected game API."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveCardDetailPreview />
      </div>
    </>
  );
}
