"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

// Root error boundary: catches server-render errors from any page segment
// that lacks its own error.tsx (magic/pokemon/riftbound card pages, browse,
// trending, …) so a transient backend failure shows a retry screen instead
// of a dead end. Mirrors app/cards/error.tsx.
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Next intercepts boundary errors before Sentry's global handlers, so
    // report manually (the rule: a caught error Sentry doesn't see is lost).
    Sentry.captureException(error);
    console.error("Page Error:", error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] px-4">
      <h2 className="text-2xl font-bold mb-4 text-red-400">Something went wrong!</h2>
      <div className="bg-inset p-4 rounded-lg border border-border-default mb-6 max-w-2xl w-full overflow-auto">
        <p className="text-gray-300 font-mono text-sm whitespace-pre-wrap">
          {error.message || "Unknown error occurred"}
        </p>
        {error.digest && (
          <p className="text-gray-500 text-xs mt-2 font-mono">Digest: {error.digest}</p>
        )}
      </div>
      <button
        onClick={() => reset()}
        className="px-4 py-2 bg-primary text-primary-fg font-semibold rounded-lg hover:bg-tint-pink transition"
      >
        Try again
      </button>
    </div>
  );
}
