import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { parseMagicDeckList } from "@/lib/magic-deck-parser";
import { getMagicDeckCardOptions } from "@/lib/magic-prices";
import type {
  MagicDeckCardInput,
  MagicDeckCheckoutResult,
  MagicDeckCheckoutResponse,
  MagicDeckCardOption,
} from "@/lib/types";

const BATCH_SIZE = 10;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { deckList } = (await req.json()) as { deckList: string };
  if (!deckList || typeof deckList !== "string") {
    return NextResponse.json({ error: "deckList required" }, { status: 400 });
  }

  const parsed = parseMagicDeckList(deckList);
  if (parsed.length === 0) {
    return NextResponse.json({ error: "No cards found in deck list" }, { status: 400 });
  }

  // We don't run sideboard pricing for now — keep the inputs but skip lookup.
  const mainboard = parsed.filter((entry) => !entry.sideboard);
  const sideboard = parsed.filter((entry) => entry.sideboard);

  const results: MagicDeckCheckoutResult[] = [];
  for (let i = 0; i < mainboard.length; i += BATCH_SIZE) {
    const batch = mainboard.slice(i, i + BATCH_SIZE);
    const settled = await Promise.all(
      batch.map((entry) =>
        getMagicDeckCardOptions({
          name: entry.name,
          setHint: entry.setHint,
          collectorNumber: entry.collectorNumber,
        }),
      ),
    );

    for (let j = 0; j < batch.length; j++) {
      const entry = batch[j];
      const { matched, listings } = settled[j];
      const input: MagicDeckCardInput = entry;
      const first = matched[0];

      const options: MagicDeckCardOption[] = listings.map((row) => {
        const card = matched.find((c) => c.id.toLowerCase() === row.scryfall_id.toLowerCase());
        return {
          retailerSlug: row.retailer_slug,
          retailerName: row.retailer_name,
          scryfallId: row.scryfall_id,
          setCode: card?.setCode ?? null,
          setName: card?.setName ?? null,
          collectorNumber: card?.collectorNumber ?? null,
          price: row.price_cad,
          productUrl: row.product_url,
          productTitle: row.product_title,
          variantTitle: row.variant_title,
          condition: row.condition,
          finish: row.finish,
        };
      });

      results.push({
        input,
        scryfallId: first?.id ?? null,
        cardName: first?.name ?? null,
        imageUrl: first?.imageUrl ?? null,
        options,
      });
    }
  }

  // Append sideboard entries with empty options so the UI can still show them
  // labelled. (Future: also price the sideboard once foiling/printing-picker UX
  // is settled.)
  for (const entry of sideboard) {
    results.push({
      input: entry,
      scryfallId: null,
      cardName: null,
      imageUrl: null,
      options: [],
    });
  }

  const retailerMap = new Map<string, string>();
  for (const r of results) {
    for (const opt of r.options) {
      retailerMap.set(opt.retailerSlug, opt.retailerName);
    }
  }
  const retailers = Array.from(retailerMap.entries()).map(([slug, name]) => ({ slug, name }));

  const response: MagicDeckCheckoutResponse = { results, retailers };
  return NextResponse.json(response);
}
