import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import bcrypt from "bcryptjs";
import { createUser, getUserByEmail, createEmailVerificationToken } from "@/lib/auth-queries";
import { sendVerificationEmail } from "@/lib/email";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!(await checkRateLimit(`auth:register:${ip}`, 10, 15 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }

  try {
    const { name, email, password } = await req.json();

    if (!name?.trim() || !email?.trim() || !password) {
      return NextResponse.json({ error: "All fields are required." }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
    }
    const existing = await getUserByEmail(email);
    if (existing) {
      return NextResponse.json({ error: "An account with that email already exists." }, { status: 409 });
    }

    const password_hash = await bcrypt.hash(password, 12);
    const user = await createUser({ email, password_hash, name: name.trim() });

    // Await the send so serverless runtimes do not drop the work after the
    // response. Account creation still succeeds if the mail provider fails.
    let verificationEmailSent = false;
    try {
      const token = await createEmailVerificationToken(user.id);
      await sendVerificationEmail(user.email, token);
      verificationEmailSent = true;
    } catch (err) {
      console.error("[register] verification email failed:", err);
      Sentry.captureException(err, { tags: { scope: "register-verification-email" }, extra: { userId: user.id } });
    }

    return NextResponse.json({ id: user.id, email: user.email, name: user.name, verificationEmailSent });
  } catch (err) {
    console.error("[register]", err);
    return NextResponse.json({ error: "Registration failed. Please try again." }, { status: 500 });
  }
}
