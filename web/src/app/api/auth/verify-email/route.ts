import { type NextRequest, NextResponse } from "next/server";
import { verifyEmailToken } from "@/lib/auth-queries";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  process.env.NEXTAUTH_URL?.trim() ||
  "http://localhost:3000";

/**
 * GET /api/auth/verify-email?token=<rawToken>
 *
 * Validates the token, marks it used, and sets email_verified=1 on the user.
 * Redirects to / with a ?verified=1 query param on success so the dashboard
 * can show a one-time success toast without client-side state.
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");

  if (!token) {
    return NextResponse.redirect(`${SITE_URL}/account?verifyError=missing`);
  }

  try {
    const userId = await verifyEmailToken(token);

    if (!userId) {
      // Token is expired, already used, or doesn't exist
      return NextResponse.redirect(`${SITE_URL}/account?verifyError=invalid`);
    }

    // Success — redirect to dashboard with verified flag
    return NextResponse.redirect(`${SITE_URL}/account?verified=1`);
  } catch (err) {
    console.error("[verify-email]", err);
    return NextResponse.redirect(`${SITE_URL}/account?verifyError=error`);
  }
}
