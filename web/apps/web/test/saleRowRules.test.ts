import { describe, expect, it } from 'vitest';
import { resolveRoundingPolicy } from '@datacare/core';
import {
  editSaleGridRow,
  recalcSaleGridRow,
  saleGridRowLabour,
  saleRowBasis,
} from '../lib/lineRecalc';
import { holdStoredLabour, holdTypedLabour, LABOUR_REPRICE_KEYS } from '../lib/saleLineTotals';
import { salePickedCells } from '../lib/saleItemPick';
import { recalcSaleStone } from '../lib/saleStones';
import { creditNotePath, creditNotePicked, saleLineFromView } from '../lib/saleResidual';
import { saleItemPath, saleTagPath, lookupHelp } from '../lib/lookupHelp';
import { saleCashParty } from '../lib/saleEntryRules';
import { blank, saleLinesToSave, type Line } from '../app/(app)/txn/sales/saleLine';

/** The Sales row's desktop rules (NextDm TR_SALE.cs), figures by hand. */
const policy = resolveRoundingPolicy({});
const preview = (row: any) => {
  const r = recalcSaleGridRow(row, { roundingPolicy: policy, labourBasis: 'N' });
  return {
    netWt: r.netWt,
    ghtWt: r.ghtWt,
    fineWt: r.fineWt,
    metal: r.metalAmount,
    labour: r.labourAmount,
  };
};
const ctx = (row: any, gen = false) => ({
  ...{ policy, labourWithGhat: true, labourRateGeneration: gen, saleAmountType: 'N' },
  lbrType: saleRowBasis(row, 'N'),
});

describe('labour of a reopened bill (SAL-210, 211; :14394-14400)', () => {
  /** 10 g net at a stored rate of 100 beside a stored LbrAmt of 850, not the 1,000 of rate x basis. */
  const stored = (labourAmount: number, extra = {}) => ({
    ...{ itCode: 'G1', pcs: 1, grossWt: 10, netWt: 10, rate: 6000, metalAmount: 60000 },
    ...{ labourType: 'per_gram', labourBasis: 'N', labourRate: 100, labourAmount, ...extra },
  });
  const open = (view: any): any => {
    const row: any = saleLineFromView(view);
    return holdStoredLabour(row, view.labourAmount, preview(row));
  };
  it('an amount that is not rate x basis stands, in the preview and in the save', () => {
    const row = open(stored(850));
    expect(preview(row).labour).toBe(850);
    expect(saleGridRowLabour(row, 'N')).toEqual({
      ...{ labourType: 'fixed', labourFixed: 850, labourRate: 100, labourBasis: 'N' },
    });
  });
  it('a stored 0 beside a rate stays 0', () => {
    const row = open(stored(0));
    expect(preview(row).labour).toBe(0);
    expect(saleGridRowLabour(row, 'N')).toMatchObject({ labourType: 'fixed', labourFixed: 0 });
  });
  it('an amount that is rate x basis travels as before', () => {
    const row = open(stored(1000));
    expect(row.lbrHeld).toBeUndefined();
    expect(saleGridRowLabour(row, 'N')).toEqual({
      ...{ labourType: 'per_gram', labourRate: 100, labourBasis: 'N' },
    });
  });
  it('a Lbr% row keeps its amount and its %', () => {
    const row = open(stored(850, { labourType: 'percentage', labourPct: 2 }));
    expect(preview(row).labour).toBe(850);
    expect(row.lbrPct).toBe('2');
  });
  it('only a rate, LType or weight prices it again, not the pieces or the amount itself (:10437-10552, :10948)', () => {
    for (const key of ['making', 'lbrType', 'grossWt', 'lessWt', 'netWt'])
      expect(LABOUR_REPRICE_KEYS.has(key), key).toBe(true);
    for (const key of ['pcs', 'lbrAmt', 'rate'])
      expect(LABOUR_REPRICE_KEYS.has(key), key).toBe(false);
  });
  it('an LbrAmt typed beside a rate stands; LBR_RATE_GEN Y moves the rate (:11139-11186)', () => {
    const typed: any = { ...(saleLineFromView(stored(1000)) as any), lbrAmt: '900' };
    const kept = holdTypedLabour(typed, preview(typed), ctx(typed));
    expect(preview(kept).labour).toBe(900);
    expect(kept.making).toBe('100');
    // 900 / 10 g = 90.
    expect(holdTypedLabour(typed, preview(typed), ctx(typed, true)).making).toBe('90');
  });
});

describe('an item chosen in the row (SAL-091 to 093; :12700-12790)', () => {
  const editLine = (l: any, key: string, value: string) =>
    editSaleGridRow(l, key as any, value, policy);
  const row = (extra = {}) => ({ ...blank(), itCode: 'G1', netWt: '10', grossWt: '10', ...extra });
  const pick = { found: true, rateType: 'G', rate: 6543.21, labourRate: 250, labourPct: 8 };
  const at = { lastRow: true, lbrPctShown: false, editLine: editLine as any };
  it('fills an empty rate and labour rate; Lbr% only while its column is shown', () => {
    expect(salePickedCells(row(), pick, at)).toMatchObject({
      ...{ rate: '6543.21', making: '250.00', lbrPct: '' },
    });
    expect(salePickedCells(row(), pick, { ...at, lbrPctShown: true }).lbrPct).toBe('8.00');
  });
  it('leaves a typed rate, an MRP row and a reopened row alone', () => {
    expect(salePickedCells(row({ rate: '6000', making: '90' }), pick, at)).toMatchObject({
      ...{ rate: '6000', making: '90' },
    });
    expect(salePickedCells(row({ mrp: '25000' }), pick, at).rate).toBe('');
    expect(salePickedCells(row({ savedRow: true }), pick, at).making).toBe('');
  });
  it('a per-piece item sets LType P on the last row only', () => {
    const perPiece = { ...pick, rateType: 'P', rate: undefined };
    expect(salePickedCells(row(), perPiece, at).lbrType).toBe('P');
    expect(salePickedCells(row(), perPiece, { ...at, lastRow: false }).lbrType).toBe('');
  });
});

describe('the rows a save sends (SAL-690; :15206)', () => {
  const line = (extra: Partial<Line>): Line => ({ ...blank(), itCode: 'G1', ...extra });
  const calc = (l: Line) => ({
    labour: Number(l.lbrAmt || 0),
    net: Number(l.lbrAmt || 0) + Number(l.othAmt || 0),
  });
  it('keeps a row of labour, other charge or MRP alone, and drops the empty one', () => {
    const rows = [
      ...[line({ lbrAmt: '500' }), line({ othAmt: '75' }), line({ mrp: '900' })],
      ...[line({ grossWt: '2' }), line({}), blank()],
    ];
    expect(saleLinesToSave(rows, calc)).toEqual(rows.slice(0, 4));
  });
  it('sends a weight or rate without an item code, for the server to refuse', () => {
    expect(saleLinesToSave([line({ itCode: '', rate: '6000' })], calc)).toHaveLength(1);
  });
});

describe('stones, credit notes and the boxes own lookups', () => {
  it('SAL-122: P/W P counts a rate that rounds to 1 or more (:8587)', () => {
    const stone = { IT_PCS: '3', IT_GWT: '2', IT_RATE_TYPE: 'P' };
    // 0.75 rounds to 1: 0.75 x 3 pieces = 2.25. 0.5 rounds to 0 (half to even): 0.5 x 2 weight = 1.
    expect(recalcSaleStone({ ...stone, IT_RATE: '0.75' }).IT_AMT).toBe(2.25);
    expect(recalcSaleStone({ ...stone, IT_RATE: '0.5' }).IT_AMT).toBe(1);
  });
  it('a picked credit note brings its key and what is open (:6552-6582)', () => {
    const note = {
      ...{ code: '801', vchNo: '00801', open: 2000, year: '2026-2027', book: '346' },
      ...{ acCode: 'C1', hdVchNo: '00012' },
    };
    const empty = { crntNo: '801', amount: '', rest: {} };
    const rest = {
      ...{ crntYear: '2026-2027', crntBook: '346', crntAcCode: 'C1', crntHdVchNo: '00012' },
    };
    expect(creditNotePicked(note, empty)).toEqual({ crntNo: '00801', amount: '2000', rest });
    const kept = creditNotePicked(note, { crntNo: '00801', amount: '700', rest: {} });
    expect(kept.amount).toBe('700');
  });
  it('the help of each box has the desktop columns whatever its query', () => {
    const names = (path: string) => lookupHelp('x', path, []).columns.map((c) => c.name);
    expect(names(saleItemPath('G'))).toEqual(['ItemNameL', 'ItCodeL', 'GroupL']);
    expect(names(saleTagPath(undefined))[0]).toBe('TagNoL');
    expect(names(creditNotePath({ acCode: 'C1', coBook: 'SL', vchNo: '' }))).toEqual([
      ...['PartyNameL', 'AcCodeL', 'VchNoT', 'OrderDtL', 'CrntAmtR', 'AdjAmtR'],
    ]);
  });
  it('the cash party is 00045 or its web WALKIN', () => {
    expect(['00045', 'walkin', '00040', 'C1'].map(saleCashParty)).toEqual([
      ...[true, true, false, false],
    ]);
  });
});
