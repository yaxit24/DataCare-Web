import { describe, expect, it } from 'vitest';
import { recalcSaleGridRow, saleGridRowLabour } from '../lib/lineRecalc';

/**
 * B120 / B114 / B36 / G107: a Sale row's labour is computed by its LType, column 25 (TR_SALE.cs:9135 a new row takes
 * the company LBR_TYPE; CommPassTotal :11084-11127): G on gross (:11104), N on net (+ ghat, :11112-11123), K as
 * (net + ghat) x rate / 1000 (:11108), P on pieces (:11127). A typed LbrAmt with no rate is a fixed amount. Line
 * amounts round to whole rupees (blank ALL_ROF_REMOVE, :10343-10362).
 */
const row = (over: Record<string, string> = {}) => ({
  pcs: '2',
  grossWt: '6.75',
  netWt: '6.6',
  touch: '91.6',
  rate: '7000',
  making: '450',
  lbrPct: '',
  ...over,
});

describe('Sale row labour basis', () => {
  it('B120: Making/g on a gross-wise row is charged on gross weight', () => {
    // Math.Round(6.75 x 450, 0) = 3,037.5 -> 3,038 (half to even gives 3,038).
    expect(recalcSaleGridRow({ ...row(), lbrType: 'G' } as any).labourAmount).toBe(3038);
    // Net-wise: 6.6 x 450 = 2,970.
    expect(recalcSaleGridRow({ ...row(), lbrType: 'N' } as any).labourAmount).toBe(2970);
    // A row without its own LType stays net-wise.
    expect(recalcSaleGridRow(row() as any).labourAmount).toBe(2970);
  });
  it('K and P bases', () => {
    // K: 6.6 x 45000 / 1000 = 297.
    expect(
      recalcSaleGridRow({ ...row({ making: '45000' }), lbrType: 'K' } as any).labourAmount,
    ).toBe(297);
    // P: 2 pieces x 450 = 900.
    expect(recalcSaleGridRow({ ...row(), lbrType: 'P' } as any).labourAmount).toBe(900);
  });
  it('G107: a typed LbrAmt with no Making/g is a fixed labour amount', () => {
    const fixed = { ...row({ making: '' }), lbrAmt: '1250' } as any;
    expect(recalcSaleGridRow(fixed).labourAmount).toBe(1250);
    expect(saleGridRowLabour(fixed)).toEqual({ labourType: 'fixed', labourFixed: 1250 });
  });
  it('the save carries the basis: the row LType, else the company LBR_TYPE', () => {
    expect(saleGridRowLabour({ ...row(), lbrType: 'G' })).toEqual({
      labourType: 'per_gram',
      labourRate: 450,
      labourBasis: 'G',
    });
    expect(saleGridRowLabour(row(), 'G')).toEqual({
      labourType: 'per_gram',
      labourRate: 450,
      labourBasis: 'G',
    });
    expect(saleGridRowLabour({ ...row(), lbrType: 'P' })).toEqual({
      labourType: 'per_piece',
      labourRate: 450,
      labourBasis: 'P',
    });
    expect(saleGridRowLabour(row())).toEqual({ labourType: 'per_gram', labourRate: 450 });
  });
});
