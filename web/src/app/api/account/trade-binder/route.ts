import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getTradeBinder, addTradeBinderEntry, deleteTradeBinderEntry } from "@/lib/auth-queries";

const VALID_GAMES = ["fab", "magic", "pokemon", "riftbound"];
const VALID_STATUS = ["owned", "for_trade", "wanted"];

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rows = await getTradeBinder(session.user.id);
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const {
      game = "fab", cardIdExternal, cardName, imageUrl = null,
      status, quantity = 1, condition = "NM", finish = null, notes = null,
    } = await req.json();

    if (!VALID_GAMES.includes(game)) return NextResponse.json({ error: "invalid game" }, { status: 400 });
    if (!VALID_STATUS.includes(status)) return NextResponse.json({ error: "status must be owned, for_trade, or wanted" }, { status: 400 });
    if (typeof cardIdExternal !== "string" || !cardIdExternal.trim()) return NextResponse.json({ error: "cardIdExternal required" }, { status: 400 });
    if (typeof cardName !== "string" || !cardName.trim()) return NextResponse.json({ error: "cardName required" }, { status: 400 });

    const row = await addTradeBinderEntry({
      userId: session.user.id,
      game,
      cardIdExternal: cardIdExternal.trim(),
      cardName: cardName.trim(),
      imageUrl: typeof imageUrl === "string" ? imageUrl : null,
      status,
      quantity: Math.max(1, parseInt(String(quantity), 10) || 1),
      condition: typeof condition === "string" ? condition : "NM",
      finish: typeof finish === "string" ? finish : null,
      notes: typeof notes === "string" ? notes : null,
    });
    return NextResponse.json(row, { status: 201 });
  } catch (err) {
    console.error("[trade-binder POST]", err);
    return NextResponse.json({ error: "Failed to add entry." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await req.json();
  if (typeof id !== "string" || !id.trim()) return NextResponse.json({ error: "id required" }, { status: 400 });
  await deleteTradeBinderEntry(session.user.id, id.trim());
  return NextResponse.json({ ok: true });
}
