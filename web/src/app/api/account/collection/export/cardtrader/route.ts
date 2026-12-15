import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getCollection, type GameSlug } from "@/lib/auth-queries";
import { buildCardTraderCsv, type CardTraderInputRow } from "@/lib/cardtrader-export";
import { fetchMagicCatalog, findMagicCard } from "@/lib/magic";
import { fetchRiftboundCatalog, findRiftboundCard } from "@/lib/riftbound";

const VALID_GAMES: GameSlug[] = ["fab", "magic", "pokemon", "riftbound"];

/**
 * Builds the CardTrader upload sheet for one game.
 *
 * One game per request because CardTrader's importer takes one CSV per game.
 * Returns JSON rather than the file itself so the collection page can show what
 * was skipped before the user uploads — a silently short sheet is the failure
 * mode worth avoiding here.
 *
 * Hidden rows are excluded: "hidden" means hidden from shared views, and a
 * CardTrader listing is as shared as it gets.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const game = req.nextUrl.searchParams.get("game") as GameSlug | null;
  if (!game || !VALID_GAMES.includes(game)) {
    return NextResponse.json(
      { error: `game must be one of ${VALID_GAMES.join(", ")}` },
      { status: 400 },
    );
  }

  try {
    const collection = await getCollection(session.user.id);
    const rows = collection.filter((row) => row.game === game && !row.hidden);

    // Only Magic and Riftbound need a catalog pass here: their CardTrader
    // identifiers (scryfall id / tcgplayer id) are catalog facts we do not
    // store on the collection row.
    const magic = game === "magic" && rows.length ? await fetchMagicCatalog() : null;
    const riftbound = game === "riftbound" && rows.length ? await fetchRiftboundCatalog() : null;

    const inputs: CardTraderInputRow[] = rows.map((row) => {
      const key = row.card_id_external ?? row.printing_unique_id;
      const magicCard = magic ? findMagicCard(magic, key) : null;
      const riftboundCard = riftbound ? findRiftboundCard(riftbound, key) : null;

      return {
        game: row.game,
        quantity: row.quantity,
        condition: row.condition,
        name: row.card_name,
        setId: row.set_id,
        setName: row.set_name,
        collectorNumber: row.card_id,
        edition: row.edition,
        foiling: row.game === "fab" ? row.foiling : row.finish,
        scryfallId: magicCard?.id ?? null,
        tcgplayerId: riftboundCard?.tcgplayerId ?? null,
      };
    });

    const result = buildCardTraderCsv(game, inputs);
    return NextResponse.json({
      game,
      csv: result.csv,
      columnNames: result.columnNames,
      rowCount: result.rowCount,
      totalInCollection: rows.length,
      skipped: result.skipped,
    });
  } catch (err) {
    console.error("[collection cardtrader export]", err);
    return NextResponse.json({ error: "Export failed" }, { status: 500 });
  }
}
