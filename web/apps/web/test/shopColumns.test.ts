import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SHOP_GRIDS } from '@datacare/core';
import { describe, expect, it } from 'vitest';
import { BILL_COLUMNS } from '../app/(app)/txn/ac-opbl/bills';
import { TAG_COLUMNS, visibleTagColumns } from '../app/(app)/txn/tag-opening/tagOpeningColumns';
import { saleGridColumns } from '../components/SaleItemsGrid';
import { APPROVAL_COLUMNS } from '../lib/approvalGridColumns';
import { gridColumns } from '../lib/purchaseReturnForm';
import { RECEIVED_COLUMNS } from '../lib/saleReturnReceived';
import { CANCEL_COLUMNS } from '../lib/tagCancelColumns';
import { columnName, whSaleColumns } from '../lib/wholesaleColumns';

/** O1: the Settings page offers only columns the grid of that screen draws, by the name the grid looks up in COL_MAST. */
const source = (name: string) =>
  readFileSync(resolve(__dirname, '../components', `${name}.tsx`), 'utf8');
const inSource = (name: string, spelled: (column: string) => string) => (column: string) =>
  source(name).includes(`'${spelled(column)}'`);
const sales = saleGridColumns(new Set(), 'L', true).length;
const wholesale = (side: 'issue' | 'receive') => whSaleColumns(side, true, []).map(columnName);

const DRAWN: Record<string, (column: string) => boolean> = {
  SALES: (c) => saleGridColumns(new Set([c.toUpperCase()]), 'L', true).length === sales - 1,
  'SALES RETURNE': (c) => RECEIVED_COLUMNS.some((column) => column.caption === c),
  PURC_AC: inSource('PurchaseEntryForm', (c) => c.toUpperCase()),
  'PURC RETURN': (c) => gridColumns.some((column) => column.name === c),
  SALE_ORDER: inSource('SalesOrderItemGrid', (c) => c),
  WH_ISU: (c) => wholesale('issue').includes(c),
  WH_REC: (c) => wholesale('receive').includes(c),
  APR_DETL: (c) => APPROVAL_COLUMNS.some((column) => column.caption === c),
  TAG_CAN_DETL: (c) => CANCEL_COLUMNS.some((column) => column.label === c),
  TAG_DETL: (c) => TAG_COLUMNS.some((column) => column.desktopName === c),
  AC_OPBL: (c) => BILL_COLUMNS.some((column) => column.label === c),
};

describe('the columns of the Settings page (O1)', () => {
  it('covers every voucher grid once', () => {
    expect(SHOP_GRIDS.map((grid) => grid.book).sort()).toEqual(Object.keys(DRAWN).sort());
  });

  it.each(SHOP_GRIDS.map((grid) => [grid.book, grid] as const))(
    '%s: every column is one the grid draws, named once',
    (book, grid) => {
      expect(grid.columns.filter((column) => !DRAWN[book]!(column))).toEqual([]);
      expect(new Set(grid.columns).size).toBe(grid.columns.length);
    },
  );

  it('Tag Opening: the columns off without a row are the ones the grid leaves out', () => {
    const drawn = new Set(visibleTagColumns([]).map((column) => column.desktopName));
    const grid = SHOP_GRIDS.find((candidate) => candidate.book === 'TAG_DETL')!;
    expect(grid.hiddenWithoutRow).toEqual(grid.columns.filter((column) => !drawn.has(column)));
  });

  it('never offers the item, a weight, the rate or the amounts, nor a column whose hiding changes a saved voucher', () => {
    const kept = ['TagNo', 'ItCode', 'Pcs', 'GrWt', 'NetWt', 'Rate', 'ItRate', 'ItAmt', 'NetAmt'];
    for (const grid of SHOP_GRIDS.filter(({ book }) => !['TAG_DETL', 'AC_OPBL'].includes(book)))
      expect(grid.columns.filter((column) => kept.includes(column))).toEqual([]);
    const columns = (book: string) => SHOP_GRIDS.find((grid) => grid.book === book)!.columns;
    expect(columns('SALES')).not.toContain('Mrp');
    expect(columns('SALES RETURNE')).not.toContain('Fine');
    expect(columns('SALE_ORDER')).not.toContain('RtFix');
  });
});
