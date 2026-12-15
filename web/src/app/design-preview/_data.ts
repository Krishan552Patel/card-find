export type GameId = "fab" | "magic" | "pokemon" | "riftbound";

export type GameTheme = {
  id: GameId;
  name: string;
  label: string;
  accent: string;
  text: string;
  border: string;
  bg: string;
  soft: string;
  shadow: string;
};

export type PreviewCard = {
  id: string;
  game: GameId;
  name: string;
  set: string;
  meta: string;
  price: string;
  move: string;
  imageUrl?: string;
};

export const games: GameTheme[] = [
  {
    id: "fab",
    name: "Flesh and Blood",
    label: "FAB",
    accent: "#ef4444",
    text: "text-red-300",
    border: "border-red-500/50",
    bg: "bg-red-500",
    soft: "bg-red-500/10",
    shadow: "shadow-[0_0_42px_-24px_rgba(239,68,68,0.8)]",
  },
  {
    id: "magic",
    name: "Magic",
    label: "MTG",
    accent: "#38bdf8",
    text: "text-sky-300",
    border: "border-sky-500/50",
    bg: "bg-sky-500",
    soft: "bg-sky-500/10",
    shadow: "shadow-[0_0_42px_-24px_rgba(56,189,248,0.8)]",
  },
  {
    id: "pokemon",
    name: "Pokemon",
    label: "PKM",
    accent: "#f59e0b",
    text: "text-amber-300",
    border: "border-amber-500/50",
    bg: "bg-amber-500",
    soft: "bg-amber-500/10",
    shadow: "shadow-[0_0_42px_-24px_rgba(245,158,11,0.8)]",
  },
  {
    id: "riftbound",
    name: "Riftbound",
    label: "RIFT",
    accent: "#a855f7",
    text: "text-purple-300",
    border: "border-purple-500/50",
    bg: "bg-purple-500",
    soft: "bg-purple-500/10",
    shadow: "shadow-[0_0_42px_-24px_rgba(168,85,247,0.8)]",
  },
];

export const previewCards: PreviewCard[] = [
  {
    id: "fab-1",
    game: "fab",
    name: "Command and Conquer",
    set: "Arcane Rising",
    meta: "Majestic - ARC200",
    price: "CA$89.99",
    move: "+12.4%",
  },
  {
    id: "magic-1",
    game: "magic",
    name: "Sol Ring",
    set: "30th Anniversary",
    meta: "Uncommon - 266",
    price: "CA$18.50",
    move: "+4.8%",
    imageUrl:
      "https://cards.scryfall.io/normal/front/d/b/db0dfaa7-40b2-4065-9cef-22e6af8ad53c.jpg?1666372102",
  },
  {
    id: "pokemon-1",
    game: "pokemon",
    name: "Charizard",
    set: "Expedition Base Set",
    meta: "Holo - 39",
    price: "CA$350.00",
    move: "+7.1%",
    imageUrl: "https://assets.tcgdex.net/en/ecard/ecard1/39/high.webp",
  },
  {
    id: "riftbound-1",
    game: "riftbound",
    name: "Annie - Fiery",
    set: "Proving Grounds",
    meta: "Champion - OGS-001",
    price: "CA$24.00",
    move: "+9.3%",
    imageUrl:
      "https://cmsassets.rgpub.io/sanity/images/dsfx7636/game_data_live/532d75dc36a16eb5954253a77366fcceac7aec62-744x1039.png?accountingTag=RB",
  },
  {
    id: "magic-2",
    game: "magic",
    name: "Mox Emerald",
    set: "30th Anniversary",
    meta: "Rare - 258",
    price: "CA$1,240.00",
    move: "-2.2%",
    imageUrl:
      "https://cards.scryfall.io/normal/front/4/0/40d64d69-2b37-4c77-9780-7044f89503dd.jpg?1664926579",
  },
  {
    id: "pokemon-2",
    game: "pokemon",
    name: "Mew",
    set: "Expedition Base Set",
    meta: "Holo - 55",
    price: "CA$115.00",
    move: "+3.8%",
    imageUrl: "https://assets.tcgdex.net/en/ecard/ecard1/55/high.webp",
  },
  {
    id: "riftbound-2",
    game: "riftbound",
    name: "Lux - Illuminated",
    set: "Organized Play",
    meta: "Promo - OPP-006",
    price: "CA$31.50",
    move: "+5.6%",
    imageUrl:
      "https://cmsassets.rgpub.io/sanity/images/dsfx7636/game_data_live/a0d10edf30abb6fde21f5d386e9a7db3c1b0a098-744x1039.png",
  },
  {
    id: "fab-2",
    game: "fab",
    name: "Enlightened Strike",
    set: "Welcome to Rathe",
    meta: "Majestic - WTR159",
    price: "CA$45.50",
    move: "+6.2%",
  },
];

export const marketStats = [
  { label: "Tracked Assets", value: "142,890", sub: "across four games", tone: "text-white" },
  { label: "24h Volume", value: "CA$2.4M", sub: "mock market flow", tone: "text-emerald-300" },
  { label: "Market Trend", value: "+4.2%", sub: "blended movement", tone: "text-emerald-300" },
  { label: "Live Stores", value: "12", sub: "retailer sources", tone: "text-cyan-300" },
];

export const trendRows = [
  { card: previewCards[3], was: "CA$18.25", now: "CA$24.00", move: "+CA$5.75", percent: "+31.5%" },
  { card: previewCards[1], was: "CA$16.40", now: "CA$18.50", move: "+CA$2.10", percent: "+12.8%" },
  { card: previewCards[4], was: "CA$1,310.00", now: "CA$1,240.00", move: "-CA$70.00", percent: "-5.3%" },
  { card: previewCards[0], was: "CA$82.00", now: "CA$89.99", move: "+CA$7.99", percent: "+9.7%" },
];

export const tradeRows = [
  { card: previewCards[2], status: "For trade", quantity: "Qty 1", condition: "NM", note: "Looking for sealed FAB" },
  { card: previewCards[6], status: "I want", quantity: "Qty 2", condition: "Any", note: "Promo watch" },
  { card: previewCards[5], status: "I have", quantity: "Qty 1", condition: "LP", note: "Collection copy" },
];

export const accountStats = [
  { label: "Collection", value: "184", sub: "cards owned", tone: "text-white" },
  { label: "Market Value", value: "CA$12.4K", sub: "+6.8% this month", tone: "text-emerald-300" },
  { label: "Alerts", value: "14", sub: "active signals", tone: "text-cyan-300" },
  { label: "Decks", value: "7", sub: "saved lists", tone: "text-amber-300" },
];

export const collectionRows = [
  { card: previewCards[0], qty: 2, condition: "NM", cost: "CA$70.00", value: "CA$179.98", pnl: "+CA$39.98" },
  { card: previewCards[2], qty: 1, condition: "LP", cost: "CA$300.00", value: "CA$350.00", pnl: "+CA$50.00" },
  { card: previewCards[4], qty: 1, condition: "NM", cost: "CA$1,500.00", value: "CA$1,240.00", pnl: "-CA$260.00" },
];

export const alertRows = [
  { card: previewCards[0], trigger: "Price move", threshold: "CA$10+", status: "Active", last: "CA$89.99" },
  { card: previewCards[3], trigger: "Percent move", threshold: "15%+", status: "Active", last: "CA$24.00" },
  { card: previewCards[6], trigger: "Back in stock", threshold: "Any store", status: "Paused", last: "CA$31.50" },
];

export const adminUsers = [
  { name: "Krishan", email: "owner@example.test", role: "Super admin", status: "Verified", activity: "2 min ago" },
  { name: "Avery", email: "avery@example.test", role: "User", status: "Verified", activity: "1 hr ago" },
  { name: "Morgan", email: "morgan@example.test", role: "User", status: "Needs email", activity: "Yesterday" },
];

export const adminStores = [
  { name: "Invasion", slug: "invasion", status: "Healthy", products: "38,240", lastRun: "12 min ago" },
  { name: "Gobelin", slug: "gobelin", status: "Warning", products: "21,884", lastRun: "2 hr ago" },
  { name: "Enter The Battlefield", slug: "etb", status: "Healthy", products: "18,102", lastRun: "42 min ago" },
];

export const previewNav = [
  { href: "/design-preview", label: "Hub" },
  { href: "/design-preview/games", label: "Games" },
  { href: "/design-preview/cards", label: "Cards" },
  { href: "/design-preview/trending", label: "Trending" },
  { href: "/design-preview/trade-binder", label: "Trades" },
  { href: "/design-preview/account", label: "Account" },
  { href: "/design-preview/admin", label: "Admin" },
  { href: "/design-preview/auth", label: "Sign In" },
];

export const previewSurfaces = [
  { href: "/design-preview/cards", title: "Cards", detail: "Browse, filters, sort, density, grid and table direction." },
  { href: "/design-preview/card-detail", title: "Card Detail", detail: "Card art, chart, listing table, actions, and info panels." },
  { href: "/design-preview/trending", title: "Trending", detail: "Movement rows, game tabs, signal filters, and stats." },
  { href: "/design-preview/trade-binder", title: "Trade Binder", detail: "Have, want, and for-trade account workflow." },
  { href: "/design-preview/account", title: "Account", detail: "Dashboard, collection, alerts, decks, notifications, security." },
  { href: "/design-preview/games", title: "Games", detail: "Multi-game discovery and product entry points." },
  { href: "/design-preview/watchlist", title: "Watchlist", detail: "Tracked cards and alert-ready market cards." },
  { href: "/design-preview/borrowing", title: "Borrowing", detail: "Borrow records, contacts, and return states." },
  { href: "/design-preview/deck-checkout", title: "Deck Checkout", detail: "Deck estimate, store comparison, split cart flow." },
  { href: "/design-preview/auth", title: "Auth", detail: "Login, register, reset, and verification states." },
  { href: "/design-preview/static-pages", title: "Static Pages", detail: "Privacy, terms, contact, and data deletion content." },
  { href: "/design-preview/admin", title: "Admin", detail: "Overview, stores, users, and scraper controls." },
];
