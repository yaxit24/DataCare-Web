import type { SummaryRow } from './types';

/** A search box of the account summary and what is typed in it: `name` is Search, `any` is Ac Or Mobile. */
export interface LedgerSearch {
  searchIn: 'name' | 'any';
  search: string;
}
export const NO_SEARCH: LedgerSearch = { searchIn: 'name', search: '' };

/**
 * The two search boxes of the account summary (G203). The desktop narrows the grid while typing, and the text is taken
 * as typed (a space counts), compared without regard to case, with nothing in it a pattern:
 * - `tSearch` ("SEARCH RECORD", `tSearch_TextChanged` RP_LEDR.cs:5682-5715): AC_NAME starts with the text
 *   (`Like 'text%'`), the name only.
 * - `tSerchAll` ("Ac Or Mobile Search", :5788-5812): the text is found anywhere in the name or in the mobile
 *   (`Like '%t%'` on both).
 * Each box filters the whole list, so the box typed in last alone decides the rows, whatever the other still says; an
 * emptied box shows every row again (RLD-014). The totals are not recomputed. Print, Excel and CSV send the search to the
 * server, which applies the same rule (accountLedgerShared.ts searchSummaryRows).
 */
export function narrowSummary(
  rows: SummaryRow[],
  { searchIn, search }: LedgerSearch,
): SummaryRow[] {
  if (search === '') return rows;
  const needle = search.toLowerCase();
  const name = (r: SummaryRow) => (r.acName ?? '').toLowerCase();
  return searchIn === 'any'
    ? rows.filter(
        (r) => name(r).includes(needle) || (r.mobile ?? '').toLowerCase().includes(needle),
      )
    : rows.filter((r) => name(r).startsWith(needle));
}
