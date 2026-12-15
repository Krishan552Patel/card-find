import { describe, it, expect } from "vitest";
import type { ErrorEvent } from "@sentry/nextjs";
import { scrubEvent } from "./sentry-scrub";

describe("scrubEvent", () => {
  it("strips cookies/auth headers and redacts secrets in data, extra, and contexts", () => {
    const event = {
      request: {
        url: "https://card-find.ca/reset-password/abc?token=secrettoken&page=2",
        query_string: "token=secrettoken&page=2",
        headers: { Authorization: "Bearer abc", Cookie: "session=xyz", "User-Agent": "x" },
        cookies: { session: "xyz" },
        data: { password: "hunter2", email: "u@e.com", nested: { api_key: "k" } },
      },
      extra: { resetToken: "abc123", note: "fine" },
      contexts: { custom: { secret: "shh", ok: "yes" } },
    } as unknown as ErrorEvent;

    const out = scrubEvent(event)!;
    const req = out.request!;

    // Cookies and auth/cookie headers are gone; benign headers remain.
    expect(req.cookies).toBeUndefined();
    expect(req.headers).not.toHaveProperty("Authorization");
    expect(req.headers).not.toHaveProperty("Cookie");
    expect(req.headers!["User-Agent"]).toBe("x");

    // Token stripped from the URL + query string, key preserved.
    expect(req.url).toContain("token=[redacted]");
    expect(req.url).not.toContain("secrettoken");
    expect(req.query_string).toContain("token=[redacted]");

    // Sensitive keys redacted (incl. nested); non-sensitive values untouched.
    const data = req.data as Record<string, unknown>;
    expect(data.password).toBe("[redacted]");
    expect(data.email).toBe("u@e.com");
    expect((data.nested as Record<string, unknown>).api_key).toBe("[redacted]");

    const extra = out.extra as Record<string, unknown>;
    expect(extra.resetToken).toBe("[redacted]");
    expect(extra.note).toBe("fine");

    const contexts = out.contexts as { custom: Record<string, unknown> };
    expect(contexts.custom.secret).toBe("[redacted]");
    expect(contexts.custom.ok).toBe("yes");
  });

  it("tolerates an event with no request/extra/contexts", () => {
    const minimal = {} as ErrorEvent;
    expect(scrubEvent(minimal)).toBe(minimal);
  });
});
