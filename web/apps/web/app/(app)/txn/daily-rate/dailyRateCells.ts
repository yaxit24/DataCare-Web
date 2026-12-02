import { decimalCellText } from '@datacare/core';

/**
 * How the Daily Rate screen shows its numbers (MS_RATE, "Rate Master"): every figure is `Strings.Format(Val(x), "0.00")`.
 *
 * - The six boxes under the date are filled only when the day has saved rows (DISPLAY_DATA :1759-1780 sits inside
 *   `RsDetl.Rows.Count > 0`), and then each is `0.00`-formatted, a zero included (:1761-1770). A day with no rows leaves
 *   them blank (CLEAR_DATA :1728-1749 blanks every text box).
 * - The grid's Touch, Tax% and PrTouch come from the group on every load, `0.00`-formatted (:1793-1801), so a group with
 *   no tax shows `0.00`. Its Rate10gm, TaxRate and PrRate are filled only for a group the day has a saved row for
 *   (:1802-1823), or when the metal's rate has priced the row (:2338-2358); until then they are blank. The desktop saves
 *   a row only for a non-zero touch and rate (:1904), so a row with any rate figure is a priced one.
 * - A cell that is being edited holds the text as typed and is formatted when the cursor leaves it (MSG_LeaveCell
 *   :1508-1530), so a figure typed with a decimal point is not cut short.
 */
export type RateColumn = 'touch' | 'taxPct' | 'prTouch' | 'rate' | 'taxRate' | 'prRate';
export type RateFigures = Record<RateColumn, number>;

/** Strings.Format(Val(x), "0.00"). */
export const fixed2 = (value: number): string =>
  decimalCellText(Number.isFinite(value) ? value : 0, 2);

/** A box under the date: formatted for a saved day, blank otherwise. */
export const headerText = (value: number, saved: boolean): string => (saved ? fixed2(value) : '');

/** A row the day has rates for, or the metal's rate has priced. */
export const isPriced = (row: Pick<RateFigures, 'rate' | 'taxRate' | 'prRate'>): boolean =>
  row.rate !== 0 || row.taxRate !== 0 || row.prRate !== 0;

/** The text of a grid cell when the cursor is not in it. */
export function cellText(row: RateFigures, column: RateColumn): string {
  if (column === 'touch' || column === 'taxPct' || column === 'prTouch') return fixed2(row[column]);
  return isPriced(row) ? fixed2(row[column]) : '';
}
