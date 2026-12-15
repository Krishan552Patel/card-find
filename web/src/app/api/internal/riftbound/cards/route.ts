import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import {
  browseRiftboundCatalog,
  fetchRiftboundCatalog,
  getRiftboundLabAccess,
} from "@/lib/riftbound";

export const dynamic = "force-dynamic";

const getCachedRiftboundCatalog = unstable_cache(
  fetchRiftboundCatalog,
  ["riftbound-catalog-v4"],
  { revalidate: 60 * 60 },
);

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const access = getRiftboundLabAccess(p.get("token"));

  if (!access.authorized) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const catalog = await getCachedRiftboundCatalog();
    const result = browseRiftboundCatalog(catalog, {
      query: p.get("q") || undefined,
      set: p.get("set") || undefined,
      rarity: p.get("rarity") || undefined,
      type: p.get("type") || undefined,
      domain: p.get("domain") || undefined,
      tag: p.get("tag") || undefined,
      sort: p.get("sort") || undefined,
      page: parseInt(p.get("page") || "1", 10),
      pageSize: parseInt(p.get("pageSize") || "24", 10),
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Riftbound browse error:", error);
    return NextResponse.json(
      { cards: [], total: 0, error: "Failed to fetch Riftbound cards" },
      { status: 500 },
    );
  }
}
