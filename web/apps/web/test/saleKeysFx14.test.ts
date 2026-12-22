import { describe, expect, it } from 'vitest';
import { saleBalanceText, saleClosingBalance } from '../lib/saleBalance';
import { arrowTotalsCell, nextTotalsCell, type TotalsCellAt } from '../lib/saleTotalsWalk';
import { typedCapitals } from '../lib/upperCaseTyping';

describe('the Sales totals keys (SAL-482, 484, TR_SALE.cs:18351-18947)', () => {
  const shown = new Set([
    '1,2',
    '1,3',
    '2,1',
    '2,2',
    '2,3',
    '6,1',
    '6,3',
    '7,3',
    '8,2',
    '8,3',
    '21,3',
  ]);
  const exists = ({ row, column }: TotalsCellAt) => shown.has(`${row},${column}`);
  const next = (row: number, column: number) => {
    const to = nextTotalsCell({ row, column }, exists);
    return to && `${to.row},${to.column}`;
  };
  it('walks as the desktop', () => {
    expect(next(1, 2)).toBe('1,3'); // Discount % to its amount
    expect(next(1, 3)).toBe('2,1'); // Discount to the tax name (:18936)
    expect(next(2, 1)).toBe('6,3'); // the tax name to Cheque (:18425-18615)
    expect(next(2, 3)).toBe('6,3'); // a typed tax too (:18632)
    expect(next(6, 3)).toBe('7,3');
    expect(next(8, 2)).toBe('8,3');
    expect(next(8, 3)).toBe('21,3'); // over the rows this bill does not show
    expect(next(21, 3)).toBeNull(); // Save
  });
  it('moves one cell with an arrow, over what is not shown', () => {
    const go = (row: number, column: number, key: string) =>
      arrowTotalsCell({ row, column }, key, exists);
    expect(go(2, 3, 'ArrowDown')).toEqual({ row: 6, column: 3 });
    expect(go(6, 3, 'ArrowLeft')).toEqual({ row: 6, column: 1 });
    expect(go(1, 3, 'ArrowUp')).toBeNull();
    expect(go(8, 3, 'ArrowDown')).toBeNull();
  });
});

describe('the closing balance (SAL-433, :19178-19209)', () => {
  const bill = { billOs: 1000, orderAdvance: 200, creditNote: 50 };
  it('takes the bill off the opening, with the advances already in it', () => {
    expect(saleClosingBalance(5000, 'CUST01', bill)).toBe(3750);
    expect(saleClosingBalance(5000, '00045', bill)).toBe(4000); // the cash party: the outstanding only
    expect(saleClosingBalance(-5000, 'CUST01', bill)).toBe(-6250);
    expect(saleClosingBalance(0, 'CUST01', bill)).toBe(-1000);
  });
  it('reads as the label', () => {
    expect(saleBalanceText(12.5)).toEqual({ text: '12.50 : Cr Amt', color: 'blue' });
    expect(saleBalanceText(-3)).toEqual({ text: '3.00 : Dr Amt', color: 'red' });
    expect(saleBalanceText(0).text).toBe(': Amt');
  });
});

it('SAL-457: typed letters become capitals, a letter that grows stays (:14703)', () => {
  expect(typedCapitals('mrs. k 2')).toBe('MRS. K 2');
  expect(typedCapitals('straße')).toBe('straße');
});
