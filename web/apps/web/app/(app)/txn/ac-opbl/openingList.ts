import { decimalCellTextIN, sumRounded } from '@datacare/core';

/**
 * The opening list under the party boxes (MSG_AC, TR_AC_OPBL.cs MSG_AC_FILL :2274-2419): one row per party with a non-zero
 * head of the chosen balance type, then the desktop's three added rows, and its columns `Sr.` | `AcGr` | `Account Name` |
 * `Dr Balance` | `Cr Balance` (the account code is a hidden sixth column, :2338-2339).
 *
 * - The list is ordered by account group and name (:2301). A balance column shows nothing for a zero (MSG_AC_CellFormatting,
 *   :2422-2445 blanks columns 3 and 4 whose value is "0") and N2 (amount) or N3 (fine) otherwise (:2369-2388).
 * - `dataView.AddNew()` three times (:2392-2394) adds a blank row, then the rows the code names `Total :` (Rows.Count - 2,
 *   :2404-2407) and `Differenc :` (Rows.Count - 1, :2408-2417); MSG_AC_RowPrePaint numbers every row, these three included
 *   (:3230-3236). The difference stands in the Cr column when the Dr total is larger and in the Dr column when the Cr total is
 *   larger, so it is the amount that would make the two sides equal.
 * - An empty list shows the single row `{ 1, "", 0, 0 }` (:2340): numbered 1 with a "0" in Account Name, and the two zero
 *   balances blank as in any other row.
 */
export interface OpeningListRow {
  acCode: string;
  acName: string | null;
  group: string | null;
  cr: number;
  dr: number;
}

export interface OpeningTableRow {
  key: string;
  /** The row's number, MSG_AC_RowPrePaint's `RowIndex + 1`. */
  sr: number;
  kind: 'party' | 'blank' | 'total' | 'difference';
  /** The party's code, which the desktop keeps in its hidden column and a click on the row opens. */
  acCode?: string;
  group: string;
  name: string;
  dr: string;
  cr: string;
}

export const OPENING_TOTAL = 'Total :';
export const OPENING_DIFFERENCE = 'Differenc :';

/**
 * The balance column's number: nothing for zero, else exactly `places` decimals (two for amount, three for fine), rounded
 * half away from zero on the exact decimal and grouped the Indian way.
 */
export const balanceText = (value: number, places: number): string =>
  value ? decimalCellTextIN(value, places) : '';

export function openingTable(
  rows: readonly OpeningListRow[],
  totals: { cr: number; dr: number },
  places: number,
): OpeningTableRow[] {
  const blank = (key: string, sr: number, kind: OpeningTableRow['kind']): OpeningTableRow => ({
    key,
    sr,
    kind,
    group: '',
    name: '',
    dr: '',
    cr: '',
  });
  if (rows.length === 0) return [{ ...blank('empty', 1, 'blank'), name: '0' }];
  const table: OpeningTableRow[] = rows.map((row, i) => ({
    key: row.acCode,
    sr: i + 1,
    kind: 'party',
    acCode: row.acCode,
    group: row.group ?? '',
    name: row.acName ?? '',
    dr: balanceText(row.dr, places),
    cr: balanceText(row.cr, places),
  }));
  const n = rows.length;
  const gap = sumRounded([totals.dr, -totals.cr], places);
  table.push(
    blank('blank', n + 1, 'blank'),
    {
      ...blank('total', n + 2, 'total'),
      name: OPENING_TOTAL,
      dr: balanceText(totals.dr, places),
      cr: balanceText(totals.cr, places),
    },
    {
      ...blank('difference', n + 3, 'difference'),
      name: OPENING_DIFFERENCE,
      // Dr larger: the Cr column gets Dr - Cr; Cr larger: the Dr column gets Cr - Dr (:2410-2417).
      cr: gap > 0 ? balanceText(gap, places) : '',
      dr: gap < 0 ? balanceText(-gap, places) : '',
    },
  );
  return table;
}
