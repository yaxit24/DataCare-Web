import { describe, expect, it } from 'vitest';
import { orderEntered, type OrderEntered } from '../lib/salesOrderEscape';
import { blankUpiRow } from '../lib/salesOrderForm';
import { blankOldMetalRow } from '../lib/salesOrderOldMetal';

/** SOR-161: what keeps a Sales Order open on Esc (TR_SALE_ORD.cs:9742-9768 compares the totals only). */
const blank: OrderEntered = { totals: [0], money: [0, 0], upi: [], oldMetal: [], rows: [] };
const same = (order: Partial<OrderEntered>) =>
  orderEntered({ ...blank, ...order }) === orderEntered(blank);

describe('orderEntered', () => {
  it('blank rows and a figure written another way are no change', () => {
    expect(same({ rows: [{ tagNo: '', itCode: ' ' }] })).toBe(true);
    expect(same({ upi: [blankUpiRow()], oldMetal: [blankOldMetalRow()] })).toBe(true);
    expect(same({ money: ['0.00', ''] })).toBe(true);
  });
  it('an item code, an advance, a UPI row and an old metal row are changes', () => {
    expect(same({ rows: [{ tagNo: '', itCode: 'GLD22' }] })).toBe(false);
    expect(same({ money: ['500', 0] })).toBe(false);
    expect(same({ upi: [{ ...blankUpiRow(), upiAc: 'BANK' }] })).toBe(false);
    expect(same({ oldMetal: [{ ...blankOldMetalRow(), grossWt: '2' }] })).toBe(false);
  });
  it('two amounts that cancel each other are a change', () => {
    expect(orderEntered({ ...blank, money: [100, 0] })).not.toBe(
      orderEntered({ ...blank, money: [0, 100] }),
    );
  });
});
