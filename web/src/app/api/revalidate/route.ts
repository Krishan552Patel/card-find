import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { secretsMatch } from "@/lib/request-validation";

const PRICE_CACHE_TAG = "prices";

export async function POST(request: NextRequest) {
  const secret = process.env.PRICE_REVALIDATE_SECRET;
  const authorization = request.headers.get("authorization");

  if (!secret || !secretsMatch(authorization, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  revalidateTag(PRICE_CACHE_TAG, { expire: 0 });
  return NextResponse.json({ ok: true, tag: PRICE_CACHE_TAG });
}
