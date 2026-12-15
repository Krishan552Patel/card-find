import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { createBorrowRecordsBatch, getBorrowRecords } from "@/lib/auth-queries";
import type { BorrowRecordInput } from "@/lib/auth-queries";
import { parsePositiveInteger } from "@/lib/request-validation";

const MAX_BATCH_RECORDS = 200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    records?: Array<{
      contactId?: unknown;
      cardUniqueId?: unknown;
      cardName?: unknown;
      imageUrl?: unknown;
      direction?: unknown;
      qty?: unknown;
    }>;
    borrowedDate?: unknown;
    notes?: unknown;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { records, borrowedDate, notes } = body;

  if (!Array.isArray(records) || records.length === 0) {
    return NextResponse.json({ error: "records array required" }, { status: 400 });
  }
  if (records.length > MAX_BATCH_RECORDS) {
    return NextResponse.json({ error: `records is limited to ${MAX_BATCH_RECORDS} items` }, { status: 400 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const sharedDate = typeof borrowedDate === "string" && borrowedDate.trim() ? borrowedDate.trim() : today;
  if (!DATE_RE.test(sharedDate) || Number.isNaN(Date.parse(`${sharedDate}T00:00:00Z`))) {
    return NextResponse.json({ error: "borrowedDate must be YYYY-MM-DD" }, { status: 400 });
  }
  const sharedNotes = typeof notes === "string" ? notes : null;

  const inputs: BorrowRecordInput[] = [];
  for (const rec of records) {
    if (
      typeof rec.contactId !== "string" ||
      typeof rec.cardUniqueId !== "string" ||
      typeof rec.cardName !== "string" ||
      !rec.contactId.trim() ||
      !rec.cardUniqueId.trim() ||
      !rec.cardName.trim()
    ) {
      return NextResponse.json({ error: "Each record must have contactId, cardUniqueId, cardName" }, { status: 400 });
    }
    if (rec.direction !== "borrowed" && rec.direction !== "lent") {
      return NextResponse.json({ error: "direction must be 'borrowed' or 'lent'" }, { status: 400 });
    }
    const qty = parsePositiveInteger(rec.qty ?? 1);
    if (qty === null) {
      return NextResponse.json({ error: "qty must be a positive integer" }, { status: 400 });
    }

    inputs.push({
      contactId: rec.contactId.trim(),
      cardUniqueId: rec.cardUniqueId.trim(),
      cardName: rec.cardName.trim(),
      imageUrl: typeof rec.imageUrl === "string" ? rec.imageUrl : null,
      direction: rec.direction,
      qty,
      borrowedDate: sharedDate,
      notes: sharedNotes,
    });
  }

  try {
    await createBorrowRecordsBatch(session.user.id, inputs);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid records";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  // Return the updated full record list so the UI can refresh
  const allRecords = await getBorrowRecords(session.user.id);
  return NextResponse.json({ records: allRecords, count: inputs.length }, { status: 201 });
}
