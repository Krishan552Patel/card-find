// A trending move is "thin" when a big swing rests on a single store's
// listing: one mis-priced or mis-matched product can manufacture it. These
// are flagged on /trending and kept off the home page strip.
export const THIN_MOVE_MIN_PERCENT = 50;

export function isThinMove(card: {
  retailer_count?: number | null;
  percent_change: number;
}): boolean {
  return card.retailer_count === 1 && Math.abs(card.percent_change) >= THIN_MOVE_MIN_PERCENT;
}

export const THIN_MOVE_NOTE = "Only 1 store lists this, so the move may not reflect the market.";
