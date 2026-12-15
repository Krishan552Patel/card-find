import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  getCollectionValueSnapshots,
  upsertCollectionValueSnapshot,
  type CollectionValueSnapshot,
} from "@/lib/auth-queries";

export const dynamic = "force-dynamic";

interface SnapshotSummary {
  snapshots: CollectionValueSnapshot[];
  latest: CollectionValueSnapshot | null;
  previous: CollectionValueSnapshot | null;
  changeCad: number | null;
  changePercent: number | null;
}

function summarize(snapshots: CollectionValueSnapshot[]): SnapshotSummary {
  const latest = snapshots[0] ?? null;
  const previous = snapshots[1] ?? null;
  const changeCad = latest && previous
    ? latest.market_value_cad - previous.market_value_cad
    : null;
  const changePercent =
    changeCad !== null && previous && previous.market_value_cad > 0
      ? (changeCad / previous.market_value_cad) * 100
      : null;

  return { snapshots, latest, previous, changeCad, changePercent };
}

function parseNonNegative(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function parseNonNegativeInteger(value: unknown): number | null {
  const number = parseNonNegative(value);
  return number !== null && Number.isInteger(number) ? number : null;
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const snapshots = await getCollectionValueSnapshots(session.user.id, 30);
  return NextResponse.json(summarize(snapshots));
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const marketValueCad = parseNonNegative(body.marketValueCad);
    const costBasisCad = parseNonNegative(body.costBasisCad);
    const totalCards = parseNonNegativeInteger(body.totalCards);
    const pricedCards = parseNonNegativeInteger(body.pricedCards);

    if (
      marketValueCad === null ||
      costBasisCad === null ||
      totalCards === null ||
      pricedCards === null ||
      pricedCards > totalCards
    ) {
      return NextResponse.json({ error: "Invalid collection snapshot payload." }, { status: 400 });
    }

    await upsertCollectionValueSnapshot({
      userId: session.user.id,
      marketValueCad,
      costBasisCad,
      totalCards,
      pricedCards,
    });

    const snapshots = await getCollectionValueSnapshots(session.user.id, 30);
    return NextResponse.json(summarize(snapshots), { status: 201 });
  } catch (error) {
    console.error("[collection/value-snapshots]", error);
    return NextResponse.json({ error: "Failed to save collection value snapshot." }, { status: 500 });
  }
}
