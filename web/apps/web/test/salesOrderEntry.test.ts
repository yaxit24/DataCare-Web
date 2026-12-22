import { describe, expect, it } from 'vitest';
import {
  deliveryDateIso,
  isOrderCounter,
  openingDetails,
  openingHeader,
  deliveryDateMayLeave,
  deliveryDateShown,
  deliveryDateText,
  newRowDefaults,
  orderBillPreview,
  orderTaxChoices,
  orderTaxKey,
  shownOrderTax,
  parseOrderTaxes,
  pickedOrderTax,
} from '../lib/salesOrderEntry';
import { blank } from '../lib/salesOrderForm';

/**
 * WP-T3B (TR_SALE_ORD): the Sales Order entry rules behind the screen.
 * - B210: the tax row list and the opening tax (:8462-8477, :11013-11059).
 * - U239: the totals panel's Net, Tax and Total (whole-rupee tax and total, :11340-11342).
 * - U222: the DelDate cell ('/' after the day and month, :12001-12013; Enter needs ten characters, :7900-7905).
 * - B221: a new row's RtFix 'N' and LType MsLbrType, its journal included (CommPassAdd, :5537-5558).
 */
describe('Sales Order entry (WP-T3B)', () => {
  const taxes = {
    taxInvoice: false,
    rows: [
      { code: '00', name: 'TAX FREE', pct: 0 },
      { code: '10', name: 'GST 3%', pct: 3 },
    ],
    opening: { code: '00', name: 'TAX FREE', pct: 0 },
  };

  it('B210: reads the configuration taxes and picks a tax by code', () => {
    expect(parseOrderTaxes(taxes)).toEqual(taxes);
    expect(parseOrderTaxes({ rows: 'x' })).toBeNull();
    expect(pickedOrderTax(taxes, '10')).toEqual({ code: '10', name: 'GST 3%', pct: 3 });
    expect(pickedOrderTax(taxes, '').pct).toBe(0);
    expect(Number.isNaN(pickedOrderTax(taxes, '99').pct)).toBe(true);
    // No 00 head: TAX FREE is still a choice (closing the help without a pick, :11032-11035).
    const heads = { ...taxes, rows: taxes.rows.slice(1) };
    expect(orderTaxChoices(heads).map((row) => row.name)).toEqual(['TAX FREE', 'GST 3%']);
    expect(pickedOrderTax(heads, '00')).toEqual({ code: '00', name: 'TAX FREE', pct: 0 });
    // L2: a code's parts are listed too; the saved code and rate show their own row.
    const parts = {
      ...taxes,
      rows: [
        { code: '10', name: 'GST 3%', pct: 3, srNo: 0 },
        { code: '10', name: 'SGST', pct: 1.5, srNo: 1 },
      ],
    };
    expect(shownOrderTax(parts, '10', '1.5')?.name).toBe('SGST');
    expect(shownOrderTax(parts, '10', '7')?.name).toBe('GST 3%');
    expect(orderTaxKey(parts.rows[1]!)).toBe('10|1');
  });

  it('U239: 38,700 TAX FREE totals 38,700; at 3% the tax is 1,161 and the total 39,861', () => {
    expect(orderBillPreview(38700, '0')).toMatchObject({ net: 38700, tax: 0, total: 38700 });
    expect(orderBillPreview(38700, '3')).toMatchObject({ net: 38700, tax: 1161, total: 39861 });
    expect(orderBillPreview(38700, 'x')).toMatchObject({ total: 38700 });
  });

  it('U222: the DelDate cell types dd/MM/yyyy and leaves only on a whole calendar date', () => {
    expect(deliveryDateText('10')).toBe('10');
    expect(deliveryDateText('1012')).toBe('10/12');
    expect(deliveryDateText('10122023')).toBe('10/12/2023');
    expect(deliveryDateIso('10/12/2023')).toBe('2023-12-10');
    expect(deliveryDateIso('31/02/2023')).toBe('');
    expect(deliveryDateShown('2023-12-10T00:00:00.000Z')).toBe('10/12/2023');
    expect(deliveryDateMayLeave('')).toBe(false);
    expect(deliveryDateMayLeave('10/12/20')).toBe(false);
    expect(deliveryDateMayLeave('10/12/2023')).toBe(true);
  });

  it("B221: a new row opens with RtFix 'N' and the company LType in its cell and its journal", () => {
    const row = newRowDefaults(blank(1), 'G');
    expect(row.rateFix).toBe('N');
    expect(row.labourType).toBe('G');
    expect(
      row.orderEdits.find((event) => event.kind === 'field' && event.field === 'labourType'),
    ).toEqual({ kind: 'field', field: 'labourType', value: 'G' });
    expect(newRowDefaults(blank(2), '').labourType).toBe('');
  });

  it('SOR-015, 018, 023: a new order opens with the counter party and the own employee, and keeps what is typed', () => {
    const opening = {
      party: { code: 'ORDADV', name: 'ORDER ADVANCE' },
      employee: { empCode: '007', empName: 'Asha' },
      bankLocked: true,
    };
    expect(openingHeader({ acCode: '', acName: '', city: 'X' }, opening)).toEqual({
      acCode: 'ORDADV',
      acName: 'ORDER ADVANCE',
      city: 'X',
    });
    expect(openingHeader({ acCode: 'P1', acName: 'PARTY' }, opening).acCode).toBe('P1');
    expect(openingHeader({ acCode: '', acName: '' }, undefined).acCode).toBe('');
    expect(openingDetails({ empCode: '' }, opening).empCode).toBe('007');
    expect(openingDetails({ empCode: '003' }, opening).empCode).toBe('003');
    expect([' ordadv', '00020', 'P1', null].map(isOrderCounter)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});
