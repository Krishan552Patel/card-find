import "server-only";

import { getCardPrintings } from "@/lib/queries";
import {
  buildR2ObjectKey,
  fetchPrivateR2Json,
  hasPrivateR2Config,
} from "@/lib/data/r2-object";
import type { RiftboundPriceHistoryPoint } from "@/lib/riftbound-prices";
import {
  getMagicCardHistory as getOracleMagicCardHistory,
  type MagicPriceHistoryPoint,
} from "@/lib/magic-prices";
import {
  getPokemonCardHistory as getOraclePokemonCardHistory,
  type PokemonPriceHistoryPoint,
} from "@/lib/pokemon-prices";
import type { CardCondition, PriceHistoryPoint, Printing } from "@/lib/types";

export const PRICE_CACHE_TAG = "prices";

export interface R2PriceHistoryPoint {
  d: string;
  avg?: number;
  low?: number;
  stores?: Record<string, number>;
}

interface R2CurrentPrice {
  retailer: string;
  retailerName?: string;
  condition?: string;
  priceCad?: number;
}

interface R2CardBundle {
  current?: R2CurrentPrice[];
  history?: R2PriceHistoryPoint[];
}

type R2SetDocument =
  | {
      schemaVersion?: number;
      game?: string;
      set?: string;
      cards?: Record<string, R2CardBundle | R2PriceHistoryPoint[]>;
    }
  | Record<string, R2PriceHistoryPoint[]>;

const RETAILER_NAMES: Record<string, string> = {
  invasion: "Invasion",
  gobelin: "Gobelin",
  etb: "ETB",
  market: "Market average",
};

export async function fetchCardHistory(
  gameSlug: string,
  setSlug: string,
  cardId: string,
): Promise<R2PriceHistoryPoint[] | null> {
  return fetchR2CardHistory(gameSlug, setSlug, cardId);
}

export async function fetchFabCardHistory(
  cardUniqueId: string,
  printings?: Printing[],
): Promise<PriceHistoryPoint[]> {
  if (!hasPriceDataSource()) return [];

  const cardPrintings = printings ?? (await getCardPrintings(cardUniqueId));

  // A card's printings cluster into a handful of sets and each set file holds
  // every printing in that set — fetch each distinct set document once, in
  // parallel, instead of one sequential R2 round-trip per printing.
  const setSlugs = Array.from(
    new Set(
      cardPrintings
        .map((printing) => String(printing.set_id ?? "").toLowerCase())
        .filter(Boolean),
    ),
  );
  const docs = await Promise.all(
    setSlugs.map((slug) => fetchR2SetDocument("fab", slug)),
  );
  const docBySlug = new Map(setSlugs.map((slug, index) => [slug, docs[index]]));

  const rows: PriceHistoryPoint[] = [];
  for (const printing of cardPrintings) {
    const setSlug = String(printing.set_id ?? "").toLowerCase();
    const doc = setSlug ? docBySlug.get(setSlug) : null;
    if (!doc) continue;

    const bundle = findR2CardBundle(doc, printing.unique_id);
    if (!bundle) continue;
    const history = normalizeR2History(bundle);
    if (!history?.length) continue;

    rows.push(...expandFabHistoryPoints(history, printing));
  }

  return rows;
}

export async function fetchRiftboundCardHistory(
  riftboundId: string,
  setSlug = deriveRiftboundSetSlug(riftboundId),
): Promise<RiftboundPriceHistoryPoint[]> {
  if (!hasPriceDataSource()) return [];

  const history = await fetchCardHistory("riftbound", setSlug, riftboundId);
  if (!history?.length) return [];

  return expandRiftboundHistoryPoints(history, riftboundId);
}

async function fetchR2CardHistory(
  gameSlug: string,
  setSlug: string,
  cardId: string,
): Promise<R2PriceHistoryPoint[] | null> {
  const doc = await fetchR2SetDocument(gameSlug, setSlug);
  if (!doc) return null;
  const bundle = findR2CardBundle(doc, cardId);
  if (!bundle) return null;
  return normalizeR2History(bundle);
}

async function fetchR2SetDocument(
  gameSlug: string,
  setSlug: string,
): Promise<R2SetDocument | null> {
  const key = buildPriceDataKey(gameSlug, setSlug);
  const url = buildPriceDataUrl(key);

  try {
    return url
      ? await fetchPublicR2Json<R2SetDocument>(url)
      : await fetchPrivateR2Json<R2SetDocument>(key, PRICE_CACHE_TAG);
  } catch (error) {
    console.warn(`Price R2 fetch failed for ${gameSlug}/${setSlug}`, error);
    return null;
  }
}

function expandFabHistoryPoints(
  history: R2PriceHistoryPoint[],
  printing: Printing,
): PriceHistoryPoint[] {
  return history.flatMap((point) =>
    Object.entries(historyStores(point)).map(([retailerSlug, price]) => ({
      scraped_date: point.d,
      price_cad: price,
      in_stock: true,
      retailer_slug: retailerSlug,
      retailer_name: RETAILER_NAMES[retailerSlug] ?? retailerSlug,
      printing_unique_id: printing.unique_id,
      card_id: printing.card_id,
      foiling: printing.foiling,
      edition: printing.edition,
      condition: "NM" as CardCondition,
    })),
  );
}

function expandRiftboundHistoryPoints(
  history: R2PriceHistoryPoint[],
  riftboundId: string,
): RiftboundPriceHistoryPoint[] {
  return history.flatMap((point) =>
    Object.entries(historyStores(point)).map(([retailerSlug, price]) => ({
      scraped_date: point.d,
      price_cad: price,
      in_stock: true,
      retailer_slug: retailerSlug,
      retailer_name: RETAILER_NAMES[retailerSlug] ?? retailerSlug,
      riftbound_id: riftboundId,
      condition: "NM",
    })),
  );
}

function historyStores(point: R2PriceHistoryPoint): Record<string, number> {
  if (point.stores && Object.keys(point.stores).length > 0) return point.stores;
  const price = point.low ?? point.avg;
  return typeof price === "number" && Number.isFinite(price) ? { market: price } : {};
}

function findR2CardBundle(doc: R2SetDocument, cardId: string): R2CardBundle | R2PriceHistoryPoint[] | null {
  const envelope = doc as { cards?: unknown };
  const source = isRecord(envelope.cards) ? envelope.cards : doc;
  if (!isRecord(source)) return null;

  const cards = source as Record<string, R2CardBundle | R2PriceHistoryPoint[]>;

  const direct = cards[cardId];
  if (direct) return direct;

  const lowerCardId = cardId.toLowerCase();
  const matchingKey = Object.keys(cards).find((key) => key.toLowerCase() === lowerCardId);
  return matchingKey ? cards[matchingKey] : null;
}

function normalizeR2History(bundle: R2CardBundle | R2PriceHistoryPoint[]): R2PriceHistoryPoint[] | null {
  const history = Array.isArray(bundle) ? bundle : bundle.history;
  if (!Array.isArray(history)) return null;

  return history
    .map((point) => ({
      d: String(point.d ?? ""),
      avg: numberOrUndefined(point.avg),
      low: numberOrUndefined(point.low),
      stores: normalizeStorePrices(point.stores),
    }))
    .filter((point) => point.d && Object.keys(historyStores(point)).length > 0)
    .sort((a, b) => a.d.localeCompare(b.d));
}

function normalizeStorePrices(stores: unknown): Record<string, number> | undefined {
  if (!isRecord(stores)) return undefined;
  const normalized: Record<string, number> = {};
  for (const [retailer, value] of Object.entries(stores)) {
    const price = Number(value);
    if (Number.isFinite(price) && price > 0) normalized[retailer] = price;
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

async function fetchPublicR2Json<T>(url: string): Promise<T | null> {
  const response = await fetch(url, {
    cache: "force-cache",
    next: { tags: [PRICE_CACHE_TAG] },
  });
  if (!response.ok) {
    console.warn(`Price R2 fetch failed for ${url}: HTTP ${response.status}`);
    return null;
  }
  return (await response.json()) as T;
}

function buildPriceDataKey(gameSlug: string, setSlug: string) {
  return buildR2ObjectKey(
    [
      "prices",
      encodeURIComponent(gameSlug),
      "sets",
      `${encodeURIComponent(setSlug)}.json`,
    ].join("/"),
  );
}

function buildPriceDataUrl(key: string): string | null {
  const baseUrl = process.env.PRICE_DATA_BASE_URL?.trim().replace(/\/+$/, "");
  if (!baseUrl) return null;

  return `${baseUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function hasPriceDataSource(): boolean {
  return Boolean(process.env.PRICE_DATA_BASE_URL?.trim()) || hasPrivateR2Config();
}

export async function fetchMagicCardHistory(
  scryfallId: string,
  setSlug: string,
): Promise<MagicPriceHistoryPoint[]> {
  if (hasPriceDataSource()) {
    const history = await fetchCardHistory("magic", setSlug.toLowerCase(), scryfallId);
    if (history?.length) {
      return expandMagicHistoryPoints(history, scryfallId);
    }
  }
  // Fall back to live Oracle query (today's snapshot only).
  return getOracleMagicCardHistory(scryfallId);
}

function expandMagicHistoryPoints(
  history: R2PriceHistoryPoint[],
  scryfallId: string,
): MagicPriceHistoryPoint[] {
  return history.flatMap((point) =>
    Object.entries(historyStores(point)).map(([retailerSlug, price]) => ({
      scraped_date: point.d,
      price_cad: price,
      in_stock: true,
      retailer_slug: retailerSlug,
      retailer_name: RETAILER_NAMES[retailerSlug] ?? retailerSlug,
      scryfall_id: scryfallId,
      condition: "NM",
      finish: null,
    })),
  );
}

export async function fetchPokemonCardHistory(
  tcgdexId: string,
  setSlug: string,
): Promise<PokemonPriceHistoryPoint[]> {
  if (hasPriceDataSource()) {
    const history = await fetchCardHistory("pokemon", setSlug.toLowerCase(), tcgdexId);
    if (history?.length) {
      return expandPokemonHistoryPoints(history, tcgdexId);
    }
  }
  // Fall back to live Oracle query (today's snapshot only).
  return getOraclePokemonCardHistory(tcgdexId);
}

function expandPokemonHistoryPoints(
  history: R2PriceHistoryPoint[],
  tcgdexId: string,
): PokemonPriceHistoryPoint[] {
  return history.flatMap((point) =>
    Object.entries(historyStores(point)).map(([retailerSlug, price]) => ({
      scraped_date: point.d,
      price_cad: price,
      in_stock: true,
      retailer_slug: retailerSlug,
      retailer_name: RETAILER_NAMES[retailerSlug] ?? retailerSlug,
      tcgdex_id: tcgdexId,
      condition: "NM",
      finish: null,
    })),
  );
}

function deriveRiftboundSetSlug(riftboundId: string): string {
  return riftboundId.split("-", 1)[0]?.toLowerCase() || "unknown";
}

function numberOrUndefined(value: unknown): number | undefined {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
