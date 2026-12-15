import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { setUserAvatarUrl } from "@/lib/auth-queries";
import { buildR2ObjectKey, putPrivateR2Object, deletePrivateR2Object } from "@/lib/data/r2-object";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

// Content-type is decided by the file's magic bytes, never the client's header —
// a lying Content-Type is a stored-XSS vector. SVG is deliberately unsupported
// (it's executable markup). ponytail: no `sharp`, so EXIF is not stripped and the
// image isn't re-encoded; acceptable for avatars — add re-encode if that matters.
function sniffImageType(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // "RIFF"
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) { // "WEBP"
    return "image/webp";
  }
  return null;
}

function avatarKey(userId: string) {
  return buildR2ObjectKey(`avatars/${userId}`);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  if (!(await checkRateLimit(`avatar:upload:${userId}`, 10, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many uploads. Try again later." }, { status: 429 });
  }

  let file: File | null = null;
  try {
    const form = await req.formData();
    const value = form.get("file");
    if (value instanceof File) file = value;
  } catch {
    return NextResponse.json({ error: "Expected multipart form data with a 'file' field." }, { status: 400 });
  }
  if (!file) return NextResponse.json({ error: "No file provided." }, { status: 400 });
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Image is too large (max 2 MB)." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    return NextResponse.json({ error: "Image is empty or too large." }, { status: 400 });
  }
  const contentType = sniffImageType(bytes);
  if (!contentType) {
    return NextResponse.json({ error: "Unsupported image. Use PNG, JPEG, or WebP." }, { status: 415 });
  }

  const stored = await putPrivateR2Object(avatarKey(userId), bytes, contentType);
  if (!stored) {
    return NextResponse.json({ error: "Image storage is not configured." }, { status: 503 });
  }

  // Version the serving URL so the new image busts any cached copy of the old one.
  const avatarUrl = `/api/account/avatar/${userId}?v=${Date.now()}`;
  await setUserAvatarUrl(userId, avatarUrl);
  return NextResponse.json({ avatar_url: avatarUrl });
}

export async function DELETE() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  await setUserAvatarUrl(userId, null);
  await deletePrivateR2Object(avatarKey(userId));
  return NextResponse.json({ ok: true });
}
