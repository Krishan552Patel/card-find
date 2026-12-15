import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { createEmailVerificationToken, getUserById } from "@/lib/auth-queries";
import { sendVerificationEmail } from "@/lib/email";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

/**
 * POST /api/auth/resend-verification
 *
 * Generates a fresh 24h token and re-sends the verification email for the
 * currently logged-in user. Returns 400 if already verified.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const ip = getClientIp(req);
  if (!(await checkRateLimit(`auth:resend-verification:${session.user.id}:${ip}`, 3, 15 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }

  const user = await getUserById(session.user.id);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  if (user.email_verified) {
    return NextResponse.json({ error: "Email already verified" }, { status: 400 });
  }

  try {
    const token = await createEmailVerificationToken(user.id);
    await sendVerificationEmail(user.email, token);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[resend-verification]", err);
    return NextResponse.json({ error: "Failed to send verification email" }, { status: 500 });
  }
}
