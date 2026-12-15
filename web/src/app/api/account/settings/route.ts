import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  updateUserProfile,
} from "@/lib/auth-queries";

const VALID_GAMES = ["fab", "magic", "pokemon", "riftbound"];
const VALID_CURRENCIES = ["CAD", "USD"];

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const {
    preferred_games, preferred_currency, avatar_color, bio,
  } = body as Record<string, unknown>;

  // Profile fields (preferred games / currency / avatar colour / bio)
  const profile: { preferredGames?: string[] | null; preferredCurrency?: string; avatarColor?: string | null; bio?: string | null } = {};
  if ("preferred_games" in body) {
    profile.preferredGames = Array.isArray(preferred_games)
      ? (preferred_games as string[]).filter((g) => VALID_GAMES.includes(g))
      : null;
  }
  if (typeof preferred_currency === "string" && VALID_CURRENCIES.includes(preferred_currency)) {
    profile.preferredCurrency = preferred_currency;
  }
  if ("avatar_color" in body) {
    const c = typeof avatar_color === "string" && /^#[0-9a-fA-F]{6}$/.test(avatar_color) ? avatar_color : null;
    profile.avatarColor = c;
  }
  if ("bio" in body) {
    profile.bio = typeof bio === "string" ? bio.slice(0, 160) : null;
  }
  if (Object.keys(profile).length > 0) {
    await updateUserProfile(session.user.id, profile);
  }

  return NextResponse.json({ ok: true });
}
