import { describe, expect, it } from 'vitest';
import { pendingOrderOf, saleOutstanding, upiTypeKnown, type UpiRow } from '../lib/saleResidual';
import {
  heldSaleTax,
  heldTaxOfView,
  heldTcsOfView,
  saleTaxKey,
  saleTcsKey,
} from '../lib/saleHeldTax';
import { saleBillTotal } from '../lib/saleBillTotal';
import { blankedSaleTaxCode } from '../lib/saleTax';

const upi = (type: string): UpiRow => ({ acCode: 'B', acName: '', type, upiId: '', amount: '1' });

describe('Sales settlement rules', () => {
  it('SAL-513: Os Amt takes the scheme off and adds the cash paid back (TR_SALE.cs:19155)', () => {
    // 11,082.80 - (2,000 cash + 500 card) - 1,000 scheme - 82.80 kasar - 3,000 advance - 700 credit note + 250 = 4,050.
    const bill = { total: 11082.8, paid: 2500, scheme: 1000, kasar: 82.8 };
    const rest = { orderAdvance: 3000, creditNote: 700, cashPaid: 250 };
    expect(saleOutstanding({ ...bill, ...rest }, false)).toBe(4050);
    // The cash party with old metal above the bill: Os 0 (:19127-19138).
    expect(saleOutstanding({ ...bill, ...rest }, true)).toBe(0);
  });

  it('SAL-135: a UpiType is known from a saved bill or another row, not from its own cell (TR_SALE.cs:6965-6993)', () => {
    expect(upiTypeKnown([upi('GPAY')], 0, ['GPAY', 'PHONEPE'])).toBe(true);
    expect(upiTypeKnown([upi('GPYA')], 0, ['GPAY'])).toBe(false);
    expect(upiTypeKnown([upi('NEW'), upi('NEW')], 1, [])).toBe(true);
    // U317: a blank type is not looked up, Enter goes on (:6975-6981).
    expect(upiTypeKnown([upi('')], 0, ['GPAY'])).toBe(true);
  });

  it('SAL-158: a typed number finds the order in its own book, and none when two books have it', () => {
    const orders = [
      { ordNo: '00007', ordBook: '041' },
      { ordNo: '00008', ordBook: '041' },
      { ordNo: '00008', ordBook: 'SOR' },
    ];
    expect(pendingOrderOf(orders, '7', '')?.ordBook).toBe('041');
    expect(pendingOrderOf(orders, '8', '')).toBeUndefined();
    expect(pendingOrderOf(orders, '8', 'SOR')?.ordBook).toBe('SOR');
    expect(pendingOrderOf(orders, '', '')).toBeUndefined();
  });

  it('SAL-500: typed TCS rupees go into the bill; with a % they stand until the bill or the % changes', () => {
    const items = { net: 63609, tax: 1908.27, discount: 0 };
    const total = (tcsPct: number, held?: number) => {
      const bill = saleBillTotal(items, 0, [0, 3, tcsPct, 0], false, (value) => value, held);
      return [bill.tcsAmt, Number(bill.total.toFixed(2))];
    };
    expect(total(1)).toEqual([655, 66172.27]);
    expect(total(0, 500)).toEqual([500, 66017.27]);
    expect(total(1, 0)).toEqual([0, 65517.27]);

    const key = (net: number, pct: number) => saleTcsKey(saleTaxKey(net, 0, 3), pct);
    const withPct = { key: key(63609, 1), amount: '600' };
    expect(heldSaleTax(withPct, key(63609, 1))).toBe(600);
    expect(heldSaleTax(withPct, key(63610, 1))).toBeUndefined();
    expect(heldSaleTax(withPct, key(63609, 2))).toBeUndefined();
    // Without a % nothing works them out again (TR_SALE.cs:18969-19012, a named party under 50 lakh).
    expect(heldSaleTax({ key: key(63609, 0), amount: '500' }, key(70000, 0))).toBe(500);

    // A reopened bill keeps the rupees it was saved with.
    const view = { taxRatePct: 3, totals: { net: 63609, discount: 0, tax: 1908.27 } };
    expect(heldSaleTax(heldTcsOfView({ ...view, tcsPct: 1, tcsAmount: 600 }), key(63609, 1))).toBe(
      600,
    );
    expect(heldTcsOfView({ ...view, tcsPct: 0, tcsAmount: 0 })).toBeNull();
  });

  it('SAL-497: a typed or stored tax stands until Net + Disc or the Tax % changes (TR_SALE.cs:18962-18967)', () => {
    const typed = { key: saleTaxKey(10760, 0, 3), amount: '323' };
    expect(heldSaleTax(typed, saleTaxKey(10760, 0, 3))).toBe(323);
    expect(heldSaleTax(typed, saleTaxKey(10760, 100, 3))).toBeUndefined();
    expect(heldSaleTax(typed, saleTaxKey(10761, 0, 3))).toBeUndefined();
    expect(heldSaleTax(typed, saleTaxKey(10760, 0, 5))).toBeUndefined();
    expect(heldSaleTax({ ...typed, amount: '' }, typed.key)).toBe(0);
    const view = { taxRatePct: 3, totals: { net: 10760, discount: 0, tax: 323 } };
    expect(heldTaxOfView(view)).toEqual(typed);
    expect(heldTaxOfView({ ...view, taxRatePct: 0 })).toBeNull();
  });

  it('SAL-479: an emptied tax is TAX FREE 00 on a non-T book only (TR_SALE.cs:18475-18480)', () => {
    const rows = [{ code: '00', name: 'TAX FREE', pct: 0 }];
    expect(blankedSaleTaxCode({ defaultCode: '', taxInvoice: false, rows })).toBe('00');
    expect(blankedSaleTaxCode({ defaultCode: '', taxInvoice: true, rows })).toBe('');
    expect(blankedSaleTaxCode({ defaultCode: '', taxInvoice: false, rows: [] })).toBe('');
    expect(blankedSaleTaxCode(null)).toBe('');
  });
});
