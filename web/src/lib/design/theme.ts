/**
 * Single source of truth for per-game theming in the Neon Minimal design.
 *
 * Game colors are CATEGORICAL TAGS ONLY — accent bars, badges and game-identity
 * text. They must never be used for primary actions (pink), money values, or
 * global controls. Borders stay neutral and nothing glows (Neon Minimal).
 *
 * Drive per-game UI from this map; never branch on game id inside markup.
 */
export type GameId = "fab" | "magic" | "pokemon" | "riftbound";

export type GameTheme = {
  id: GameId;
  /** Full display name. */
  name: string;
  /** Short badge label (e.g. FAB, MTG). */
  label: string;
  /** Raw hex — for inline styles, chart series, and fallback-art gradients. */
  accent: string;
  /** Accent text class (text-{game}-300). */
  text: string;
  /** 2px tag border class (border-{game}-500/50). */
  border: string;
  /** Solid badge fill class (bg-{game}-500). */
  bg: string;
  /** Soft tinted background class (bg-{game}-500/10). */
  soft: string;
  /** Colored halo shadow (subtle glow, large negative spread). */
  glow: string;
  /** Focus border class for inputs/controls tied to a game surface. */
  focus: string;
};

export const GAME_THEMES: Record<GameId, GameTheme> = {
  // Neon Minimal: borders are neutral (game colour only marks bars, badges
  // and labels), no glows, badges are the accent at ~12% with a light tint.
  fab: {
    id: "fab",
    name: "Flesh and Blood",
    label: "FAB",
    accent: "#ff4d8d",
    text: "text-tint-pink",
    border: "border-border-default",
    bg: "bg-accent-pink",
    soft: "bg-accent-pink/12",
    glow: "",
    focus: "focus:border-accent-pink",
  },
  magic: {
    id: "magic",
    name: "Magic",
    label: "MTG",
    accent: "#8b5cf6",
    text: "text-tint-violet",
    border: "border-border-default",
    bg: "bg-accent-violet",
    soft: "bg-accent-violet/12",
    glow: "",
    focus: "focus:border-accent-violet",
  },
  pokemon: {
    id: "pokemon",
    name: "Pokemon",
    label: "PKMN",
    accent: "#ffb84d",
    text: "text-tint-amber",
    border: "border-border-default",
    bg: "bg-accent-amber",
    soft: "bg-accent-amber/12",
    glow: "",
    focus: "focus:border-accent-amber",
  },
  riftbound: {
    id: "riftbound",
    name: "Riftbound",
    label: "RIFT",
    accent: "#2ee6c5",
    text: "text-tint-teal",
    border: "border-border-default",
    bg: "bg-accent-teal",
    soft: "bg-accent-teal/12",
    glow: "",
    focus: "focus:border-accent-teal",
  },
};

/** Ordered list for game pickers / multi-game views. */
export const GAME_LIST: GameTheme[] = [
  GAME_THEMES.fab,
  GAME_THEMES.magic,
  GAME_THEMES.pokemon,
  GAME_THEMES.riftbound,
];

/** Resolve a theme from any game id, falling back to FAB for unknown values. */
export function themeFor(gameId: GameId | string | null | undefined): GameTheme {
  if (gameId && gameId in GAME_THEMES) {
    return GAME_THEMES[gameId as GameId];
  }
  return GAME_THEMES.fab;
}
