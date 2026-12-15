// Card page <title>: "Card name (CODE) price in Canada". The layout template
// appends " · Card Find". The code tells printings apart in search
// results (each Magic/Pokémon/Riftbound printing has its own page).
export function cardPageTitle(name: string, code?: string | null): string {
  const c = code?.trim();
  return c ? `${name} (${c}) price in Canada` : `${name} price in Canada`;
}

export function magicCardCode(setCode: string | null | undefined, collectorNumber: string | null | undefined): string | null {
  if (!setCode) return null;
  return collectorNumber ? `${setCode.toUpperCase()} ${collectorNumber}` : setCode.toUpperCase();
}

export function pokemonCardCode(setName: string | null | undefined, localId: string | null | undefined): string | null {
  if (!setName) return null;
  return localId ? `${setName} ${localId}` : setName;
}

export function riftboundCardCode(setId: string | null | undefined, collectorNumber: number | null | undefined): string | null {
  if (!setId) return null;
  if (collectorNumber == null) return setId.toUpperCase();
  return `${setId.toUpperCase()}-${String(collectorNumber).padStart(3, "0")}`;
}
