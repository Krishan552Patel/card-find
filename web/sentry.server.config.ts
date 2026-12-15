// Sentry server-runtime init. Loaded by instrumentation.ts when NEXT_RUNTIME === "nodejs".
import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "@/lib/sentry-scrub";

const dsn = process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

Sentry.init({
  dsn,
  // No DSN configured (e.g. local dev) → disabled, so captures are cheap no-ops.
  enabled: Boolean(dsn),
  tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
  // Never attach IPs / cookies / request bodies automatically; scrubEvent is a backstop.
  sendDefaultPii: false,
  beforeSend: scrubEvent,
});
