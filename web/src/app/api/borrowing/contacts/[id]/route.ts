import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { updateBorrowContact, deleteBorrowContact } from "@/lib/auth-queries";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json();
  const { name = null, notes = null } = body as Record<string, unknown>;
  if (!(name as string | null)?.trim()) {
    return NextResponse.json({ error: "name required" }, { status: 400 });
  }
  await updateBorrowContact(
    session.user.id, id,
    name as string | null,
    notes as string | null
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await deleteBorrowContact(session.user.id, id);
  return NextResponse.json({ ok: true });
}
