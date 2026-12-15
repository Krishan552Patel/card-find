import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAlerts, createAlert, getUserById } from "@/lib/auth-queries";
import {
  parseAlertDirection,
  parseAlertTriggerType,
  parseGameSlug,
  parsePositiveNumber,
} from "@/lib/request-validation";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const alerts = await getAlerts(session.user.id);
  return NextResponse.json(alerts);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const user = await getUserById(session.user.id);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (!user.email_verified) {
      return NextResponse.json(
        { error: "Please verify your email before creating price alerts." },
        { status: 403 }
      );
    }

    const {
      cardUniqueId, cardName, imageUrl = null, thresholdCad = 1,
      direction = "both", lastPriceSeen = null,
      game = "fab", cardIdExternal = null,
      triggerType = "price_threshold", pctThreshold = null,
    } = await req.json();
    if (typeof cardUniqueId !== "string" || !cardUniqueId.trim() || typeof cardName !== "string" || !cardName.trim()) {
      return NextResponse.json({ error: "cardUniqueId and cardName required" }, { status: 400 });
    }

    const parsedThreshold = parsePositiveNumber(thresholdCad);
    if (parsedThreshold === null) {
      return NextResponse.json({ error: "thresholdCad must be greater than 0" }, { status: 400 });
    }

    const parsedDirection = parseAlertDirection(direction);
    if (!parsedDirection) {
      return NextResponse.json({ error: "direction must be one of both, up, down" }, { status: 400 });
    }

    const parsedGame = parseGameSlug(game);
    if (!parsedGame) {
      return NextResponse.json({ error: "game must be one of fab, magic, pokemon, riftbound" }, { status: 400 });
    }

    const parsedTriggerType = parseAlertTriggerType(triggerType);
    if (!parsedTriggerType) {
      return NextResponse.json({ error: "triggerType must be one of price_threshold, pct_change, in_stock, out_of_stock" }, { status: 400 });
    }

    const parsedLastPrice =
      lastPriceSeen === null || lastPriceSeen === "" ? null : parsePositiveNumber(lastPriceSeen);
    if (parsedLastPrice === null && lastPriceSeen !== null && lastPriceSeen !== "") {
      return NextResponse.json({ error: "lastPriceSeen must be greater than 0" }, { status: 400 });
    }

    const parsedPctThreshold =
      parsedTriggerType === "pct_change" ? parsePositiveNumber(pctThreshold ?? 10) : null;
    if (parsedTriggerType === "pct_change" && parsedPctThreshold === null) {
      return NextResponse.json({ error: "pctThreshold must be greater than 0" }, { status: 400 });
    }

    const trimmedCardUniqueId = cardUniqueId.trim();
    const externalId =
      typeof cardIdExternal === "string" && cardIdExternal.trim()
        ? cardIdExternal.trim()
        : parsedGame === "fab"
          ? null
          : trimmedCardUniqueId;

    const alert = await createAlert({
      userId: session.user.id,
      cardUniqueId: trimmedCardUniqueId,
      cardName: cardName.trim(),
      imageUrl: typeof imageUrl === "string" ? imageUrl : null,
      thresholdCad: parsedThreshold,
      direction: parsedDirection,
      lastPriceSeen: parsedLastPrice,
      game: parsedGame,
      cardIdExternal: externalId,
      triggerType: parsedTriggerType,
      pctThreshold: parsedPctThreshold,
    });
    return NextResponse.json(alert, { status: 201 });
  } catch (err) {
    console.error("[alerts POST]", err);
    return NextResponse.json({ error: "Failed to create alert." }, { status: 500 });
  }
}
