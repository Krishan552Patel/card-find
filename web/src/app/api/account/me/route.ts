import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserById } from "@/lib/auth-queries";

/**
 * GET /api/account/me
 * Returns lightweight profile data for the logged-in user, including
 * email_verified status, role, preferred settings.
 * Intentionally does NOT expose password_hash.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await getUserById(session.user.id);
  if (!user) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    email_verified: user.email_verified,
    preferred_games: user.preferred_games,
    preferred_currency: user.preferred_currency,
    avatar_color: user.avatar_color,
    bio: user.bio,
    avatar_url: user.avatar_url,
  });
}
