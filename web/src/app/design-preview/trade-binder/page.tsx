import { PageHeader } from "../_components/preview-ui";
import { LiveTradeBinderPreview } from "../_components/live-preview";

export default function PreviewTradeBinderPage() {
  return (
    <>
      <PageHeader
        eyebrow="Trade Binder Preview"
        title="Real trade binder"
        copy="Review your real trade binder entries in the new preview styling without adding or deleting entries."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveTradeBinderPreview />
      </div>
    </>
  );
}
