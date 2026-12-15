import { PageHeader } from "../_components/preview-ui";
import { LiveGamesPreview } from "../_components/live-preview";

export default function PreviewGamesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Games Preview"
        title="Real catalog coverage"
        copy="Use the preview design against the live catalog totals and sample rows for every supported game."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveGamesPreview />
      </div>
    </>
  );
}
