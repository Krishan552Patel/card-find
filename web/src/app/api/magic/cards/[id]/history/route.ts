import { NextRequest, NextResponse } from "next/server";
import { fetchMagicCardHistory } from "@/lib/data/fetch-prices";

interface MagicHistoryRouteProps {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, { params }: MagicHistoryRouteProps) {
  const startedAt = Date.now();
  const { id } = await params;
  const setSlug = req.nextUrl.searchParams.get("set") ?? "";
  const history = await fetchMagicCardHistory(id, setSlug);

  return NextResponse.json(history, {
    headers: buildHistoryHeaders(startedAt),
  });
}

function buildHistoryHeaders(startedAt: number): HeadersInit {
  const duration = Math.max(0, Date.now() - startedAt);
  return {
    "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=21600",
    "CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=21600",
    "Vercel-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=21600",
    "Server-Timing": `history;dur=${duration}`,
  };
}
