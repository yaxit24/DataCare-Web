import { describe, expect, it } from 'vitest';
import { hiddenColumnSet, saleLiteMrpRow, saleMrpHidden } from '../src/saleLiteMrp.js';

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
