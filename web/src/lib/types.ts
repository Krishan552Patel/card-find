export interface Card {
  unique_id: string;
  name: string;
  color: string | null;
  pitch: string | null;
  cost: string | null;
  power: string | null;
  defense: string | null;
  health: string | null;
  intelligence: string | null;
  types: string[];
  traits: string[];
  card_keywords: string[];
  functional_text: string | null;
  functional_text_plain: string | null;
  type_text: string | null;
  blitz_legal: number;
  cc_legal: number;
  commoner_legal: number;
  ll_legal: number;
  image_url: string | null;
  lowest_price?: number | null;
  // Stores with a Near Mint copy in stock (grid tiles: "NM CA$0.35 · 3 stores").
  store_count?: number | null;
}

export interface Printing {
  unique_id: string;
  card_unique_id: string;
  card_id: string;
  set_id: string;
  set_name: string | null;
  edition: string | null;
  foiling: string | null;
  rarity: string | null;
  rarity_name: string | null;
  foiling_name: string | null;
  image_url: string | null;
  tcgplayer_url: string | null;
  artists: string[];
  flavor_text: string | null;
}

export type CardCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';

export const CONDITION_LABELS: Record<CardCondition, string> = {
  NM: 'Near Mint',
  LP: 'Lightly Played',
  MP: 'Moderately Played',
  HP: 'Heavily Played',
  DMG: 'Damaged',
};

export interface RetailerPrice {
  retailer_slug: string;
  retailer_name: string;
  product_title: string;
  variant_title: string;
  price_cad: number;
  compare_at_price_cad: number | null;
  in_stock: boolean;
  product_url: string;
  printing_unique_id: string;
  card_id: string;
  foiling: string | null;
  foiling_name: string | null;
  edition: string | null;
  edition_name: string | null;
  rarity: string | null;
  rarity_name: string | null;
  set_name: string | null;
  condition: CardCondition;
  updated_at: string;
}

export interface PriceHistoryPoint {
  scraped_date: string;
  price_cad: number;
  in_stock: boolean;
  retailer_slug: string;
  retailer_name: string;
  printing_unique_id: string;
  card_id: string;
  foiling: string | null;
  edition: string | null;
  condition: CardCondition;
}

export interface PriceFreshness {
  lastSuccessfulScrapeAt: string | null;
  lastListingUpdateAt: string | null;
  lastHistoryWriteAt: string | null;
  latestHistoryDate: string | null;
  stale: boolean;
  hoursSinceLastUpdate: number | null;
}


export interface SetInfo {
  set_code: string;
  name: string;
}

export interface FilterOptions {
  sets: SetInfo[];
  rarities: { unique_id: string; name: string }[];
  foilings: { unique_id: string; name: string }[];
  editions: { unique_id: string; name: string }[];
  retailers: { slug: string; name: string }[];
  colors: string[];
  classes: string[];       // type_text (Warrior, Wizard, etc.)
  keywords: string[];      // card_keywords JSON array values (deduplicated, no trailing numbers)
  subtypes: string[];      // from types JSON array
  artists: string[];       // from printings.artists JSON array
  talents: string[];       // from traits JSON array matching talent list
  pitches: string[];       // distinct pitch values ("1","2","3")
  heroes: string[];        // hero card names for specialization dropdown
}

export type SearchGame = "fab" | "riftbound" | "magic" | "pokemon";

// ── Magic deck checkout ─────────────────────────────────────────────────────

export interface MagicDeckCardInput {
  qty: number;
  name: string;
  setHint: string | null;
  collectorNumber: string | null;
  foilHint: boolean;
  sideboard: boolean;
}

export interface MagicDeckCardOption {
  retailerSlug: string;
  retailerName: string;
  scryfallId: string;
  setCode: string | null;
  setName: string | null;
  collectorNumber: string | null;
  price: number;
  productUrl: string | null;
  productTitle: string | null;
  variantTitle: string | null;
  condition: string;
  finish: string | null;
}

export interface MagicDeckCheckoutResult {
  input: MagicDeckCardInput;
  scryfallId: string | null;
  cardName: string | null;
  imageUrl: string | null;
  options: MagicDeckCardOption[];
}

export interface MagicDeckCheckoutResponse {
  results: MagicDeckCheckoutResult[];
  retailers: Array<{ slug: string; name: string }>;
}

export interface SearchResult {
  unique_id: string;
  name: string;
  type_text: string | null;
  image_url: string | null;
  card_ids: string | null;  // e.g. "WTR001 EVR034" — shown as subtitle in dropdown
  game: SearchGame;
}

export interface TrendingCard {
  card_unique_id: string;
  card_name: string;
  type_text: string | null;
  image_url: string | null;
  printing_unique_id: string;
  card_id: string;
  set_id: string;
  set_name: string | null;
  rarity: string | null;
  foiling: string | null;
  edition: string | null;
  current_price: number;
  past_price: number;
  price_change: number;
  percent_change: number;
  // Stores listing the version this move describes (from the R2 trending
  // builder). Undefined when the source doesn't say.
  retailer_count?: number;
}

export interface WatchlistEntry {
  cardUniqueId: string;
  cardName: string;
  imageUrl: string | null;
  priceAtAdd: number | null;
  addedAt: string; // ISO timestamp
}

// ── Deck Checkout ────────────────────────────────────────────────────────────

export interface DeckCard {
  qty: number;
  name: string;
  pitch: string | null; // "1"=red, "2"=yellow, "3"=blue, null=no pitch (equipment/hero)
}

// A single purchasable option for a card (one retailer × one foiling × one edition)
export interface DeckCardOption {
  retailerSlug: string;
  retailerName: string;
  variantId: string;
  price: number;
  productUrl: string;
  foiling: string | null;   // S=Standard, R=Rainbow Foil, C=Cold Foil, G=Gold Cold Foil
  edition: string | null;   // A=Alpha, F=1st, U=Unlim, N=Normal
  rarity: string | null;    // C, R, S, M, L, F, V, T, P
  setId: string | null;     // e.g. "WTR", "EVR" — used for sort order
  cardId: string | null;    // e.g. "WTR001" — numeric suffix used for sort order
}

// All available options for one card in the deck list
export interface DeckCheckoutResultV2 {
  input: DeckCard;
  cardUniqueId: string | null;
  cardName: string | null;
  imageUrl: string | null;
  options: DeckCardOption[];  // empty = not available anywhere
}

export interface DeckCheckoutResponseV2 {
  results: DeckCheckoutResultV2[];
  retailers: { slug: string; name: string }[];
}

// Account deck estimator
export type DeckEstimateGame = "fab" | "magic" | "riftbound";

export interface DeckEstimateInput {
  qty: number;
  name: string;
  section: string;
  setHint: string | null;
  collectorNumber: string | null;
  sideboard: boolean;
}

export interface DeckEstimateOption {
  id: string;
  retailerSlug: string;
  retailerName: string;
  variantId?: string | null;
  cardId: string;
  cardName: string;
  setCode: string | null;
  setName: string | null;
  collectorNumber: string | null;
  printingKey: string;
  printingLabel: string;
  price: number;
  productUrl: string | null;
  productTitle: string | null;
  variantTitle: string | null;
  condition: string;
  finish: string | null;
  foiling?: string | null;
  edition?: string | null;
  rarity?: string | null;
  imageUrl: string | null;
}

export interface DeckEstimateResult {
  input: DeckEstimateInput;
  cardId: string | null;
  cardName: string | null;
  imageUrl: string | null;
  options: DeckEstimateOption[];
}

export interface DeckEstimateResponse {
  game: DeckEstimateGame;
  results: DeckEstimateResult[];
  retailers: { slug: string; name: string }[];
  /** Deck-list lines that could not be parsed (shown to the user, never silently dropped). */
  unparsedLines?: string[];
}
