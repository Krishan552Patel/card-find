import { NextRequest, NextResponse } from "next/server";
import {
  fetchRiftboundContentSummary,
  getRiftboundLabAccess,
} from "@/lib/riftbound";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const access = getRiftboundLabAccess(req.nextUrl.searchParams.get("token"));

  if (!access.authorized) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const content = await fetchRiftboundContentSummary();
  return NextResponse.json(content, {
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}
