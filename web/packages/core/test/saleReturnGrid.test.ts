import { describe, expect, it } from 'vitest';
import { resolveRoundingPolicy } from '../src/roundingPolicy.js';
import {
  saleReturnCellLeft,
  saleReturnMrpTotal,
  saleReturnRowSaved,
  type SaleReturnGridCells,
  type SaleReturnGridColumn,
  type SaleReturnGridRules,
} from '../src/saleReturnGrid.js';

/**
 * CommPassTotal_Pr of the Lite Sales Return (NextDm TR_SALE_RTN.cs:4790-5082). Every figure below is worked by hand
 * from the statement named in the test.
 */
const rules = (over: Partial<SaleReturnGridRules> = {}): SaleReturnGridRules => ({
  amountType: 'N',
  fineShown: false,
  labourWithGhat: true,
  labourRateFromAmount: false,
  policy: resolveRoundingPolicy({ LBR_ROF: 2 }),
  ...over,
});

const row = (over: Partial<SaleReturnGridCells> = {}): SaleReturnGridCells => ({
  pcs: 1,
  grossWt: 0,
  otherWt: 0,
  netWt: 0,
  ghtPct: 0,
  ghtWt: 0,
  touch: 0,
  westPct: 0,
  fineWt: 0,
  rate: 0,
  metalAmount: 0,
  labourPct: 0,
  labourCode: 'G',
  labourRate: 0,
  labourAmount: 0,
  discountPct: 0,
  discountAmount: 0,
  otherAmount: 0,
  mrp: 0,
  tagLabourRate: 0,
  tagLabourAmount: 0,
  totalAmount: 0,
  taxPct: 0,
  netAmount: 0,
  rateType: '',
  seen: { grossWt: 0, rate: 0, labourRate: 0, labourPct: 0, taxPct: 0 },
  ...over,
});

const type = (
  cells: SaleReturnGridCells,
  typed: ReadonlyArray<readonly [SaleReturnGridColumn, number | string]>,
  by = rules(),
): SaleReturnGridCells =>
  typed.reduce(
    (at, [column, value]) => saleReturnCellLeft({ ...at, [column]: value }, column, by),
    cells,
  );

describe('Sales Return received row (CommPassTotal_Pr)', () => {
  it('the default LType prices the labour on the gross weight (:3777-3797, :4913-4914)', () => {
    // 10.250 g gross, 10.000 g net, rate 6123.45, LRate 237.5.
    const out = type(row(), [
      ['grossWt', 10.25],
      ['netWt', 10],
      ['rate', 6123.45],
      ['labourRate', 237.5],
    ]);
    // ItAmt = Round(10 x 6123.45 = 61234.5) = 61234 (even); LAmt = Round(10.25 x 237.5 = 2434.375) = 2434.
    expect(out).toMatchObject({ metalAmount: 61234, labourAmount: 2434, totalAmount: 63668 });
    expect(out.netAmount).toBe(63668);
  });

  it('LType N, P and K use the net (with ghat), the pieces and the net per kg (:4900-4911)', () => {
    const typed = [
      ['pcs', 2],
      ['grossWt', 10.5],
      ['netWt', 10],
      ['ghtWt', 0.25],
    ] as const;
    const at = (code: string, rate: number, by = rules()) =>
      type(row({ labourCode: code }), [...typed, ['labourRate', rate]], by).labourAmount;
    expect(at('N', 100)).toBe(1025); // (10 + 0.25) x 100
    expect(at('N', 100, rules({ labourWithGhat: false }))).toBe(1000); // 10 x 100
    expect(at('P', 150)).toBe(300); // 2 x 150
    expect(at('K', 40000)).toBe(410); // 10.25 x 40
    expect(at('G', 100)).toBe(1050); // 10.5 x 100
  });

  it('a labour amount without a rate stays and is in the total (SRT-105, SRT-107)', () => {
    const typed = type(row(), [
      ['grossWt', 10],
      ['rate', 6000],
      ['labourAmount', 1750],
    ]);
    expect(typed).toMatchObject({ labourRate: 0, labourAmount: 1750, totalAmount: 61750 });
    // A later weight change prices the metal again and leaves the typed labour.
    expect(type(typed, [['grossWt', 9]])).toMatchObject({
      netWt: 9,
      metalAmount: 54000,
      labourAmount: 1750,
      netAmount: 55750,
    });
  });

  it('SRT-106: the labour amount stays until LRate changes, whatever the weight or LType (TR_SALE_RTN.cs:4891-4918)', () => {
    const typed = type(row(), [
      ['grossWt', 10],
      ['labourRate', 100],
      ['labourAmount', 900],
      ['otherAmount', 5],
    ]);
    expect(typed).toMatchObject({ labourAmount: 900, totalAmount: 905 });
    const lighter = type(typed, [['grossWt', 8]]);
    expect(lighter).toMatchObject({ netWt: 8, labourRate: 100, labourAmount: 900 });
    expect(type(typed, [['labourCode', 'P']]).labourAmount).toBe(900);
    expect(type(lighter, [['labourRate', 110]]).labourAmount).toBe(880);
  });

  it('LBR_RATE_GEN Y works the rate out from a typed amount (:4918-4943)', () => {
    const by = rules({ labourRateFromAmount: true });
    const out = type(
      row(),
      [
        ['grossWt', 10.5],
        ['labourAmount', 2000],
      ],
      by,
    );
    // 2000 / 10.5 = 190.476... -> 190.48.
    expect(out).toMatchObject({ labourRate: 190.48, labourAmount: 2000 });
  });

  it('Lbr% gives LRate at LBR_ROF, then the amount (:4884-4890)', () => {
    const out = type(row(), [
      ['grossWt', 10],
      ['rate', 6123.45],
      ['labourPct', 2.5],
    ]);
    // 6123.45 x 2.5% = 153.08625 -> 153.09; x 10 g = 1530.9 -> 1531.
    expect(out).toMatchObject({ labourRate: 153.09, labourAmount: 1531 });
  });

  it('the net follows a changed gross less OthWt (:4797-4806)', () => {
    const typed = type(row(), [
      ['grossWt', 10],
      ['netWt', 9.5],
    ]);
    expect(typed.netWt).toBe(9.5);
    expect(type(typed, [['rate', 100]]).netWt).toBe(9.5);
    expect(type(typed, [['grossWt', 12]]).netWt).toBe(12);
    expect(type(typed, [['otherWt', 0.4]]).netWt).toBe(9.6);
  });

  it('a Fine wise company with the Fine column hidden prices on the net (:4845-4859)', () => {
    const typed = [
      ['grossWt', 10],
      ['touch', 91.6],
      ['rate', 7000],
    ] as const;
    const hidden = type(row(), typed, rules({ amountType: 'F' }));
    expect(hidden).toMatchObject({ fineWt: 9.16, metalAmount: 70000 });
    const shown = type(row(), typed, rules({ amountType: 'F', fineShown: true }));
    expect(shown.metalAmount).toBe(64120); // 9.16 x 7000
  });

  it('the rate is per piece, per 10 g or per kg by RATE_TYPE (:4861-4882)', () => {
    const at = (rateType: string, rate: number) =>
      type(row({ pcs: 3, rateType }), [
        ['grossWt', 12.5],
        ['rate', rate],
      ]).metalAmount;
    expect(at('P', 250)).toBe(750);
    expect(at('1', 60000)).toBe(75000);
    expect(at('K', 90000)).toBe(1125);
  });

  it('a NetAmt typed on a K line gives a rate per kg, not the 0 of the desktop (:5024 divides by 1000; :4936 multiplies)', () => {
    // Measured on the desktop (Win(2) step 42): net 10, rate 100 per kg = labour 1; NetAmt 500 then showed LbrRate 0.00,
    // and 50000.00 once ItRate was left again. LbrAmt is 500 both times.
    const priced = type(row({ labourCode: 'K' }), [
      ['grossWt', 10],
      ['labourRate', 100],
    ]);
    expect(priced).toMatchObject({ netWt: 10, labourAmount: 1 });
    const typed = type(priced, [['totalAmount', 500]]);
    expect(typed).toMatchObject({ labourRate: 50000, labourAmount: 500, netAmount: 500 });
    // The rate now prices the same labour, so another cell does not change it.
    expect(type(typed, [['otherAmount', 25]])).toMatchObject({
      ...{ labourRate: 50000, labourAmount: 500, netAmount: 525 },
    });
  });

  it('RtnMrp is the total whatever the parts say (:4974-4990)', () => {
    const out = type(row(), [
      ['grossWt', 5],
      ['rate', 1000],
      ['mrp', 7777],
    ]);
    expect(out).toMatchObject({ metalAmount: 5000, totalAmount: 7777, netAmount: 7777 });
    // LDisc% is taken on the MRP and does not lower the total: Round(7777 x 5%) = 388.85.
    expect(type(out, [['discountPct', 5]])).toMatchObject({
      discountAmount: 388.85,
      netAmount: 7777,
    });
  });

  it('RtnMrp with Tax%: the tax and the discount come out of the price (:4979-4984, :5074)', () => {
    expect(saleReturnMrpTotal(10300, 0, 3)).toBe(10000); // 10300 / 103 x 100
    // (10300 - 100) / 103 x 100 = 9902.91 -> 9903, less the discount again = 9803.
    expect(saleReturnMrpTotal(10300, 100, 3)).toBe(9803);
    expect(saleReturnMrpTotal(10300, 100, 0)).toBe(10300);
  });

  it('Tax% takes the tax out of the total and out of the labour, once (:5042-5072)', () => {
    const before = type(row(), [
      ['grossWt', 10],
      ['rate', 1000],
      ['labourRate', 30],
    ]);
    expect(before.totalAmount).toBe(10300);
    // Net = Round(10300 / 103 x 100) = 10000; LAmt = 10000 - 10000 = 0, so nothing is left of the labour.
    const gone = type(before, [['taxPct', 3]]);
    expect(gone).toMatchObject({ netAmount: 10000, totalAmount: 10000, labourAmount: 0 });

    const two = type(row(), [
      ['grossWt', 10],
      ['rate', 1000],
      ['labourRate', 60],
      ['taxPct', 3],
    ]);
    // 10600 / 103 x 100 = 10291.26 -> 10291; LAmt 291; LRate 29.10.
    expect(two).toMatchObject({ netAmount: 10291, labourAmount: 291, labourRate: 29.1 });
    // Leaving another cell does not take the tax out a second time.
    expect(type(two, [['otherAmount', 9]])).toMatchObject({ labourAmount: 291, netAmount: 10300 });
  });

  it('a typed TotAmt puts the difference in the labour (:4992-5040)', () => {
    const out = type(row(), [
      ['grossWt', 10],
      ['rate', 1000],
      ['labourRate', 50],
      ['otherAmount', 100],
      ['totalAmount', 11000],
    ]);
    // LAmt = 11000 - 100 - 10000 = 900; LRate = 900 / 10 = 90.
    expect(out).toMatchObject({ labourAmount: 900, labourRate: 90, netAmount: 11000 });
    // Below the metal there is no labour, and the typed total stays.
    expect(type(out, [['totalAmount', 9000]])).toMatchObject({
      labourAmount: 0,
      totalAmount: 9000,
      netAmount: 9000,
    });
  });

  it('LDisc% works on the labour and the tag labour on its own rate (:4945-4972)', () => {
    const out = type(row(), [
      ['grossWt', 10],
      ['rate', 1000],
      ['labourRate', 45],
      ['discountPct', 7],
      ['tagLabourRate', 12.34],
    ]);
    // 450 x 7% = 31.5; 10000 + 450 - 31.5 = 10418.5; 10 x 12.34 = 123.4.
    expect(out).toMatchObject({
      discountAmount: 31.5,
      totalAmount: 10418.5,
      tagLabourAmount: 123.4,
    });
  });

  it('a row is saved with an item and a weight or an amount (:14131-14135)', () => {
    expect(saleReturnRowSaved({ itCode: 'G22', netWt: 0, netAmount: 500 })).toBe(true);
    expect(saleReturnRowSaved({ itCode: 'G22', netWt: 1, netAmount: 0 })).toBe(true);
    expect(saleReturnRowSaved({ itCode: 'G22', netWt: 0, netAmount: 0 })).toBe(false);
    expect(saleReturnRowSaved({ itCode: '', netWt: 1, netAmount: 1 })).toBe(false);
  });
});
