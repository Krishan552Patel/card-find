import { describe, expect, it } from "vitest";

import { secretsMatch } from "./request-validation";

describe("secretsMatch", () => {
  it("accepts an exact match", () => {
    expect(secretsMatch("s3cret-token", "s3cret-token")).toBe(true);
  });

  it("rejects a wrong value of the same length", () => {
    expect(secretsMatch("s3cret-tokeX", "s3cret-token")).toBe(false);
  });

  it("rejects a prefix, which is what a byte-by-byte attack probes with", () => {
    expect(secretsMatch("s3cret", "s3cret-token")).toBe(false);
    expect(secretsMatch("s3cret-token-extra", "s3cret-token")).toBe(false);
  });

  it("rejects missing values instead of matching two blanks", () => {
    // The failure that matters: an unset env var must not let an empty or
    // absent header through.
    expect(secretsMatch(null, "s3cret-token")).toBe(false);
    expect(secretsMatch("s3cret-token", undefined)).toBe(false);
    expect(secretsMatch("", "")).toBe(false);
    expect(secretsMatch(null, null)).toBe(false);
  });

  it("compares bytes, not unicode-normalised text", () => {
    expect(secretsMatch("café", "café")).toBe(false);
  });
});
