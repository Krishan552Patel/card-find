import { NextResponse } from "next/server";
import { requireRole } from "@/lib/require-role";
import { getBuyClickStats, getUserStats, getAlertProcessorRuns } from "@/lib/auth-queries";

export async function GET() {
  const guard = await requireRole("admin");
  if (guard) return guard;

  const [userStats, buyClicks, alertRuns] = await Promise.all([
    getUserStats(),
    getBuyClickStats(),
    getAlertProcessorRuns(10),
  ]);
  return NextResponse.json({ totalUsers: userStats.total, userStats, buyClicks, alertRuns });
}
