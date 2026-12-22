import { describe, expect, it } from 'vitest';
import { applySaleTagScan, type SaleScanRow } from '../lib/saleTagScan';
import { blankMrpPricedCells, saleKeptMrpTotals, saleRowsWithTag } from '../lib/saleLiteMrp';
import { saleGridRowLabour } from '../lib/lineRecalc';

/**
 * B35/B36: a scanned tag fills the Sale row as TR_SALE.cs:12487-12640 does. Expected values are the tag's cells; the
 * Making/g cell is the tag's LBR_RATE (column 26, :12590), a Lbr% tag derives it from the rate (:10999-11021).
 */
const row = (): SaleScanRow & Record<string, unknown> => ({
  tagNo: '',
  itCode: 'OLD',
  pcs: '1',
  grossWt: '',
  netWt: '',
  touch: '',
  rate: '6000',
  making: '99',
  lbrPct: '',
  labourType: 'per_piece',
  labourRate: 5,
});

const scan = {
  found: true,
  tagNo: 'RNG000001',
  vchSrno: 7,
  itCode: 'GLD01',
  tblCode: 'C1',
  grossWt: 5.25,
  lessWt: 0.25,
  netWt: 5,
  touch: 91.6,
  rateType: 'G',
  rate: 7234.5,
  labourPct: 0,
  labourCode: 'N',
  labourRate: 450,
  otherAmount: 25,
  mrp: 0,
  karigarNetWt: 4.95,
};

describe('applySaleTagScan', () => {
  it('copies the tag cells, prices from the scan rate and carries the labour rate as Making/g', () => {
    const next = applySaleTagScan(row(), scan);
    expect(next).toMatchObject({
      tagNo: 'RNG000001',
      vchSrno: 7,
      itCode: 'GLD01',
      tblCode: 'C1',
      grossWt: '5.25',
      lessWt: '0.25',
      netWt: '5',
      touch: '91.6',
      rate: '7234.5',
      rateType: 'G',
      making: '450',
      othAmt: '25',
      karigarNetWt: '4.95',
      mrp: '',
      labourType: undefined,
      labourRate: undefined,
    });
  });
  it('leaves the rate cell alone when the scan does not touch it, and blanks it when there is no rate', () => {
    expect(applySaleTagScan(row(), { ...scan, rate: undefined }).rate).toBe('6000');
    expect(applySaleTagScan(row(), { ...scan, rate: null }).rate).toBe('');
  });
  it('derives Making/g from Lbr% and the rate; the tag LBR_TYPE goes to column 25', () => {
    const pct = applySaleTagScan(row(), { ...scan, labourPct: 10, labourRate: 0 });
    expect(pct.lbrPct).toBe('10');
    expect(pct.making).toBe('723.45');
    // Column 25 takes the tag's LBR_TYPE and column 26 its rate whatever the basis (TR_SALE.cs:12586-12590).
    const pcs = applySaleTagScan(row(), { ...scan, labourCode: 'P', labourRate: 300 });
    expect(pcs).toMatchObject({ making: '300', lbrType: 'P', labourType: undefined });
    const gross = applySaleTagScan(row(), { ...scan, labourCode: 'G', labourRate: 450 });
    expect(gross).toMatchObject({ making: '450', lbrType: 'G' });
    // A Lbr% tag keeps its LBR_TYPE; Making/g is derived from the rate (:10999-11021).
    const pctG = applySaleTagScan(row(), {
      ...scan,
      labourCode: 'K',
      labourPct: 10,
      labourRate: 0,
    });
    expect(pctG).toMatchObject({ lbrPct: '10', making: '723.45', lbrType: 'K' });
  });
  it('a tag with no labour rate brings its LBR_AMT as a fixed amount (column 27)', () => {
    const fixed = applySaleTagScan(row(), { ...scan, labourRate: 0, labourAmount: 750 });
    expect(fixed).toMatchObject({ making: '', lbrAmt: '750' });
  });
  it('B36: the rate-less tag posts its amount with its own LBR_TYPE, else the row type (:12586-12592)', () => {
    for (const code of ['G', 'N', 'K', 'P']) {
      const fixed = applySaleTagScan(row(), {
        ...scan,
        labourCode: code,
        labourRate: 0,
        labourAmount: 750,
      });
      expect(saleGridRowLabour(fixed as any, 'G')).toEqual({
        labourType: 'fixed',
        labourFixed: 750,
        labourBasis: code,
      });
    }
    // A tag without a code leaves column 25 as the row had it: the company type of a new row (:9135).
    const blank = applySaleTagScan(row(), {
      ...scan,
      labourCode: '',
      labourRate: 0,
      labourAmount: 750,
    });
    expect(saleGridRowLabour(blank as any, 'N')).toMatchObject({ labourBasis: 'N' });
  });
  it('B229/B213: the tag brings its Design, Size, counter and print name (:12513-12516, :12484-12500)', () => {
    const next = applySaleTagScan(row(), {
      ...scan,
      designNo: 'D8',
      itmSize: '8',
      tblCode: '001',
      remark: 'GOLD ORNAMENTS',
    });
    expect(next).toMatchObject({
      designNo: 'D8',
      itmSize: '8',
      tblCode: '001',
      remark: 'GOLD ORNAMENTS',
    });
  });
  it('changes nothing for a tag that was not found', () => {
    const before = row();
    expect(applySaleTagScan(before, { found: false, tagNo: 'X' })).toBe(before);
  });

  it("takes the tag's ghat weight; it goes only when the row walk crosses a hidden GhtWt (TR_SALE.cs:12399-12402, :9143-9154)", () => {
    const tag = { ...scan, ghtPct: 0, ghtWt: 0.5, stones: [] };
    const pick = (hidden: string[], opensRow: boolean) =>
      (
        saleRowsWithTag([row() as any], 0, tag, {
          ...{ hidden: new Set(hidden), edition: 'L', rowChange: opensRow, upiTypes: [] },
          ...{ opensRow, blank: row as any },
        })[0] as any
      ).ghtWt;
    expect(pick([], false)).toBe('0.5');
    expect(pick(['GHT%', 'GHTWT'], false)).toBe('');
    // SL_ROW_CHANGE 'Y' opens a new row, so the picked one is not walked (:12716-12733).
    expect(pick(['GHT%', 'GHTWT'], true)).toBe('0.5');
  });

  it('a shown Mrp bills the row at the Mrp and blanks rate, amount and labour (TR_SALE.cs:11109-11165)', () => {
    const walk = { hidden: new Set<string>(), edition: 'L', rowChange: false, upiTypes: [] };
    const tag = { ...scan, mrp: 25000, stones: [] };
    const [picked] = saleRowsWithTag([row() as any], 0, tag, {
      ...walk,
      ...{ opensRow: false, blank: row as any },
    }) as any[];
    expect(picked).toMatchObject({ mrp: '25000', rate: '', making: '', othAmt: '', lbrAmt: '' });
    const policy = {
      roundLabourRate: (v: number) => Math.round(v),
      allRoundingRemoved: false,
    } as any;
    // LDisc% 10 of 25000 is 2500.
    expect(saleKeptMrpTotals({ ...picked, discountPct: '10' }, walk, policy)).toEqual({
      totAmt: 22500,
      netAmt: 22500,
    });
    // A rate typed on such a row goes blank again; without a Mrp, or on a company that hides it, it stays.
    const typed = { ...picked, rate: '6000' };
    expect(blankMrpPricedCells(typed, walk.hidden).rate).toBe('');
    expect(blankMrpPricedCells({ ...typed, mrp: '' }, walk.hidden).rate).toBe('6000');
    expect(blankMrpPricedCells(typed, new Set(['MRP'])).rate).toBe('6000');
  });
});
