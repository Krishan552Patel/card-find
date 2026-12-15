import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUnreadNotifications, markAllNotificationsRead } from "@/lib/auth-queries";

export const dynamic = "force-dynamic";

function isOraclePoolTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.message.includes("NJS-040") ||
    error.message.includes("connection request timeout") ||
    error.message.includes("ERR_CONN_REQUEST_TIMEOUT")
  );
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const notifications = await getUnreadNotifications(session.user.id);
    return NextResponse.json(notifications, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (isOraclePoolTimeout(error)) {
      console.warn("[notifications GET] Oracle pool timeout; returning empty notification list");
      return NextResponse.json([], {
        headers: {
          "Cache-Control": "no-store",
          "x-notifications-stale": "1",
        },
      });
    }
    console.error("[notifications GET]", error);
    return NextResponse.json({ error: "Failed to load notifications." }, { status: 500 });
  }
}

export async function PATCH() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    await markAllNotificationsRead(session.user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (isOraclePoolTimeout(error)) {
      console.warn("[notifications PATCH] Oracle pool timeout");
      return NextResponse.json(
        { error: "Notifications are temporarily unavailable. Please try again." },
        { status: 503 }
      );
    }
    console.error("[notifications PATCH]", error);
    return NextResponse.json({ error: "Failed to update notifications." }, { status: 500 });
  }
}
