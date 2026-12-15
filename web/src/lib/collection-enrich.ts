import type { CollectionRow } from "./auth-queries";
import { fetchMagicCatalog, findMagicCard } from "./magic";
import { fetchPokemonCatalog, findPokemonCard } from "./pokemon";
import { fetchRiftboundCatalog, findRiftboundCard } from "./riftbound";

/**
 * Collection rows are stored game-agnostically in `app_collection`, but only FAB
 * has catalog tables in Oracle to join against. Magic / Pokemon / Riftbound live
 * in the bundled JSON snapshots, so their display fields are filled in here
 * instead of in SQL.
 *
 * The lookup key is `card_id_external` (scryfall / tcgdex / riftbound id) when
 * present, falling back to `printing_unique_id` — the find* helpers accept both
 * an id and a slug.
 */
export async function enrichCollectionRows(rows: CollectionRow[]): Promise<CollectionRow[]> {
  const needed = new Set(rows.filter((r) => r.game !== "fab").map((r) => r.game));
  if (needed.size === 0) return rows;

  const [magic, pokemon, riftbound] = await Promise.all([
    needed.has("magic") ? fetchMagicCatalog() : null,
    needed.has("pokemon") ? fetchPokemonCatalog() : null,
    needed.has("riftbound") ? fetchRiftboundCatalog() : null,
  ]);

  const enriched = rows.map((row) => {
    if (row.game === "fab") return row;
    const key = row.card_id_external ?? row.printing_unique_id;
    if (!key) return row;

    if (row.game === "magic" && magic) {
      const card = findMagicCard(magic, key);
      if (!card) return row;
      return {
        ...row,
        card_name: card.name,
        card_id: card.collectorNumber,
        set_id: card.setCode,
        set_name: card.setName,
        rarity: card.rarity,
        image_url: card.imageUrl,
        foiling: row.finish,
      };
    }

    if (row.game === "pokemon" && pokemon) {
      const card = findPokemonCard(pokemon, key);
      if (!card) return row;
      return {
        ...row,
        card_name: card.name,
        card_id: card.localId,
        set_id: card.setId,
        set_name: card.setName,
        rarity: card.rarity,
        image_url: card.imageUrl,
        foiling: row.finish,
      };
    }

    if (row.game === "riftbound" && riftbound) {
      const card = findRiftboundCard(riftbound, key);
      if (!card) return row;
      return {
        ...row,
        card_name: card.name,
        card_id: card.collectorNumber === null ? null : String(card.collectorNumber),
        set_id: card.setId,
        set_name: card.setName,
        rarity: card.rarity,
        image_url: card.imageUrl,
        foiling: row.finish,
      };
    }

    return row;
  });

  // SQL ordered FAB rows by name; re-sort once every game has a resolved name.
  return enriched.sort((a, b) => {
    const byName = (a.card_name ?? "").localeCompare(b.card_name ?? "");
    if (byName !== 0) return byName;
    const bySet = (a.set_id ?? "").localeCompare(b.set_id ?? "");
    if (bySet !== 0) return bySet;
    return a.condition.localeCompare(b.condition);
  });
}
