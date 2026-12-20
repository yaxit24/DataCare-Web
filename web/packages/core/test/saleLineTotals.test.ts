import { describe, expect, it } from 'vitest';
import { saleLineTaxNet, saleLineTotalsStep, type SaleLineTotalsCells } from '../src/saleLine.js';

/**
 * U209: the Tot Amt / Tax% / Net Amt cells of the Sale grid (TR_SALE.cs CommPassTotal :11290-11816,
 * MSG_LeaveCell :9487-9496). Hand-worked rows; company rounding 0 (ALL_ROF_REMOVE 'N'), LBR_ROF and ITM_RATE_ROF 2.
 */
const S = {
  allRoundingRemoved: false,
  labourRateDecimals: 2,
  itemRateDecimals: 2,
  labourWithGhat: true,
  labourRateGeneration: false,
};
// GrWt 10, NetWt 10, rate 6,000 (RtWith N): ItAmt 60,000; LType G at 500/g: LbrAmt 5,000; Tot 65,000.
const ROW: SaleLineTotalsCells = {
  pcs: 1,
  grossWt: 10,
  netWt: 10,
  ghtWt: 0,
  fineWt: 9.16,
  rateWith: 'N',
  rateType: '',
  rate: 6000,
  amount: 60000,
  lbrPct: 0,
  lbrType: 'G',
  making: 500,
  lbrAmt: 5000,
  othAmt: 0,
  mrp: 0,
  discPct: 0,
  discAmt: 0,
  totAmt: 65000,
  taxPct: 0,
  netAmt: 65000,
  taxApplied: false,
};

describe('saleLineTaxNet (TR_SALE.cs:11570, :11614)', () => {
  it('reverses the tax out of the total', () => {
    expect(saleLineTaxNet(65000, 3, false)).toBe(63107); // 65,000 / 103 x 100 = 63,106.80 -> 63,107
    expect(saleLineTaxNet(65000, 3, true)).toBe(63106.8);
    expect(saleLineTaxNet(65000, 0, false)).toBe(65000);
  });
});

describe('saleLineTotalsStep', () => {
  it('a leave without a tax keeps Net Amt = Tot Amt = the parts', () => {
    const r = saleLineTotalsStep(ROW, null, S);
    expect([r.totAmt, r.netAmt, r.lbrAmt, r.taxApplied]).toEqual([65000, 65000, 5000, false]);
  });

  it('Tax% 3 typed: Net 63,107 and the labour takes the difference (LbrAmt 3,107, LbrRate 310.70)', () => {
    const r = saleLineTotalsStep(ROW, { column: 36, typed: 3 }, S);
    expect(r.taxPct).toBe(3);
    expect(r.totAmt).toBe(65000);
    expect(r.netAmt).toBe(63107);
    expect(r.lbrAmt).toBe(3107); // 63,107 - 60,000 - 0
    expect(r.making).toBe(310.7); // 3,107 / GrWt 10, "0.00"
    expect(r.taxApplied).toBe(true);
    expect(r.lbrAmtChanged).toBe(true);
    // A second leave with 93 'Y' changes nothing.
    const again = saleLineTotalsStep(r, null, S);
    expect([again.totAmt, again.netAmt, again.lbrAmt]).toEqual([65000, 63107, 3107]);
  });

  it('Tot Amt 66,000 typed without a tax: LbrAmt 6,000 and LbrRate 600.00', () => {
    const r = saleLineTotalsStep(ROW, { column: 35, typed: 66000 }, S);
    expect([r.lbrAmt, r.making, r.totAmt, r.netAmt]).toEqual([6000, 600, 66000, 66000]);
  });

  it('Tot Amt below the item amount on a row without labour: ItAmt 55,000 and the rate 5,500.00', () => {
    const noLabour = { ...ROW, making: 0, lbrAmt: 0, totAmt: 60000, netAmt: 60000 };
    const r = saleLineTotalsStep(noLabour, { column: 35, typed: 55000 }, S);
    expect([r.amount, r.rate, r.lbrAmt, r.totAmt, r.netAmt]).toEqual([
      55000, 5500, 0, 55000, 55000,
    ]);
    expect(r.amountChanged).toBe(true);
  });

  it('Tot Amt 70,000 typed on a taxed row: the total is tax-inclusive (Net 67,961, LbrAmt 7,961)', () => {
    const taxed = saleLineTotalsStep(ROW, { column: 36, typed: 3 }, S);
    const r = saleLineTotalsStep(taxed, { column: 35, typed: 70000 }, S);
    expect(r.totAmt).toBe(70000);
    expect(r.netAmt).toBe(67961); // 70,000 / 103 x 100 = 67,961.17
    expect(r.lbrAmt).toBe(7961);
    expect(r.making).toBe(796.1);
  });

  it('Net Amt typed stands only on a taxed row (93 Y)', () => {
    expect(saleLineTotalsStep(ROW, { column: 37, typed: 64000 }, S).netAmt).toBe(65000);
    const taxed = saleLineTotalsStep(ROW, { column: 36, typed: 3 }, S);
    expect(saleLineTotalsStep(taxed, { column: 37, typed: 63000 }, S).netAmt).toBe(63000);
  });

  it('an MRP line is left as it came (TR_SALE.cs:11270-11288 not ported)', () => {
    const mrp = { ...ROW, mrp: 70000 };
    expect(saleLineTotalsStep(mrp, { column: 36, typed: 3 }, S).taxPct).toBe(0);
  });
});
