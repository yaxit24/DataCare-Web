/**
 * Daily Rate (MS_RATE): where Enter takes the cursor from a rate box (B31).
 *
 * The desktop sends TAB on Enter from the date (mVchDate_KeyDown, MS_RATE.cs:2286-2300) and from the gold, purchase and USD
 * rate boxes (:2303-2310, :2466-2504); the silver rate box does the same when the USD boxes show (:2323-2327), and the last
 * box of the form prices the grid and enters it at row 1, column 5 (:2360-2366, :2432-2438). TAB follows the designer's
 * TabIndex: nGoldRate 1, nSilverRate 2, nPrGoldRate 3, nPrSilverRate 4, nGoldOzRate 5, nSilverOzRate 6, then the grid;
 * BtnF1 (1166) is out of the sequence (web/apps/api/form-specs/MS_RATE.initcomp.json).
 */
export type RateBox =
  'goldRate' | 'silverRate' | 'prGoldRate' | 'prSilverRate' | 'goldOzRate' | 'silverOzRate';

export const RATE_TAB_ORDER: readonly RateBox[] = [
  'goldRate',
  'silverRate',
  'prGoldRate',
  'prSilverRate',
  'goldOzRate',
  'silverOzRate',
];

/** The box after `key`, or null when `key` is the last one the form shows: Enter there prices the grid and enters it. */
export function nextRateBox(key: RateBox, foreign: boolean): RateBox | null {
  // Only a UAE company has the purchase and USD boxes (MS_RATE.cs:1705-1715).
  const shown = foreign ? RATE_TAB_ORDER : RATE_TAB_ORDER.slice(0, 2);
  return shown[shown.indexOf(key) + 1] ?? null;
}
