import { cx } from "@/lib/design/cx";
import { themeFor, type GameId } from "@/lib/design/theme";

/**
 * Solid game-color tag with near-black text (high contrast). Identifies which
 * game a surface/card belongs to. Never use as an action.
 */
export default function GameBadge({
  game,
  className,
}: {
  game: GameId | string;
  className?: string;
}) {
  const theme = themeFor(game);
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider",
        theme.soft,
        theme.text,
        className,
      )}
    >
      {theme.label}
    </span>
  );
}
