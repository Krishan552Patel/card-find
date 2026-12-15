"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { games, type GameId } from "../_data";
import {
  cx,
  GameBadge,
  MockChart,
  Panel,
  PreviewTable,
  SectionHeading,
  StatCard,
  themeFor,
} from "./preview-ui";

type UnknownRecord = Record<string, unknown>;

type ApiState<T> = {
  data: T | null;
  error: string | null;
  loading: boolean;
  status: number | null;
};

type LiveCard = {
  id: string;
  game: GameId;
  name: string;
  set: string;
  meta: string;
  imageUrl: string | null;
  price: number | null;
  href: string;
};

type LiveTrend = {
  card: LiveCard;
  change: number | null;
  percent: number | null;
  previous: number | null;
  current: number | null;
};

const BROWSE_ENDPOINTS: Record<GameId, string> = {
  fab: "/api/cards/browse",
  magic: "/api/magic/cards",
  pokemon: "/api/pokemon/cards",
  riftbound: "/api/riftbound/cards",
};

const TRENDING_ENDPOINTS: Record<GameId, string> = {
  fab: "/api/cards/trending",
  magic: "/api/magic/trending",
  pokemon: "/api/pokemon/trending",
  riftbound: "/api/riftbound/trending",
};

const STATUS_ENDPOINTS: Array<{ game: GameId; label: string; href: string }> = [
  { game: "fab", label: "Flesh and Blood", href: "/api/status/prices" },
  { game: "magic", label: "Magic", href: "/api/status/magic-prices" },
  { game: "pokemon", label: "Pokemon", href: "/api/status/pokemon-prices" },
  { game: "riftbound", label: "Riftbound", href: "/api/status/riftbound-prices" },
];

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPath(source: unknown, path: string): unknown {
  if (!isRecord(source)) return undefined;
  return path.split(".").reduce<unknown>((current, part) => {
    if (!isRecord(current)) return undefined;
    return current[part];
  }, source);
}

function readString(source: unknown, paths: string[], fallback = "") {
  for (const path of paths) {
    const value = readPath(source, path);
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return fallback;
}

function readNumber(source: unknown, paths: string[]) {
  for (const path of paths) {
    const value = readPath(source, path);
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value.replace(/[^0-9.-]/g, ""));
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function readArray(source: unknown, path: string) {
  const value = readPath(source, path);
  return Array.isArray(value) ? value : [];
}

function formatCad(value: number | null) {
  if (value === null) return "No price";
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  }).format(value);
}

function formatSignedCad(value: number | null) {
  if (value === null) return "n/a";
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${formatCad(Math.abs(value))}`;
}

function formatPercent(value: number | null) {
  if (value === null) return "n/a";
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${Math.abs(value).toFixed(1)}%`;
}

function safeImageUrl(value: string | null) {
  if (!value) return null;
  if (value.startsWith("https://") || value.startsWith("http://") || value.startsWith("/")) {
    return value;
  }
  return null;
}

function gameFromUnknown(source: unknown, fallback: GameId): GameId {
  const value = readString(source, ["game", "card.game", "game_slug", "gameSlug"], fallback);
  return games.some((game) => game.id === value) ? (value as GameId) : fallback;
}

// Keep navigation INSIDE the preview. Each href encodes game + the same id the
// real per-game detail route expects, so /design-preview/card/[game]/[id] can
// load identical data without ever leaving the preview.
function cardDetailHref(game: GameId, source: unknown, cardSource: unknown, fallbackId: string) {
  if (game === "fab") {
    const id = readString(source, ["card_unique_id", "cardUniqueId"]) || readString(cardSource, ["card_unique_id", "cardUniqueId"]) || fallbackId;
    return `/design-preview/card/fab/${encodeURIComponent(id)}`;
  }

  if (game === "magic") {
    const setCode = readString(cardSource, ["setCode", "set_code"]);
    const collectorNumber = readString(cardSource, ["collectorNumber", "collector_number"]);
    const id = setCode && collectorNumber ? `${setCode.toLowerCase()}-${collectorNumber}` : readString(cardSource, ["id"], fallbackId);
    return `/design-preview/card/magic/${encodeURIComponent(id)}`;
  }

  if (game === "pokemon") {
    const id = readString(cardSource, ["id"]);
    const setId = readString(cardSource, ["setId", "set_id"]);
    const localId = readString(cardSource, ["localId", "local_id"]);
    return `/design-preview/card/pokemon/${encodeURIComponent(id || (setId && localId ? `${setId}-${localId}` : fallbackId))}`;
  }

  const id = readString(cardSource, ["riftboundId", "riftbound_id", "id"], fallbackId);
  return `/design-preview/card/riftbound/${encodeURIComponent(id)}`;
}

function normalizeCard(source: unknown, fallbackGame: GameId): LiveCard {
  const cardSource = isRecord(readPath(source, "card")) ? readPath(source, "card") : source;
  const game = gameFromUnknown(source, gameFromUnknown(cardSource, fallbackGame));
  const id =
    readString(cardSource, [
      "unique_id",
      "uniqueId",
      "printing_unique_id",
      "card_unique_id",
      "cardUniqueId",
      "card_id_external",
      "cardIdExternal",
      "riftboundId",
      "id",
    ]) || `${game}-${Math.random().toString(36).slice(2)}`;
  const name = readString(cardSource, ["name", "card_name", "cardName"], "Unknown card");
  const set = readString(cardSource, ["set_name", "setName", "set", "setCode", "setId", "edition"], "Unknown set");
  const metaParts = [
    readString(cardSource, ["rarity_name", "rarity"]),
    readString(cardSource, ["foiling", "finish"]),
    readString(cardSource, ["collectorNumber", "collector_number", "card_id", "set_id", "typeLine", "type"]),
  ].filter(Boolean);

  return {
    id,
    game,
    name,
    set,
    meta: metaParts.length > 0 ? metaParts.join(" / ") : readString(cardSource, ["meta"], "Catalog row"),
    imageUrl: safeImageUrl(readString(cardSource, ["imageUrl", "image_url", "image", "card.imageUrl", "card.image_url"])),
    price:
      readNumber(source, ["lowest_price", "lowestPrice", "price", "current_price", "currentPrice", "last_price_seen", "price_at_add"]) ??
      readNumber(cardSource, ["lowest_price", "lowestPrice", "price", "current_price", "currentPrice"]),
    href: cardDetailHref(game, source, cardSource, id),
  };
}

function normalizeTrend(source: unknown, fallbackGame: GameId): LiveTrend {
  const change = readNumber(source, ["price_change", "priceChange", "move", "change"]);
  const percent = readNumber(source, ["percent_change", "percentChange", "percent"]);
  const previous = readNumber(source, ["old_price", "previous_price", "previousPrice", "was"]);
  const current =
    readNumber(source, ["new_price", "current_price", "currentPrice", "now", "latest_price"]) ??
    readNumber(readPath(source, "card"), ["lowest_price", "lowestPrice", "price"]);

  return {
    card: normalizeCard(source, fallbackGame),
    change,
    percent,
    previous,
    current,
  };
}

function useJson<T>(url: string | null): ApiState<T> {
  const [state, setState] = useState<ApiState<T>>({
    data: null,
    error: null,
    loading: Boolean(url),
    status: null,
  });

  useEffect(() => {
    if (!url) {
      setState({ data: null, error: null, loading: false, status: null });
      return;
    }

    let active = true;
    setState((current) => ({ ...current, loading: true, error: null }));

    fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json().catch(() => null)) as T | null;
        if (!active) return;
        setState({
          data,
          error: response.ok ? null : readString(data, ["error"], `HTTP ${response.status}`),
          loading: false,
          status: response.status,
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setState({
          data: null,
          error: error instanceof Error ? error.message : "Request failed",
          loading: false,
          status: null,
        });
      });

    return () => {
      active = false;
    };
  }, [url]);

  return state;
}

function liveBrowseUrl(game: GameId, query = "", pageSize = 16) {
  const params = new URLSearchParams();
  params.set("page", "1");
  params.set("pageSize", String(pageSize));
  params.set("sort", "name_asc");
  if (query.trim()) params.set("q", query.trim());
  if (game === "magic" || game === "pokemon") params.set("prices", "1");
  return `${BROWSE_ENDPOINTS[game]}?${params.toString()}`;
}

function liveTrendingUrl(game: GameId, days: number, direction: "both" | "up" | "down") {
  const params = new URLSearchParams();
  params.set("days", String(days));
  params.set("direction", direction);
  params.set("sortBy", "dollar");
  params.set("minMove", "0.01");
  return `${TRENDING_ENDPOINTS[game]}?${params.toString()}`;
}

function BrowseResponseCards(data: unknown, game: GameId) {
  return readArray(data, "cards").map((card) => normalizeCard(card, game));
}

function totalFromBrowse(data: unknown) {
  return readNumber(data, ["total"]) ?? readArray(data, "cards").length;
}

function formatDateTime(value: string) {
  if (!value || value === "never") return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-CA", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function freshnessRowsLabel(data: unknown) {
  const totalRows = readNumber(data, ["totalRows"]);
  const inStockRows = readNumber(data, ["inStockNmRows"]);
  if (totalRows !== null) return `${totalRows.toLocaleString()} total rows`;
  if (inStockRows !== null) return `${inStockRows.toLocaleString()} in-stock rows`;
  return "Freshness only";
}

function freshnessDetailLabel(data: unknown) {
  const inStockRows = readNumber(data, ["inStockNmRows"]);
  if (inStockRows !== null) return `${inStockRows.toLocaleString()} in-stock NM`;
  const hours = readNumber(data, ["hoursSinceLastScrape", "hoursSinceLastUpdate"]);
  if (hours !== null) return `${hours.toFixed(hours >= 10 ? 0 : 1)}h since update`;
  return "No row count from this API";
}

function freshnessTimestamp(data: unknown) {
  return formatDateTime(readString(data, ["lastScrapeAt", "lastSuccessfulScrapeAt", "lastListingUpdateAt"], "never"));
}

function LiveSegmented<T extends string>({
  items,
  active,
  onChange,
}: {
  items: Array<{ value: T; label: string }>;
  active: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex max-w-full overflow-x-auto rounded-lg border-2 border-white/10 bg-[#101827]">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => onChange(item.value)}
          className={cx(
            "shrink-0 px-3 py-2 text-xs font-black uppercase tracking-wider",
            item.value === active ? "bg-emerald-400 text-[#07110d]" : "text-gray-400 hover:bg-white/5 hover:text-white",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function LiveCardArt({ card, large = false }: { card: LiveCard; large?: boolean }) {
  const theme = themeFor(card.game);

  if (card.imageUrl) {
    return (
      <div className="relative aspect-[5/7] overflow-hidden rounded-md bg-[#060a12]">
        <Image
          unoptimized
          src={card.imageUrl}
          alt={card.name}
          width={large ? 360 : 240}
          height={large ? 504 : 336}
          className="h-full w-full object-cover"
          sizes={large ? "360px" : "(min-width: 1024px) 220px, 45vw"}
        />
        <span className={cx("absolute right-2 top-2 rounded-md px-2 py-1 text-[10px] font-black uppercase text-[#07110d]", theme.bg)}>
          {theme.label}
        </span>
      </div>
    );
  }

  return (
    <div className={cx("relative flex aspect-[5/7] flex-col justify-between overflow-hidden rounded-md border-2 bg-[#111827] p-4", theme.border)}>
      <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(52,211,153,0.35),rgba(6,10,18,0.1)_34%,rgba(255,255,255,0.08)_68%,rgba(6,10,18,0.8))]" />
      <GameBadge gameId={card.game} />
      <div className="relative">
        <p className="text-xs font-black uppercase tracking-[0.22em] text-white/50">{card.meta}</p>
        <h3 className={cx("mt-2 font-black uppercase leading-none text-white", large ? "text-4xl" : "text-xl")}>{card.name}</h3>
      </div>
    </div>
  );
}

function LiveCardTile({ card }: { card: LiveCard }) {
  const theme = themeFor(card.game);

  return (
    <article className={cx("group min-w-0 rounded-lg border-2 bg-[#0d1421] p-2 transition hover:-translate-y-1", theme.border, theme.shadow)}>
      <Link href={card.href} prefetch={false} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
        <LiveCardArt card={card} />
      </Link>
      <div className="pt-3">
        <Link href={card.href} prefetch={false} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
          <h3 className="truncate text-sm font-black text-white group-hover:text-emerald-200" title={card.name}>{card.name}</h3>
        </Link>
        <p className="mt-1 truncate text-xs font-bold text-gray-500">{card.set}</p>
        <p className="mt-1 truncate text-xs text-gray-600">{card.meta}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="font-mono text-sm font-black text-emerald-300">{formatCad(card.price)}</span>
          <GameBadge gameId={card.game} />
        </div>
      </div>
    </article>
  );
}

function LiveMiniRow({
  card,
  detail,
  right,
}: {
  card: LiveCard;
  detail?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-lg border-2 border-white/10 bg-[#060a12] p-3">
      <Link href={card.href} prefetch={false} className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-[#101827] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
        <LiveCardArt card={card} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Link href={card.href} prefetch={false} className="min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
            <p className="truncate text-sm font-black text-white hover:text-emerald-200">{card.name}</p>
          </Link>
          <GameBadge gameId={card.game} />
        </div>
        <p className="mt-0.5 truncate text-xs text-gray-500">{detail ?? `${card.set} / ${card.meta}`}</p>
      </div>
      {right}
    </div>
  );
}

function LiveTrendingRow({ item }: { item: LiveTrend }) {
  const card = item.card;
  const theme = themeFor(card.game);
  const positive = (item.change ?? 0) >= 0;

  return (
    <article className={cx("group overflow-hidden rounded-lg border-2 bg-[#060a12] transition hover:border-emerald-400/40 hover:bg-[#0d1421]", theme.border)}>
      <div className="grid gap-4 p-3 sm:grid-cols-[96px_minmax(0,1fr)_minmax(220px,auto)] sm:items-center sm:p-4">
        <Link
          href={card.href}
          prefetch={false}
          aria-label={`Open ${card.name}`}
          className="w-24 max-w-[38vw] shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:w-24"
        >
          <LiveCardArt card={card} large />
        </Link>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <GameBadge gameId={card.game} />
            <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-gray-400">
              {card.meta}
            </span>
          </div>
          <Link href={card.href} prefetch={false} className="mt-2 block min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300">
            <h3 className="truncate text-base font-black uppercase tracking-normal text-white group-hover:text-emerald-200 sm:text-lg" title={card.name}>
              {card.name}
            </h3>
            <p className="mt-1 truncate text-sm font-bold text-gray-500">{card.set}</p>
          </Link>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-md border border-white/10 bg-[#101827] px-2 py-1 text-xs font-bold text-gray-300">Open card</span>
            <span className="rounded-md border border-white/10 bg-[#101827] px-2 py-1 text-xs font-bold text-gray-500">{formatPercent(item.percent)}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:min-w-[220px]">
          <div className="rounded-lg border border-white/10 bg-[#101827] p-2 text-right">
            <p className="text-[10px] font-black uppercase tracking-wider text-gray-500">Was</p>
            <p className="mt-1 font-mono text-sm font-bold text-gray-300">{formatCad(item.previous)}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#101827] p-2 text-right">
            <p className="text-[10px] font-black uppercase tracking-wider text-gray-500">Now</p>
            <p className="mt-1 font-mono text-sm font-black text-white">{formatCad(item.current)}</p>
          </div>
          <div className={cx("rounded-lg border p-2 text-right", positive ? "border-emerald-400/30 bg-emerald-400/10" : "border-red-400/30 bg-red-400/10")}>
            <p className="text-[10px] font-black uppercase tracking-wider text-gray-500">Move</p>
            <p className={cx("mt-1 font-mono text-sm font-black", positive ? "text-emerald-300" : "text-red-300")}>{formatSignedCad(item.change)}</p>
          </div>
        </div>
      </div>
    </article>
  );
}

function LoadingPanel({ label = "Loading real data" }: { label?: string }) {
  return (
    <Panel>
      <div className="animate-pulse space-y-3">
        <div className="h-3 w-36 rounded bg-white/10" />
        <div className="h-8 w-2/3 rounded bg-white/10" />
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="h-24 rounded-lg bg-white/10" />
          <div className="h-24 rounded-lg bg-white/10" />
          <div className="h-24 rounded-lg bg-white/10" />
        </div>
      </div>
      <p className="mt-4 text-xs font-black uppercase tracking-wider text-gray-500">{label}</p>
    </Panel>
  );
}

function EmptyOrError({ state, noun }: { state: ApiState<unknown>; noun: string }) {
  if (state.loading) return <LoadingPanel label={`Loading ${noun}`} />;
  if (state.status === 401 || state.status === 403) {
    return (
      <Panel className="border-amber-500/30 bg-amber-500/10">
        <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">Real Data Requires Access</p>
        <h2 className="mt-2 text-2xl font-black uppercase text-white">Sign in or use an authorized account</h2>
        <p className="mt-3 text-sm leading-6 text-amber-100/75">
          This surface is wired to your real account/admin APIs and respects the existing permissions. Sign in via the
          Sign In tab to load your real data here.
        </p>
      </Panel>
    );
  }
  if (state.error) {
    return (
      <Panel className="border-red-500/30 bg-red-500/10">
        <p className="text-xs font-black uppercase tracking-[0.22em] text-red-300">Real Data Error</p>
        <p className="mt-2 text-sm leading-6 text-red-100/75">{state.error}</p>
      </Panel>
    );
  }
  return (
    <Panel>
      <p className="text-sm font-bold text-gray-400">No {noun} found in the real data for this view.</p>
    </Panel>
  );
}

export function LivePreviewNotice() {
  return (
    <Panel className="border-amber-400/40 bg-amber-400/10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">Live Wired Preview</p>
          <p className="mt-1 text-sm leading-6 text-amber-50/80">
            These surfaces call your real APIs — reads and writes. Adding to collection, creating alerts, watchlist,
            trades, and admin actions modify your real database.
          </p>
        </div>
        <span className="rounded-lg border-2 border-amber-400/50 bg-[#1a1206] px-3 py-2 text-xs font-black uppercase tracking-wider text-amber-300">
          Live writes
        </span>
      </div>
    </Panel>
  );
}

export function LiveCardsPreview() {
  const [game, setGame] = useState<GameId>("fab");
  const [query, setQuery] = useState("");
  const deferredQuery = query.trim();
  const url = useMemo(() => liveBrowseUrl(game, deferredQuery, 16), [game, deferredQuery]);
  const state = useJson<unknown>(url);
  const cards = BrowseResponseCards(state.data, game);
  const total = totalFromBrowse(state.data);

  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Catalog Rows" value={state.loading ? "..." : total.toLocaleString()} sub={themeFor(game).name} tone="text-white" />
        <StatCard label="Visible Preview" value={String(cards.length)} sub="live API rows" tone="text-emerald-300" />
        <StatCard label="Endpoint" value="GET" sub={BROWSE_ENDPOINTS[game]} tone="text-cyan-300" />
        <StatCard label="Mode" value="Read" sub="no mutations" tone="text-amber-300" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-3">
          <Panel>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Game</h2>
            <LiveSegmented
              active={game}
              onChange={setGame}
              items={games.map((item) => ({ value: item.id, label: item.label }))}
            />
          </Panel>
          <Panel>
            <label className="grid gap-2">
              <span className="text-xs font-black uppercase tracking-[0.22em] text-gray-500">Search Real Catalog</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by card name"
                className="rounded-lg border-2 border-white/10 bg-[#060a12] px-4 py-3 text-sm font-bold text-white outline-none transition focus:border-emerald-400"
              />
            </label>
          </Panel>
          <Panel>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Safety</h2>
            <p className="text-sm leading-6 text-gray-400">This preview reads the same catalog APIs your real browse pages use, but it does not add cards, alerts, or watchlist entries.</p>
          </Panel>
        </aside>

        <section className="min-w-0">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-black uppercase tracking-normal text-white">{themeFor(game).name} live market board</h2>
              <p className="mt-1 text-sm text-gray-500">{url}</p>
            </div>
          </div>

          {state.loading && cards.length === 0 ? (
            <LoadingPanel />
          ) : cards.length === 0 ? (
            <EmptyOrError state={state} noun="cards" />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {cards.map((card) => (
                  <LiveCardTile key={`${card.game}-${card.id}`} card={card} />
                ))}
              </div>
              <div className="mt-8">
                <PreviewTable
                  headers={["Card", "Game", "Set", "Meta", "Price"]}
                  rows={cards.slice(0, 8).map((card) => [
                    <span key="name" className="font-black text-white">{card.name}</span>,
                    <GameBadge key="game" gameId={card.game} />,
                    <span key="set" className="text-gray-300">{card.set}</span>,
                    <span key="meta" className="text-gray-500">{card.meta}</span>,
                    <span key="price" className="font-mono font-black text-emerald-300">{formatCad(card.price)}</span>,
                  ])}
                />
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export function LiveTrendingPreview() {
  const [game, setGame] = useState<GameId>("fab");
  const [days, setDays] = useState<7 | 30 | 90>(7);
  const [direction, setDirection] = useState<"both" | "up" | "down">("both");
  const url = useMemo(() => liveTrendingUrl(game, days, direction), [game, days, direction]);
  const state = useJson<unknown>(url);
  const trends = Array.isArray(state.data) ? state.data.map((item) => normalizeTrend(item, game)) : [];
  const upCount = trends.filter((item) => (item.change ?? 0) > 0).length;
  const downCount = trends.filter((item) => (item.change ?? 0) < 0).length;

  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Real Rows" value={state.loading ? "..." : String(trends.length)} sub="from trending API" tone="text-white" />
        <StatCard label="Up Moves" value={String(upCount)} sub={`${days} day window`} tone="text-emerald-300" />
        <StatCard label="Down Moves" value={String(downCount)} sub={`${days} day window`} tone="text-red-300" />
        <StatCard label="Endpoint" value="GET" sub={TRENDING_ENDPOINTS[game]} tone="text-cyan-300" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-3">
          <Panel>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Game</h2>
            <LiveSegmented active={game} onChange={setGame} items={games.map((item) => ({ value: item.id, label: item.label }))} />
          </Panel>
          <Panel>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Window</h2>
            <LiveSegmented
              active={String(days)}
              onChange={(value) => setDays(Number(value) as 7 | 30 | 90)}
              items={[
                { value: "7", label: "7D" },
                { value: "30", label: "30D" },
                { value: "90", label: "90D" },
              ]}
            />
          </Panel>
          <Panel>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Direction</h2>
            <LiveSegmented
              active={direction}
              onChange={setDirection}
              items={[
                { value: "both", label: "Both" },
                { value: "up", label: "Up" },
                { value: "down", label: "Down" },
              ]}
            />
          </Panel>
        </aside>

        <section className="min-w-0">
          {state.loading && trends.length === 0 ? (
            <LoadingPanel />
          ) : trends.length === 0 ? (
            <EmptyOrError state={state} noun="trending cards" />
          ) : (
            <Panel>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <SectionHeading eyebrow="Live Movement" title={`${themeFor(game).name} price movement`} />
                <span className="rounded-lg border-2 border-white/10 bg-[#060a12] px-3 py-2 font-mono text-xs text-gray-400">{url}</span>
              </div>
              <div className="mt-6 grid gap-3">
                {trends.slice(0, 12).map((item) => (
                  <LiveTrendingRow key={`${item.card.game}-${item.card.id}`} item={item} />
                ))}
              </div>
            </Panel>
          )}
        </section>
      </div>
    </div>
  );
}

export function LiveGamesPreview() {
  const states = {
    fab: useJson<unknown>(liveBrowseUrl("fab", "", 1)),
    magic: useJson<unknown>(liveBrowseUrl("magic", "", 1)),
    pokemon: useJson<unknown>(liveBrowseUrl("pokemon", "", 1)),
    riftbound: useJson<unknown>(liveBrowseUrl("riftbound", "", 1)),
  };

  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {games.map((game) => {
          const state = states[game.id];
          const total = state.loading ? "..." : totalFromBrowse(state.data).toLocaleString();
          const sample = BrowseResponseCards(state.data, game.id)[0] ?? null;

          return (
            <article key={game.id} className={cx("min-w-0 rounded-lg border-2 bg-[#0d1421] p-5", game.border, game.shadow)}>
              <div className="flex items-center justify-between">
                <span className={cx("rounded-md px-2.5 py-1 text-xs font-black uppercase tracking-widest text-[#07110d]", game.bg)}>{game.label}</span>
                <span className="font-mono text-sm font-black text-emerald-300">{total}</span>
              </div>
              <h3 className={cx("mt-5 text-2xl font-black uppercase tracking-normal", game.text)}>{game.name}</h3>
              <p className="mt-2 text-sm text-gray-500">Live catalog total from the current browse API.</p>
              {sample && <div className="mt-5"><LiveMiniRow card={sample} right={<span className="font-mono text-sm font-black text-emerald-300">{formatCad(sample.price)}</span>} /></div>}
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function LiveCardDetailPreview() {
  const [game, setGame] = useState<GameId>("fab");
  const state = useJson<unknown>(liveBrowseUrl(game, "", 6));
  const cards = BrowseResponseCards(state.data, game);
  const card = cards[0] ?? null;

  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <LiveSegmented active={game} onChange={setGame} items={games.map((item) => ({ value: item.id, label: item.label }))} />
      {!card ? (
        <EmptyOrError state={state} noun="card detail rows" />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)_280px]">
          <Panel className="lg:sticky lg:top-28 lg:self-start">
            <LiveCardArt card={card} large />
          </Panel>
          <div className="min-w-0 space-y-6">
            <Panel>
              <GameBadge gameId={card.game} />
              <h2 className="mt-4 text-4xl font-black uppercase leading-none text-white">{card.name}</h2>
              <p className="mt-3 text-sm font-bold text-gray-500">{card.set} / {card.meta}</p>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <StatCard label="Current Low" value={formatCad(card.price)} sub="real browse price" tone="text-emerald-300" />
                <StatCard label="Source" value="API" sub={BROWSE_ENDPOINTS[card.game]} tone="text-cyan-300" />
                <StatCard label="Mode" value="Read" sub="preview only" tone="text-amber-300" />
              </div>
            </Panel>
            <Panel>
              <SectionHeading eyebrow="Chart Treatment" title="Real card row in the new chart frame" />
              <div className="mt-5">
                <MockChart accent={themeFor(card.game).accent} />
              </div>
            </Panel>
          </div>
          <Panel className="lg:sticky lg:top-28 lg:self-start">
            <h3 className="text-xs font-black uppercase tracking-[0.22em] text-gray-500">Related live rows</h3>
            <div className="mt-4 grid gap-3">
              {cards.slice(1, 5).map((related) => (
                <LiveMiniRow key={`${related.game}-${related.id}`} card={related} right={<span className="font-mono text-xs font-black text-emerald-300">{formatCad(related.price)}</span>} />
              ))}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}

export function LiveAccountPreview() {
  const me = useJson<unknown>("/api/account/me");
  const collection = useJson<unknown[]>("/api/account/collection");
  const alerts = useJson<unknown[]>("/api/account/alerts");
  const watchlist = useJson<unknown[]>("/api/account/watchlist");
  const tradeBinder = useJson<unknown[]>("/api/account/trade-binder");
  const rows = Array.isArray(collection.data) ? collection.data : [];
  const alertRows = Array.isArray(alerts.data) ? alerts.data : [];
  const watchRows = Array.isArray(watchlist.data) ? watchlist.data : [];
  const tradeRows = Array.isArray(tradeBinder.data) ? tradeBinder.data : [];

  if ([me, collection, alerts, watchlist, tradeBinder].some((state) => state.status === 401 || state.status === 403)) {
    return <EmptyOrError state={{ ...collection, status: collection.status ?? 401 }} noun="account data" />;
  }

  const displayName = readString(me.data, ["name", "user.name", "email", "user.email"], "Account");

  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Signed In As" value={me.loading ? "..." : displayName} sub="real account" tone="text-white" />
        <StatCard label="Collection" value={collection.loading ? "..." : String(rows.length)} sub="owned rows" tone="text-emerald-300" />
        <StatCard label="Alerts" value={alerts.loading ? "..." : String(alertRows.length)} sub="real alerts" tone="text-cyan-300" />
        <StatCard label="Trade Binder" value={tradeBinder.loading ? "..." : String(tradeRows.length)} sub="real entries" tone="text-amber-300" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <LiveCollectionPanel rows={rows} loading={collection.loading} />
        <LiveAlertsPanel rows={alertRows} loading={alerts.loading} />
        <LiveWatchlistPanel rows={watchRows} loading={watchlist.loading} />
        <LiveTradeBinderPanel rows={tradeRows} loading={tradeBinder.loading} />
      </div>
    </div>
  );
}

function LiveCollectionPanel({ rows, loading }: { rows: unknown[]; loading: boolean }) {
  const cards = rows.slice(0, 6).map((row) => normalizeCard(row, gameFromUnknown(row, "fab")));
  return (
    <Panel>
      <SectionHeading eyebrow="Real Collection" title="Owned cards in the new surface" />
      <div className="mt-5 grid gap-3">
        {loading ? <LoadingPanel /> : cards.length === 0 ? <p className="text-sm text-gray-500">No collection rows found.</p> : cards.map((card, index) => {
          const source = rows[index];
          const qty = readNumber(source, ["quantity"]) ?? 1;
          const condition = readString(source, ["condition"], "Condition n/a");
          const acquired = readNumber(source, ["acquired_price", "acquiredPrice"]);
          return (
            <LiveMiniRow
              key={`${card.game}-${card.id}-${index}`}
              card={card}
              detail={`${condition} / Qty ${qty} / Cost ${formatCad(acquired)}`}
              right={<span className="font-mono text-sm font-black text-emerald-300">{formatCad(card.price)}</span>}
            />
          );
        })}
      </div>
    </Panel>
  );
}

function LiveAlertsPanel({ rows, loading }: { rows: unknown[]; loading: boolean }) {
  return (
    <Panel>
      <SectionHeading eyebrow="Real Alerts" title="Signal rules in preview styling" />
      <div className="mt-5 grid gap-3">
        {loading ? <LoadingPanel /> : rows.length === 0 ? <p className="text-sm text-gray-500">No alerts found.</p> : rows.slice(0, 6).map((row, index) => {
          const card = normalizeCard(row, gameFromUnknown(row, "fab"));
          const trigger = readString(row, ["trigger_type", "triggerType"], "Alert");
          const active = readPath(row, "active") === true;
          const threshold = readNumber(row, ["threshold_cad", "thresholdCad", "pct_threshold", "pctThreshold"]);
          return (
            <LiveMiniRow
              key={`${card.game}-${card.id}-${index}`}
              card={card}
              detail={`${trigger} / ${active ? "Active" : "Paused"}`}
              right={<span className="font-mono text-sm font-black text-white">{formatCad(threshold)}</span>}
            />
          );
        })}
      </div>
    </Panel>
  );
}

function LiveWatchlistPanel({ rows, loading }: { rows: unknown[]; loading: boolean }) {
  return (
    <Panel>
      <SectionHeading eyebrow="Real Watchlist" title="Tracked cards" />
      <div className="mt-5 grid gap-3">
        {loading ? <LoadingPanel /> : rows.length === 0 ? <p className="text-sm text-gray-500">No watchlist rows found.</p> : rows.slice(0, 6).map((row, index) => {
          const card = normalizeCard(row, gameFromUnknown(row, "fab"));
          const priceAtAdd = readNumber(row, ["priceAtAdd", "price_at_add"]);
          return (
            <LiveMiniRow
              key={`${card.game}-${card.id}-${index}`}
              card={card}
              detail={`Added at ${formatCad(priceAtAdd)}`}
              right={<span className="font-mono text-sm font-black text-emerald-300">{formatCad(priceAtAdd)}</span>}
            />
          );
        })}
      </div>
    </Panel>
  );
}

function LiveTradeBinderPanel({ rows, loading }: { rows: unknown[]; loading: boolean }) {
  return (
    <Panel>
      <SectionHeading eyebrow="Real Trade Binder" title="Have, want, and trade rows" />
      <div className="mt-5 grid gap-3">
        {loading ? <LoadingPanel /> : rows.length === 0 ? <p className="text-sm text-gray-500">No trade binder rows found.</p> : rows.slice(0, 6).map((row, index) => {
          const card = normalizeCard(row, gameFromUnknown(row, "fab"));
          const status = readString(row, ["status"], "status");
          const qty = readNumber(row, ["quantity"]) ?? 1;
          const condition = readString(row, ["condition"], "Any");
          return (
            <LiveMiniRow
              key={`${card.game}-${card.id}-${index}`}
              card={card}
              detail={`${status} / Qty ${qty} / ${condition}`}
              right={<span className="text-xs font-black uppercase text-emerald-300">Live</span>}
            />
          );
        })}
      </div>
    </Panel>
  );
}

export function LiveCollectionPreview() {
  const state = useJson<unknown[]>("/api/account/collection");
  const rows = Array.isArray(state.data) ? state.data : [];
  if (state.status === 401 || state.status === 403) return <EmptyOrError state={state} noun="collection data" />;
  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Rows" value={state.loading ? "..." : String(rows.length)} sub="real collection" tone="text-white" />
        <StatCard label="Quantity" value={state.loading ? "..." : String(rows.reduce<number>((sum, row) => sum + (readNumber(row, ["quantity"]) ?? 0), 0))} sub="cards owned" tone="text-emerald-300" />
        <StatCard label="Endpoint" value="GET" sub="/api/account/collection" tone="text-cyan-300" />
      </div>
      <LiveCollectionPanel rows={rows} loading={state.loading} />
      <PreviewTable
        headers={["Card", "Game", "Qty", "Condition", "Cost", "Price"]}
        rows={rows.slice(0, 12).map((row) => {
          const card = normalizeCard(row, gameFromUnknown(row, "fab"));
          return [
            <span key="name" className="font-black text-white">{card.name}</span>,
            <GameBadge key="game" gameId={card.game} />,
            <span key="qty" className="font-mono text-gray-300">{readNumber(row, ["quantity"]) ?? 1}</span>,
            <span key="condition" className="text-gray-300">{readString(row, ["condition"], "n/a")}</span>,
            <span key="cost" className="font-mono text-gray-300">{formatCad(readNumber(row, ["acquired_price", "acquiredPrice"]))}</span>,
            <span key="price" className="font-mono font-black text-emerald-300">{formatCad(card.price)}</span>,
          ];
        })}
      />
    </div>
  );
}

export function LiveAlertsPreview() {
  const state = useJson<unknown[]>("/api/account/alerts");
  const rows = Array.isArray(state.data) ? state.data : [];
  if (state.status === 401 || state.status === 403) return <EmptyOrError state={state} noun="alerts data" />;
  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Alert Rows" value={state.loading ? "..." : String(rows.length)} sub="real rules" tone="text-white" />
        <StatCard label="Active" value={String(rows.filter((row) => readPath(row, "active") === true).length)} sub="enabled" tone="text-emerald-300" />
        <StatCard label="Endpoint" value="GET" sub="/api/account/alerts" tone="text-cyan-300" />
      </div>
      <LiveAlertsPanel rows={rows} loading={state.loading} />
    </div>
  );
}

export function LiveTradeBinderPreview() {
  const state = useJson<unknown[]>("/api/account/trade-binder");
  const rows = Array.isArray(state.data) ? state.data : [];
  if (state.status === 401 || state.status === 403) return <EmptyOrError state={state} noun="trade binder data" />;
  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Entries" value={state.loading ? "..." : String(rows.length)} sub="real binder" tone="text-white" />
        <StatCard label="For Trade" value={String(rows.filter((row) => readString(row, ["status"]) === "for_trade").length)} sub="available" tone="text-emerald-300" />
        <StatCard label="Wanted" value={String(rows.filter((row) => readString(row, ["status"]) === "wanted").length)} sub="looking for" tone="text-amber-300" />
        <StatCard label="Endpoint" value="GET" sub="/api/account/trade-binder" tone="text-cyan-300" />
      </div>
      <LiveTradeBinderPanel rows={rows} loading={state.loading} />
    </div>
  );
}

export function LiveWatchlistPreview() {
  const state = useJson<unknown[]>("/api/account/watchlist");
  const rows = Array.isArray(state.data) ? state.data : [];
  if (state.status === 401 || state.status === 403) return <EmptyOrError state={state} noun="watchlist data" />;
  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Watchlist" value={state.loading ? "..." : String(rows.length)} sub="real tracked cards" tone="text-white" />
        <StatCard label="With Price" value={String(rows.filter((row) => readNumber(row, ["priceAtAdd", "price_at_add"]) !== null).length)} sub="baseline set" tone="text-emerald-300" />
        <StatCard label="Endpoint" value="GET" sub="/api/account/watchlist" tone="text-cyan-300" />
      </div>
      <LiveWatchlistPanel rows={rows} loading={state.loading} />
    </div>
  );
}

export function LiveBorrowingPreview() {
  const contacts = useJson<unknown[]>("/api/borrowing/contacts");
  const records = useJson<unknown[]>("/api/borrowing/records");
  const contactRows = Array.isArray(contacts.data) ? contacts.data : [];
  const recordRows = Array.isArray(records.data) ? records.data : [];
  if ([contacts, records].some((state) => state.status === 401 || state.status === 403)) return <EmptyOrError state={records} noun="borrowing data" />;

  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Contacts" value={contacts.loading ? "..." : String(contactRows.length)} sub="real contacts" tone="text-white" />
        <StatCard label="Records" value={records.loading ? "..." : String(recordRows.length)} sub="real loans" tone="text-emerald-300" />
        <StatCard label="Borrowed" value={String(recordRows.filter((row) => readString(row, ["direction"]) === "borrowed").length)} sub="incoming" tone="text-cyan-300" />
        <StatCard label="Lent" value={String(recordRows.filter((row) => readString(row, ["direction"]) === "lent").length)} sub="outgoing" tone="text-amber-300" />
      </div>
      <Panel>
        <SectionHeading eyebrow="Real Borrow Records" title="Loans in preview styling" />
        <div className="mt-5 grid gap-3">
          {records.loading ? <LoadingPanel /> : recordRows.length === 0 ? <p className="text-sm text-gray-500">No borrowing records found.</p> : recordRows.slice(0, 8).map((row, index) => {
            const card = normalizeCard(row, gameFromUnknown(row, "fab"));
            const contactId = readString(row, ["contact_id", "contactId"]);
            const contact = contactRows.find((item) => readString(item, ["id"]) === contactId);
            const contactName = readString(contact, ["name"], "Unknown contact");
            const due = readString(row, ["due_date", "dueDate"], "No due date");
            return (
              <LiveMiniRow
                key={`${card.game}-${card.id}-${index}`}
                card={card}
                detail={`${contactName} / ${readString(row, ["direction"], "loan")} / Due ${due}`}
                right={<span className="font-mono text-xs font-black text-gray-300">Qty {readNumber(row, ["qty"]) ?? 1}</span>}
              />
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

export function LiveAdminPreview() {
  const overview = useJson<unknown>("/api/admin/overview");
  const users = useJson<unknown[]>("/api/admin/users");
  const statusStates = {
    fab: useJson<unknown>("/api/status/prices"),
    magic: useJson<unknown>("/api/status/magic-prices"),
    pokemon: useJson<unknown>("/api/status/pokemon-prices"),
    riftbound: useJson<unknown>("/api/status/riftbound-prices"),
  };
  const userRows = Array.isArray(users.data) ? users.data : [];

  if (overview.status === 401 || overview.status === 403 || users.status === 401 || users.status === 403) {
    return <EmptyOrError state={overview.status === 401 || overview.status === 403 ? overview : users} noun="admin data" />;
  }

  const totalUsers = readNumber(overview.data, ["totalUsers"]) ?? userRows.length;
  const alertRuns = readArray(overview.data, "alertRuns");

  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Users" value={overview.loading ? "..." : totalUsers.toLocaleString()} sub="real admin overview" tone="text-white" />
        <StatCard label="Listed Users" value={users.loading ? "..." : String(userRows.length)} sub="real user API" tone="text-emerald-300" />
        <StatCard label="Alert Runs" value={String(alertRuns.length)} sub="processor history" tone="text-cyan-300" />
        <StatCard label="Mode" value="Read" sub="no trigger calls" tone="text-amber-300" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <SectionHeading eyebrow="Real Store Status" title="Current scraper freshness" />
          <div className="mt-5 grid gap-3">
            {STATUS_ENDPOINTS.map((item) => {
              const state = statusStates[item.game];
              const stale = readPath(state.data, "stale") !== false;
              const rows = state.error ? "Status unavailable" : freshnessRowsLabel(state.data);
              const detail = state.error ? state.error : freshnessDetailLabel(state.data);
              const last = state.error ? "Could not load" : freshnessTimestamp(state.data);
              return (
                <div key={item.game} className="rounded-lg border-2 border-white/10 bg-[#060a12] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className={cx("h-2.5 w-2.5 rounded-full", state.error ? "bg-red-400" : stale ? "bg-amber-400" : "bg-emerald-400")} />
                      <h3 className="font-black uppercase text-white">{item.label}</h3>
                    </div>
                    <GameBadge gameId={item.game} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
                    <span className="font-bold text-gray-300">{state.loading ? "Loading..." : rows}</span>
                    <span>{last}</span>
                  </div>
                  {!state.loading && (
                    <p className="mt-2 text-xs text-gray-600">{detail}</p>
                  )}
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel>
          <SectionHeading eyebrow="Real Users" title="Admin user rows" />
          <div className="mt-5">
            <PreviewTable
              headers={["User", "Role", "Status"]}
              rows={userRows.slice(0, 8).map((user) => [
                <div key="user">
                  <div className="font-black text-white">{readString(user, ["name"], "Unnamed")}</div>
                  <div className="font-mono text-xs text-gray-500">{readString(user, ["email"], "email hidden")}</div>
                </div>,
                <span key="role" className="text-gray-300">{readString(user, ["role"], "user")}</span>,
                <span key="status" className="rounded-md border-2 border-white/10 bg-[#060a12] px-2 py-1 text-xs font-black uppercase text-gray-300">
                  {readPath(user, "email_verified") === true ? "Verified" : "Needs email"}
                </span>,
              ])}
            />
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function LiveAdminStoresPreview() {
  return <LiveAdminPreview />;
}

export function LiveAdminUsersPreview() {
  const users = useJson<unknown[]>("/api/admin/users");
  const userRows = Array.isArray(users.data) ? users.data : [];
  if (users.status === 401 || users.status === 403) return <EmptyOrError state={users} noun="admin users" />;
  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <PreviewTable
        headers={["Name", "Email", "Role", "Verified", "Created"]}
        rows={userRows.slice(0, 50).map((user) => [
          <span key="name" className="font-black text-white">{readString(user, ["name"], "Unnamed")}</span>,
          <span key="email" className="font-mono text-gray-400">{readString(user, ["email"], "email hidden")}</span>,
          <span key="role" className="text-gray-300">{readString(user, ["role"], "user")}</span>,
          <span key="verified" className="text-gray-300">{readPath(user, "email_verified") === true ? "Yes" : "No"}</span>,
          <span key="created" className="text-gray-500">{readString(user, ["created_at", "createdAt"], "n/a")}</span>,
        ])}
      />
    </div>
  );
}

export function LiveDeckCheckoutPreview() {
  const state = useJson<unknown>(liveBrowseUrl("magic", "", 8));
  const cards = BrowseResponseCards(state.data, "magic");
  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Sample Cards" value={state.loading ? "..." : String(cards.length)} sub="real Magic catalog" tone="text-white" />
        <StatCard label="Estimated Total" value={formatCad(cards.reduce((sum, card) => sum + (card.price ?? 0), 0))} sub="visible rows only" tone="text-emerald-300" />
        <StatCard label="Endpoint" value="GET" sub="/api/magic/cards" tone="text-cyan-300" />
        <StatCard label="Checkout API" value="POST" sub="not called in preview" tone="text-amber-300" />
      </div>
      <Panel>
        <SectionHeading eyebrow="Read-only Checkout Simulation" title="Real cards in the checkout layout" />
        <div className="mt-5 grid gap-3">
          {cards.map((card) => (
            <LiveMiniRow key={`${card.game}-${card.id}`} card={card} right={<span className="font-mono text-sm font-black text-emerald-300">{formatCad(card.price)}</span>} />
          ))}
        </div>
      </Panel>
    </div>
  );
}

export function LiveNotificationsPreview() {
  const state = useJson<unknown>("/api/account/notifications");
  if (state.status === 401 || state.status === 403) return <EmptyOrError state={state} noun="notification preferences" />;
  const prefs = state.data;
  const entries = isRecord(prefs) ? Object.entries(prefs).filter(([, value]) => typeof value === "boolean") : [];
  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <Panel>
        <SectionHeading eyebrow="Real Preferences" title="Notification settings" />
        <div className="mt-5 grid gap-3">
          {state.loading ? <LoadingPanel /> : entries.length === 0 ? <p className="text-sm text-gray-500">No boolean notification preferences found.</p> : entries.map(([key, value]) => (
            <div key={key} className="flex items-center justify-between rounded-lg border-2 border-white/10 bg-[#060a12] p-4">
              <span className="text-sm font-black uppercase tracking-wide text-white">{key.replace(/_/g, " ")}</span>
              <span className={value ? "text-xs font-black uppercase text-emerald-300" : "text-xs font-black uppercase text-gray-500"}>{value ? "On" : "Off"}</span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

export function LiveSecurityPreview() {
  const state = useJson<unknown>("/api/account/me");
  if (state.status === 401 || state.status === 403) return <EmptyOrError state={state} noun="account security data" />;
  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <Panel>
        <SectionHeading eyebrow="Real Account" title="Security profile shell" />
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <StatCard label="Name" value={state.loading ? "..." : readString(state.data, ["name"], "n/a")} sub="from account API" tone="text-white" />
          <StatCard label="Email" value={state.loading ? "..." : readString(state.data, ["email"], "n/a")} sub="real account" tone="text-cyan-300" />
          <StatCard label="Verified" value={readPath(state.data, "email_verified") === true ? "Yes" : "No"} sub="real status" tone="text-emerald-300" />
        </div>
      </Panel>
    </div>
  );
}

export function LiveStaticPageDataNote() {
  return (
    <Panel className="border-cyan-400/25 bg-cyan-400/10">
      <p className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">Static Content</p>
      <p className="mt-2 text-sm leading-6 text-cyan-50/75">
        These pages do not have catalog/account data behind them, so the preview keeps them as real static content styling checks.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href="/privacy" className="rounded-lg border-2 border-white/10 bg-[#060a12] px-3 py-2 text-xs font-black uppercase text-gray-300">Privacy</Link>
        <Link href="/terms" className="rounded-lg border-2 border-white/10 bg-[#060a12] px-3 py-2 text-xs font-black uppercase text-gray-300">Terms</Link>
        <Link href="/contact" className="rounded-lg border-2 border-white/10 bg-[#060a12] px-3 py-2 text-xs font-black uppercase text-gray-300">Contact</Link>
      </div>
    </Panel>
  );
}

// ── Full browse surface ──────────────────────────────────────────────────────
// Real filters / sort / pagination / density / grid+table against the live
// catalog APIs. FAB gets faceted dropdowns from /api/cards/filters; all games
// get search, sort, in-stock, pagination and the grid/table + density controls.

const BROWSE_DENSITY: Record<string, string> = {
  few: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  regular: "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4",
  many: "grid-cols-2 sm:grid-cols-4 xl:grid-cols-6",
  most: "grid-cols-3 sm:grid-cols-5 xl:grid-cols-8",
};

const BROWSE_SORTS = [
  { value: "name_asc", label: "Name A→Z" },
  { value: "name_desc", label: "Name Z→A" },
  { value: "price_asc", label: "Price ↑" },
  { value: "price_desc", label: "Price ↓" },
];

type FabFilterOptions = {
  sets?: Array<{ set_code: string; name: string }>;
  rarities?: Array<{ unique_id: string; name: string }>;
  foilings?: Array<{ unique_id: string; name: string }>;
  colors?: string[];
  classes?: string[];
  pitches?: string[];
};

function BrowseSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  if (options.length === 0) return null;
  return (
    <label className="grid gap-1.5">
      <span className="text-[10px] font-black uppercase tracking-[0.22em] text-gray-500">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-lg border-2 border-white/10 bg-[#060a12] px-3 py-2 text-sm font-bold text-white outline-none transition focus:border-emerald-400"
      >
        <option value="">Any</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

export function LiveBrowse({ initialGame = "fab" }: { initialGame?: GameId }) {
  const [game, setGame] = useState<GameId>(initialGame);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("name_asc");
  const [page, setPage] = useState(1);
  const [view, setView] = useState<"grid" | "table">("grid");
  const [density, setDensity] = useState<keyof typeof BROWSE_DENSITY>("regular");
  const [inStock, setInStock] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const pageSize = 24;

  const fabOptions = useJson<FabFilterOptions>(game === "fab" ? "/api/cards/filters" : null);

  function changeGame(next: GameId) {
    setGame(next);
    setFilters({});
    setInStock(false);
    setPage(1);
  }
  function setFilter(key: string, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  const url = useMemo(() => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    params.set("sort", sort);
    if (query.trim()) params.set("q", query.trim());
    if (game === "magic" || game === "pokemon") params.set("prices", "1");
    if (inStock) params.set(game === "fab" ? "inStockOnly" : "inStock", "1");
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    return `${BROWSE_ENDPOINTS[game]}?${params.toString()}`;
  }, [game, query, sort, page, inStock, filters]);

  const state = useJson<unknown>(url);
  const cards = BrowseResponseCards(state.data, game);
  const total = totalFromBrowse(state.data);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const options = fabOptions.data ?? {};

  return (
    <div className="space-y-6">
      <LivePreviewNotice />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Catalog Rows" value={state.loading ? "..." : total.toLocaleString()} sub={themeFor(game).name} tone="text-white" />
        <StatCard label="Showing" value={String(cards.length)} sub={`page ${page} of ${totalPages}`} tone="text-emerald-300" />
        <StatCard label="Sort" value={sort.startsWith("price") ? "Price" : "Name"} sub={sort.endsWith("desc") ? "descending" : "ascending"} tone="text-cyan-300" />
        <StatCard label="Endpoint" value="GET" sub={BROWSE_ENDPOINTS[game]} tone="text-amber-300" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-3">
          <Panel>
            <h2 className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Game</h2>
            <LiveSegmented active={game} onChange={changeGame} items={games.map((item) => ({ value: item.id, label: item.label }))} />
          </Panel>
          <Panel>
            <label className="grid gap-2">
              <span className="text-xs font-black uppercase tracking-[0.22em] text-gray-500">Search</span>
              <input
                value={query}
                onChange={(event) => { setQuery(event.target.value); setPage(1); }}
                placeholder="Search by card name"
                className="rounded-lg border-2 border-white/10 bg-[#060a12] px-4 py-3 text-sm font-bold text-white outline-none transition focus:border-emerald-400"
              />
            </label>
            <div className="mt-3 grid gap-3">
              <BrowseSelect label="Sort" value={sort} onChange={(value) => { setSort(value); setPage(1); }} options={BROWSE_SORTS} />
              <label className="flex items-center gap-2 text-sm font-bold text-gray-300">
                <input type="checkbox" checked={inStock} onChange={(event) => { setInStock(event.target.checked); setPage(1); }} className="h-4 w-4 accent-emerald-400" />
                In stock only
              </label>
            </div>
          </Panel>

          {game === "fab" ? (
            <Panel>
              <h2 className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Filters</h2>
              <div className="grid gap-3">
                <BrowseSelect label="Set" value={filters.set ?? ""} onChange={(value) => setFilter("set", value)} options={(options.sets ?? []).map((s) => ({ value: s.set_code, label: s.name }))} />
                <BrowseSelect label="Rarity" value={filters.rarity ?? ""} onChange={(value) => setFilter("rarity", value)} options={(options.rarities ?? []).map((r) => ({ value: r.unique_id, label: r.name }))} />
                <BrowseSelect label="Foiling" value={filters.foiling ?? ""} onChange={(value) => setFilter("foiling", value)} options={(options.foilings ?? []).map((f) => ({ value: f.unique_id, label: f.name }))} />
                <BrowseSelect label="Class" value={filters.class ?? ""} onChange={(value) => setFilter("class", value)} options={(options.classes ?? []).map((c) => ({ value: c, label: c }))} />
                <BrowseSelect label="Color" value={filters.color ?? ""} onChange={(value) => setFilter("color", value)} options={(options.colors ?? []).map((c) => ({ value: c, label: c }))} />
                <BrowseSelect label="Pitch" value={filters.pitch ?? ""} onChange={(value) => setFilter("pitch", value)} options={(options.pitches ?? []).filter(Boolean).map((p) => ({ value: p, label: `Pitch ${p}` }))} />
              </div>
            </Panel>
          ) : (
            <Panel>
              <h2 className="mb-2 text-xs font-black uppercase tracking-[0.22em] text-gray-500">Filters</h2>
              <p className="text-sm leading-6 text-gray-500">{themeFor(game).name} browse supports search, sort, in-stock and pagination against its live API.</p>
            </Panel>
          )}
        </aside>

        <section className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {Object.entries(filters).filter(([, value]) => value).map(([key, value]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key, "")}
                  className="rounded-md border-2 border-emerald-400/40 bg-emerald-400/10 px-2.5 py-1 text-xs font-black uppercase tracking-wider text-emerald-200 transition hover:border-emerald-400"
                >
                  {key}: {value} ✕
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex overflow-hidden rounded-lg border-2 border-white/10 bg-[#101827]">
                {(["grid", "table"] as const).map((mode) => (
                  <button key={mode} onClick={() => setView(mode)} className={cx("px-3 py-2 text-xs font-black uppercase tracking-wider", view === mode ? "bg-emerald-400 text-[#07110d]" : "text-gray-400 hover:bg-white/5 hover:text-white")}>{mode}</button>
                ))}
              </div>
              {view === "grid" && (
                <div className="hidden overflow-hidden rounded-lg border-2 border-white/10 bg-[#101827] sm:flex">
                  {(Object.keys(BROWSE_DENSITY) as Array<keyof typeof BROWSE_DENSITY>).map((mode) => (
                    <button key={mode} onClick={() => setDensity(mode)} className={cx("px-2.5 py-2 text-[10px] font-black uppercase tracking-wider", density === mode ? "bg-emerald-400 text-[#07110d]" : "text-gray-400 hover:bg-white/5 hover:text-white")}>{mode}</button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {state.loading && cards.length === 0 ? (
            <LoadingPanel label="Loading catalog" />
          ) : cards.length === 0 ? (
            <EmptyOrError state={state} noun="cards" />
          ) : view === "grid" ? (
            <div className={cx("grid gap-3", BROWSE_DENSITY[density])}>
              {cards.map((card) => (
                <LiveCardTile key={`${card.game}-${card.id}`} card={card} />
              ))}
            </div>
          ) : (
            <PreviewTable
              headers={["Card", "Game", "Set", "Meta", "Price"]}
              rows={cards.map((card) => [
                <Link key="name" href={card.href} prefetch={false} className="font-black text-white hover:text-emerald-200">{card.name}</Link>,
                <GameBadge key="game" gameId={card.game} />,
                <span key="set" className="text-gray-300">{card.set}</span>,
                <span key="meta" className="text-gray-500">{card.meta}</span>,
                <span key="price" className="font-mono font-black text-emerald-300">{formatCad(card.price)}</span>,
              ])}
            />
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || state.loading}
              className="rounded-lg border-2 border-white/10 bg-[#101827] px-4 py-2 text-xs font-black uppercase tracking-wider text-gray-300 transition hover:border-emerald-400/50 hover:text-white disabled:opacity-40"
            >
              ← Prev
            </button>
            <span className="font-mono text-xs font-bold text-gray-500">Page {page} / {totalPages}</span>
            <button
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={page >= totalPages || state.loading}
              className="rounded-lg border-2 border-white/10 bg-[#101827] px-4 py-2 text-xs font-black uppercase tracking-wider text-gray-300 transition hover:border-emerald-400/50 hover:text-white disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
