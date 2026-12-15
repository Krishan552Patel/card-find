"use client";

// Deck checkout: paste a deck list (FAB, Magic or Riftbound), price every card
// across stores, and build carts.
//
// Flow: the list is parsed in the browser, sent to /api/account/decks/estimate
// for in-stock options per card, then shown two ways:
//   - "single" mode: everything from one chosen store
//   - "split" mode: the basket optimizer (lib/basket-optimizer.ts) picks the
//     cheapest set of stores once each store's shipping rule is applied
// Each store's basket becomes a cart link (Shopify /cart/<variant>:<qty>
// permalinks), so checkout happens on the store's own site.
//
// Saved decks (up to 12) and shipping rules live in localStorage; nothing
// here is stored on the server. Helpers sit at the top of the file, the page
// component in the middle, and its sub-components (cart rail, controls,
// optimizer panel, deck rows) at the bottom.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import CardImage from "@/components/CardImage";
import { fetchCardSearch } from "@/hooks/useCardSearch";
import { optimizeBaskets, type BasketLine, type BasketPlan, type ShippingRule } from "@/lib/basket-optimizer";
import { parseDeckListDetailed } from "@/lib/deck-parser";
import { parseMagicDeckListDetailed } from "@/lib/magic-deck-parser";
import { parseRiftboundDeckListDetailed } from "@/lib/riftbound-deck-parser";
import type {
  DeckEstimateGame,
  DeckEstimateOption,
  DeckEstimateResponse,
  DeckEstimateResult,
} from "@/lib/types";
import { getRetailerColor } from "@/lib/utils";

type CheckoutMode = "split" | "single";
type ConditionFloor = "NM" | "LP" | "any";

interface StoredDeck {
  id: string;
  name: string;
  game: DeckEstimateGame;
  deckList: string;
  updatedAt: string;
}

const STORAGE_KEY = "card-find.account-decks.v1";

const GAME_LABELS: Record<DeckEstimateGame, string> = {
  fab: "Flesh and Blood",
  magic: "Magic",
  riftbound: "Riftbound",
};

const GAME_BUTTON_LABELS: Record<DeckEstimateGame, string> = {
  fab: "Flesh & Blood",
  magic: "Magic",
  riftbound: "Riftbound",
};

const DECK_PLACEHOLDERS: Record<DeckEstimateGame, string> = {
  fab: "Paste a FaBrary-style list, like:\n2x Brothers in Arms (red)\n1x Blade Beckoner Helm",
  magic: "Paste a Magic list, like:\n4 Opt\n4 Lightning Bolt\n7 Island",
  riftbound: "Paste a Riftbound list with sections like:\nLegend:\n1 Sivir, Battle Mistress\n\nMainDeck:\n3 Flurry of Blades",
};

const GAME_OPTIONS: DeckEstimateGame[] = ["fab", "magic", "riftbound"];
const FOILING_LABELS: Record<string, string> = { S: "NF", R: "RF", C: "CF", G: "GF" };
const FOILING_NAMES: Record<string, string> = {
  S: "Standard",
  R: "Rainbow Foil",
  C: "Cold Foil",
  G: "Gold Cold Foil",
};
const FOILING_ORDER = ["S", "R", "C", "G"];
// Store colours come from the shared Neon Minimal map (lib/utils), not
// red/green/blue, which clash with price down/up.
const RETAILER_DOMAINS: Record<string, string> = {
  invasion: "https://invasioncnc.ca",
  gobelin: "https://gobelindargent.ca",
  etb: "https://enterthebattlefield.ca",
};

// Editable in the UI and persisted; these are just starting guesses for a
// typical Canadian LGS (tracked parcel, free above a threshold).
const SHIPPING_STORAGE_KEY = "card-find.deck-shipping.v1";
const DEFAULT_SHIPPING_RULE: ShippingRule = { flat: 15, freeOver: 200 };

const CONDITION_RANK: Record<string, number> = { NM: 0, LP: 1, MP: 2, HP: 3, DMG: 4 };

function conditionRank(condition: string | null | undefined) {
  const normalized = (condition ?? "NM").trim().toUpperCase();
  if (normalized in CONDITION_RANK) return CONDITION_RANK[normalized];
  if (normalized.startsWith("NEAR")) return 0;
  if (normalized.startsWith("LIGHT")) return 1;
  if (normalized.startsWith("MODERATE")) return 2;
  if (normalized.startsWith("HEAV")) return 3;
  if (normalized.startsWith("DAMAGE")) return 4;
  return 0; // unlabelled listings are overwhelmingly NM
}

function isFoilOption(option: DeckEstimateOption) {
  const foiling = option.foiling;
  if (foiling) return foiling !== "S"; // FAB codes: S = standard, R/C/G = foils
  const finish = option.finish ?? "";
  return /foil/i.test(finish) && !/non[\s-]?foil/i.test(finish);
}

function formatCAD(value: number) {
  return `CA$${value.toFixed(2)}`;
}

function resultKey(result: DeckEstimateResult) {
  return [
    result.input.section,
    result.input.name.toLowerCase(),
    result.input.setHint ?? "",
    result.input.collectorNumber ?? "",
  ].join("|");
}

function cheapest(options: DeckEstimateOption[]) {
  return [...options].sort((a, b) => a.price - b.price)[0] ?? null;
}

function buildCartUrl(slug: string, map: Map<string, number>): string | null {
  const domain = RETAILER_DOMAINS[slug];
  if (!domain || map.size === 0) return null;
  return `${domain}/cart/${Array.from(map.entries()).map(([variantId, qty]) => `${variantId}:${qty}`).join(",")}`;
}

function cartVariantId(option: DeckEstimateOption) {
  return option.variantId?.trim() || null;
}

function optionFoiling(option: DeckEstimateOption) {
  return option.foiling ?? option.finish ?? "S";
}

function matchesSelection(option: DeckEstimateOption, selection: string | null) {
  if (!selection) return true;
  if (selection.startsWith("foiling:")) {
    return optionFoiling(option) === selection.slice("foiling:".length);
  }
  return option.printingKey === selection;
}

function optionStores(data: DeckEstimateResponse | null, mode: CheckoutMode, singleStore: string | null, selected: Set<string>) {
  if (!data) return new Set<string>();
  if (mode === "single") return singleStore ? new Set([singleStore]) : new Set<string>();
  return selected.size > 0 ? selected : new Set(data.retailers.map((retailer) => retailer.slug));
}

function matchingOptions(
  result: DeckEstimateResult,
  stores: Set<string>,
  printingKey: string | null,
  passesFilters: (option: DeckEstimateOption) => boolean = () => true,
) {
  return result.options.filter((option) => {
    if (!stores.has(option.retailerSlug)) return false;
    if (!matchesSelection(option, printingKey)) return false;
    return passesFilters(option);
  });
}

function uniquePrintings(
  result: DeckEstimateResult,
  game: DeckEstimateGame,
  /** Store + foil/condition filters currently in force. Printings are still all
   *  listed, but priced only from listings you could actually buy right now, so
   *  the picker never quotes a deselected shop. */
  isEligible: (option: DeckEstimateOption) => boolean,
) {
  const map = new Map<string, string>();
  if (game === "fab") {
    const foilings = new Set(result.options.map((option) => optionFoiling(option)));
    for (const foiling of FOILING_ORDER.filter((value) => foilings.has(value))) {
      map.set(`foiling:${foiling}`, `${FOILING_LABELS[foiling] ?? foiling} - ${FOILING_NAMES[foiling] ?? foiling} only`);
    }
    for (const foiling of Array.from(foilings).filter((value) => !FOILING_ORDER.includes(value))) {
      map.set(`foiling:${foiling}`, `${FOILING_NAMES[foiling] ?? foiling} only`);
    }
  }
  for (const option of result.options) {
    map.set(option.printingKey, option.printingLabel);
  }

  // Price each printing so the picker can be compared instead of guessed at.
  // Without this the dropdown listed variants with no numbers, so choosing a
  // specific printing meant selecting one and watching the total move.
  return Array.from(map.entries())
    .map(([key, label]) => {
      const matching = result.options.filter(
        (option) => matchesSelection(option, key) && isEligible(option),
      );
      const price = matching.length ? Math.min(...matching.map((option) => option.price)) : null;
      return { key, label, price };
    })
    // Cheapest first; anything unpriced sinks to the bottom.
    .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}

/**
 * Read the pasted list with the SAME parser the estimate endpoint will use, so
 * the box can report what it understood before the user spends a round trip on
 * Estimate.
 *
 * Dispatching on game matters: the three parsers disagree about what a valid
 * line looks like (Magic accepts set/collector hints, Riftbound has its own
 * sections), so a single shared regex would flag perfectly good lines as
 * unreadable for two of the three games. Sharing the real parsers also means
 * the preview count cannot drift from the server's.
 */
function analyseDeckText(deckList: string, game: DeckEstimateGame) {
  const { entries, unparsedLines } =
    game === "magic"
      ? parseMagicDeckListDetailed(deckList)
      : game === "riftbound"
      ? parseRiftboundDeckListDetailed(deckList)
      : parseDeckListDetailed(deckList);

  return {
    unreadable: unparsedLines,
    // Post-dedupe, matching what the estimate will actually price.
    lineCount: entries.length,
    cardCount: entries.reduce((sum, entry) => sum + entry.qty, 0),
  };
}

function deckLineCount(deckList: string, game: DeckEstimateGame) {
  return analyseDeckText(deckList, game).lineCount;
}

function loadStoredDecks(): StoredDeck[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function saveStoredDecks(decks: StoredDeck[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(decks.slice(0, 12)));
}

function SignInPrompt() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-control border border-border-default">
        <span className="h-7 w-7 rounded border border-border-default border-t-accent-teal" />
      </div>
      <h1 className="mb-2 text-2xl font-bold text-white">Decks</h1>
      <p className="mb-6 text-gray-400">Sign in to add a deck and estimate pricing.</p>
      <Link
        href="/login?callbackUrl=/account/decks"
        className="inline-block rounded-lg bg-primary px-5 py-2.5 font-semibold text-primary-fg transition hover:bg-tint-pink"
      >
        Sign In
      </Link>
    </div>
  );
}

export default function AccountDecksPage() {
  const { status } = useSession();
  const [game, setGame] = useState<DeckEstimateGame>("fab");
  const [deckText, setDeckText] = useState("");
  const [deckName, setDeckName] = useState("");
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DeckEstimateResponse | null>(null);
  const [mode, setMode] = useState<CheckoutMode>("split");
  const [singleStore, setSingleStore] = useState<string | null>(null);
  const [selectedRetailers, setSelectedRetailers] = useState<Set<string>>(new Set());
  const [printingSelections, setPrintingSelections] = useState<Record<string, string>>({});
  const [storedDecks, setStoredDecks] = useState<StoredDeck[]>([]);
  const [nonFoilOnly, setNonFoilOnly] = useState(false);
  const [conditionFloor, setConditionFloor] = useState<ConditionFloor>("any");
  const [shippingRules, setShippingRules] = useState<Record<string, ShippingRule>>({});
  // The editor is the whole left column and on a phone it sits above the
  // results, so once an estimate lands it collapses to a one-line summary
  // rather than making the user scroll an 18-row textarea to reach the answer
  // they just asked for.
  const [editorOpen, setEditorOpen] = useState(true);
  // Below lg the rail cannot be a sidebar, so it becomes the standard mobile
  // cart: a fixed bottom bar showing the total, expanding to the full basket
  // breakdown on tap.
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  // Removing a line excludes it from every total, basket and cart link without
  // touching the pasted list — so it is reversible, and re-estimating does not
  // quietly resurrect a card you already decided you own.
  const [excludedKeys, setExcludedKeys] = useState<Set<string>>(new Set());
  const [groupByStore, setGroupByStore] = useState(true);

  const deckStats = useMemo(() => analyseDeckText(deckText, game), [deckText, game]);

  useEffect(() => {
    setStoredDecks(loadStoredDecks());
    try {
      const parsed = JSON.parse(window.localStorage.getItem(SHIPPING_STORAGE_KEY) ?? "{}");
      if (parsed && typeof parsed === "object") setShippingRules(parsed);
    } catch {
      // corrupted storage: fall back to defaults
    }
  }, []);

  const passesGlobalFilters = useMemo(() => {
    return (option: DeckEstimateOption) => {
      if (nonFoilOnly && isFoilOption(option)) return false;
      if (conditionFloor === "NM" && conditionRank(option.condition) > 0) return false;
      if (conditionFloor === "LP" && conditionRank(option.condition) > 1) return false;
      return true;
    };
  }, [nonFoilOnly, conditionFloor]);

  useEffect(() => {
    if (!data) return;
    const allRetailers = new Set(data.retailers.map((retailer) => retailer.slug));
    setSelectedRetailers(allRetailers);
    setSingleStore(data.retailers[0]?.slug ?? null);
  }, [data]);

  // Hoisted so the per-row printing picker can price against exactly the same
  // set of listings the estimate does — otherwise the dropdown quotes a store
  // you have deselected.
  const activeStores = useMemo(
    () => (data ? optionStores(data, mode, singleStore, selectedRetailers) : new Set<string>()),
    [data, mode, singleStore, selectedRetailers],
  );

  const isOptionEligible = useMemo(
    () => (option: DeckEstimateOption) =>
      activeStores.has(option.retailerSlug) && passesGlobalFilters(option),
    [activeStores, passesGlobalFilters],
  );

  const estimate = useMemo(() => {
    if (!data) return null;

    const stores = activeStores;
    const rows = data.results.map((result) => {
      const key = resultKey(result);
      const pickedPrinting = printingSelections[key] || null;
      const options = matchingOptions(result, stores, pickedPrinting, passesGlobalFilters);
      const best = cheapest(options);
      return { result, key, best, excluded: excludedKeys.has(key) };
    });

    const activeRows = rows.filter((row) => !row.excluded);
    const removedRows = rows.filter((row) => row.excluded);
    // Everything downstream — totals, per-store baskets, cart permalinks —
    // derives from foundRows, so excluding here is enough to keep a removed
    // card out of the checkout URL as well as the price.
    const foundRows = activeRows.filter((row) => row.best);
    const total = foundRows.reduce((sum, row) => {
      return sum + (row.best?.price ?? 0) * row.result.input.qty;
    }, 0);

    const byRetailer = new Map<
      string,
      { slug: string; name: string; rows: typeof rows; total: number; cartItems: Map<string, number> }
    >();
    for (const row of foundRows) {
      if (!row.best) continue;
      const group = byRetailer.get(row.best.retailerSlug) ?? {
        slug: row.best.retailerSlug,
        name: row.best.retailerName,
        rows: [],
        total: 0,
        cartItems: new Map<string, number>(),
      };
      group.rows.push(row);
      group.total += row.best.price * row.result.input.qty;
      const variantId = cartVariantId(row.best);
      if (variantId) {
        group.cartItems.set(variantId, (group.cartItems.get(variantId) ?? 0) + row.result.input.qty);
      }
      byRetailer.set(group.slug, group);
    }

    const storeComparisons = data.retailers.map((retailer) => {
      const retailerSet = new Set([retailer.slug]);
      let totalAtStore = 0;
      let found = 0;
      const cartItems = new Map<string, number>();
      for (const result of data.results) {
        const key = resultKey(result);
        if (excludedKeys.has(key)) continue;
        const pickedPrinting = printingSelections[key] || null;
        const best = cheapest(matchingOptions(result, retailerSet, pickedPrinting, passesGlobalFilters));
        if (best) {
          found += 1;
          totalAtStore += best.price * result.input.qty;
          const variantId = cartVariantId(best);
          if (variantId) {
            cartItems.set(variantId, (cartItems.get(variantId) ?? 0) + result.input.qty);
          }
        }
      }
      return {
        ...retailer,
        found,
        // Against the active count, not data.results — `found` above skips
        // removed lines, so using the raw total would report one phantom
        // missing line per card the user deliberately took out.
        missing: activeRows.length - found,
        total: totalAtStore,
        cartUrl: buildCartUrl(retailer.slug, cartItems),
      };
    }).sort((a, b) => a.missing - b.missing || a.total - b.total);

    const storeGroups = Array.from(byRetailer.values())
      .map((group) => ({
        slug: group.slug,
        name: group.name,
        rows: group.rows,
        total: group.total,
        cartUrl: buildCartUrl(group.slug, group.cartItems),
      }))
      .sort((a, b) => b.rows.length - a.rows.length || a.total - b.total);

    return {
      rows,
      activeRows,
      removedRows,
      foundRows,
      missingRows: activeRows.filter((row) => !row.best),
      // "Unavailable" means nobody stocks it — NOT "no option survived the
      // current filters". A card excluded by a deselected store or the non-foil
      // toggle is still available, so it stays in the available section with a
      // marker rather than silently moving buckets when a filter changes.
      availableRows: activeRows.filter((row) => row.result.options.length > 0),
      unavailableRows: activeRows.filter((row) => row.result.options.length === 0),
      total,
      stores: storeGroups,
      storeComparisons,
    };
  }, [data, activeStores, printingSelections, passesGlobalFilters, excludedKeys]);

  // Basket optimizer: landed total (cards + shipping) per store-count budget.
  // Independent of the split/single-store mode — it always considers every
  // retailer, respecting the per-card printing picks and global filters.
  const basketPlans = useMemo(() => {
    if (!data) return [];
    const allStores = new Set(data.retailers.map((retailer) => retailer.slug));
    const lines: BasketLine[] = data.results
      .filter((result) => !excludedKeys.has(resultKey(result)))
      .map((result) => {
        const key = resultKey(result);
        const options = matchingOptions(result, allStores, printingSelections[key] || null, passesGlobalFilters);
        const priceByStore: Record<string, number> = {};
        for (const option of options) {
          const current = priceByStore[option.retailerSlug];
          if (current === undefined || option.price < current) {
            priceByStore[option.retailerSlug] = option.price;
          }
        }
        return { key, qty: result.input.qty, priceByStore };
      })
      .filter((line) => Object.keys(line.priceByStore).length > 0);
    if (lines.length === 0) return [];

    const rules: Record<string, ShippingRule> = {};
    for (const retailer of data.retailers) {
      rules[retailer.slug] = shippingRules[retailer.slug] ?? DEFAULT_SHIPPING_RULE;
    }
    return optimizeBaskets(lines, data.retailers.map((retailer) => retailer.slug), rules);
  }, [data, printingSelections, passesGlobalFilters, shippingRules, excludedKeys]);

  // One row per store the current selection would actually buy from — the
  // rail's whole content. Shipping is folded in here rather than left implicit,
  // because a "cheapest" split across three stores routinely loses to two once
  // postage is counted.
  const railBaskets = useMemo<RailBasket[]>(() => {
    if (!estimate) return [];
    const ruleFor = (slug: string) => shippingRules[slug] ?? DEFAULT_SHIPPING_RULE;

    if (mode === "single") {
      const store = estimate.storeComparisons.find((entry) => entry.slug === singleStore);
      if (!store) return [];
      return [{
        slug: store.slug,
        name: store.name,
        lines: store.found,
        subtotal: store.total,
        shipping: shippingFor(ruleFor(store.slug), store.total),
        cartUrl: store.cartUrl,
        missing: store.missing,
      }];
    }

    return estimate.stores.map((group) => ({
      slug: group.slug,
      name: group.name,
      lines: group.rows.length,
      subtotal: group.total,
      shipping: shippingFor(ruleFor(group.slug), group.total),
      cartUrl: group.cartUrl,
    }));
  }, [estimate, mode, singleStore, shippingRules]);

  const bestPlan = useMemo(
    () => (basketPlans.length ? basketPlans.reduce((a, b) => (b.total < a.total ? b : a)) : null),
    [basketPlans],
  );

  function updateShippingRule(slug: string, rule: ShippingRule) {
    setShippingRules((previous) => {
      const next = { ...previous, [slug]: rule };
      try {
        window.localStorage.setItem(SHIPPING_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // storage full/private mode: keep in-memory only
      }
      return next;
    });
  }

  function applyBasketPlan(plan: BasketPlan) {
    setMode("split");
    setSelectedRetailers(new Set(plan.stores));
  }

  // Did-you-mean for lines that matched nothing. One server lookup per
  // unmatched name, fired once when an estimate lands — a typo'd line no
  // longer drags the whole multi-megabyte card index into the browser.
  const [suggestions, setSuggestions] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!data) {
      setSuggestions({});
      return;
    }
    const unmatched = data.results
      .filter((result) => result.options.length === 0)
      .map((result) => result.input.name);
    if (unmatched.length === 0) {
      setSuggestions({});
      return;
    }

    let cancelled = false;
    Promise.all(
      Array.from(new Set(unmatched)).map(async (name) => {
        const hits = await fetchCardSearch(name, { scope: data.game, limit: 4 }).catch(() => []);
        const names = hits
          .map((hit) => hit.name)
          .filter((hit) => hit.toLowerCase() !== name.toLowerCase())
          .slice(0, 3);
        return [name, names] as const;
      }),
    ).then((pairs) => {
      if (!cancelled) setSuggestions(Object.fromEntries(pairs));
    });

    return () => { cancelled = true; };
  }, [data]);

  function replaceCardName(oldName: string, newName: string) {
    const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const next = deckText.replace(new RegExp(escaped, "i"), newName);
    setDeckText(next);
    void runEstimate(game, next);
  }

  if (status === "unauthenticated") return <SignInPrompt />;
  if (status === "loading") return <AccountDecksSkeleton />;

  function chooseGame(value: DeckEstimateGame) {
    if (value !== game) {
      // Switching game starts a fresh deck — never silently overwrite the
      // loaded deck of another game on the next Save.
      setActiveDeckId(null);
      setDeckName("");
    }
    setGame(value);
    setData(null);
    setError(null);
    setPrintingSelections({});
  }

  async function runEstimate(estimateGame: DeckEstimateGame, deckList: string) {
    if (!deckList.trim()) return;
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const response = await fetch("/api/account/decks/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game: estimateGame, deckList }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? "Deck estimate failed");
      }
      setData(await response.json());
      // Below lg the editor stacks above the results; fold it away so the
      // answer is what you land on.
      setEditorOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deck estimate failed");
    } finally {
      setLoading(false);
    }
  }

  async function submitDeck(event: React.FormEvent) {
    event.preventDefault();
    await runEstimate(game, deckText);
  }

  function toggleExcluded(key: string) {
    setExcludedKeys((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleRetailer(slug: string) {
    setSelectedRetailers((previous) => {
      const next = new Set(previous);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  function saveDeck() {
    const updatedAt = new Date().toISOString();
    const fallbackName = `${GAME_LABELS[game]} deck - ${new Date(updatedAt).toLocaleString("en-CA", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })}`;
    const name = deckName.trim() || fallbackName;

    // Saving while a loaded deck is active updates it in place; otherwise a
    // new deck is created.
    const existing = activeDeckId ? storedDecks.find((deck) => deck.id === activeDeckId) : null;
    const saved: StoredDeck = {
      id: existing?.id ?? crypto.randomUUID(),
      name,
      game,
      deckList: deckText,
      updatedAt,
    };
    const next = [saved, ...storedDecks.filter((deck) => deck.id !== saved.id)].slice(0, 12);
    setActiveDeckId(saved.id);
    setDeckName(name);
    setStoredDecks(next);
    saveStoredDecks(next);
  }

  function loadDeck(deck: StoredDeck) {
    setGame(deck.game);
    setDeckText(deck.deckList);
    setDeckName(deck.name);
    setActiveDeckId(deck.id);
    setData(null);
    setError(null);
    setPrintingSelections({});
    void runEstimate(deck.game, deck.deckList);
  }

  function deleteDeck(id: string) {
    const next = storedDecks.filter((deck) => deck.id !== id);
    setStoredDecks(next);
    saveStoredDecks(next);
    if (activeDeckId === id) setActiveDeckId(null);
  }

  const savedActive = activeDeckId ? storedDecks.some((deck) => deck.id === activeDeckId) : false;

  type EstimateRow = NonNullable<typeof estimate>["rows"][number];

  const renderDeckRow = (row: EstimateRow, rowGame: DeckEstimateGame) => (
    <DeckRow
      key={row.key}
      game={rowGame}
      result={row.result}
      best={row.best}
      printingSelection={printingSelections[row.key] ?? ""}
      onPrintingChange={(value) => {
        setPrintingSelections((previous) => ({ ...previous, [row.key]: value }));
      }}
      // Did-you-mean only makes sense for lines that matched nothing.
      suggestions={row.result.options.length === 0 ? suggestions[row.result.input.name] ?? [] : []}
      onSuggestion={(name) => replaceCardName(row.result.input.name, name)}
      excluded={row.excluded}
      onToggleExclude={() => toggleExcluded(row.key)}
      isEligible={isOptionEligible}
    />
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/account" className="text-sm text-gray-500 transition hover:text-gray-300">
            Account
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">Decks</h1>
        </div>
      </div>

      {/* Results come first in DOM order below lg so a phone lands on the
          answer instead of scrolling past the editor to reach it. */}
      <div className="space-y-5">
        {/* The editor is a full-width panel now that the right column belongs to
            the basket rail. Once an estimate exists it folds to a slim bar at
            every width — the list is what you came back to look at, not the
            textarea you already filled in. */}
        <section className="space-y-4">
          {data && (
            <button
              type="button"
              onClick={() => setEditorOpen((open) => !open)}
              aria-expanded={editorOpen}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-border-default bg-panel px-4 py-3 text-left transition hover:border-white/20"
            >
              <span className="min-w-0">
                <span className="block font-mono text-[11px] text-text-muted">
                  {GAME_LABELS[game]} list
                </span>
                <span className="block truncate text-sm font-bold text-white">
                  {deckStats.lineCount} line{deckStats.lineCount !== 1 ? "s" : ""} · {deckStats.cardCount} card
                  {deckStats.cardCount !== 1 ? "s" : ""}
                </span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-tint-teal">
                {editorOpen ? "Hide" : "Edit"}
              </span>
            </button>
          )}

          {/* Expanded, the editor spans the page, so the list box and saved
              decks sit side by side instead of the decks being pushed a full
              textarea-height below the fold. */}
          <div
            className={`${data && !editorOpen ? "hidden" : "grid"} gap-4 lg:grid-cols-[1fr_330px] lg:items-start`}
          >
            <form onSubmit={submitDeck} className="space-y-3 rounded-lg border border-border-default bg-panel p-4">
              <div>
                <label className="mb-1.5 block font-mono text-[11px] text-text-muted">
                  Game
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {GAME_OPTIONS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => chooseGame(value)}
                      aria-pressed={game === value}
                      className={`rounded-lg border-2 px-2 py-2 text-xs font-bold transition sm:text-sm ${
                        game === value
                          ? value === "fab"
                            ? "border-red-500 bg-red-500/15 text-red-300"
                            : value === "magic"
                            ? "border-sky-500 bg-sky-500/15 text-sky-300"
                            : "border-purple-500 bg-purple-500/15 text-purple-300"
                          : "border-white/10 bg-inset text-gray-400 hover:border-white/20"
                      }`}
                    >
                      {GAME_BUTTON_LABELS[value]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="deck-list"
                    className="font-mono text-[11px] text-text-muted"
                  >
                    Deck list
                  </label>
                  {deckText.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeckText("");
                        setDeckName("");
                        setActiveDeckId(null);
                        setData(null);
                        setError(null);
                        setPrintingSelections({});
                        setEditorOpen(true);
                      }}
                      className="text-[10px] font-semibold text-gray-500 transition hover:text-red-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <textarea
                  id="deck-list"
                  value={deckText}
                  onChange={(event) => setDeckText(event.target.value)}
                  placeholder={DECK_PLACEHOLDERS[game]}
                  rows={10}
                  className="w-full resize-y rounded-lg border border-border-default bg-inset px-3 py-3 font-mono text-xs text-gray-200 outline-none transition placeholder-text-muted focus:border-accent-pink/60"
                />

                {/* Read the list back before Estimate is pressed. Previously the
                    only feedback was the server's unparsed-line warning, which
                    cost a round trip to discover a typo'd quantity. */}
                {deckText.trim() && (
                  <div className="mt-2 space-y-1.5">
                    <p className="text-xs text-gray-400">
                      <span className="font-bold text-tint-teal">{deckStats.lineCount}</span> line
                      {deckStats.lineCount !== 1 ? "s" : ""}
                      {" · "}
                      <span className="font-bold text-white">{deckStats.cardCount}</span> card
                      {deckStats.cardCount !== 1 ? "s" : ""}
                    </p>
                    {deckStats.unreadable.length > 0 && (
                      <details className="rounded border-2 border-yellow-700/40 bg-yellow-950/20 px-2.5 py-1.5">
                        <summary className="cursor-pointer text-xs font-bold text-yellow-300">
                          {deckStats.unreadable.length} line
                          {deckStats.unreadable.length !== 1 ? "s" : ""} won&apos;t be read
                        </summary>
                        <ul className="mt-1.5 space-y-0.5 font-mono text-[11px] text-yellow-200/70">
                          {deckStats.unreadable.slice(0, 6).map((line, index) => (
                            <li key={`${index}-${line}`} className="truncate">
                              {line}
                            </li>
                          ))}
                          {deckStats.unreadable.length > 6 && (
                            <li className="text-yellow-200/50">
                              …and {deckStats.unreadable.length - 6} more
                            </li>
                          )}
                        </ul>
                        <p className="mt-1.5 text-[11px] text-yellow-200/50">
                          Each card needs a quantity first, like <code>2x Card Name</code>.
                        </p>
                      </details>
                    )}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading || !deckText.trim()}
                className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-fg transition hover:bg-tint-pink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading
                  ? "Estimating…"
                  : deckStats.lineCount > 0
                  ? `Estimate ${deckStats.lineCount} line${deckStats.lineCount !== 1 ? "s" : ""}`
                  : "Estimate deck"}
              </button>

              {/* Naming only matters at save time, so it sits with Save rather
                  than between the list and the primary action. */}
              <div className="flex gap-2 border-t border-border-default pt-3">
                <input
                  type="text"
                  value={deckName}
                  onChange={(event) => setDeckName(event.target.value)}
                  placeholder="Name this deck"
                  maxLength={60}
                  aria-label="Deck name"
                  className="min-w-0 flex-1 rounded-lg border border-border-default bg-inset px-3 py-2 text-sm text-gray-200 outline-none transition placeholder-text-muted focus:border-accent-pink/60"
                />
                <button
                  type="button"
                  onClick={saveDeck}
                  disabled={!deckText.trim()}
                  className="shrink-0 rounded-lg border border-border-default px-3 py-2 text-sm font-bold text-gray-300 transition hover:border-white/20 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savedActive ? "Update" : "Save"}
                </button>
              </div>
            </form>

          {storedDecks.length > 0 && (
            <div className="rounded-lg border border-border-default bg-panel p-4">
              <h2 className="mb-3 text-[10px] font-bold text-gray-500">Saved decks</h2>
              <div className="space-y-2">
                {storedDecks.map((deck) => {
                  const lines = deckLineCount(deck.deckList, deck.game);
                  const active = deck.id === activeDeckId;
                  return (
                    <div
                      key={deck.id}
                      className={`flex items-center gap-2 rounded-lg border-2 bg-inset px-3 py-2 transition ${
                        active ? "border-accent-teal/40" : "border-white/10 hover:border-white/20"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => loadDeck(deck)}
                        title="Load and estimate this deck"
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold text-white">{deck.name}</span>
                          <span className="text-xs text-gray-500">
                            {GAME_LABELS[deck.game]}
                            {lines > 0 ? ` - ${lines} line${lines !== 1 ? "s" : ""}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-text-muted">
                          {new Date(deck.updatedAt).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDeck(deck.id)}
                        title={`Delete ${deck.name}`}
                        aria-label={`Delete ${deck.name}`}
                        className="shrink-0 rounded p-1 text-text-muted transition hover:bg-red-400/10 hover:text-red-300"
                      >
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 7h12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-8 0l1 12a1 1 0 001 1h6a1 1 0 001-1l1-12" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </div>
        </section>

        <section className="min-w-0 space-y-4">
          {error && (
            <div className="rounded-lg border-2 border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {data && estimate ? (
            <div className="grid gap-5 lg:grid-cols-[1fr_330px] lg:items-start">
              <div className="min-w-0 space-y-4">
              {(data.unparsedLines?.length ?? 0) > 0 && (
                <div className="rounded-lg border-2 border-yellow-700/60 bg-yellow-950/30 px-4 py-3">
                  <p className="text-sm font-bold text-yellow-300">
                    Couldn&apos;t read {data.unparsedLines!.length} line{data.unparsedLines!.length !== 1 ? "s" : ""}
                  </p>
                  <ul className="mt-1 space-y-0.5 font-mono text-xs text-yellow-200/70">
                    {data.unparsedLines!.slice(0, 8).map((line, index) => (
                      <li key={index} className="truncate">{line}</li>
                    ))}
                    {data.unparsedLines!.length > 8 && (
                      <li>…and {data.unparsedLines!.length - 8} more</li>
                    )}
                  </ul>
                </div>
              )}

              <Controls
                data={data}
                mode={mode}
                singleStore={singleStore}
                selectedRetailers={selectedRetailers}
                onModeChange={setMode}
                onSingleStoreChange={setSingleStore}
                onToggleRetailer={toggleRetailer}
                nonFoilOnly={nonFoilOnly}
                onNonFoilOnlyChange={setNonFoilOnly}
                conditionFloor={conditionFloor}
                onConditionFloorChange={setConditionFloor}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-default bg-panel px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-text-muted">
                    {estimate.activeRows.length} line{estimate.activeRows.length !== 1 ? "s" : ""}
                    {estimate.removedRows.length > 0 && ` · ${estimate.removedRows.length} removed`}
                  </span>
                  {/* Every line defaults to the cheapest printing; this undoes
                      any that were pinned by hand without hunting for each
                      dropdown. */}
                  {Object.values(printingSelections).some(Boolean) && (
                    <button
                      type="button"
                      onClick={() => setPrintingSelections({})}
                      className="rounded border border-border-default px-2 py-0.5 text-[10px] font-semibold text-gray-400 transition hover:border-white/30 hover:text-white"
                    >
                      Reset to cheapest
                    </button>
                  )}
                </div>
                <div className="flex gap-1 rounded-lg border border-border-default bg-inset p-1">
                  {[
                    { value: true, label: "By store" },
                    { value: false, label: "Deck order" },
                  ].map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => setGroupByStore(option.value)}
                      aria-pressed={groupByStore === option.value}
                      className={`rounded px-2.5 py-1 text-[11px] font-semibold transition ${
                        groupByStore === option.value
                          ? "bg-control-hover text-white"
                          : "text-text-muted hover:text-white"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {groupByStore ? (
                <>
                  {/* One section per store you'd actually order from, so the
                      list matches the baskets in the rail rather than making
                      you cross-reference a flat list against them. */}
                  {estimate.stores.map((group) => (
                    <DeckSection
                      key={group.slug}
                      title={group.name}
                      subtitle={`${group.rows.length} line${group.rows.length !== 1 ? "s" : ""} from this store`}
                      total={group.total}
                      tone="available"
                      dotColor={getRetailerColor(group.slug)}
                      action={
                        group.cartUrl ? (
                          <a
                            href={group.cartUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg border border-border-default px-2.5 py-1 text-[11px] font-semibold text-gray-300 transition hover:border-white/30 hover:text-white"
                          >
                            Cart
                          </a>
                        ) : null
                      }
                    >
                      {group.rows.map((row) => renderDeckRow(row, data.game))}
                    </DeckSection>
                  ))}

                  {estimate.missingRows.filter((row) => row.result.options.length > 0).length > 0 && (
                    <DeckSection
                      title="Not in a basket"
                      subtitle="Stocked somewhere, but excluded by the current store or filter choices"
                      tone="unavailable"
                    >
                      {estimate.missingRows
                        .filter((row) => row.result.options.length > 0)
                        .map((row) => renderDeckRow(row, data.game))}
                    </DeckSection>
                  )}

                  {estimate.stores.length === 0 && (
                    <DeckSection title="Available" subtitle="Nothing priced yet" tone="unavailable">
                      <EmptySectionNote text="None of these cards are in stock at the tracked retailers right now." />
                    </DeckSection>
                  )}
                </>
              ) : (
                <DeckSection
                  title="Available"
                  subtitle={`${estimate.availableRows.length} of ${estimate.activeRows.length} lines in stock`}
                  total={estimate.total}
                  tone="available"
                >
                  {estimate.availableRows.length === 0 ? (
                    <EmptySectionNote text="None of these cards are in stock at the tracked retailers right now." />
                  ) : (
                    estimate.availableRows.map((row) => renderDeckRow(row, data.game))
                  )}
                </DeckSection>
              )}

              {estimate.unavailableRows.length > 0 && (
                <DeckSection
                  title="Not available"
                  subtitle={`${estimate.unavailableRows.length} line${
                    estimate.unavailableRows.length !== 1 ? "s" : ""
                  } no retailer stocks right now`}
                  tone="unavailable"
                >
                  {estimate.unavailableRows.map((row) => renderDeckRow(row, data.game))}
                </DeckSection>
              )}

              {/* Removed lines stay visible and reversible — a hidden exclusion
                  silently changing the total is worse than a muted row. */}
              {estimate.removedRows.length > 0 && (
                <DeckSection
                  title="Removed"
                  subtitle={`${estimate.removedRows.length} line${
                    estimate.removedRows.length !== 1 ? "s" : ""
                  } excluded from the totals and carts`}
                  tone="removed"
                  action={
                    <button
                      type="button"
                      onClick={() => setExcludedKeys(new Set())}
                      className="rounded-lg border border-border-default px-2.5 py-1 text-[11px] font-semibold text-gray-300 transition hover:border-white/30 hover:text-white"
                    >
                      Restore all
                    </button>
                  }
                >
                  {estimate.removedRows.map((row) => renderDeckRow(row, data.game))}
                </DeckSection>
              )}

              {/* Shipping rules and the full store-count comparison stay on the
                  page, below the list — the rail shows the resulting number and
                  a one-tap "cheaper combination", this is where you tune it. */}
              <BasketOptimizerPanel
                plans={basketPlans}
                retailers={data.retailers}
                shippingRules={shippingRules}
                selectedRetailers={selectedRetailers}
                mode={mode}
                onApply={applyBasketPlan}
                onRuleChange={updateShippingRule}
              />
              </div>

              <aside className="hidden lg:block">
                <div className="sticky top-20 rounded-lg border border-border-default bg-panel p-3">
                  <h2 className="mb-2.5 text-[10px] font-bold text-gray-500">
                    Your baskets
                  </h2>
                  <DeckCartRailBody
                    mode={mode}
                    onModeChange={setMode}
                    baskets={railBaskets}
                    singleStore={singleStore}
                    onSingleStoreChange={setSingleStore}
                    storeComparisons={estimate.storeComparisons}
                    totalLines={estimate.activeRows.length}
                    bestPlan={bestPlan}
                    onApplyBestPlan={() => bestPlan && applyBasketPlan(bestPlan)}
                  />
                </div>
              </aside>
            </div>
          ) : (
            <div className="rounded-lg border border-border-default bg-panel p-6 sm:p-8">
              {loading ? (
                <div className="space-y-3" aria-busy="true">
                  <div className="h-4 w-40 animate-pulse rounded bg-white/10" />
                  {[0, 1, 2, 3, 4].map((row) => (
                    <div key={row} className="h-12 animate-pulse rounded bg-white/5" />
                  ))}
                </div>
              ) : (
                <>
                  <h2 className="text-lg font-bold text-white">
                    Price a deck list
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-gray-500">
                    Paste a list and we&apos;ll find the cheapest in-stock copy of every card
                    across the tracked Canadian retailers.
                  </p>
                  <ol className="mt-5 space-y-2.5 text-sm text-gray-400">
                    {[
                      "Pick the game and paste your list",
                      "See what's in stock and what isn't",
                      "Compare buying split across stores vs all from one",
                    ].map((step, index) => (
                      <li key={step} className="flex gap-3">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border-default bg-inset text-[10px] font-black text-tint-teal">
                          {index + 1}
                        </span>
                        {step}
                      </li>
                    ))}
                  </ol>
                  {/* A first-timer has nothing to paste; this removes the blank-page
                      problem without making them go hunting for a valid list. */}
                  <button
                    type="button"
                    onClick={() => {
                      // The placeholder is "<prose>, like:\n<sample list>" for
                      // every game, so everything after the first line is a
                      // paste-able example.
                      setDeckText(DECK_PLACEHOLDERS[game].split("\n").slice(1).join("\n"));
                      setEditorOpen(true);
                    }}
                    className="mt-5 rounded-lg border border-border-default px-3.5 py-2 text-xs font-semibold text-gray-300 transition hover:border-white/30 hover:text-white"
                  >
                    Try a sample {GAME_BUTTON_LABELS[game]} list
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {data && estimate && (
        <>
          {/* Keeps the fixed bar from covering the last deck row. */}
          <div className="h-24 lg:hidden" aria-hidden="true" />
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border-default bg-bg/95 backdrop-blur lg:hidden">
            {mobileCartOpen && (
              <div className="max-h-[60vh] overflow-y-auto border-b border-border-default px-4 py-3">
                <DeckCartRailBody
                  mode={mode}
                  onModeChange={setMode}
                  baskets={railBaskets}
                  singleStore={singleStore}
                  onSingleStoreChange={setSingleStore}
                  storeComparisons={estimate.storeComparisons}
                  totalLines={estimate.activeRows.length}
                  bestPlan={bestPlan}
                  onApplyBestPlan={() => bestPlan && applyBasketPlan(bestPlan)}
                  compact
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setMobileCartOpen((open) => !open)}
              aria-expanded={mobileCartOpen}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
            >
              <span className="min-w-0">
                <span className="block font-mono text-[11px] text-text-muted">
                  {railBaskets.length} basket{railBaskets.length !== 1 ? "s" : ""} ·{" "}
                  {estimate.foundRows.length}/{estimate.activeRows.length} lines
                </span>
                <span className="block font-mono text-lg font-black leading-tight text-tint-teal">
                  {formatCAD(
                    railBaskets.reduce((sum, basket) => sum + basket.subtotal + basket.shipping, 0),
                  )}
                </span>
              </span>
              <span className="shrink-0 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-fg">
                {mobileCartOpen ? "Hide" : "View baskets"}
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Mirrors the rule the optimizer applies internally so the rail's shipping
 *  line and the optimizer's plan totals can never disagree. */
function shippingFor(rule: ShippingRule, subtotal: number) {
  if (rule.freeOver !== null && subtotal >= rule.freeOver) return 0;
  return rule.flat;
}

interface RailBasket {
  slug: string;
  name: string;
  lines: number;
  subtotal: number;
  shipping: number;
  cartUrl: string | null;
  missing?: number;
}

/**
 * The buy decision, kept in view instead of parked at the bottom of the page.
 *
 * Everything the page computes converges on one question — what will this cost
 * and where do I click. Previously that answer was split across three stacked
 * panels below the card list. Here it is a single basket summary: one row per
 * store, shipping made explicit, one total.
 */
function DeckCartRailBody({
  mode,
  onModeChange,
  baskets,
  singleStore,
  onSingleStoreChange,
  storeComparisons,
  totalLines,
  bestPlan,
  onApplyBestPlan,
  compact,
}: {
  mode: CheckoutMode;
  onModeChange: (mode: CheckoutMode) => void;
  baskets: RailBasket[];
  singleStore: string | null;
  onSingleStoreChange: (slug: string) => void;
  storeComparisons: { slug: string; name: string; found: number; missing: number; total: number }[];
  totalLines: number;
  bestPlan: BasketPlan | null;
  onApplyBestPlan: () => void;
  compact?: boolean;
}) {
  const cards = baskets.reduce((sum, basket) => sum + basket.subtotal, 0);
  const shipping = baskets.reduce((sum, basket) => sum + basket.shipping, 0);
  const covered = baskets.reduce((sum, basket) => sum + basket.lines, 0);
  // Only worth suggesting if it actually beats what is selected now.
  const showPlanHint =
    bestPlan !== null && bestPlan.total < cards + shipping - 0.01 && mode === "split";

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-lg border border-border-default bg-inset p-1">
        {(["split", "single"] as CheckoutMode[]).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onModeChange(value)}
            aria-pressed={mode === value}
            className={`rounded px-2 py-1.5 text-[11px] font-semibold transition ${
              mode === value ? "bg-control-hover text-white" : "text-text-muted hover:text-white"
            }`}
          >
            {value === "split" ? "Split stores" : "One store"}
          </button>
        ))}
      </div>

      {mode === "single" && (
        <select
          value={singleStore ?? ""}
          onChange={(event) => onSingleStoreChange(event.target.value)}
          aria-label="Buy everything from"
          className="w-full rounded-lg border border-border-default bg-inset px-2.5 py-2 text-sm font-bold text-gray-200 outline-none focus:border-accent-pink/60"
        >
          {storeComparisons.map((store) => (
            <option key={store.slug} value={store.slug}>
              {store.name} — {store.found}/{totalLines} lines
            </option>
          ))}
        </select>
      )}

      <div className={compact ? "max-h-56 space-y-2 overflow-y-auto" : "space-y-2"}>
        {baskets.length === 0 ? (
          <p className="rounded-lg border-2 border-dashed border-white/10 px-3 py-4 text-center text-xs text-gray-500">
            No cards priced yet.
          </p>
        ) : (
          baskets.map((basket) => (
            <div key={basket.slug} className="rounded-lg border border-border-default bg-inset p-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-bold text-white">{basket.name}</span>
                <span className="shrink-0 font-mono text-sm font-black text-tint-teal">
                  {formatCAD(basket.subtotal)}
                </span>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-2 text-[11px] text-gray-500">
                <span>
                  {basket.lines} line{basket.lines !== 1 ? "s" : ""}
                  {basket.missing ? ` · ${basket.missing} missing` : ""}
                </span>
                <span>{basket.shipping === 0 ? "free ship" : `+${formatCAD(basket.shipping)} ship`}</span>
              </div>
            </div>
          ))
        )}
      </div>

      {showPlanHint && bestPlan && (
        <button
          type="button"
          onClick={onApplyBestPlan}
          className="w-full rounded-lg border-2 border-accent-teal/40 bg-accent-teal/10 px-3 py-2 text-left transition hover:bg-accent-teal/15"
        >
          <span className="block font-mono text-[11px] text-tint-teal">
            Cheaper combination
          </span>
          <span className="block text-xs text-gray-300">
            {bestPlan.stores.length} store{bestPlan.stores.length !== 1 ? "s" : ""} ·{" "}
            {formatCAD(bestPlan.total)} landed — save {formatCAD(cards + shipping - bestPlan.total)}
          </span>
        </button>
      )}

      <div className="space-y-1 border-t border-border-default pt-2.5 text-sm">
        <div className="flex justify-between text-gray-400">
          <span>
            Cards <span className="text-text-muted">({covered} lines)</span>
          </span>
          <span className="font-mono text-gray-200">{formatCAD(cards)}</span>
        </div>
        <div className="flex justify-between text-gray-400">
          <span>Shipping</span>
          <span className="font-mono text-gray-200">
            {shipping === 0 ? "Free" : formatCAD(shipping)}
          </span>
        </div>
        <div className="flex items-baseline justify-between border-t border-border-default pt-1.5">
          <span className="font-mono text-[11px] text-text-muted">Total</span>
          <span className="font-mono text-xl font-black text-tint-teal">
            {formatCAD(cards + shipping)}
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        {baskets.map((basket) =>
          basket.cartUrl ? (
            <a
              key={basket.slug}
              href={basket.cartUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-lg bg-primary px-3 py-2 text-center text-xs font-semibold text-primary-fg transition hover:bg-tint-pink"
            >
              Checkout {basket.name} · {basket.lines} line{basket.lines !== 1 ? "s" : ""}
            </a>
          ) : (
            <span
              key={basket.slug}
              title="This retailer has no cart link for these listings"
              className="block cursor-not-allowed rounded-lg border border-border-default px-3 py-2 text-center text-xs font-bold text-text-muted"
            >
              {basket.name} — no cart link
            </span>
          ),
        )}
      </div>
    </div>
  );
}

function AccountDecksSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="h-8 w-40 animate-pulse rounded bg-white/10" />
    </div>
  );
}

function Controls({
  data,
  mode,
  singleStore,
  selectedRetailers,
  onModeChange,
  onSingleStoreChange,
  onToggleRetailer,
  nonFoilOnly,
  onNonFoilOnlyChange,
  conditionFloor,
  onConditionFloorChange,
}: {
  data: DeckEstimateResponse;
  mode: CheckoutMode;
  singleStore: string | null;
  selectedRetailers: Set<string>;
  onModeChange: (mode: CheckoutMode) => void;
  onSingleStoreChange: (slug: string) => void;
  onToggleRetailer: (slug: string) => void;
  nonFoilOnly: boolean;
  onNonFoilOnlyChange: (value: boolean) => void;
  conditionFloor: ConditionFloor;
  onConditionFloorChange: (value: ConditionFloor) => void;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border-default bg-panel p-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onModeChange("split")}
          className={`rounded-lg border-2 px-3 py-1.5 text-sm font-bold transition ${
            mode === "split" ? "border-accent-teal/40 bg-accent-teal/10 text-tint-teal" : "border-white/10 text-gray-400"
          }`}
        >
          Cheapest split
        </button>
        <button
          type="button"
          onClick={() => onModeChange("single")}
          className={`rounded-lg border-2 px-3 py-1.5 text-sm font-bold transition ${
            mode === "single" ? "border-accent-teal/40 bg-accent-teal/10 text-tint-teal" : "border-white/10 text-gray-400"
          }`}
        >
          One store
        </button>
      </div>

      {mode === "split" ? (
        <div className="flex flex-wrap gap-2">
          {data.retailers.map((retailer) => {
            const active = selectedRetailers.has(retailer.slug);
            const color = getRetailerColor(retailer.slug);
            return (
              <button
                key={retailer.slug}
                type="button"
                onClick={() => onToggleRetailer(retailer.slug)}
                style={active ? { backgroundColor: color } : undefined}
                className={`rounded-full border-2 px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "border-transparent text-white"
                    : "border-white/10 bg-inset text-gray-500"
                }`}
              >
                {retailer.name}
              </button>
            );
          })}
        </div>
      ) : (
        <select
          value={singleStore ?? ""}
          onChange={(event) => onSingleStoreChange(event.target.value)}
          className="w-full rounded-lg border border-border-default bg-inset px-3 py-2 text-sm text-white outline-none focus:border-accent-pink/60"
        >
          {data.retailers.map((retailer) => (
            <option key={retailer.slug} value={retailer.slug}>
              {retailer.name}
            </option>
          ))}
        </select>
      )}

      <div className="flex flex-wrap items-center gap-4 border-t border-white/10 pt-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-gray-300">
          <input
            type="checkbox"
            checked={nonFoilOnly}
            onChange={(event) => onNonFoilOnlyChange(event.target.checked)}
            className="h-4 w-4 accent-accent-teal"
          />
          Non-foil only
        </label>
        <label className="flex items-center gap-2 text-sm font-bold text-gray-300">
          Condition
          <select
            value={conditionFloor}
            onChange={(event) => onConditionFloorChange(event.target.value as ConditionFloor)}
            className="rounded-lg border border-border-default bg-inset px-2 py-1 text-sm text-white outline-none focus:border-accent-pink/60"
          >
            <option value="any">Any</option>
            <option value="LP">LP or better</option>
            <option value="NM">NM only</option>
          </select>
        </label>
      </div>
    </div>
  );
}

function BasketOptimizerPanel({
  plans,
  retailers,
  shippingRules,
  selectedRetailers,
  mode,
  onApply,
  onRuleChange,
}: {
  plans: BasketPlan[];
  retailers: { slug: string; name: string }[];
  shippingRules: Record<string, ShippingRule>;
  selectedRetailers: Set<string>;
  mode: CheckoutMode;
  onApply: (plan: BasketPlan) => void;
  onRuleChange: (slug: string, rule: ShippingRule) => void;
}) {
  const [showAssumptions, setShowAssumptions] = useState(false);
  if (plans.length === 0) return null;

  const nameOf = (slug: string) => retailers.find((retailer) => retailer.slug === slug)?.name ?? slug;

  return (
    <div className="rounded-lg border border-border-default bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div>
          <h2 className="font-bold text-white">Cheapest landed total</h2>
          <p className="text-xs text-gray-500">
            Cards + estimated shipping, by how many stores you order from.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAssumptions(!showAssumptions)}
          className="text-xs font-bold text-gray-400 transition hover:text-white"
        >
          Shipping assumptions
        </button>
      </div>

      {showAssumptions && (
        <div className="grid gap-2 border-b border-white/10 px-4 py-3 sm:grid-cols-3">
          {retailers.map((retailer) => {
            const rule = shippingRules[retailer.slug] ?? DEFAULT_SHIPPING_RULE;
            return (
              <div key={retailer.slug} className="rounded-lg border border-border-default bg-inset px-3 py-2">
                <p className="mb-1 truncate text-xs font-bold text-white">{retailer.name}</p>
                <div className="flex items-center gap-2 text-xs text-gray-400">
                  <label className="flex items-center gap-1">
                    Ship CA$
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={rule.flat}
                      onChange={(event) =>
                        onRuleChange(retailer.slug, { ...rule, flat: Number(event.target.value) || 0 })
                      }
                      className="w-14 rounded border border-border-default bg-panel px-1 py-0.5 text-white outline-none focus:border-accent-pink/60"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    Free over
                    <input
                      type="number"
                      min="0"
                      step="5"
                      value={rule.freeOver ?? ""}
                      placeholder="—"
                      onChange={(event) =>
                        onRuleChange(retailer.slug, {
                          ...rule,
                          freeOver: event.target.value === "" ? null : Number(event.target.value) || 0,
                        })
                      }
                      className="w-16 rounded border border-border-default bg-panel px-1 py-0.5 text-white outline-none focus:border-accent-pink/60"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="divide-y divide-white/10">
        {plans.map((plan, index) => {
          const previous = index > 0 ? plans[index - 1] : null;
          const saving = previous ? previous.total - plan.total : 0;
          const isApplied =
            mode === "split" &&
            plan.stores.length === selectedRetailers.size &&
            plan.stores.every((slug) => selectedRetailers.has(slug));
          return (
            <div key={plan.stores.join("|")} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {plan.stores.map((slug) => (
                    <span
                      key={slug}
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: getRetailerColor(slug) }}
                      title={nameOf(slug)}
                    />
                  ))}
                  <p className="truncate text-sm font-bold text-white">
                    {plan.stores.length} store{plan.stores.length !== 1 ? "s" : ""}:{" "}
                    {plan.stores.map(nameOf).join(" + ")}
                  </p>
                </div>
                <p className="mt-0.5 text-xs text-gray-500">
                  {formatCAD(plan.cardTotal)} cards + {formatCAD(plan.shipping)} shipping
                  {plan.missing > 0 ? `, ${plan.missing} line${plan.missing !== 1 ? "s" : ""} unavailable` : ""}
                  {previous && saving > 0.001 ? ` — saves ${formatCAD(saving)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <p className="font-mono font-black text-tint-teal">{formatCAD(plan.total)}</p>
                <button
                  type="button"
                  onClick={() => onApply(plan)}
                  disabled={isApplied}
                  className="rounded-lg border-2 border-accent-teal/40 bg-accent-teal/10 px-3 py-1.5 text-xs font-bold text-tint-teal transition hover:bg-accent-teal/20 disabled:cursor-default disabled:opacity-40"
                >
                  {isApplied ? "Applied" : "Use these stores"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
function DeckSection({
  title,
  subtitle,
  total,
  tone,
  dotColor,
  action,
  children,
}: {
  title: string;
  subtitle: string;
  total?: number;
  tone: "available" | "unavailable" | "removed";
  /** Retailer brand colour, used when the list is grouped by store. */
  dotColor?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const accent =
    tone === "available" ? "text-tint-teal" : tone === "removed" ? "text-gray-400" : "text-yellow-300";
  const dot =
    tone === "available" ? "bg-accent-teal" : tone === "removed" ? "bg-gray-600" : "bg-yellow-400";

  return (
    <div className="rounded-lg border border-border-default bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotColor ? "" : dot}`}
            style={dotColor ? { backgroundColor: dotColor } : undefined}
          />
          <div className="min-w-0">
            <h2 className={`truncate font-semibold ${accent}`}>{title}</h2>
            <p className="text-xs text-gray-500">{subtitle}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {action}
          {total !== undefined && (
            <p className="font-mono text-lg font-black text-tint-teal">{formatCAD(total)}</p>
          )}
        </div>
      </div>
      <div className="divide-y divide-white/10">{children}</div>
    </div>
  );
}

function EmptySectionNote({ text }: { text: string }) {
  return <p className="px-4 py-6 text-center text-sm text-gray-500">{text}</p>;
}

function DeckRow({
  game,
  result,
  best,
  printingSelection,
  onPrintingChange,
  suggestions,
  onSuggestion,
  excluded = false,
  onToggleExclude,
  isEligible,
}: {
  game: DeckEstimateGame;
  result: DeckEstimateResult;
  best: DeckEstimateOption | null;
  printingSelection: string;
  onPrintingChange: (value: string) => void;
  suggestions: string[];
  onSuggestion: (name: string) => void;
  excluded?: boolean;
  onToggleExclude?: () => void;
  isEligible: (option: DeckEstimateOption) => boolean;
}) {
  const printings = uniquePrintings(result, game, isEligible);
  const image = result.imageUrl ?? best?.imageUrl ?? null;
  const label = result.cardName ?? result.input.name;

  return (
    <div
      className={`relative grid gap-3 px-4 py-2.5 sm:grid-cols-[52px_1fr_auto] sm:items-center ${
        excluded ? "opacity-45" : ""
      }`}
    >
      {onToggleExclude && (
        <button
          type="button"
          onClick={onToggleExclude}
          title={excluded ? `Add ${label} back` : `Remove ${label} from this estimate`}
          aria-label={excluded ? `Add ${label} back` : `Remove ${label} from this estimate`}
          className={`absolute right-1 top-1 z-10 rounded p-1 transition sm:right-1.5 ${
            excluded
              ? "text-accent-teal hover:bg-accent-teal/10"
              : "text-gray-700 hover:bg-red-400/10 hover:text-red-300"
          }`}
        >
          {excluded ? (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
            </svg>
          ) : (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          )}
        </button>
      )}
      <div className="hidden sm:block">
        <CardImage
          src={image}
          alt={result.cardName ?? result.input.name}
          width={44}
          height={62}
          className="h-[62px] w-11 rounded object-cover"
        />
      </div>

      <div className="min-w-0">
        {/* Printing picker sits inline with the badges rather than on its own
            line — at one row per card it was the single biggest source of
            vertical bulk in a 60-card list. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="font-bold text-white">{result.cardName ?? result.input.name}</p>
          <span className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 text-xs text-gray-400 font-mono">x{result.input.qty}</span>
          <span className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 text-xs text-gray-500">{result.input.section}</span>
        </div>
        {result.cardName && result.cardName !== result.input.name && (
          <p className="mt-0.5 text-xs text-text-muted">Matched from {result.input.name}</p>
        )}
      </div>

      <div className="text-left sm:text-right">
        {best ? (
          <>
            <p className="font-mono font-bold text-tint-teal">{formatCAD(best.price * result.input.qty)}</p>
            {/* The seller used to be grey trailing text — "$4.00 ea at Gobelin
                d'Argent" — which is the one thing you need at a glance when the
                same card is stocked by three shops. It is now a branded chip
                carrying the retailer's colour, matching the section headers and
                the rail. */}
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 sm:justify-end">
              <span className="inline-flex items-center gap-1.5 rounded border border-white/10 bg-white/5 px-1.5 py-0.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: getRetailerColor(best.retailerSlug) }}
                />
                <span className="text-xs font-bold text-white">{best.retailerName}</span>
              </span>
              <span className="font-mono text-xs text-gray-500">{formatCAD(best.price)} ea</span>
              {best.condition && best.condition.toUpperCase() !== "NM" && (
                <span className="rounded border border-yellow-700/50 bg-yellow-950/30 px-1.5 py-0.5 text-xs font-bold text-yellow-300">
                  {best.condition.toUpperCase()}
                </span>
              )}
            </div>
            {/* The picker replaces the static printing label it duplicated and
                shares a row with the listing link, so a card costs one line
                here instead of three. */}
            <div className="mt-1 flex flex-wrap items-center gap-2 sm:justify-end">
            {printings.length > 1 ? (
              <select
                value={printingSelection}
                onChange={(event) => onPrintingChange(event.target.value)}
                title="Choose a specific printing"
                className="max-w-[210px] rounded border border-white/10 bg-inset px-1.5 py-0.5 text-xs text-gray-400 outline-none transition hover:border-white/25 focus:border-accent-pink/60"
              >
                <option value="">Cheapest — {best.printingLabel} · {formatCAD(best.price)}</option>
                {printings.map((printing, index) => (
                  <option
                    key={printing.key}
                    value={printing.key}
                    // Nothing buyable under the current store/foil/condition
                    // choices — still listed so you know the printing exists,
                    // but picking it could only produce an empty row.
                    disabled={printing.price === null}
                  >
                    {printing.label}
                    {printing.price !== null
                      ? ` · ${formatCAD(printing.price)}${index === 0 ? "  (cheapest)" : ""}`
                      : " · not in your filters"}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-xs text-text-muted">{best.printingLabel}</p>
            )}
            {best.productUrl && (
              <a
                href={best.productUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs font-bold text-tint-teal transition hover:text-tint-teal"
              >
                View
              </a>
            )}
            </div>
          </>
        ) : result.options.length > 0 ? (
          // In stock somewhere, just not under the current store/foil/condition
          // filters — so it stays in Available rather than reading as sold out.
          <div>
            <p className="text-sm font-bold text-yellow-500">Hidden by filters</p>
            <p className="text-xs text-gray-500">
              Stocked at {new Set(result.options.map((option) => option.retailerSlug)).size} store
              {new Set(result.options.map((option) => option.retailerSlug)).size !== 1 ? "s" : ""} — widen your filters to price it
            </p>
          </div>
        ) : (
          <div>
            <p className="text-sm font-bold text-yellow-500">Not stocked</p>
            {suggestions.length > 0 && (
              <p className="mt-1 text-xs text-gray-500">
                Did you mean{" "}
                {suggestions.map((name, index) => (
                  <span key={name}>
                    {index > 0 && ", "}
                    <button
                      type="button"
                      onClick={() => onSuggestion(name)}
                      className="font-bold text-tint-teal transition hover:text-tint-teal"
                    >
                      {name}
                    </button>
                  </span>
                ))}
                ?
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
