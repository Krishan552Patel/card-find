import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAlertHistory } from "@/lib/auth-queries";

/**
 * GET /api/account/alerts/history
 * Returns the logged-in user's fired-alert history (most recent first).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const history = await getAlertHistory(session.user.id, 100);
  return NextResponse.json(history);
}
