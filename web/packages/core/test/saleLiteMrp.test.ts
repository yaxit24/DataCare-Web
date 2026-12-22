import { describe, expect, it } from 'vitest';
import {
  hiddenColumnSet,
  rowChangeSkipsWalk,
  saleKeepsHiddenMrp,
  saleMrpPricesRow,
  saleLiteMrpRow,
  saleLiteWalkedBlanks,
  saleLiteWalksHiddenCells,
  saleMrpHidden,
  saleMrpRowTotals,
} from '../src/saleLiteMrp.js';

/**
 * B157: the walked Sales row of an MRP tag when COL_MAST 'SALES' hides Mrp (TR_SALE.cs NextDm: MRP branch
 * :11109-11165, MSG_EnterCell :9148-9154, TotAmt leave :11245-11252).
 */
const lite = hiddenColumnSet(['Mrp', 'Lbr%', 'LDisc%', 'LDiscAmt', ' Fine ']);
const row = { mrp: 25000, taxPct: 0, discountPct: 0, discountAmount: 0 };

describe('saleLiteMrpRow', () => {
  it('reads COL_MAST names in any spelling', () => {
    expect([...lite]).toEqual(['MRP', 'LBR%', 'LDISC%', 'LDISCAMT', 'FINE']);
    expect(saleMrpHidden(lite)).toBe(true);
    expect(saleMrpHidden(hiddenColumnSet(['LbrAmt']))).toBe(false);
  });
  it('the MRP becomes LbrAmt; hidden Lbr% and line discount are blanked by the walk', () => {
    expect(saleLiteMrpRow(lite, row)).toEqual({
      labourAmount: 25000,
      blankLabourPct: true,
      blankDiscountPct: true,
      blankDiscountAmount: true,
    });
    // A hidden line discount is blank before the TotAmt leave, so it does not change the labour.
    expect(saleLiteMrpRow(lite, { ...row, discountPct: 10, discountAmount: 2500 })).toMatchObject({
      labourAmount: 25000,
    });
  });
  it('no walk when Mrp is shown or 0', () => {
    expect(saleLiteMrpRow(hiddenColumnSet(['Lbr%']), row)).toBeNull();
    expect(saleLiteMrpRow(lite, { ...row, mrp: 0 })).toBeNull();
  });
  it('a Tax% on the row or a shown line discount takes the other TotAmt path (:11184-11241): not walked', () => {
    expect(saleLiteMrpRow(lite, { ...row, taxPct: 3 })).toBeNull();
    expect(saleLiteMrpRow(hiddenColumnSet(['Mrp']), { ...row, discountAmount: 100 })).toBeNull();
    expect(
      saleLiteMrpRow(hiddenColumnSet(['Mrp']), { ...row, discountPct: 0, discountAmount: 0 }),
    ).toEqual({
      labourAmount: 25000,
      blankLabourPct: false,
      blankDiscountPct: false,
      blankDiscountAmount: false,
    });
  });
});

describe('saleLiteWalkedBlanks (issue #480 D2)', () => {
  const installer = hiddenColumnSet([
    'BagWt',
    'Counter',
    'Fine',
    'Ght%',
    'GhtWt',
    'Mrp',
    'Style',
    'Touch',
    'West%',
  ]);
  it('edition L or none configured; not other editions', () => {
    expect(saleLiteWalksHiddenCells()).toBe(true);
    expect(saleLiteWalksHiddenCells('L')).toBe(true);
    expect(saleLiteWalksHiddenCells('B')).toBe(false);
    expect(saleLiteWalkedBlanks(installer, 'A')).toEqual({ blanks: {}, fineAgain: false });
  });
  it('the installer setup blanks Style, Bag, Ght%, GhtWt, Touch, West% and works Fine out again; Counter kept', () => {
    expect(saleLiteWalkedBlanks(installer)).toEqual({
      blanks: { style: '', bagWt: 0, ghtPct: 0, ghtWt: 0, touch: 0, westPct: 0 },
      fineAgain: true,
    });
  });
  it('a shown cell is not crossed blank; Style has no width on Lite', () => {
    expect(saleLiteWalkedBlanks(hiddenColumnSet(['Mrp']), 'L')).toEqual({
      blanks: { style: '' },
      fineAgain: false,
    });
    // Touch hidden, Fine shown: a sent Fine is typed after the walk and stays.
    expect(saleLiteWalkedBlanks(hiddenColumnSet(['Touch']), 'L').fineAgain).toBe(false);
  });
});

describe('SL_ROW_CHANGE (B265, TR_SALE.cs:12716-12733)', () => {
  it("only an exact 'Y' skips the walk (MS_OPNCOMP.cs:749-751 makes a blank one 'N')", () => {
    expect(['Y', 'N', '', null, undefined, 'y', '11'].map(rowChangeSkipsWalk)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
  it('a hidden Mrp stays only on a tag picked in the grid under Y', () => {
    const line = { tagNo: 'T1', mrp: 25000 };
    expect(saleKeepsHiddenMrp(lite, true, line)).toBe(true);
    expect(saleKeepsHiddenMrp(lite, false, line)).toBe(false);
    expect(saleKeepsHiddenMrp(hiddenColumnSet(['Lbr%']), true, line)).toBe(false);
    expect(saleKeepsHiddenMrp(lite, true, { ...line, tagNo: '' })).toBe(false);
    expect(saleKeepsHiddenMrp(lite, true, { ...line, isuNo: '00001' })).toBe(false);
    expect(saleKeepsHiddenMrp(lite, true, { ...line, mrp: '' })).toBe(false);
  });
  it('a shown Mrp prices every grid row that has one (TR_SALE.cs:11109-11165), not an imported row', () => {
    const shown = hiddenColumnSet(['Lbr%']);
    expect(saleMrpPricesRow(shown, false, { tagNo: '', mrp: 25000 })).toBe(true);
    expect(saleMrpPricesRow(shown, false, { tagNo: 'T1', mrp: '25000' })).toBe(true);
    expect(saleMrpPricesRow(shown, false, { tagNo: 'T1', mrp: '' })).toBe(false);
    expect(saleMrpPricesRow(shown, false, { tagNo: 'T1', mrp: 25000, isuNo: '00001' })).toBe(false);
    expect(saleMrpPricesRow(shown, false, { tagNo: 'T1', mrp: 25000, ordNo: '00001' })).toBe(false);
    expect(saleMrpPricesRow(lite, false, { tagNo: 'T1', mrp: 25000 })).toBe(false);
    expect(saleMrpPricesRow(lite, true, { tagNo: 'T1', mrp: 25000 })).toBe(true);
  });
  it('the kept Mrp is the total; LDisc% and a line Tax% come out of it (:11109-11165)', () => {
    const policy = { roundLabourRate: (v: number) => Math.round(v * 100) / 100 };
    const totals = (discountPct: number, taxPct: number) =>
      saleMrpRowTotals({ mrp: 25000, discountPct, taxPct }, policy);
    expect(totals(0, 0)).toEqual({ totAmt: 25000, netAmt: 25000 });
    expect(totals(10, 0)).toEqual({ totAmt: 22500, netAmt: 22500 });
    // 25000 / 103 x 100 = 24271.84, whole rupees.
    expect(totals(0, 3)).toEqual({ totAmt: 25000, netAmt: 24272 });
  });
});
