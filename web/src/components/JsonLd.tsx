// Renders a JSON-LD <script> for SEO structured data (schema.org Product/Offer).
// Server component — safe to drop into any server-rendered page.
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
