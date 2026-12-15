import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { parseDeckList } from "@/lib/deck-parser";
import { lookupCardsByNames } from "@/lib/queries";
import { getUserOwnedCardUniqueIds } from "@/lib/auth-queries";

export interface ParsedCardResult {
  inputName: string;
  inputQty: number;
  uniqueId: string | null;
  cardName: string | null;
  imageUrl: string | null;
  ownedQty: number | null; // null when cross-reference not requested
  notFound: boolean;
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { deckList, crossReference = false } = body as {
    deckList: string;
    crossReference?: boolean;
  };

  if (!deckList || typeof deckList !== "string") {
    return NextResponse.json({ error: "deckList required" }, { status: 400 });
  }

  const parsed = parseDeckList(deckList);
  if (parsed.length === 0) {
    return NextResponse.json({ error: "No cards found in deck list" }, { status: 400 });
  }

  // Deduplicate names for the DB lookup
  const uniqueNames = [...new Set(parsed.map((c) => c.name))];
  const [dbCards, ownedIds] = await Promise.all([
    lookupCardsByNames(uniqueNames),
    crossReference ? getUserOwnedCardUniqueIds(session.user.id) : Promise.resolve(null as Set<string> | null),
  ]);

  // Build a case-insensitive name -> card map (take first match per name)
  const cardByName = new Map<string, (typeof dbCards)[0]>();
  for (const card of dbCards) {
    const key = card.name.toLowerCase();
    if (!cardByName.has(key)) cardByName.set(key, card);
  }

  const results: ParsedCardResult[] = parsed.map((entry) => {
    const match = cardByName.get(entry.name.toLowerCase()) ?? null;
    return {
      inputName: entry.name,
      inputQty: entry.qty,
      uniqueId: match?.unique_id ?? null,
      cardName: match?.name ?? null,
      imageUrl: match?.image_url ?? null,
      ownedQty: ownedIds && match ? (ownedIds.has(match.unique_id) ? 1 : 0) : null,
      notFound: !match,
    };
  });

  return NextResponse.json({ results, total: results.length });
}
