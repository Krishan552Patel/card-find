import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { parseDeckListDetailed } from "@/lib/deck-parser";
import { parseMagicDeckListDetailed } from "@/lib/magic-deck-parser";
import { parseRiftboundDeckListDetailed } from "@/lib/riftbound-deck-parser";
import { getMagicDeckCardOptionsBatch } from "@/lib/magic-prices";
import { getDeckCardAllPricesBatch } from "@/lib/queries";
import {
  fetchRiftboundCatalog,
  type RiftboundCatalogCard,
} from "@/lib/riftbound";
import { getRiftboundCardPrices } from "@/lib/riftbound-prices";
import type {
  DeckCard,
  DeckEstimateGame,
  DeckEstimateInput,
  DeckEstimateOption,
  DeckEstimateResponse,
  DeckEstimateResult,
} from "@/lib/types";

// ponytail: Riftbound still fans out per card — its per-card prices are Redis
// cached and Riftbound decks are small. Batch it like FAB/Magic if cold-cache
// Riftbound estimates ever show up as slow.
const BATCH_SIZE = 8;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as { game?: string; deckList?: string };
  const game: DeckEstimateGame | null =
    body.game === "fab" || body.game === "magic" || body.game === "riftbound" ? body.game : null;
  if (!game) {
    return NextResponse.json({ error: "Choose Flesh and Blood, Magic, or Riftbound." }, { status: 400 });
  }

  if (!body.deckList || typeof body.deckList !== "string") {
    return NextResponse.json({ error: "deckList required" }, { status: 400 });
  }

  const response =
    game === "fab"
      ? await estimateFabDeck(body.deckList)
      : game === "magic"
        ? await estimateMagicDeck(body.deckList)
        : await estimateRiftboundDeck(body.deckList);

  if (response.results.length === 0) {
    return NextResponse.json({ error: "No cards found in deck list" }, { status: 400 });
  }

  return NextResponse.json(response);
}

async function estimateFabDeck(deckList: string): Promise<DeckEstimateResponse> {
  const { entries, unparsedLines } = parseDeckListDetailed(deckList);
  const parsed: DeckCard[] = entries;

  // One batched lookup for the whole list — the per-line loop this replaced
  // issued three Oracle queries per card against a pool of four connections,
  // which is what made a 60-card estimate take tens of seconds.
  const priceRowsByEntry = await getDeckCardAllPricesBatch(
    parsed.map((entry) => ({ name: entry.name, pitch: entry.pitch })),
  ).catch((error) => {
    console.warn("Flesh and Blood deck price lookup failed", error);
    return parsed.map(() => []);
  });

  const results: DeckEstimateResult[] = parsed.map((entry, entryIndex) => {
    const rows = priceRowsByEntry[entryIndex] ?? [];
    const first = rows[0];
    const input: DeckEstimateInput = {
      qty: entry.qty,
      name: entry.name,
      section: pitchSection(entry.pitch),
      setHint: null,
      collectorNumber: null,
      sideboard: false,
    };

    const options: DeckEstimateOption[] = rows.map((row, index) => {
      const foiling = row.foiling ?? "S";
      const printingKey = [
        row.card_unique_id.toLowerCase(),
        row.set_id ?? "",
        row.card_id ?? "",
        foiling,
        row.edition ?? "",
        row.rarity ?? "",
      ].join("|");
      const printingLabel = [
        row.set_id,
        row.card_id ? `#${row.card_id}` : null,
        fabFoilingLabel(foiling),
        row.edition,
        row.rarity,
      ].filter(Boolean).join(" ");

      return {
        id: `fab-${row.retailer_slug}-${row.shopify_variant_id}-${index}`,
        retailerSlug: row.retailer_slug,
        retailerName: row.retailer_name,
        variantId: row.shopify_variant_id,
        cardId: row.card_unique_id,
        cardName: row.card_name,
        setCode: row.set_id,
        setName: null,
        collectorNumber: row.card_id,
        printingKey,
        printingLabel: printingLabel || row.card_name,
        price: row.price_cad,
        productUrl: row.product_url,
        productTitle: null,
        variantTitle: null,
        condition: "NM",
        finish: row.foiling,
        foiling: row.foiling,
        edition: row.edition,
        rarity: row.rarity,
        imageUrl: row.image_url,
      };
    });

    return {
      input,
      cardId: first?.card_unique_id ?? null,
      cardName: first?.card_name ?? null,
      imageUrl: first?.image_url ?? null,
      options,
    };
  });

  return {
    game: "fab",
    results,
    retailers: collectRetailers(results),
    unparsedLines,
  };
}

async function estimateMagicDeck(deckList: string): Promise<DeckEstimateResponse> {
  const { entries: parsed, unparsedLines } = parseMagicDeckListDetailed(deckList);

  // One listings query for the whole list. Double-faced cards pasted as just
  // the front face are handled inside the batch lookup.
  const settled = await getMagicDeckCardOptionsBatch(
    parsed.map((entry) => ({
      name: entry.name,
      setHint: entry.setHint,
      collectorNumber: entry.collectorNumber,
    })),
  ).catch((error) => {
    console.warn("Magic deck price lookup failed", error);
    return parsed.map(() => ({ matched: [], listings: [] }));
  });

  const results: DeckEstimateResult[] = parsed.map((entry, entryIndex) => {
    const { matched, listings } = settled[entryIndex] ?? { matched: [], listings: [] };
    const first = matched[0];
    const input: DeckEstimateInput = {
      qty: entry.qty,
      name: entry.name,
      section: entry.sideboard ? "Sideboard" : "MainDeck",
      setHint: entry.setHint,
      collectorNumber: entry.collectorNumber,
      sideboard: entry.sideboard,
    };

    const options: DeckEstimateOption[] = listings.map((row, index) => {
      const card = matched.find((candidate) => {
        return candidate.id.toLowerCase() === row.scryfall_id.toLowerCase();
      });
      const printingKey = [
        row.scryfall_id.toLowerCase(),
        row.finish ?? "",
        card?.setCode ?? "",
        card?.collectorNumber ?? "",
      ].join("|");
      const printingLabel = [
        card?.setCode,
        card?.collectorNumber ? `#${card.collectorNumber}` : null,
        row.finish && row.finish.toLowerCase() !== "regular" ? row.finish : null,
      ].filter(Boolean).join(" ");

      return {
        id: `magic-${row.retailer_slug}-${row.scryfall_id}-${index}`,
        retailerSlug: row.retailer_slug,
        retailerName: row.retailer_name,
        variantId: row.external_variant_id,
        cardId: row.scryfall_id,
        cardName: card?.name ?? entry.name,
        setCode: card?.setCode ?? null,
        setName: card?.setName ?? null,
        collectorNumber: card?.collectorNumber ?? null,
        printingKey,
        printingLabel: printingLabel || "Cheapest printing",
        price: row.price_cad,
        productUrl: row.product_url,
        productTitle: row.product_title,
        variantTitle: row.variant_title,
        condition: row.condition,
        finish: row.finish,
        imageUrl: card?.imageUrl ?? null,
      };
    });

    return {
      input,
      cardId: first?.id ?? null,
      cardName: first?.name ?? null,
      imageUrl: first?.imageUrl ?? null,
      options,
    };
  });

  return {
    game: "magic",
    results,
    retailers: collectRetailers(results),
    unparsedLines,
  };
}

async function estimateRiftboundDeck(deckList: string): Promise<DeckEstimateResponse> {
  const { entries: parsed, unparsedLines } = parseRiftboundDeckListDetailed(deckList);
  const catalog = await fetchRiftboundCatalog();
  const results: DeckEstimateResult[] = [];

  for (let i = 0; i < parsed.length; i += BATCH_SIZE) {
    const batch = parsed.slice(i, i + BATCH_SIZE);
    const settled = await Promise.all(
      batch.map(async (entry) => {
        const matched = findRiftboundCardsByName(catalog.cards, entry.name).slice(0, 8);
        const priceSets = await Promise.all(
          matched.map((card) =>
            getRiftboundCardPrices(card.riftboundId).catch((error) => {
              console.warn("Riftbound deck price lookup failed", card.riftboundId, error);
              return [];
            }),
          ),
        );
        return { matched, priceSets };
      }),
    );

    for (let j = 0; j < batch.length; j++) {
      const entry = batch[j];
      const { matched, priceSets } = settled[j];
      const first = matched[0];
      const input: DeckEstimateInput = {
        qty: entry.qty,
        name: entry.name,
        section: entry.section,
        setHint: null,
        collectorNumber: null,
        sideboard: entry.sideboard,
      };

      const options = priceSets.flatMap((prices, cardIndex) => {
        const card = matched[cardIndex];
        return prices
          .filter((row) => row.in_stock && row.price_cad > 0)
          .map((row, index): DeckEstimateOption => {
            const printingKey = [
              card.riftboundId.toLowerCase(),
              card.setId ?? "",
              card.collectorNumber ?? "",
            ].join("|");
            const printingLabel = [
              card.setId,
              card.collectorNumber != null ? `#${card.collectorNumber}` : null,
              card.rarity,
            ].filter(Boolean).join(" ");

            return {
              id: `riftbound-${row.retailer_slug}-${card.riftboundId}-${index}`,
              retailerSlug: row.retailer_slug,
              retailerName: row.retailer_name,
              variantId: row.external_variant_id,
              cardId: card.riftboundId,
              cardName: card.name,
              setCode: card.setId,
              setName: card.setName,
              collectorNumber: card.collectorNumber == null ? null : String(card.collectorNumber),
              printingKey,
              printingLabel: printingLabel || card.riftboundId,
              price: row.price_cad,
              productUrl: row.product_url,
              productTitle: row.product_title,
              variantTitle: row.variant_title,
              condition: row.condition,
              finish: null,
              imageUrl: card.imageUrl,
            };
          });
      });

      results.push({
        input,
        cardId: first?.riftboundId ?? null,
        cardName: first?.name ?? null,
        imageUrl: first?.imageUrl ?? null,
        options,
      });
    }
  }

  return {
    game: "riftbound",
    results,
    retailers: collectRetailers(results),
    unparsedLines,
  };
}

function collectRetailers(results: DeckEstimateResult[]) {
  const retailers = new Map<string, string>();
  for (const result of results) {
    for (const option of result.options) {
      retailers.set(option.retailerSlug, option.retailerName);
    }
  }
  return Array.from(retailers.entries())
    .map(([slug, name]) => ({ slug, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function pitchSection(pitch: string | null) {
  if (pitch === "1") return "Red pitch";
  if (pitch === "2") return "Yellow pitch";
  if (pitch === "3") return "Blue pitch";
  return "Deck";
}

function fabFoilingLabel(foiling: string | null) {
  if (foiling === "R") return "Rainbow Foil";
  if (foiling === "C") return "Cold Foil";
  if (foiling === "G") return "Gold Cold Foil";
  if (foiling === "S") return "Standard";
  return foiling;
}

function findRiftboundCardsByName(cards: RiftboundCatalogCard[], name: string) {
  const target = normalizeName(name);
  if (!target) return [];
  const exact = cards.filter((card) => normalizeName(card.name) === target);
  if (exact.length > 0) return exact;
  return cards.filter((card) => normalizeName(card.name.replace(/\s+\(.*?\)$/g, "")) === target);
}

function normalizeName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .replace(/\s+/g, " ");
}
