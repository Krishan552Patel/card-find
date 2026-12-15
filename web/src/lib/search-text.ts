// Text normalisation shared by the search query and the indexed card fields.
//
// Apostrophes and accents are dropped on both sides so "kaisa" finds
// "Kai'Sa", "lim dul" finds "Lim-Dûl"-style accented names and "pokemon"
// finds "Pokémon". Hyphens and other punctuation are kept: card numbers
// ("MST131", "OGN-013") and names like "Lim-Dûl" still need them.
const APOSTROPHES = /['‘’ʼ`]/g;
const COMBINING_MARKS = /[̀-ͯ]/g;

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .replace(APOSTROPHES, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}
