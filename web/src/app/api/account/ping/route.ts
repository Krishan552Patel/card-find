import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { touchUserLastSeen } from "@/lib/auth-queries";

// Heartbeat for the admin usage stats. The client (Navbar) calls this at most
// once per hour per browser, so the write volume stays negligible.
export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await touchUserLastSeen(session.user.id);
  return NextResponse.json({ ok: true });
}
