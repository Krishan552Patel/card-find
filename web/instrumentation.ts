import * as Sentry from "@sentry/nextjs";

// Next.js loads this once per server runtime. Pull in the matching Sentry init.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  } else if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

// Captures errors thrown in Server Components, route handlers, and other
// nested React Server rendering automatically.
export const onRequestError = Sentry.captureRequestError;
