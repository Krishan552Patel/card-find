import { PageHeader } from "../_components/preview-ui";
import { LiveBrowse } from "../_components/live-preview";
import type { GameId } from "../_data";

const VALID_GAMES: GameId[] = ["fab", "magic", "pokemon", "riftbound"];

export default async function CardsPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ game?: string }>;
}) {
  const { game } = await searchParams;
  const initialGame = (VALID_GAMES.includes(game as GameId) ? game : "fab") as GameId;

  return (
    <>
      <PageHeader
        eyebrow="Cards Preview"
        title="Trading card command board"
        copy="Browse the real catalog with live search, filters, sort, density, and pagination for every supported game."
      />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <LiveBrowse initialGame={initialGame} />
      </div>
    </>
  );
}
