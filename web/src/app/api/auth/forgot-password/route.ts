import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getUserByEmail, createPasswordResetToken } from "@/lib/auth-queries";
import { sendPasswordResetEmail } from "@/lib/email";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  process.env.NEXTAUTH_URL?.trim() ||
  "http://localhost:3000";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!(await checkRateLimit(`auth:forgot:${ip}`, 5, 15 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }

  let email: string | undefined;
  try {
    ({ email } = await req.json());
  } catch {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }
  if (!email?.trim()) {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }

  // Look up the user, mint a token, and send the email inside a guard that never
  // changes the response. A missing user AND an email-provider failure both look
  // identical to the caller (always `{ ok: true }`), which prevents account
  // enumeration. Failures are logged + reported to Sentry instead of surfaced.
  try {
    const user = await getUserByEmail(email);
    if (user) {
      const rawToken = await createPasswordResetToken(user.id);
      const resetUrl = `${SITE_URL}/reset-password/${rawToken}`;
      await sendPasswordResetEmail({ to: user.email, resetUrl });
    }
  } catch (err) {
    console.error("[forgot-password]", err);
    Sentry.captureException(err, { tags: { scope: "forgot-password" } });
  }

  return NextResponse.json({ ok: true });
}
