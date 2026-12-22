import { describe, expect, it } from 'vitest';
import { billTotals } from '../src/calc.js';
import { resolveRoundingPolicy } from '../src/roundingPolicy.js';
import { saleDiscountFromPct, salePanRequired, walkInCashFigures } from '../src/saleBill.js';

/** Figures worked by hand from NextDm TR_SALE.cs BILL_TOTAL (:18952-19150) and the save's PAN test (:14944). */
describe('Sales totals grid figures', () => {
  it('Disc% is a percentage of the labour total, "0.00" (:18958-18960)', () => {
    expect(saleDiscountFromPct(1000, 10)).toBe(100);
    // 1,234.50 x 7.5% = 92.5875, shown 92.59.
    expect(saleDiscountFromPct(1234.5, 7.5)).toBe(92.59);
    expect(saleDiscountFromPct(1000, 0)).toBeNull();
    expect(saleDiscountFromPct(0, 10)).toBe(0);
  });

  it('the tax base is Net less Discount as it stands (:18967)', () => {
    const policy = resolveRoundingPolicy({ TOT_AMT_ROF: '0', TAX_ROF: '2' });
    const bill = { lineNetTotal: 1000, discountAmount: 0.5, taxRatePct: 3, interState: false };
    // 999.50 x 3% = 29.985 -> 29.98; on a base rounded to 1,000 the tax was 30.00.
    expect(billTotals({ ...bill, exactTaxable: true }, policy).tax).toBeCloseTo(29.98, 2);
    expect(billTotals(bill, policy).tax).toBe(30);
  });

  it('the cash party pays all that is left; old metal above the bill is paid back (:19125-19148)', () => {
    const bill = { total: 62727, oldAmount: 0, advance: 0, kasar: 0, upi: 0, digits: 0 as const };
    expect(walkInCashFigures(bill)).toEqual({ cash: 62727, paid: 0 });
    expect(
      walkInCashFigures({ ...bill, oldAmount: 20000, advance: 5000, kasar: 27, upi: 700 }),
    ).toEqual({ cash: 37000, paid: 0 });
    expect(walkInCashFigures({ ...bill, oldAmount: 70000 })).toEqual({ cash: 0, paid: 7273 });
    // .NET Math.Round, half to even: 100.50 -> 100, 101.50 -> 102; two places under ALL_ROF_REMOVE.
    expect(walkInCashFigures({ ...bill, total: 100.5 }).cash).toBe(100);
    expect(walkInCashFigures({ ...bill, total: 101.5 }).cash).toBe(102);
    expect(walkInCashFigures({ ...bill, total: 100.55, digits: 2 }).cash).toBe(100.55);
    // The web's own step: a card or cheque amount is not cash as well.
    expect(walkInCashFigures({ ...bill, otherTenders: 60000 })).toEqual({ cash: 2727, paid: 0 });
    expect(walkInCashFigures({ ...bill, otherTenders: 70000 })).toEqual({ cash: 0, paid: 0 });
  });

  it('PAN: Net before tax at the limit, tax books only, no quotation (:14944)', () => {
    const bill = { net: 200000, panCardVal: 200000, bookType: 'T', quotation: false };
    expect(salePanRequired(bill)).toBe(true);
    expect(salePanRequired({ ...bill, net: 199999.99 })).toBe(false);
    expect(salePanRequired({ ...bill, bookType: 'M' })).toBe(false);
    expect(salePanRequired({ ...bill, quotation: true })).toBe(false);
  });
});
