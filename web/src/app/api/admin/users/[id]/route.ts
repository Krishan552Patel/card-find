import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireRole } from "@/lib/require-role";
import { setUserRole, setUserEmailVerified, insertAdminLog } from "@/lib/auth-queries";

const VALID_ROLES = ["user", "moderator", "admin", "super_admin"];

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireRole("admin");
  if (guard) return guard;

  const session = await auth();
  const adminId = session!.user!.id;
  const { id } = await params;
  const body = await req.json();

  if (typeof body.role === "string") {
    if (!VALID_ROLES.includes(body.role)) {
      return NextResponse.json({ error: "invalid role" }, { status: 400 });
    }
    // Only super_admins may grant admin/super_admin to avoid privilege escalation.
    if ((body.role === "admin" || body.role === "super_admin") && session!.user!.role !== "super_admin") {
      return NextResponse.json({ error: "Only super_admin can grant admin roles" }, { status: 403 });
    }
    await setUserRole(id, body.role);
    await insertAdminLog(adminId, "set_role", id, body.role);
  }

  if (typeof body.email_verified === "boolean") {
    await setUserEmailVerified(id, body.email_verified);
    await insertAdminLog(adminId, "set_email_verified", id, String(body.email_verified));
  }

  return NextResponse.json({ ok: true });
}
