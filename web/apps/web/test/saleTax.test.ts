import { describe, expect, it } from 'vitest';
import { blankSaleTaxOffered, NO_SALE_TAX, openingSaleTax, parseSaleTaxes } from '../lib/saleTax';

/** B100: the Sales Invoice tax field (components/SaleTaxField.tsx) takes its list from GET /sales/taxes. */
const TAXES = {
  defaultCode: '10',
  taxInvoice: true,
  rows: [
    { code: '00', name: 'TAX FREE', pct: 0 },
    { code: '10', name: 'GST 3%', pct: 3 },
    { code: '15', name: 'GST 3% SECOND', pct: 3 },
  ],
};

describe('Sales Invoice tax field (B100)', () => {
  it('holds no tax until the list answers and when it fails, never a rate without its code', () => {
    expect(NO_SALE_TAX).toEqual({ code: '', pct: '0' });
    expect(openingSaleTax(null)).toEqual({ code: '', pct: '0' });
  });

  it("opens a new bill with the book's default code and its header rate (TR_SALE.cs:14168-14184)", () => {
    expect(openingSaleTax(TAXES)).toEqual({ code: '10', pct: '3' });
    expect(openingSaleTax({ ...TAXES, defaultCode: '15' })).toEqual({ code: '15', pct: '3' });
    // No default (an estimate book, or MsTaxCode without a header row): the cells stay blank (:14172).
    expect(openingSaleTax({ ...TAXES, defaultCode: '' })).toEqual({ code: '', pct: '0' });
    expect(openingSaleTax({ ...TAXES, defaultCode: '99' })).toEqual({ code: '', pct: '0' });
  });

  it('takes an answer only in its own shape', () => {
    expect(parseSaleTaxes(TAXES)).toEqual(TAXES);
    for (const value of [
      null,
      undefined,
      'GST',
      [],
      {},
      // what a mock of every GET /sales/* answers: a voucher
      { voucherNo: '00001', taxRatePct: 3, lines: [] },
      { ...TAXES, defaultCode: 10 },
      { ...TAXES, taxInvoice: 'Y' },
      { ...TAXES, rows: 'none' },
      { ...TAXES, rows: [{ code: '10', name: 'GST 3%', pct: '3' }] },
      { ...TAXES, rows: [{ code: 10, name: 'GST 3%', pct: 3 }] },
      { ...TAXES, rows: [null] },
    ])
      expect(parseSaleTaxes(value), JSON.stringify(value)).toBeNull();
  });

  it('keeps the tax of a T book: no blank entry once the bill has one (TR_SALE.cs:18704-18716)', () => {
    // A T book: an empty name changes nothing, so the blank entry exists only while the bill has no code.
    expect(blankSaleTaxOffered(true, '10')).toBe(false);
    expect(blankSaleTaxOffered(true, '')).toBe(true);
    // Any other book: an empty name is TAX FREE on the desktop, the blank entry on the web (desktop-adaptations.md).
    expect(blankSaleTaxOffered(false, '10')).toBe(true);
    expect(blankSaleTaxOffered(false, '')).toBe(true);
  });
});
