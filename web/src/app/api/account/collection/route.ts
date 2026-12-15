import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getCollection, addToCollection } from "@/lib/auth-queries";
import {
  parseCardCondition,
  parseNonNegativeNumber,
  parsePositiveInteger,
} from "@/lib/request-validation";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const collection = await getCollection(session.user.id);
  return NextResponse.json(collection);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const {
      printingUniqueId,
      quantity = 1,
      condition = "NM",
      acquiredPrice = null,
      notes = null,
      game = "fab",
      cardIdExternal = null,
      finish = null,
    } = await req.json();
    if (typeof printingUniqueId !== "string" || !printingUniqueId.trim()) {
      return NextResponse.json({ error: "printingUniqueId required" }, { status: 400 });
    }

    const validGames = ["fab", "magic", "pokemon", "riftbound"];
    if (!validGames.includes(game)) {
      return NextResponse.json({ error: "game must be fab, magic, pokemon, or riftbound" }, { status: 400 });
    }

    const parsedQuantity = parsePositiveInteger(quantity);
    if (parsedQuantity === null) {
      return NextResponse.json({ error: "quantity must be a positive integer" }, { status: 400 });
    }

    const parsedCondition = parseCardCondition(condition);
    if (!parsedCondition) {
      return NextResponse.json({ error: "condition must be one of NM, LP, MP, HP, DMG" }, { status: 400 });
    }

    const parsedPrice =
      acquiredPrice === null || acquiredPrice === "" ? null : parseNonNegativeNumber(acquiredPrice);
    if (parsedPrice === null && acquiredPrice !== null && acquiredPrice !== "") {
      return NextResponse.json({ error: "acquiredPrice must be a non-negative number" }, { status: 400 });
    }

    const row = await addToCollection({
      userId: session.user.id,
      printingUniqueId: printingUniqueId.trim(),
      quantity: parsedQuantity,
      condition: parsedCondition,
      acquiredPrice: parsedPrice,
      notes: typeof notes === "string" ? notes : null,
      game,
      cardIdExternal: typeof cardIdExternal === "string" ? cardIdExternal : null,
      finish: typeof finish === "string" ? finish : null,
    });
    return NextResponse.json(row, { status: 201 });
  } catch (err) {
    console.error("[collection POST]", err);
    return NextResponse.json({ error: "Failed to add to collection." }, { status: 500 });
  }
}
