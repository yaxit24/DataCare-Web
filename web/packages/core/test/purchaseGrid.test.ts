import { describe, expect, it } from 'vitest';
import {
  NEW_PURCHASE_GRID_WAS,
  purchaseBill,
  purchaseCashPartyCash,
  purchaseGridTotals,
  recalcPurchaseGridRow,
  resolveRoundingPolicy,
  stoneGridRow,
  stoneGridTotals,
  storedPurchaseGridWas,
  type PurchaseGridColumn,
  type PurchaseGridPolicy,
  type PurchaseGridRow,
} from '../src/index.js';

/** Every expected figure is worked by hand from NextDm TR_PURC.cs CommPassTotal_Pr (:7046-7405) and BILL_TOTAL (:15060). */
const blank = (over: Partial<PurchaseGridRow> = {}): PurchaseGridRow => ({
  ...{ itCode: 'ORG', rateType: 'G', urdRateType: 'F', lType: 'G' },
  ...{
    bagWt: 0,
    pcs: 0,
    bagTot: 0,
    psWt: 0,
    grossWt: 0,
    otherWt: 0,
    lossWt: 0,
    netWt: 0,
    ghtPct: 0,
    ghtWt: 0,
  },
  ...{
    touch: 0,
    westPct: 0,
    lessTouch: 0,
    fineWt: 0,
    convRate: 0,
    convPct: 0,
    rate: 0,
    itemAmount: 0,
  },
  ...{ labourRate: 0, labourAmount: 0, otherAmount: 0, otherRate: 0, otherFine: 0, mrp: 0 },
  ...{ totalAmount: 0, commissionPct: 0, commissionAmount: 0, taxPct: 0, netAmount: 0 },
  was: { ...NEW_PURCHASE_GRID_WAS },
  ...over,
});
const policy: PurchaseGridPolicy = {
  amountType: 'F',
  rateDecimals: 2,
  labourDecimals: 2,
  labourRateGeneration: false,
};
const type = (
  row: PurchaseGridRow,
  cells: Array<[PurchaseGridColumn, number]>,
  p: PurchaseGridPolicy = policy,
): PurchaseGridRow =>
  cells.reduce(
    (r, [column, value]) => recalcPurchaseGridRow({ ...r, [column]: value }, column, p),
    row,
  );

describe('purchase grid row (TR_PURC CommPassTotal_Pr)', () => {
  const priced = () =>
    type(blank(), [
      ['pcs', 2],
      ['grossWt', 12],
      ['otherWt', 2],
      ['touch', 90],
      ['westPct', 2],
      ['rate', 6000],
    ]);

  it('net, fine, amount and total of a plain line', () => {
    const r = priced();
    // 12 - 2 = 10; 10 x 92 / 100 = 9.2; 9.2 x 6000 = 55200
    expect([r.netWt, r.fineWt, r.itemAmount, r.totalAmount, r.netAmount]).toEqual([
      10, 9.2, 55200, 55200, 55200,
    ]);
  });
  it('a typed fine stands until the weight or touch changes (PUR-120)', () => {
    const typed = type(priced(), [['fineWt', 9]]);
    expect(typed.fineWt).toBe(9);
    expect(typed.itemAmount).toBe(55200); // the rate copy is not reset by a typed fine (:7078-7130)
    expect(type(typed, [['touch', 80]]).fineWt).toBe(8.2);
    // gross 22 -> net 20 -> 18.4 fine, amount 110400
    const heavier = type(typed, [['grossWt', 22]]);
    expect([heavier.fineWt, heavier.itemAmount]).toEqual([18.4, 110400]);
  });
  it('a typed item amount stands until the rate or weight changes (PUR-128)', () => {
    const typed = type(priced(), [['itemAmount', 55000]]);
    expect([typed.itemAmount, typed.rate, typed.netAmount]).toEqual([55000, 6000, 55000]);
    expect(type(typed, [['rate', 6100]]).itemAmount).toBe(56120);
    expect(type(typed, [['westPct', 0]]).itemAmount).toBe(54000);
  });
  it('an item amount without a rate fills the rate (PUR-129)', () => {
    const r = type(blank(), [
      ['grossWt', 10],
      ['touch', 90],
      ['itemAmount', 50000],
    ]);
    expect([r.rate, r.itemAmount]).toEqual([5555.56, 50000]);
    const kilo = type(blank({ rateType: 'K' }), [
      ['grossWt', 500],
      ['touch', 100],
      ['itemAmount', 40000],
    ]);
    expect(kilo.rate).toBe(80000);
  });
  it('labour stays when only the weight changes (PUR-131) and follows a new L Rate', () => {
    const r = type(priced(), [['labourRate', 100]]);
    expect(r.labourAmount).toBe(1200); // L Type G: 12 x 100
    const heavier = type(r, [['grossWt', 15]]);
    expect(heavier.labourAmount).toBe(1200);
    expect(type(heavier, [['labourRate', 110]]).labourAmount).toBe(1650);
  });
  it('bag weight counts once per piece (PUR-115)', () => {
    const r = type(blank(), [
      ['pcs', 3],
      ['grossWt', 10],
      ['bagWt', 0.5],
    ]);
    expect([r.bagTot, r.netWt]).toEqual([1.5, 8.5]);
    const none = type(r, [['bagWt', 0]]);
    expect([none.bagTot, none.netWt]).toEqual([0, 10]);
  });
  it('PsWt works GrWt out from the pieces, and only when both are typed (PUR-116, :7057-7060)', () => {
    const r = type(blank(), [
      ['pcs', 3],
      ['psWt', 2.5],
    ]);
    expect([r.grossWt, r.netWt]).toEqual([7.5, 7.5]);
    expect(type(r, [['pcs', 4]])).toMatchObject({ grossWt: 10, netWt: 10 });
    expect(type(r, [['grossWt', 9]]).grossWt).toBe(7.5); // the pass writes it again
    expect(type(blank(), [['pcs', 3]]).grossWt).toBe(0);
  });
  it('ghat %, less touch and conversion rate (PUR-121, PUR-124)', () => {
    const r = type(blank(), [
      ['grossWt', 10],
      ['touch', 90],
      ['ghtPct', 5],
    ]);
    expect([r.ghtWt, r.fineWt]).toEqual([0.5, 9.45]);
    expect(type(r, [['lessTouch', 2]]).fineWt).toBe(9.24); // 10.5 x 88 / 100
    const conv = type(r, [
      ['convRate', 6000],
      ['convPct', 96],
    ]);
    expect([conv.rate, conv.itemAmount]).toEqual([6250, 59062]); // 9.45 x 6250 = 59062.5, Math.Round to even
  });
  it('other rate turns the other amount into fine (PUR-123, PUR-146)', () => {
    const r = type(blank(), [
      ['grossWt', 10],
      ['touch', 90],
      ['otherAmount', 3000],
      ['otherRate', 6000],
    ]);
    expect(r.otherFine).toBe(0.5);
    const t = purchaseGridTotals([r]);
    expect([t.otherAmountLess, t.accountFine]).toEqual([3000, 9.5]);
  });
  it('a typed line total works back to labour, or to the rate (PUR-135)', () => {
    const noLabour = type(priced(), [['totalAmount', 46000]]);
    expect([noLabour.itemAmount, noLabour.rate, noLabour.netAmount]).toEqual([46000, 5000, 46000]);
    const labour = type(priced(), [
      ['labourRate', 100],
      ['totalAmount', 57000],
    ]);
    expect([labour.labourAmount, labour.labourRate, labour.netAmount]).toEqual([1800, 150, 57000]);
  });
  it('commission joins the net (PUR-136, PUR-137) and Mrp replaces it (PUR-140)', () => {
    const r = type(priced(), [['commissionPct', 1]]);
    expect([r.commissionAmount, r.netAmount]).toEqual([552, 55752]);
    const m = type(priced(), [['mrp', 60000]]);
    expect([m.totalAmount, m.netAmount, m.itemAmount]).toEqual([60000, 60000, 55200]);
  });
  it('TaxPrc takes the tax out of the line (PUR-138)', () => {
    // 55200 / 103 x 100 = 53592.23 -> 53592; no labour left, so the item amount and rate follow: 53592 / 9.2
    const r = type(priced(), [['taxPct', 3]]);
    expect([r.netAmount, r.itemAmount, r.labourAmount, r.rate]).toEqual([53592, 53592, 0, 5825.22]);
  });
  it('old purchase touch (PUR-134) only with the setting on an old metal book', () => {
    const on = { ...policy, oldPurchaseTouch: true };
    const r = type(priced(), [['itemAmount', 54000]], on);
    expect([r.fineWt, r.touch, r.itemAmount]).toEqual([9, 90, 54000]);
  });
  it('RTyp N prices the net and reads the touch from the day rate', () => {
    const r = type(
      blank({ itCode: 'OG', urdRateType: 'N' }),
      [
        ['grossWt', 10],
        ['rate', 5400],
      ],
      { ...policy, goldRate: 6000 },
    );
    expect([r.itemAmount, r.touch, r.fineWt]).toEqual([54000, 90, 9]);
  });
  it('per-piece rate', () => {
    const r = type(blank({ rateType: 'P', lType: 'P' }), [
      ['pcs', 4],
      ['rate', 250],
      ['labourRate', 10],
    ]);
    expect([r.itemAmount, r.labourAmount, r.netAmount]).toEqual([1000, 40, 1040]);
  });
  it('a stored line is not worked out again until a cell changes', () => {
    const stored = blank({
      grossWt: 10,
      netWt: 9.9,
      touch: 90,
      fineWt: 7,
      rate: 100,
      itemAmount: 5,
    });
    stored.was = storedPurchaseGridWas(stored);
    const r = type(stored, [['pcs', 1]]);
    expect([r.netWt, r.fineWt, r.itemAmount]).toEqual([9.9, 7, 5]);
  });
});

describe('stone grid (TR_PURC CommPassTotal_Pr_Idtl)', () => {
  it('weight, con weight, amounts and the line totals', () => {
    const a = stoneGridRow({ pcs: 10, pcsWt: 0.15, conPct: 0.2, rate: 5000, lbrRate: 20 });
    // 1.5 ct; 1.5 x 0.2 = 0.300 g; 1.5 x 5000 = 7500; 20 x 10 = 200
    expect([a.grossWt, a.conWt, a.amount, a.lbrAmount, a.netAmount]).toEqual([
      1.5, 0.3, 7500, 200, 7700,
    ]);
    const b = stoneGridRow({ pcs: 4, rateType: 'P', rate: 100 });
    expect([b.amount, b.netAmount, b.conWt]).toEqual([400, 400, 0]);
    expect(stoneGridTotals([a, b])).toEqual({ otherAmount: 8100, otherWt: 0.3 });
  });
});

describe('purchase bill (TR_PURC BILL_TOTAL)', () => {
  const rounding = resolveRoundingPolicy({});
  const lines = [{ net: 101000, labour: 1000 }];
  it('Disc % is taken on the labour and wins over the amount', () => {
    const b = purchaseBill(
      { lines, discountPct: 10, discountAmount: 5, taxRatePct: 3, interState: false },
      rounding,
    );
    // 1000 x 10% = 100; (101000 - 100) x 3% = 3027
    expect([b.discount, b.tax, b.total]).toEqual([100, 3027, 103927]);
  });
  it('TDS comes off the payable, not off TOT_AMT', () => {
    const b = purchaseBill(
      { lines, taxRatePct: 0, interState: false, tds: { pct: 0.1 } },
      rounding,
    );
    expect([b.tds, b.payable, b.total]).toEqual([101, 100899, 101000]);
  });
  it('other amounts settled in fine leave the net', () => {
    const b = purchaseBill(
      {
        lines: [{ net: 3000, labour: 0, otherAmount: 3000, otherRate: 6000 }],
        taxRatePct: 3,
        interState: true,
      },
      rounding,
    );
    expect([b.net, b.tax, b.total]).toEqual([0, 0, 0]);
  });
  it('cash party pays net - discount + tax - kasar in whole rupees', () => {
    expect(purchaseCashPartyCash({ net: 1000, discount: 10, tax: 29.7 }, 0)).toBe(1020);
    expect(purchaseCashPartyCash({ net: 1000, discount: 10, tax: 29.7 }, 20)).toBe(1000);
  });
});
