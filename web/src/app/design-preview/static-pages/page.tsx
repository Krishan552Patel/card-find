import { PageHeader, Panel, SegmentedControl } from "../_components/preview-ui";
import { LiveStaticPageDataNote } from "../_components/live-preview";

const pages = [
  { title: "Privacy Policy", detail: "Dense legal content in readable dark panels with clear section hierarchy." },
  { title: "Terms of Service", detail: "Static text pages keep the same border, radius, and typography rules." },
  { title: "Contact", detail: "Support entry points with operational status and response expectations." },
  { title: "Data Deletion", detail: "Account data copy with destructive action treatment and no real submission." },
];

export default function PreviewStaticPagesPage() {
  return (
    <>
      <PageHeader
        eyebrow="Static Page Preview"
        title="Legal and support pages"
        copy="Representative content pages so the redesign does not only cover high-card-density views."
      />

      <div className="mx-auto max-w-6xl px-4 py-10">
        <LiveStaticPageDataNote />
        <div className="mb-6 mt-6 flex justify-end">
          <SegmentedControl items={["Privacy", "Terms", "Contact", "Delete"]} />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          {pages.map((page) => (
            <Panel key={page.title}>
              <p className="text-xs font-black uppercase tracking-[0.22em] text-emerald-300">Static Content</p>
              <h2 className="mt-2 text-2xl font-black uppercase text-white">{page.title}</h2>
              <p className="mt-3 text-sm leading-6 text-gray-500">{page.detail}</p>
              <div className="mt-6 space-y-4 text-sm leading-7 text-gray-300">
                <p>This preview shows paragraph rhythm, headings, callouts, and action blocks using the same visual system as the product routes.</p>
                <p>Content remains readable without large marketing cards, heavy gradients, or production data dependencies.</p>
              </div>
            </Panel>
          ))}
        </div>
      </div>
    </>
  );
}
