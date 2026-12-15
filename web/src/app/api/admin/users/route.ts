import { NextResponse } from "next/server";
import { requireRole } from "@/lib/require-role";
import { listUsers } from "@/lib/auth-queries";

export async function GET() {
  const guard = await requireRole("admin");
  if (guard) return guard;
  const users = await listUsers(200);
  return NextResponse.json(users);
}
