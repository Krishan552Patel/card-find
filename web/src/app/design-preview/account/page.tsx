import { PageHeader } from "../_components/preview-ui";
import { LiveAccountPreview } from "../_components/live-preview";

export default function PreviewAccountPage() {
  return (
    <>
      <PageHeader
        eyebrow="Account Preview"
        title="Collector command center"
        copy="Review your real account, collection, alerts, watchlist, and trade binder data inside the preview design."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveAccountPreview />
      </div>
    </>
  );
}
