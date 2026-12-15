import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getNotificationPreferences, upsertNotificationPreferences } from "@/lib/auth-queries";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const prefs = await getNotificationPreferences(session.user.id);
  return NextResponse.json(prefs);
}

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const update: { email_alerts?: boolean; email_digest?: string; in_app_only?: boolean } = {};

  if (typeof body.email_alerts === "boolean") update.email_alerts = body.email_alerts;
  if (typeof body.in_app_only === "boolean") update.in_app_only = body.in_app_only;
  if (["off", "daily"].includes(body.email_digest)) update.email_digest = body.email_digest;

  const prefs = await upsertNotificationPreferences(session.user.id, update);
  return NextResponse.json(prefs);
}
