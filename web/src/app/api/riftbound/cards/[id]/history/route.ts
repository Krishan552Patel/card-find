import { NextRequest, NextResponse } from "next/server";
import { fetchRiftboundCardHistory } from "@/lib/data/fetch-prices";

interface RiftboundHistoryRouteProps {
  params: Promise<{ id: string }>;
}

export async function GET(_req: NextRequest, { params }: RiftboundHistoryRouteProps) {
  const startedAt = Date.now();
  const { id } = await params;
  const history = await fetchRiftboundCardHistory(id);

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
