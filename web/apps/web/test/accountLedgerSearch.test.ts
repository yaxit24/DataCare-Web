import { describe, expect, it } from 'vitest';
import { filterSummaryRows } from '../app/(app)/reports/account-ledger/ledgerSearch';
import type { SummaryRow } from '../app/(app)/reports/account-ledger/types';

/**
 * The Search box of the Ledger Report's account summary (G203). The desktop narrows the grid while typing:
 * `tSearch_TextChanged` (RP_LEDR.cs:5682-5778) keeps the rows whose AC_NAME starts with the text (`AC_NAME Like 'text%'`)
 * and shows the whole summary again when the box is empty (`DGV_FILL`). The plan row asks the same of the name or the
 * mobile, "starts with, case-insensitive", and keeps the totals global.
 */
const row = (srNo: number, acName: string | null, mobile: string | null): SummaryRow => ({
  srNo,
  acCode: `A${srNo}`,
  acName,
  mobile,
  drAmt: 0,
  crAmt: 1,
  drGold: 0,
  crGold: 0,
  drSilver: 0,
  crSilver: 0,
  refBy: null,
  city: null,
  khataNo: null,
});

const ROWS = [
  row(1, 'BANK A/C', null),
  row(2, 'C1 RAMESH', '9800000011'),
  row(3, 'C2 MEHTA', '9800000021'),
  row(4, 'C3 RAMESH', '9800000031'),
  row(5, 'C5 RAMESH', '9811100002'),
  row(6, null, '9822200003'),
];

const names = (rows: SummaryRow[]) => rows.map((r) => r.acName);

describe('Ledger Report summary search', () => {
  it('shows every row when the box is empty', () => {
    expect(filterSummaryRows(ROWS, '')).toEqual(ROWS);
  });

  it('keeps the rows whose name starts with the text: "C1 R" leaves C1 RAMESH (the desktop screenshot)', () => {
    expect(names(filterSummaryRows(ROWS, 'C1 R'))).toEqual(['C1 RAMESH']);
    expect(names(filterSummaryRows(ROWS, 'C'))).toEqual([
      'C1 RAMESH',
      'C2 MEHTA',
      'C3 RAMESH',
      'C5 RAMESH',
    ]);
  });

  it('ignores case', () => {
    expect(names(filterSummaryRows(ROWS, 'c1 r'))).toEqual(['C1 RAMESH']);
    expect(names(filterSummaryRows(ROWS, 'bank'))).toEqual(['BANK A/C']);
  });

  it('is a prefix test, not a contains test: RAMESH alone matches nothing (tSearch, :5715)', () => {
    expect(filterSummaryRows(ROWS, 'RAMESH')).toEqual([]);
  });

  it('keeps the rows whose mobile starts with the text', () => {
    expect(names(filterSummaryRows(ROWS, '98000'))).toEqual(['C1 RAMESH', 'C2 MEHTA', 'C3 RAMESH']);
    expect(names(filterSummaryRows(ROWS, '9811'))).toEqual(['C5 RAMESH']);
    // A mobile is matched from its first digit, not from the middle.
    expect(filterSummaryRows(ROWS, '00011')).toEqual([]);
    // A row without a name is found by its mobile.
    expect(filterSummaryRows(ROWS, '98222').map((r) => r.srNo)).toEqual([6]);
  });

  it('keeps the original Sr numbers and the row order (the filtered row of the desktop screenshot stays number 2)', () => {
    expect(filterSummaryRows(ROWS, 'C1 R').map((r) => r.srNo)).toEqual([2]);
    expect(filterSummaryRows(ROWS, 'C').map((r) => r.srNo)).toEqual([2, 3, 4, 5]);
  });

  it("takes the text as typed: a space counts, as in Like 'C1 R%'", () => {
    expect(names(filterSummaryRows(ROWS, 'C1 '))).toEqual(['C1 RAMESH']);
    expect(filterSummaryRows(ROWS, ' ')).toEqual([]);
  });

  it('treats characters that mean something to LIKE or a regular expression as plain text', () => {
    expect(filterSummaryRows(ROWS, '%')).toEqual([]);
    expect(filterSummaryRows(ROWS, '.*')).toEqual([]);
    expect(names(filterSummaryRows(ROWS, 'BANK A/'))).toEqual(['BANK A/C']);
  });

  it('does not change its input', () => {
    const before = JSON.stringify(ROWS);
    filterSummaryRows(ROWS, 'C1');
    expect(JSON.stringify(ROWS)).toBe(before);
  });
});
