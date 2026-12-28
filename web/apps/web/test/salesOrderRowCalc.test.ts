import { describe, expect, it } from 'vitest';
import { blank, setSalesOrderCell, type Row } from '../lib/salesOrderForm';
import {
  applyOrderStoneTotals,
  leaveOrderStone,
  leaveSalesOrderCell,
  pickOrderStone,
  walkHiddenOrderCells,
} from '../lib/salesOrderRowCalc';
import { blankOldMetalRow, deriveOldMetal, leaveOldMetalRow } from '../lib/salesOrderOldMetal';
import { newRowDefaults } from '../lib/salesOrderEntry';
import { applyOrderTagScan, priceOrderTagRow } from '../lib/salesOrderTagScan';

const policy = { includesGhat: true, rateDecimals: 2, itemAmountType: 'N' };
const leave = (row: Row, field: keyof Row, value: string, keepNet = false) =>
  leaveSalesOrderCell(row, setSalesOrderCell(row, field, value), field, policy, keepNet);

describe('Sales Order row weights', () => {
  it('NetWt = GrWt - LsWt and a typed NetWt is put back while LsWt is there (SOR-106, TR_SALE_ORD.cs:6344-6351)', () => {
    let row = leave(leave(blank(1), 'grossWt', '10.5'), 'lessWt', '0.5');
    expect(row.netWt).toBe('10.000');
    row = leave(row, 'netWt', '9');
    expect(row.netWt).toBe('10.000');
  });
  it('B355: an emptied GrWt gives NetWt 0, a NetWt of a row without GrWt stays (TR_SALE_ORD.cs:6315-6328)', () => {
    expect(leave(leave(blank(1), 'grossWt', '10'), 'grossWt', '').netWt).toBe('0.000');
    const typed = leave(blank(1), 'netWt', '9.5');
    expect(leave(typed, 'grossWt', '').netWt).toBe('9.5');
  });
  it('a typed NetWt stays when LsWt is blank', () => {
    const row = leave(leave(blank(1), 'grossWt', '10'), 'netWt', '9.5');
    expect(row.netWt).toBe('9.5');
  });
  it('GhtWt = NetWt x Ght% / 100 (SOR-107, :6355-6362)', () => {
    const row = leave(leave(blank(1), 'grossWt', '10'), 'ghtPct', '2.5');
    expect(row.ghtWt).toBe('0.250');
    expect(row.orderEdits.at(-1)).toEqual({ kind: 'field', field: 'ghtWt', value: 0.25 });
  });
  it('Pcs is kept without decimals (SOR-059, :5678-5685)', () => {
    const row = leave(blank(1), 'pcs', '2.5');
    expect(row.pcs).toBe('3');
    expect(row.orderEdits.at(-1)).toEqual({ kind: 'field', field: 'pcs', value: 3 });
    expect(leave(blank(1), 'pcs', '1.4').pcs).toBe('1');
    expect(leave(blank(1), 'pcs', '2').pcs).toBe('2');
  });
  it('a new row opens with Pcs 1, in the cell and in the journal (SOR-035, :5541)', () => {
    const row = newRowDefaults(blank(1), 'G');
    expect([row.pcs, row.rateFix, row.labourType]).toEqual(['1', 'N', 'G']);
    expect(row.orderEdits).toContainEqual({ kind: 'field', field: 'pcs', value: 1 });
  });
});

describe('Sales Order stones (SOR-128 to SOR-133, TR_SALE_ORD.cs:5086-5215)', () => {
  it('works out ConWt, ItAmt by P/W, LbrAmt and NetAmt', () => {
    // 2.5 ct x 0.2 = 0.5 g; 2.5 x 400 = 1,000; 10 pcs x 5 = 50.
    expect(
      leaveOrderStone({
        itCode: 'ST',
        pcs: '10',
        grossWt: '2.5',
        conPct: '0.2',
        rate: '400',
        lbrRate: '5',
      }),
    ).toMatchObject({
      karigarWt: '2.5',
      conWt: '0.500',
      karigarConWt: '0.500',
      amount: '1000.00',
      lbrAmount: '50.00',
      netAmount: '1050.00',
    });
    expect(leaveOrderStone({ pcs: '10', grossWt: '2.5', rateType: 'P', rate: '400' }).amount).toBe(
      '4000.00',
    );
    // No weight: the pieces are priced.
    expect(leaveOrderStone({ pcs: '3', rate: '100' }).amount).toBe('300.00');
  });
  it('lowers NetWt and charges the stones on the row', () => {
    let row = leave(leave(blank(1), 'grossWt', '10'), 'rate', '6000');
    expect(row.itemAmount).toBe('60000');
    row = applyOrderStoneTotals(
      {
        ...row,
        components: [{ itCode: 'ST', conWt: '0.500', netAmount: '1050.00', karigarConWt: '0.500' }],
      },
      policy,
    );
    // Net 9.5 g x 6,000 = 57,000, and 1,050 of stones.
    expect(row).toMatchObject({
      lessWt: '0.500',
      netWt: '9.500',
      itemAmount: '57000',
      otherAmount: '1050.00',
      karigarNetWt: '9.500',
      lineNetAmount: '58050',
    });
  });
  it('a total of 0 changes nothing on the row', () => {
    const row = leave(leave(blank(1), 'grossWt', '10'), 'lessWt', '1');
    expect(applyOrderStoneTotals({ ...row, components: [{ itCode: 'ST' }] }, policy)).toEqual({
      ...row,
      components: [{ itCode: 'ST' }],
    });
  });
  it('a picked design fills its name and the sale rate of a blank Rate only (:4866-4900)', () => {
    const picked = { code: 'D1', name: 'Ruby', SL_RATE: 250 };
    expect(pickOrderStone({}, 'dmCode', picked)).toEqual({
      dmCode: 'D1',
      dmName: 'Ruby',
      rate: '250',
    });
    expect(pickOrderStone({ rate: '9' }, 'dmCode', picked).rate).toBe('9');
  });
});

describe('Sales Order tag row', () => {
  const scan = {
    found: true,
    tagNo: 'T1',
    vchSrno: 3,
    itCode: 'GLD22',
    pcs: 1,
    grossWt: 10,
    netWt: 9.5,
    tagLessWt: 0.5,
    touch: 91.6,
    itmAmount: 57000,
    otherAmount: 100,
    mrp: 0,
    stones: [
      { IT_CODE: 'ST', IT_PCS: 2, IT_GWT: 2.5, IT_CON_WT: 0.5, IT_NET_AMT: 100, IT_TYPE: 'S' },
    ],
  };
  const tagRow = (over = {}) => {
    const before = blank(1);
    return priceOrderTagRow(before, applyOrderTagScan(before, { ...scan, ...over } as any), policy);
  };
  it('keeps the item amount of a tag without a rate and works its rate out (SOR-047, :7629)', () => {
    expect(tagRow()).toMatchObject({ itemAmount: '57000', rate: '6000', lineNetAmount: '57100' });
  });
  it('takes the stones of the tag (SOR-049, :7703-7745)', () => {
    expect(tagRow().components).toEqual([
      expect.objectContaining({
        itCode: 'ST',
        pcs: '2',
        grossWt: '2.5',
        netAmount: '100',
        isrNo: '1',
      }),
    ]);
  });
  it('the Enter walk blanks the hidden cells and a hidden MRP stays as the labour (SOR-050, :5593-5622)', () => {
    const row = walkHiddenOrderCells(tagRow({ mrp: 25000 }), new Set(['Touch', 'Mrp']), policy);
    expect(row).toMatchObject({
      touch: '',
      mrp: '',
      labourAmount: '25000',
      lineNetAmount: '25000',
    });
  });
});

describe('Old metal touch from the fine rate (SOR-136, TR_SALE_ORD.cs:4486-4498)', () => {
  const row = {
    ...blankOldMetalRow(),
    itCode: 'OG',
    grossWt: '10',
    rateType: 'N' as const,
    rate: '6600',
    source: 'rate' as const,
  };
  it('66,000 / 7,200 / 10 x 100 = 91.67 and fine 9.167 on a net-wise OG row', () => {
    const left = leaveOldMetalRow(row, { gold: 7200, silver: 90 });
    expect(left.touch).toBe('91.67');
    expect(deriveOldMetal(left)).toMatchObject({ fine: 9.167, amount: 66000 });
  });
  it('leaves fine-wise rows, other items and a day without a rate as typed', () => {
    expect(leaveOldMetalRow({ ...row, rateType: 'F' }, { gold: 7200, silver: 90 }).touch).toBe('');
    expect(leaveOldMetalRow({ ...row, itCode: 'GLD' }, { gold: 7200, silver: 90 }).touch).toBe('');
    expect(leaveOldMetalRow(row, { gold: 0, silver: 90 }).touch).toBe('');
  });
});
