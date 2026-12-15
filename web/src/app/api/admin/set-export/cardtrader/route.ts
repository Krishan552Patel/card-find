import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/require-role";
import type { GameSlug } from "@/lib/auth-queries";
import { CT_CONDITION } from "@/lib/cardtrader-export";
import {
  buildRiftboundSetCsv,
  isValidCondition,
  isValidLayout,
  normalizeQuantity,
  SET_EXPORT_GAMES,
} from "@/lib/cardtrader-set-export";
import { fetchRiftboundCatalog } from "@/lib/riftbound";

/**
 * Admin: a CardTrader upload sheet for an ENTIRE set, not a user's collection.
 *
 * Riftbound only for now. The CSV builder supports all four games, but each
 * needs its own catalog fetch and identifier (magic: scryfall_id, fab:
 * expansion_code + collector_number, pokemon: name + set name), and shipping
 * an unverified sheet is worse than refusing — a wrong row lists the wrong card
 * for sale. Adding a game here is a catalog fetch plus a row map.
 *
 * `format=json` returns the sheet plus its skipped-row report so the admin page
 * can show what will be missing BEFORE the file is downloaded. `format=csv`
 * (the default) returns the file itself.
 *
 * `layout=review` (the default) adds name/collector_number/rarity columns so the
 * sheet can be read while counting; CardTrader skips them via "_" in
 * column_names. `layout=import` is the minimal tcgplayer_id sheet.
 */

export async function GET(req: NextRequest) {
  const guard = await requireRole("admin");
  if (guard) return guard;

  const p = req.nextUrl.searchParams;
  const game = (p.get("game") ?? "riftbound") as GameSlug;
  const setId = (p.get("set") ?? "").trim().toUpperCase();
  const format = p.get("format") === "json" ? "json" : "csv";
  const condition = (p.get("condition") ?? "NM").toUpperCase();
  const quantity = normalizeQuantity(p.get("quantity"));
  const layout = p.get("layout") ?? "review";

  if (!SET_EXPORT_GAMES.includes(game)) {
    return NextResponse.json(
      { error: `game must be one of ${SET_EXPORT_GAMES.join(", ")} (others are not wired up yet)` },
      { status: 400 },
    );
  }
  if (!setId) {
    return NextResponse.json({ error: "set is required, e.g. ?set=RAD" }, { status: 400 });
  }
  if (!isValidCondition(condition)) {
    return NextResponse.json(
      { error: `condition must be one of ${Object.keys(CT_CONDITION).join(", ")}` },
      { status: 400 },
    );
  }
  if (!isValidLayout(layout)) {
    return NextResponse.json({ error: "layout must be review or import" }, { status: 400 });
  }

  try {
    const catalog = await fetchRiftboundCatalog();
    const set = catalog.sets.find((s) => s.setId.toUpperCase() === setId);
    const cards = catalog.cards.filter((c) => (c.setId ?? "").toUpperCase() === setId);

    if (cards.length === 0) {
      return NextResponse.json(
        {
          error: `No cards found for set "${setId}"`,
          availableSets: catalog.sets.map((s) => s.setId).sort(),
        },
        { status: 404 },
      );
    }

    const result = buildRiftboundSetCsv(cards, { condition, quantity, layout });

    if (format === "json") {
      return NextResponse.json({
        game,
        set: setId,
        setName: set?.name ?? null,
        csv: result.csv,
        columns: result.columns,
        columnNames: result.columnNames,
        layout: result.layout,
        rowCount: result.rowCount,
        totalInSet: result.totalInSet,
        skipped: result.skipped,
      });
    }

    const filename = `cardtrader-${game}-${setId.toLowerCase()}.csv`;
    return new NextResponse(result.csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        // CardTrader's importer asks for this value, so a direct curl of this
        // endpoint still tells you what to paste.
        "X-CardTrader-Column-Names": result.columnNames,
        "X-CardTrader-Row-Count": String(result.rowCount),
        "X-CardTrader-Skipped": String(result.skipped.length),
      },
    });
  } catch (err) {
    console.error("[admin set cardtrader export]", err);
    return NextResponse.json({ error: "Export failed" }, { status: 500 });
  }
}
