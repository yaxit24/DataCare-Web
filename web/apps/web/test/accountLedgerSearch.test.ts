import { describe, expect, it } from 'vitest';
import {
  filterSummaryAny,
  filterSummaryRows,
  narrowSummary,
} from '../app/(app)/reports/account-ledger/ledgerSearch';
import type { SummaryRow } from '../app/(app)/reports/account-ledger/types';

/**
 * The two search boxes of the Ledger Report's account summary (G203). `tSearch_TextChanged` (RP_LEDR.cs:5682-5715)
 * keeps the rows whose AC_NAME starts with the text (`Like 'text%'`), the name only; `tSerchAll` "Ac Or Mobile Search"
 * (:5788-5812) keeps the rows with the text anywhere in the name or the mobile (`Like '%t%'`). An empty box shows the
 * whole summary again; the totals stay global.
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

  it('the Search box looks at the name only: a mobile number finds nothing in it (tSearch, :5715)', () => {
    expect(filterSummaryRows(ROWS, '98000')).toEqual([]);
    expect(filterSummaryRows(ROWS, '98222')).toEqual([]);
  });

  it('the Ac Or Mobile box finds the text anywhere in the name or the mobile (tSerchAll, :5812)', () => {
    expect(names(filterSummaryAny(ROWS, 'RAMESH'))).toEqual([
      'C1 RAMESH',
      'C3 RAMESH',
      'C5 RAMESH',
    ]);
    expect(names(filterSummaryAny(ROWS, 'amesh'))).toEqual(['C1 RAMESH', 'C3 RAMESH', 'C5 RAMESH']);
    expect(names(filterSummaryAny(ROWS, '98000'))).toEqual(['C1 RAMESH', 'C2 MEHTA', 'C3 RAMESH']);
    // From the middle of a number, too.
    expect(names(filterSummaryAny(ROWS, '00011'))).toEqual(['C1 RAMESH']);
    // A row without a name is found by its mobile.
    expect(filterSummaryAny(ROWS, '98222').map((r) => r.srNo)).toEqual([6]);
    expect(filterSummaryAny(ROWS, '')).toEqual(ROWS);
    expect(filterSummaryAny(ROWS, '%')).toEqual([]);
    expect(filterSummaryAny(ROWS, '.*')).toEqual([]);
  });

  it('with both boxes filled a row has to pass both', () => {
    expect(names(narrowSummary(ROWS, 'C', '98111'))).toEqual(['C5 RAMESH']);
    expect(narrowSummary(ROWS, 'C1', '98111')).toEqual([]);
    expect(narrowSummary(ROWS, '', '')).toEqual(ROWS);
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
