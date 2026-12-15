import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";

// Dev-only smoke test for Sentry wiring. Returns 404 in production so it can
// never be triggered on the live site.
export const dynamic = "force-dynamic";

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const error = new Error("Sentry test error (dev only) — safe to ignore.");
  Sentry.captureException(error, { tags: { source: "dev-sentry-test" } });
  // Ensure the event is flushed before the serverless function returns.
  await Sentry.flush(2000);

  return NextResponse.json({
    ok: true,
    message: "Captured a test exception. Check your Sentry project to confirm ingestion.",
  });
}
