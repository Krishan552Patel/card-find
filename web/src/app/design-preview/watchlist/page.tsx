import { PageHeader } from "../_components/preview-ui";
import { LiveWatchlistPreview } from "../_components/live-preview";

export default function PreviewWatchlistPage() {
  return (
    <>
      <PageHeader
        eyebrow="Watchlist Preview"
        title="Real watchlist"
        copy="See your actual tracked cards inside the redesigned read-only watchlist surface."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveWatchlistPreview />
      </div>
    </>
  );
}
