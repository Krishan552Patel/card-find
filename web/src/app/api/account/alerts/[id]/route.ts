import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { updateAlert, deleteAlert } from "@/lib/auth-queries";
import { parseAlertDirection, parsePositiveNumber } from "@/lib/request-validation";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json();

  const update: { active?: boolean; thresholdCad?: number; direction?: string } = {};

  if (body.active !== undefined) {
    if (typeof body.active !== "boolean") {
      return NextResponse.json({ error: "active must be a boolean" }, { status: 400 });
    }
    update.active = body.active;
  }

  if (body.thresholdCad !== undefined) {
    const thresholdCad = parsePositiveNumber(body.thresholdCad);
    if (thresholdCad === null) {
      return NextResponse.json({ error: "thresholdCad must be greater than 0" }, { status: 400 });
    }
    update.thresholdCad = thresholdCad;
  }

  if (body.direction !== undefined) {
    const direction = parseAlertDirection(body.direction);
    if (!direction) {
      return NextResponse.json({ error: "direction must be one of both, up, down" }, { status: 400 });
    }
    update.direction = direction;
  }

  await updateAlert(session.user.id, id, update);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await deleteAlert(session.user.id, id);
  return NextResponse.json({ ok: true });
}
