// Sentry browser init. The DSN is a public, write-only ingest key — safe to ship
// to the client (this is how Sentry captures client-side errors). The real secret
// is SENTRY_AUTH_TOKEN, which is build-time only and never bundled here.
import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "@/lib/sentry-scrub";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  tracesSampleRate: Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
  sendDefaultPii: false,
  beforeSend: scrubEvent,
  // Session Replay intentionally left off: keeps the client bundle light and
  // avoids capturing PII from the page.
});

// Instruments App Router client-side navigations for tracing.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
