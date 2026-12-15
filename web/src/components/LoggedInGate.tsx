"use client";

import { useSession } from "next-auth/react";
import type { ReactNode } from "react";

/**
 * Renders `children` if the user has an active session, otherwise `fallback`.
 *
 * Used so server components (e.g. card detail pages) can be ISR-cached
 * without baking the logged-in/logged-out branch into the HTML — the gate
 * resolves client-side after hydration.
 *
 * While the session status is still being resolved (briefly on first paint),
 * `pending` is rendered. Pass `null` to keep the gap invisible during that
 * window; the default falls back to `fallback`, which gives a stable layout
 * for the logged-out majority.
 */
export default function LoggedInGate({
  children,
  fallback,
  pending,
}: {
  children: ReactNode;
  fallback: ReactNode;
  pending?: ReactNode;
}) {
  const { status } = useSession();
  if (status === "loading") return <>{pending ?? fallback}</>;
  return <>{status === "authenticated" ? children : fallback}</>;
}
