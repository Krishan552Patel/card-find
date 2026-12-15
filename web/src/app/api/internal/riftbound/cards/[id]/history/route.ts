import { NextRequest, NextResponse } from "next/server";
import {
  getRiftboundLabAccess,
} from "@/lib/riftbound";
import { fetchRiftboundCardHistory } from "@/lib/data/fetch-prices";

export const dynamic = "force-dynamic";

interface RiftboundHistoryRouteProps {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, { params }: RiftboundHistoryRouteProps) {
  const access = getRiftboundLabAccess(req.nextUrl.searchParams.get("token"));
  if (!access.authorized) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { id } = await params;
  const history = await fetchRiftboundCardHistory(id);

  return NextResponse.json(history, {
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}
