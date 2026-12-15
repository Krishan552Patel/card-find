"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

// Last-resort boundary for errors thrown in the root layout/template, which the
// segment-level error.tsx files can't catch. Next intercepts these before
// Sentry's global handlers, so we report manually. global-error replaces the
// whole document, so it renders its own <html>/<body> — the root layout (and
// therefore globals.css / Tailwind) is bypassed here, so styles are inline.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      {/* Renders without globals.css, so the Neon Minimal colours are inlined. */}
      <body style={{ margin: 0, background: "#09090f", color: "#ececf3", fontFamily: "system-ui, sans-serif" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "100vh",
            padding: "1rem",
            textAlign: "center",
          }}
        >
          <h2 style={{ fontSize: "1.5rem", fontWeight: 700, color: "#ffffff", marginBottom: "0.75rem" }}>
            Something went wrong!
          </h2>
          <p style={{ color: "#a1a1b5", marginBottom: "1.5rem", maxWidth: "32rem" }}>
            An unexpected error occurred. Our team has been notified.
          </p>
          <button
            onClick={() => reset()}
            style={{
              padding: "0.5rem 1rem",
              background: "#ff4d8d",
              color: "#09090f",
              border: "none",
              borderRadius: "0.5rem",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
