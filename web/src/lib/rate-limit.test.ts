import { describe, expect, it } from "vitest";

import { getClientIp } from "./rate-limit";

function req(headers: Record<string, string>) {
  return { headers: new Headers(headers) };
}

describe("getClientIp", () => {
  it("prefers the edge-set header over client-supplied x-forwarded-for", () => {
    // The whole point: a caller can put anything in x-forwarded-for, so when
    // the platform header is present it has to win, or per-IP limits are
    // bypassable by sending a fresh fake address on every request.
    const ip = getClientIp(
      req({ "x-forwarded-for": "1.2.3.4", "x-vercel-forwarded-for": "203.0.113.9" })
    );
    expect(ip).toBe("203.0.113.9");
  });

  it("falls back through x-real-ip to x-forwarded-for", () => {
    expect(getClientIp(req({ "x-real-ip": "198.51.100.5", "x-forwarded-for": "1.2.3.4" })))
      .toBe("198.51.100.5");
    expect(getClientIp(req({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("1.2.3.4");
  });

  it("never throws on a request object it does not control", () => {
    // Auth.js hands `authorize` a request this code does not own. Throwing here
    // would surface as a failed sign-in for every user, so these must degrade.
    expect(getClientIp(undefined)).toBe("unknown");
    expect(getClientIp(null)).toBe("unknown");
    expect(getClientIp({} as never)).toBe("unknown");
    expect(getClientIp({ headers: {} } as never)).toBe("unknown");
    expect(getClientIp(req({}))).toBe("unknown");
  });
});
