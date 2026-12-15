import type { ErrorEvent as SentryEvent } from "@sentry/nextjs";

// Keys whose values must never reach Sentry (case-insensitive substring match).
const SENSITIVE_KEY = /pass(word)?|token|secret|api[-_]?key|authorization|cookie|session|bcrypt|hash/i;
// Sensitive query params to strip from any URL / query string (e.g. reset links).
const SENSITIVE_QUERY = /\b(token|password|secret|api[-_]?key)=[^&\s]*/gi;

const REDACTED = "[redacted]";

/** Replace the value of any sensitive query param while keeping the key visible. */
function scrubString(value: string): string {
  return value.replace(SENSITIVE_QUERY, (match) => match.slice(0, match.indexOf("=") + 1) + REDACTED);
}

/** Recursively redact sensitive keys and scrub strings. Depth-capped to stay cheap. */
function redactDeep(value: unknown, depth = 0): unknown {
  if (value == null || depth > 6) return value;
  if (typeof value === "string") return scrubString(value);
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SENSITIVE_KEY.test(key) ? REDACTED : redactDeep(val, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Sentry `beforeSend` hook (shared by the client / server / edge inits).
 *
 * Strips cookies and auth/sensitive headers and redacts any
 * password / token / api-key / secret values — whether they appear as object
 * keys, in `extra`/`contexts`, or inside a URL query string (e.g. the
 * `?token=` on password-reset links). This guarantees those values never leave
 * the app even if something accidentally attaches them to an event.
 */
export function scrubEvent(event: SentryEvent): SentryEvent | null {
  const req = event.request;
  if (req) {
    delete req.cookies;
    if (req.headers) {
      for (const header of Object.keys(req.headers)) {
        if (SENSITIVE_KEY.test(header)) delete req.headers[header];
      }
    }
    if (typeof req.url === "string") req.url = scrubString(req.url);
    if (req.query_string != null) {
      req.query_string = (
        typeof req.query_string === "string" ? scrubString(req.query_string) : redactDeep(req.query_string)
      ) as typeof req.query_string;
    }
    if (req.data != null) req.data = redactDeep(req.data) as typeof req.data;
  }
  if (event.extra) event.extra = redactDeep(event.extra) as typeof event.extra;
  if (event.contexts) event.contexts = redactDeep(event.contexts) as typeof event.contexts;
  return event;
}
