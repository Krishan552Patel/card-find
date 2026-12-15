import { NextRequest, NextResponse } from "next/server";
import {
  getAllActiveAlertsWithUsers,
  bulkUpdateAlertPrices,
  insertAlertHistory,
  getNotificationPreferences,
  recordAlertProcessorRun,
} from "@/lib/auth-queries";
import { getLowestNMPrices } from "@/lib/queries";
import { getMagicLowestPrices } from "@/lib/magic-prices";
import { getRiftboundLowestPrices } from "@/lib/riftbound-prices";
import { getPokemonLowestPrices } from "@/lib/pokemon-prices";
import { sendAlertDigest, type AlertDigestItem } from "@/lib/email";
import { secretsMatch } from "@/lib/request-validation";
import * as Sentry from "@sentry/nextjs";
import type { GameSlug } from "@/lib/auth-queries";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  process.env.NEXTAUTH_URL?.trim() ||
  "http://localhost:3000";

/** Returns the detail-page URL for any game's card. */
function cardDetailUrl(game: GameSlug, cardUniqueId: string, cardIdExternal: string | null): string {
  const ext = cardIdExternal ?? cardUniqueId;
  switch (game) {
    case "magic":     return `${SITE_URL}/magic/cards/${encodeURIComponent(ext)}`;
    case "pokemon":   return `${SITE_URL}/pokemon/cards/${encodeURIComponent(ext)}`;
    case "riftbound": return `${SITE_URL}/riftbound/cards/${encodeURIComponent(ext)}`;
    default:          return `${SITE_URL}/cards/${cardUniqueId}`;
  }
}

interface ProcessorSummary {
  processed: number;
  withoutCurrentPrice: number;
  triggered: number;
  emailsSent: number;
  emailsSuppressed: number;
  emailsFailed: number;
}

async function recordRunSafely(
  startedAt: Date,
  status: "success" | "error",
  summary: ProcessorSummary,
  errorMessage: string | null = null
) {
  try {
    await recordAlertProcessorRun({
      startedAt,
      finishedAt: new Date(),
      status,
      processed: summary.processed,
      withoutCurrentPrice: summary.withoutCurrentPrice,
      triggered: summary.triggered,
      emailsSent: summary.emailsSent,
      emailsSuppressed: summary.emailsSuppressed,
      emailsFailed: summary.emailsFailed,
      errorMessage,
    });
  } catch (err) {
    console.error("[alerts/process] failed to record run", err);
    Sentry.captureException(err, { tags: { scope: "alerts-process-log" } });
  }
}

export async function POST(req: NextRequest) {
  // Verify cron secret
  const configuredSecret = process.env.CRON_SECRET;
  if (!configuredSecret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 500 });
  }
  const secret = req.headers.get("x-cron-secret");
  if (!secretsMatch(secret, configuredSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = new Date();
  const summary: ProcessorSummary = {
    processed: 0,
    withoutCurrentPrice: 0,
    triggered: 0,
    emailsSent: 0,
    emailsSuppressed: 0,
    emailsFailed: 0,
  };

  try {
    const alerts = await getAllActiveAlertsWithUsers();
    summary.processed = alerts.length;
    if (alerts.length === 0) {
      await recordRunSafely(startedAt, "success", summary);
      return NextResponse.json(summary);
    }

    // Partition alerts by game so we fetch prices in one call per game.
    const fabIds       = [...new Set(alerts.filter(a => a.game === "fab").map(a => a.card_unique_id))];
    const magicIds     = alerts.filter(a => a.game === "magic").map(a => (a.card_id_external ?? a.card_unique_id).toLowerCase()).filter(Boolean);
    const riftboundIds = alerts.filter(a => a.game === "riftbound").map(a => (a.card_id_external ?? a.card_unique_id).toLowerCase()).filter(Boolean);
    const pokemonIds   = alerts.filter(a => a.game === "pokemon").map(a => (a.card_id_external ?? a.card_unique_id).toLowerCase()).filter(Boolean);

    // Fetch lowest NM in-stock prices per game in parallel.
    // Each helper short-circuits to an empty result when there's nothing to look up.
    const [fabPrices, magicPriceMap, riftboundPriceMap, pokemonPriceMap] = await Promise.all([
      getLowestNMPrices(fabIds),
      magicIds.length ? getMagicLowestPrices() : Promise.resolve(new Map<string, number>()),
      riftboundIds.length ? getRiftboundLowestPrices() : Promise.resolve(new Map<string, number>()),
      pokemonIds.length ? getPokemonLowestPrices() : Promise.resolve(new Map<string, number>()),
    ]);

    /** Resolve current NM price for any alert's card. */
    function resolvePrice(
      game: GameSlug,
      cardUniqueId: string,
      cardIdExternal: string | null,
    ): number | undefined {
      const ext = (cardIdExternal ?? cardUniqueId).toLowerCase();
      switch (game) {
        case "magic":     return ext ? magicPriceMap.get(ext) : undefined;
        case "riftbound": return ext ? riftboundPriceMap.get(ext) : undefined;
        case "pokemon":   return ext ? pokemonPriceMap.get(ext) : undefined;
        default:          return fabPrices[cardUniqueId];
      }
    }

    type TriggeredAlert = AlertDigestItem & {
      alertId: string;
      userId: string;
      userEmail: string;
      userEmailVerified: boolean;
      userName: string | null;
      newPrice: number;
      triggerType: string;
    };

    const triggered: TriggeredAlert[] = [];
    const updates: {
      id: string;
      last_price_seen?: number | null;
      last_in_stock?: boolean;
      last_notified_at?: boolean;
    }[] = [];
    let withoutCurrentPrice = 0;

    for (const alert of alerts) {
      const currentPrice    = resolvePrice(alert.game, alert.card_unique_id, alert.card_id_external);
      const currentlyInStock = currentPrice !== undefined;
      const triggerType     = alert.trigger_type ?? "price_threshold";
      const prevInStock     = alert.last_in_stock; // true | false | null (first run)

      // Always record the latest state (price only when in stock).
      const update: { id: string; last_price_seen?: number | null; last_in_stock?: boolean; last_notified_at?: boolean } = {
        id: alert.id,
        last_price_seen: currentlyInStock ? currentPrice : null,
        last_in_stock: currentlyInStock,
      };

      let shouldFire = false;
      let triggerLabel: string | undefined;

      if (triggerType === "in_stock") {
        // Fire when a previously out-of-stock card comes back in stock.
        if (currentlyInStock && prevInStock === false) {
          shouldFire = true;
          triggerLabel = "Back in stock";
        }
      } else if (triggerType === "out_of_stock") {
        // Fire when a previously in-stock card goes out of stock.
        if (!currentlyInStock && prevInStock === true) {
          shouldFire = true;
          triggerLabel = "Now out of stock";
        }
      } else {
        // Price-based triggers need a current price + a prior price baseline.
        if (currentPrice === undefined) {
          withoutCurrentPrice++;
        } else if (alert.last_price_seen !== null) {
          const oldPrice  = alert.last_price_seen;
          const priceDiff = currentPrice - oldPrice;
          const changeAbs = Math.abs(priceDiff);
          const direction = priceDiff > 0 ? "up" : "down";
          const dirOk     = alert.direction === "both" || alert.direction === direction;

          if (triggerType === "pct_change") {
            const pct = oldPrice > 0 ? Math.abs((priceDiff / oldPrice) * 100) : 0;
            shouldFire = pct >= (alert.pct_threshold ?? 10) && dirOk;
          } else {
            // price_threshold (default)
            shouldFire = changeAbs >= alert.threshold_cad && dirOk;
          }
        }
      }

      if (shouldFire) {
        update.last_notified_at = true;
        const oldPrice  = alert.last_price_seen ?? currentPrice ?? 0;
        const newPrice  = currentPrice ?? oldPrice;
        const priceDiff = newPrice - oldPrice;
        triggered.push({
          alertId: alert.id,
          userId: alert.user_id,
          userEmail: alert.user_email,
          userEmailVerified: alert.user_email_verified,
          userName: alert.user_name,
          cardName: alert.card_name ?? "Unknown card",
          imageUrl: alert.image_url,
          oldPrice,
          newPrice,
          changeAbs: Math.abs(priceDiff),
          changePct: oldPrice > 0 ? (priceDiff / oldPrice) * 100 : 0,
          direction: priceDiff >= 0 ? "up" : "down",
          cardUrl: cardDetailUrl(alert.game, alert.card_unique_id, alert.card_id_external),
          triggerLabel,
          triggerType,
        });
      }

      updates.push(update);
    }

    await bulkUpdateAlertPrices(updates);

    // Record every fired alert in the history log.
    if (triggered.length > 0) {
      await insertAlertHistory(triggered.map((t) => ({
        alertId: t.alertId,
        userId: t.userId,
        cardName: t.cardName,
        triggerType: t.triggerType,
        priceAtFire: t.newPrice,
        retailer: null,
      })));
    }

    // Group by user and send one digest per user
    const byUser = new Map<string, TriggeredAlert[]>();
    for (const t of triggered) {
      if (!byUser.has(t.userId)) byUser.set(t.userId, []);
      byUser.get(t.userId)!.push(t);
    }

    summary.triggered = triggered.length;
    summary.withoutCurrentPrice = withoutCurrentPrice;
    for (const [userId, items] of byUser) {
      // Respect the user's notification preferences. The fire is already
      // logged to alert_history (in-app record); we only gate the email here.
      const prefs = await getNotificationPreferences(userId);
      if (!prefs.email_alerts || prefs.in_app_only || prefs.email_digest === "off") {
        summary.emailsSuppressed++;
        continue;
      }
      const { userEmail, userEmailVerified, userName } = items[0];
      if (!userEmailVerified) {
        summary.emailsSuppressed++;
        continue;
      }
      if (!userEmail) {
        summary.emailsFailed++;
        continue;
      }
      // Isolate each user's send: one failing recipient (bad address, Resend
      // hiccup) must not abort the rest of the batch. The fire is already
      // recorded in alert_history regardless of email success.
      try {
        await sendAlertDigest(userEmail, userName, items.map(i => ({
          cardName: i.cardName,
          imageUrl: i.imageUrl,
          oldPrice: i.oldPrice,
          newPrice: i.newPrice,
          changeAbs: i.changeAbs,
          changePct: i.changePct,
          direction: i.direction,
          cardUrl: i.cardUrl,
          triggerLabel: i.triggerLabel,
        })));
        summary.emailsSent++;
      } catch (err) {
        summary.emailsFailed++;
        console.error("[alerts/process] digest send failed", { userId });
        Sentry.captureException(err, { tags: { scope: "alerts-process" }, extra: { userId, items: items.length } });
      }
    }

    await recordRunSafely(startedAt, "success", summary);
    return NextResponse.json(summary);
  } catch (err) {
    console.error("[alerts/process]", err);
    Sentry.captureException(err, { tags: { scope: "alerts-process" } });
    await recordRunSafely(startedAt, "error", summary, err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: "Processing failed." }, { status: 500 });
  }
}
