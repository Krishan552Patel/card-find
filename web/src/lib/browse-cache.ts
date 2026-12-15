import { unstable_cache } from "next/cache";
import { browseCards } from "@/lib/queries";

// Shared server-side cache (1hr) per unique filter combo, sitting on top of any
// CDN s-maxage. Used by BOTH the /api/cards/browse route and the server-rendered
// /cards page so a given filter combination only hits Oracle once per hour
// regardless of whether it arrives via SSR or the client-side fetch path.
export const getCachedBrowse = unstable_cache(
  browseCards,
  ["browse-cards"],
  { revalidate: 3600 }
);
