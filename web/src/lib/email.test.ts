import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock the Resend SDK + Sentry so unit tests don't hit the network.
const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));
vi.mock("resend", () => ({
  Resend: vi.fn(() => ({ emails: { send: sendMock } })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

import { sendTransactionalEmail, sendPasswordResetEmail } from "./email";

function setResendEnv() {
  process.env.RESEND_API_KEY = "test-secret-key";
  process.env.RESEND_FROM_EMAIL = "Card-Find <noreply@card-find.ca>";
}

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("sendTransactionalEmail", () => {
  beforeEach(() => {
    setResendEnv();
    sendMock.mockResolvedValue({ data: { id: "email_1" }, error: null });
  });

  it("sends via Resend with the configured from + provided fields", async () => {
    await sendTransactionalEmail({ to: "user@example.com", subject: "Hello", html: "<p>Hi</p>", text: "Hi" });

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith({
      from: "Card-Find <noreply@card-find.ca>",
      to: "user@example.com",
      subject: "Hello",
      html: "<p>Hi</p>",
      text: "Hi",
    });
  });

  it("throws when RESEND_API_KEY is missing and never sends", async () => {
    delete process.env.RESEND_API_KEY;

    await expect(
      sendTransactionalEmail({ to: "u@e.com", subject: "s", html: "h", text: "t" })
    ).rejects.toThrow(/RESEND_API_KEY/);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("throws on a Resend error result without logging the API key or full recipient", async () => {
    sendMock.mockResolvedValue({ data: null, error: { name: "validation_error", message: "bad request" } });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      sendTransactionalEmail({ to: "user@example.com", subject: "Hello", html: "h", text: "t" })
    ).rejects.toThrow(/Resend send failed/);

    expect(errorSpy).toHaveBeenCalled();
    const logged = errorSpy.mock.calls.flat().map((a) => JSON.stringify(a)).join(" ");
    expect(logged).not.toContain("test-secret-key");
    expect(logged).not.toContain("user@example.com"); // recipient is masked
  });
});

describe("sendPasswordResetEmail", () => {
  beforeEach(() => {
    setResendEnv();
    sendMock.mockResolvedValue({ data: { id: "email_1" }, error: null });
  });

  it("includes the reset URL in both HTML and plain-text parts", async () => {
    const resetUrl = "https://www.card-find.ca/reset-password/abc123";

    await sendPasswordResetEmail({ to: "user@example.com", resetUrl });

    const arg = sendMock.mock.calls[0][0];
    expect(arg.subject).toMatch(/reset/i);
    expect(arg.html).toContain(resetUrl);
    expect(arg.text).toContain(resetUrl);
  });
});
