import { PageHeader } from "../_components/preview-ui";
import { LiveBorrowingPreview } from "../_components/live-preview";

export default function PreviewBorrowingPage() {
  return (
    <>
      <PageHeader
        eyebrow="Borrowing Preview"
        title="Real borrowing tracker"
        copy="Preview your current contacts and borrowing records in the new operational design without changing records."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveBorrowingPreview />
      </div>
    </>
  );
}
