import { getRetailerColor } from "@/lib/utils";

// Store name in the price tables: neutral text with a small dot in the store's
// colour. Coloured names clashed with red = down / green = up (todo P2), and
// the Neon Minimal rules keep colour for game marks and price direction.
export default function StoreName({ slug, name }: { slug: string; name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-white">
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: getRetailerColor(slug) }}
        aria-hidden="true"
      />
      {name}
    </span>
  );
}
