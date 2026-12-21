import { describe, expect, it } from 'vitest';
import { formatColumn, runLayout } from '../src/modules/reports/rpAll/engine.js';
import { exportTable } from '../src/modules/reports/rpAll/exportRows.js';
import { APPROVAL_SPECS } from '../src/modules/reports/rpAll/approvalLayouts.js';
import { PURCHASE_SPECS } from '../src/modules/reports/rpAll/purchaseLayouts.js';
import { SALES_SPECS } from '../src/modules/reports/rpAll/salesLayouts.js';
import type { RpAllLayout, RpAllRecord } from '../src/modules/reports/rpAll/types.js';

/**
 * U270 (WIN2-QA-3 Q5-02): the Lite desktop prints a zero as `-` in some fields of four RP_ALL prints. Crystal keeps
 * "show zero values as" per field and the extracted .rpt XML does not record it, so each expectation below is read off
 * the desktop print named beside it.
 */
const columnOf = (layout: RpAllLayout, key: string) => layout.columns.find((c) => c.key === key)!;

/** Flatten a layout's result the way the screen, CSV, Excel and the print do. */
const linesOf = (layout: RpAllLayout, records: RpAllRecord[]) => {
  const result = runLayout(layout, records);
  return exportTable({
    columns: [...layout.columns],
    groups: result.groups,
    rows: result.rows,
    totals: result.totals,
    grandTotal: layout.grandTotal,
    ...(layout.grandTotalCaption ? { grandTotalCaption: layout.grandTotalCaption } : {}),
    groupLevels: layout.groups.map((g) => ({
      key: g.key,
      subtotal: g.subtotal,
      ...(g.subtotalCaption !== undefined ? { subtotalCaption: g.subtotalCaption } : {}),
      ...(g.headerSuppressed ? { headerSuppressed: true } : {}),
    })),
  } as never).lines;
};

describe('Purc Reg (PurcSumm), Q-purch2-purc-reg-viewer-desk.png', () => {
  const layout = PURCHASE_SPECS.register.layout;
  const record = (vchNo: string, cash: number, kasar: number): RpAllRecord => ({
    lcCode: '01',
    coBook: '041',
    vchNo,
    vchDate: '2023-12-01',
    partyName: 'C2 MEHTA',
    totAmt: 578860,
    cashAmt: cash,
    cardAmt: 0,
    creditAmt: 578860 - cash,
    kasarAmt: kasar,
  });
  it('rows: zero CASH, CARD and Kasar print "-"; TOT_AMT and CREDIT keep their numbers', () => {
    const lines = linesOf(layout, [record('00001', 0, 0), record('00002', 200000, 20)]);
    const first = lines.find((l) => l._kind === 'voucher' && l.vchNo === '00001')!;
    expect(first).toMatchObject({
      totAmt: '578860.00',
      cashAmt: '-',
      cardAmt: '-',
      creditAmt: '578860.00',
      kasarAmt: '-',
    });
    const second = lines.find((l) => l._kind === 'voucher' && l.vchNo === '00002')!;
    expect(second).toMatchObject({ cashAmt: '200000.00', kasarAmt: '20.00' });
  });
  it('DATE TOTAL: a zero CASH prints 0.00, a zero CARD nothing, a zero Kasar "-"', () => {
    const lines = linesOf(layout, [record('00008', 0, 0)]);
    const total = lines.find((l) => l._band === 'DATE TOTAL :')!;
    expect(total).toMatchObject({ cashAmt: '0.00', cardAmt: '', kasarAmt: '-' });
  });
});

describe('Order Advance (OrdAdvRpt), Q-order-order-advance-viewer-desk.png', () => {
  it('declares "-" for a zero Card / Chq / OldGold / Old Silver in the rows only', async () => {
    const { ORDER_SPECS } = await import('../src/modules/reports/rpAll/orderLayouts.js');
    const layout = ORDER_SPECS.advance.variant.layout;
    for (const key of ['cardAmt', 'chqAmt', 'oldGlAmt', 'oldSlAmt'])
      expect(formatColumn(columnOf(layout, key), 0, 'row'), key).toBe('-');
    expect(formatColumn(columnOf(layout, 'cashAmt'), 5000, 'row')).toBe('5000.00');
  });
});

describe('Item Wise (SalesItem), Q-salesrpt-item-wise-viewer-desk.png', () => {
  const layout = SALES_SPECS.item.sale!.layout;
  it('Bill Date prints dd/MM/yy', () => {
    expect(formatColumn(columnOf(layout, 'vchDate'), '2023-12-01', 'row')).toBe('01/12/23');
  });
  it('a zero Other prints "-" in rows, bands and Total:; a zero MRP prints nothing in rows and "-" in bands and Total:', () => {
    const other = columnOf(layout, 'othAmt');
    const mrp = columnOf(layout, 'mrp');
    for (const band of ['row', 'header', 'grand'] as const)
      expect(formatColumn(other, 0, band), band).toBe('-');
    expect(formatColumn(mrp, 0, 'row')).toBe('');
    expect(formatColumn(mrp, 0, 'header')).toBe('-');
    expect(formatColumn(mrp, 0, 'grand')).toBe('-');
    expect(formatColumn(other, 12.5, 'row')).toBe('12.50');
  });
  it('the return and group variants keep their own formats (no desktop print read for them)', () => {
    const ret = SALES_SPECS.item.ret!.layout;
    expect(formatColumn(columnOf(ret, 'othAmt'), 0, 'row')).toBe('0.00');
    expect(formatColumn(columnOf(ret, 'vchDate'), '2023-12-01', 'row')).toBe('01/12/2023');
  });
});

describe('Approval InOut (AprInOut), Q-appr-approval-inout-viewer-desk.png', () => {
  const layout = APPROVAL_SPECS.inout.layout;
  it('a zero Panding prints "-" in the tag line and the Party Total, 0 in the product band', () => {
    const column = columnOf(layout, 'pendingPcs');
    expect(formatColumn(column, 0, 'row')).toBe('-');
    expect(formatColumn(column, 0, 'footer')).toBe('-');
    expect(formatColumn(column, 0, 'header')).toBe('0');
    expect(formatColumn(column, 1, 'row')).toBe('1');
  });
});
