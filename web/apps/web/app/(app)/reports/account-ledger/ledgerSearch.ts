import type { SummaryRow } from './types';

/**
 * The Search box of the account summary (G203). The desktop narrows the grid while typing: `tSearch_TextChanged`
 * (RP_LEDR.cs:5682-5778) keeps the accounts whose name starts with the text and shows the whole summary again when
 * the box is empty; the box also takes a mobile number, matched from its first digit. The text is taken as typed
 * (a space counts) and compared without regard to case; nothing in it is a pattern.
 */
export function filterSummaryRows(rows: SummaryRow[], text: string): SummaryRow[] {
  if (text === '') return rows;
  const needle = text.toLowerCase();
  return rows.filter(
    (r) =>
      (r.acName ?? '').toLowerCase().startsWith(needle) ||
      (r.mobile ?? '').toLowerCase().startsWith(needle),
  );
}
