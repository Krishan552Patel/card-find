import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { updateCollectionEntry, deleteCollectionEntry } from "@/lib/auth-queries";
import {
  parseCardCondition,
  parseNonNegativeNumber,
  parsePositiveInteger,
} from "@/lib/request-validation";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json();

  const update: {
    quantity?: number;
    condition?: string;
    acquiredPrice?: number | null;
    notes?: string | null;
    hidden?: boolean;
  } = {};

  if (body.quantity !== undefined) {
    const quantity = parsePositiveInteger(body.quantity);
    if (quantity === null) {
      return NextResponse.json({ error: "quantity must be a positive integer" }, { status: 400 });
    }
    update.quantity = quantity;
  }

  if (body.condition !== undefined) {
    const condition = parseCardCondition(body.condition);
    if (!condition) {
      return NextResponse.json({ error: "condition must be one of NM, LP, MP, HP, DMG" }, { status: 400 });
    }
    update.condition = condition;
  }

  if ("acquiredPrice" in body) {
    if (body.acquiredPrice === null || body.acquiredPrice === "") {
      update.acquiredPrice = null;
    } else {
      const acquiredPrice = parseNonNegativeNumber(body.acquiredPrice);
      if (acquiredPrice === null) {
        return NextResponse.json({ error: "acquiredPrice must be a non-negative number" }, { status: 400 });
      }
      update.acquiredPrice = acquiredPrice;
    }
  }

  if ("notes" in body) {
    update.notes = typeof body.notes === "string" ? body.notes : null;
  }

  if (body.hidden !== undefined) {
    if (typeof body.hidden !== "boolean") {
      return NextResponse.json({ error: "hidden must be a boolean" }, { status: 400 });
    }
    update.hidden = body.hidden;
  }

  await updateCollectionEntry(session.user.id, id, {
    quantity: update.quantity,
    condition: update.condition,
    acquiredPrice: update.acquiredPrice,
    notes: update.notes,
    hidden: update.hidden,
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await deleteCollectionEntry(session.user.id, id);
  return NextResponse.json({ ok: true });
}
