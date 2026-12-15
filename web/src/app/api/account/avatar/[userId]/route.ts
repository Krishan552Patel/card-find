import { NextRequest, NextResponse } from "next/server";
import { buildR2ObjectKey, fetchPrivateR2Binary } from "@/lib/data/r2-object";

export const runtime = "nodejs";

// Only ever serve these — never echo back a stored/uploaded content-type blindly.
const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp"]);

/**
 * GET /api/account/avatar/<userId>
 * Streams a user's uploaded avatar from private R2. Public (avatars are shown on
 * profiles), keyed by the opaque user id. The `?v=` cache-buster is set by the
 * uploader; this handler ignores the query and always returns the current object.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
) {
  const { userId } = await params;
  // userIds are UUIDs; reject anything else so the key can't be traversed.
  if (!/^[0-9a-fA-F-]{36}$/.test(userId)) {
    return new NextResponse("Not found", { status: 404 });
  }

  let object: { body: ArrayBuffer; contentType: string } | null;
  try {
    object = await fetchPrivateR2Binary(buildR2ObjectKey(`avatars/${userId}`));
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
  if (!object) return new NextResponse("Not found", { status: 404 });

  const contentType = ALLOWED.has(object.contentType) ? object.contentType : "application/octet-stream";
  return new NextResponse(object.body, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      // URL changes on each upload (?v=), so a long cache is safe.
      "Cache-Control": "public, max-age=86400",
    },
  });
}
