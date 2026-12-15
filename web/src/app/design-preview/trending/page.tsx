import { PageHeader } from "../_components/preview-ui";
import { LiveTrendingPreview } from "../_components/live-preview";

export default function PreviewTrendingPage() {
  return (
    <>
      <PageHeader
        eyebrow="Trending Preview"
        title="Price movement command board"
        copy="Preview the new trending layout with real movement data from the existing per-game trending APIs."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveTrendingPreview />
      </div>
    </>
  );
}
