import type { SummaryRow } from './types';

/**
 * The two search boxes of the account summary (G203). The desktop narrows the grid while typing, and the text is taken
 * as typed (a space counts), compared without regard to case, with nothing in it a pattern:
 * - `tSearch` ("SEARCH RECORD", `tSearch_TextChanged` RP_LEDR.cs:5682-5715): AC_NAME starts with the text
 *   (`Like 'text%'`), the name only.
 * - `tSerchAll` ("Ac Or Mobile Search", :5788-5812): the text is found anywhere in the name or in the mobile
 *   (`Like '%t%'` on both).
 * An empty box shows every row again. The totals are not recomputed by either.
 */
export function filterSummaryRows(rows: SummaryRow[], text: string): SummaryRow[] {
  if (text === '') return rows;
  const needle = text.toLowerCase();
  return rows.filter((r) => (r.acName ?? '').toLowerCase().startsWith(needle));
}

export function filterSummaryAny(rows: SummaryRow[], text: string): SummaryRow[] {
  if (text === '') return rows;
  const needle = text.toLowerCase();
  return rows.filter(
    (r) =>
      (r.acName ?? '').toLowerCase().includes(needle) ||
      (r.mobile ?? '').toLowerCase().includes(needle),
  );
}

/** Both boxes at once: a row has to pass each of them. */
export const narrowSummary = (rows: SummaryRow[], search: string, any: string): SummaryRow[] =>
  filterSummaryAny(filterSummaryRows(rows, search), any);
