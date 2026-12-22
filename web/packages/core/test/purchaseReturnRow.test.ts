import { describe, expect, it } from 'vitest';
import {
  billTotals,
  resolveRoundingPolicy,
  emptyPurchaseReturnShadow,
  purchaseReturnRoundingPolicy,
  purchaseReturnRowTotal,
  type PurchaseReturnRow,
} from '../src/index.js';

/** Hand-worked figures of TR_KR_ISU.CommPassTotal and BILL_TOTAL (Lite TR_KR_ISU.cs:3850-4075, :6440-6458). */
const settings = { itemRateDecimals: 2, labourRateFromNet: false };
const row = (patch: Partial<PurchaseReturnRow> = {}): PurchaseReturnRow => ({
  pieces: 0,
  grossWt: 0,
  otherWt: 0,
  netWt: 0,
  ghatWt: 0,
  touch: 0,
  westPct: 0,
  lessTouch: 0,
  lossWt: 0,
  fineWt: 0,
  rate: 0,
  itemAmount: 0,
  labourType: '',
  labourRate: 0,
  labourAmount: 0,
  otherAmount: 0,
  netAmount: 0,
  rateType: '',
  shadow: emptyPurchaseReturnShadow(),
  ...patch,
});
const type = (
  r: PurchaseReturnRow,
  cell: keyof PurchaseReturnRow,
  value: number | string,
  s = settings,
) => purchaseReturnRowTotal({ ...r, [cell]: value }, cell, s);

/** 10.5 gross, 0.5 other, 92 touch: net 10, fine 9.2. */
const typedRow = (rateType: string) => {
  let r = row({ rateType });
  r = type(r, 'pieces', 2);
  r = type(r, 'grossWt', 10.5);
  r = type(r, 'otherWt', 0.5);
  return type(r, 'touch', 92);
};

describe('Purchase Return row', () => {
  it('PRT-074, PRT-075: net is gross less other weight whenever either is typed', () => {
    let r = type(row(), 'grossWt', 10.5);
    expect(r.netWt).toBe(10.5);
    r = type(r, 'otherWt', 0.5);
    expect(r.netWt).toBe(10);
    r = type(r, 'grossWt', 12);
    expect(r).toMatchObject({ netWt: 11.5, fineWt: 11.5 });
  });

  it('PRT-080 to 082: the item amount follows the rate type', () => {
    expect(type(typedRow(''), 'rate', 6000)).toMatchObject({ fineWt: 9.2, itemAmount: 55200 });
    expect(type(typedRow('P'), 'rate', 150.25).itemAmount).toBe(300); // 300.5, half to even
    expect(type(typedRow('1'), 'rate', 60000).itemAmount).toBe(55200);
    expect(type(typedRow('K'), 'rate', 80000).itemAmount).toBe(736);
  });

  it('PRT-083: a new weight keeps the amount until the rate is typed again', () => {
    let r = type(typedRow(''), 'rate', 6000);
    r = type(r, 'grossWt', 20.5);
    expect(r).toMatchObject({ netWt: 20, fineWt: 18.4, itemAmount: 55200 });
    expect(type(r, 'rate', 6000).itemAmount).toBe(55200); // the same rate is no change
    expect(type(r, 'rate', 6100).itemAmount).toBe(112240);
  });

  it('PRT-078: touch or west on a row with a stored fine works the fine out again', () => {
    const picked = row({
      pieces: 1,
      grossWt: 10,
      netWt: 10,
      touch: 92,
      westPct: 2,
      fineWt: 9.47,
      shadow: { ...emptyPurchaseReturnShadow(), grossWt: 10, netWt: 10, touch: 92, westPct: 2 },
    });
    expect(purchaseReturnRowTotal(picked, null, settings).fineWt).toBe(9.47);
    expect(type(picked, 'touch', 91).fineWt).toBe(9.3);
    expect(type(picked, 'westPct', 3).fineWt).toBe(9.5);
  });

  it('PRT-077: with no touch and west the fine is net and ghat', () => {
    expect(type(type(row(), 'grossWt', 10), 'ghatWt', 0.25).fineWt).toBe(10.25);
  });

  it('PRT-084: a typed ItAmt gives the rate back', () => {
    expect(type(typedRow(''), 'itemAmount', 50000).rate).toBe(5434.78);
    expect(type(typedRow('P'), 'itemAmount', 301).rate).toBe(150.5);
    expect(type(typedRow('K'), 'itemAmount', 736).rate).toBe(80000);
    expect(
      type(typedRow(''), 'itemAmount', 50000, { itemRateDecimals: 0, labourRateFromNet: false })
        .rate,
    ).toBe(5435);
  });

  it('PRT-085 to 087: a typed NetAmt works back to labour, or to amount and rate', () => {
    let r = type(typedRow(''), 'rate', 6000);
    r = type(r, 'otherAmount', 100);
    expect(type(r, 'netAmount', 50100)).toMatchObject({
      itemAmount: 50000,
      rate: 5434.78,
      netAmount: 50100,
    });
    r = type({ ...r, labourType: 'N' }, 'labourRate', 50);
    expect(r).toMatchObject({ labourAmount: 500, netAmount: 55800 });
    expect(type(r, 'netAmount', 55900)).toMatchObject({ labourAmount: 600, labourRate: 50 });
    expect(
      type(r, 'netAmount', 55900, { itemRateDecimals: 2, labourRateFromNet: true }),
    ).toMatchObject({ labourAmount: 600, labourRate: 60, netAmount: 55900 });
    // Less than the item amount: the labour is cleared, and the net is what is left.
    expect(type(r, 'netAmount', 55000)).toMatchObject({ labourAmount: 0, netAmount: 55300 });
  });

  it('PRT-090 to 094: labour by type, and again when a weight changes', () => {
    const base = typedRow('');
    const labour = (labourType: string, rate: number) =>
      type({ ...base, labourType }, 'labourRate', rate).labourAmount;
    expect(labour('', 100)).toBe(1050); // blank: gross 10.5
    expect(labour('G', 100)).toBe(1050);
    expect(labour('N', 100)).toBe(1000);
    expect(labour('K', 5000)).toBe(50);
    expect(labour('P', 75)).toBe(150);
    const r = type(type({ ...base, labourType: 'N' }, 'labourRate', 100), 'grossWt', 20.5);
    expect(r.labourAmount).toBe(2000);
  });

  it('PRT-115: the tax is on net less discount as it stands', () => {
    const policy = purchaseReturnRoundingPolicy(resolveRoundingPolicy({ TAX_ROF: 2 }));
    const bill = (exactTaxable?: boolean) =>
      billTotals(
        { lineNetTotal: 1000, discountAmount: 0.5, taxRatePct: 3, interState: true, exactTaxable },
        policy,
      );
    // 999.50 x 3% = 29.985, Math.Round to even 29.98; 999.50 + 29.98 = 1029.48.
    expect(bill(true)).toMatchObject({ net: 1000, taxable: 999.5, tax: 29.98, total: 1029 });
    expect(bill()).toMatchObject({ taxable: 1000, tax: 30, total: 1030 });
  });
});
