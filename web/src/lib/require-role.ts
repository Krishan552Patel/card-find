import { NextResponse } from "next/server";
import { auth } from "@/auth";
import type { UserRole } from "./auth-queries";

// Ordered list of roles — higher index = more privileged.
const ROLE_ORDER: UserRole[] = ["user", "moderator", "admin", "super_admin"];

function roleLevel(role: UserRole | undefined): number {
  return ROLE_ORDER.indexOf(role ?? "user");
}

/**
 * Server-side role guard for API route handlers and Server Components.
 *
 * Usage in an API route:
 *   const guard = await requireRole("admin");
 *   if (guard) return guard;           // 401 or 403 response
 *   // ... safe to proceed
 *
 * Usage in a Server Component (redirect instead of response):
 *   await requireRoleOrRedirect("admin", "/");
 */
export async function requireRole(
  minRole: UserRole,
): Promise<NextResponse | null> {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userLevel    = roleLevel(session.user.role as UserRole | undefined);
  const requiredLevel = roleLevel(minRole);

  if (userLevel < requiredLevel) {
    return NextResponse.json(
      { error: "Forbidden — insufficient role" },
      { status: 403 },
    );
  }

  return null; // caller may proceed
}

/**
 * Returns true if the current session user has at least `minRole`.
 * Useful for conditional rendering in Server Components.
 */
export async function hasRole(minRole: UserRole): Promise<boolean> {
  const session = await auth();
  if (!session?.user?.id) return false;
  return roleLevel(session.user.role as UserRole | undefined) >= roleLevel(minRole);
}

/**
 * Synchronous role check against an already-resolved session user role.
 * Use this when you already have the session in scope.
 */
export function sessionHasRole(
  sessionRole: UserRole | undefined,
  minRole: UserRole,
): boolean {
  return roleLevel(sessionRole) >= roleLevel(minRole);
}
