import { describe, expect, it } from 'vitest';
import {
  salesOrderLineCache,
  salesOrderLinePass,
  type SalesOrderLineCells,
  type SalesOrderLinePolicy,
} from '../src/index.js';

/**
 * TR_SALE_ORD's CommPassTotal (NextDm Lite build, TR_SALE_ORD.cs:6305-7156), worked by hand from its formulas. LBR_WITH_GHT
 * N, labour rate to 2 decimals, SL_AMT_TYPE N (net + ghat) unless a case says otherwise.
 */
const policy: SalesOrderLinePolicy = { includesGhat: false, rateDecimals: 2, itemAmountType: 'N' };
const blank: SalesOrderLineCells = {
  labourType: 'G',
  rateType: '',
  pcs: 1,
  grossWt: 0,
  netWt: 0,
  ghatWt: 0,
  touch: 0,
  westPct: 0,
  fineWt: 0,
  rate: 0,
  itemAmount: 0,
  labourPct: 0,
  labourRate: 0,
  labourAmount: 0,
  otherAmount: 0,
  mrp: 0,
  taxPct: 0,
  totalAmount: 0,
  netAmount: 0,
};
/** Each entry is one cell leave, from a new row. */
function row(leaves: Array<Partial<SalesOrderLineCells>>, p = policy, start = blank) {
  let state = { cells: start, cache: salesOrderLineCache(start) };
  for (const leave of leaves)
    state = salesOrderLinePass({ ...state.cells, ...leave }, state.cache, p);
  return state.cells;
}
const weights = { grossWt: 6, netWt: 6 };

describe('Sales Order row (CommPassTotal)', () => {
  it('prices rate, labour and other amount into the total', () => {
    // 6 x 6000 = 36,000; 6 x 450 = 2,700; + 150.
    expect(row([weights, { rate: 6000 }, { labourRate: 450 }, { otherAmount: 150 }])).toMatchObject(
      { itemAmount: 36000, labourAmount: 2700, totalAmount: 38850, netAmount: 38850, fineWt: 6 },
    );
  });

  it('SOR-066: a typed ItAmt gives the blank rate, and the row is priced at it (:6680-6728)', () => {
    // 5,000 / 6 = 833.33; the next leave: 6 x 833.33 = 4,999.98, whole rupee 5,000.
    expect(row([weights, { itemAmount: 5000 }])).toMatchObject({
      rate: 833.33,
      itemAmount: 5000,
      totalAmount: 5000,
    });
    // 1,000 g: 5,001 / 1,000 = 5.00 (5.001), so the next leave prices 1,000 x 5.00 = 5,000.
    expect(row([{ grossWt: 1000, netWt: 1000 }, { itemAmount: 5001 }])).toMatchObject({
      rate: 5,
      itemAmount: 5000,
    });
    // With a rate the typed amount stands.
    expect(row([weights, { rate: 6000 }, { itemAmount: 35000 }])).toMatchObject({
      rate: 6000,
      itemAmount: 35000,
      totalAmount: 35000,
    });
    // Rate types: P by pieces, 1 per 10, K per 1000. Without weight the amount stands and no rate comes.
    expect(row([{ rateType: 'P', pcs: 4 }, { itemAmount: 900 }]).rate).toBe(225);
    expect(row([{ ...weights, rateType: '1' }, { itemAmount: 3600 }]).rate).toBe(6000);
    expect(row([{ ...weights, rateType: 'K' }, { itemAmount: 480 }]).rate).toBe(80000);
    expect(row([{ itemAmount: 700 }])).toMatchObject({ rate: 0, itemAmount: 700, netAmount: 700 });
  });

  it('SOR-074: a typed TotAmt moves the labour, and its rate when there is one (:6886-6967)', () => {
    const priced = [weights, { rate: 6000 }, { labourRate: 450 }];
    // 39,000 - 36,000 = 3,000; 3,000 / 6 = 500.
    expect(row([...priced, { totalAmount: 39000 }])).toMatchObject({
      labourAmount: 3000,
      labourRate: 500,
      totalAmount: 39000,
      netAmount: 39000,
    });
    // No labour rate: the amount alone.
    expect(row([weights, { rate: 6000 }, { totalAmount: 36500 }])).toMatchObject({
      labourAmount: 500,
      labourRate: 0,
      totalAmount: 36500,
    });
    // Below the metal: the labour goes blank and the total is the metal again.
    expect(row([...priced, { totalAmount: 30000 }])).toMatchObject({
      labourAmount: 0,
      totalAmount: 36000,
      netAmount: 36000,
    });
  });

  it('SOR-120: the labour rate follows the whole-rupee amount', () => {
    // 3.333 x 450.55 = 1,501.68, so 1,502; 1,502 / 3.333 = 450.645, half to even 450.65 (450.6451 rounds up).
    expect(row([{ grossWt: 3.333, netWt: 3.333 }, { labourRate: 450.55 }])).toMatchObject({
      labourAmount: 1502,
      labourRate: 450.65,
    });
  });

  it('SOR-121: LType K keeps the rate per 1000 g, which the desktop turns into 0', () => {
    const kilo = { labourType: 'K', grossWt: 1000, netWt: 1000 };
    expect(row([kilo, { labourRate: 500 }])).toMatchObject({
      labourAmount: 500,
      labourRate: 500,
      totalAmount: 500,
    });
    // The whole-rupee amount (2 for 1.5) does not move a typed rate.
    expect(row([{ ...kilo, grossWt: 3, netWt: 3 }, { labourRate: 500 }])).toMatchObject({
      labourAmount: 2,
      labourRate: 500,
    });
    // A typed LbrAmt or TotAmt gives the rate of that amount.
    expect(row([kilo, { labourRate: 500 }, { labourAmount: 600 }])).toMatchObject({
      labourRate: 600,
      totalAmount: 600,
    });
    expect(row([kilo, { labourRate: 500 }, { totalAmount: 700 }])).toMatchObject({
      labourAmount: 700,
      labourRate: 700,
    });
  });

  it('SOR-124: Tax% is taken out of the total and the labour gives way (:7012-7117)', () => {
    const taxed = row([weights, { rate: 6000 }, { labourRate: 450 }, { taxPct: 3 }]);
    // 38,700 / 103 x 100 = 37,572.8, so 37,573; labour 37,573 - 36,000 = 1,573; 1,573 / 6 = 262.17.
    expect(taxed).toMatchObject({
      totalAmount: 38700,
      netAmount: 37573,
      itemAmount: 36000,
      labourAmount: 1573,
      labourRate: 262.17,
    });
    // Without labour the tax comes out of nothing else: 36,000 / 1.03 = 34,951.46; labour -1,049.
    expect(row([weights, { rate: 6000 }, { taxPct: 3 }])).toMatchObject({
      totalAmount: 36000,
      netAmount: 34951,
      labourAmount: -1049,
    });
    // LType N divides by the net weight, a blank one keeps its rate.
    expect(
      row([
        { labourType: 'N', grossWt: 7, netWt: 6 },
        { rate: 6000 },
        { labourRate: 450 },
        { taxPct: 3 },
      ]).labourRate,
    ).toBe(262.17);
    // A later OthAmt is charged: 1,573 + 100 + 36,000 = 37,673 / 1.03 = 36,575.7.
    expect(
      row([weights, { rate: 6000 }, { labourRate: 450 }, { taxPct: 3 }, { otherAmount: 100 }]),
    ).toMatchObject({ totalAmount: 37673, netAmount: 36576, labourAmount: 476 });
  });

  it('SOR-123: a Mrp is the total; item and other amounts go blank (:6971-6986)', () => {
    const cells = row([weights, { rate: 6000 }, { otherAmount: 50 }, { mrp: 25000 }]);
    expect(cells).toMatchObject({
      itemAmount: 0,
      otherAmount: 0,
      labourAmount: 25000,
      totalAmount: 25000,
      netAmount: 25000,
      rate: 6000,
    });
    // The hidden Mrp blanked by the Enter walk leaves it as labour (as B157 on Sales).
    expect(row([{ mrp: 0 }], policy, cells)).toMatchObject({
      labourAmount: 25000,
      netAmount: 25000,
    });
  });

  it('does not touch a saved row until one of its cells changes', () => {
    const saved = {
      ...blank,
      ...weights,
      rate: 6000,
      itemAmount: 35999.5,
      labourAmount: 77.37,
      labourRate: 10,
      totalAmount: 36100,
      netAmount: 36100,
    };
    expect(row([{}], policy, saved)).toEqual(saved);
  });

  it('refuses a value that is not a number', () => {
    expect(() => row([{ rate: Number.NaN }])).toThrow('finite');
  });
});
