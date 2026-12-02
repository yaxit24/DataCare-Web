import { describe, expect, it } from 'vitest';
import {
  cellText,
  fixed2,
  headerText,
  isPriced,
  type RateFigures,
} from '../app/(app)/txn/daily-rate/dailyRateCells';

/**
 * U206: the Daily Rate screen formats every figure `0.00` (MS_RATE.cs:1489-1525 for an edited cell, :1761-1823 for a loaded
 * day, :2340-2357 for a priced row), a zero included, and leaves a figure blank only where the desktop does.
 */
const row = (extra: Partial<RateFigures> = {}): RateFigures => ({
  touch: 91.6,
  taxPct: 3,
  prTouch: 0,
  rate: 0,
  taxRate: 0,
  prRate: 0,
  ...extra,
});

describe('Daily Rate figures read 0.00', () => {
  it('formats two decimals, a zero and a stray non-number included', () => {
    expect(fixed2(92)).toBe('92.00');
    expect(fixed2(91.6)).toBe('91.60');
    expect(fixed2(0)).toBe('0.00');
    expect(fixed2(70420)).toBe('70420.00');
    expect(fixed2(Number.NaN)).toBe('0.00');
    expect(fixed2(821.456)).toBe('821.46');
    // Midpoints are read on the decimal digits, as Strings.Format(Val(x), "0.00") does, not on the binary double that
    // Number#toFixed rounds (2.675 -> 2.67, 1.005 -> 1.00).
    expect(fixed2(2.675)).toBe('2.68');
    expect(fixed2(1.005)).toBe('1.01');
    expect(fixed2(0.125)).toBe('0.13');
    expect(fixed2(-1.005)).toBe('-1.01');
    expect(fixed2(123456789.125)).toBe('123456789.13');
  });

  it("the boxes are filled only for a saved day (DISPLAY_DATA's `Rows.Count > 0`), a saved zero as 0.00", () => {
    expect(headerText(76543, true)).toBe('76543.00');
    expect(headerText(0, true)).toBe('0.00');
    expect(headerText(0, false)).toBe('');
  });

  it('Touch, Tax% and PrTouch show on every load, a zero as 0.00 (:1793-1801)', () => {
    const unpriced = row({ prTouch: 90 });
    expect(['touch', 'taxPct', 'prTouch'].map((c) => cellText(unpriced, c as never))).toEqual([
      '91.60',
      '3.00',
      '90.00',
    ]);
    expect(cellText(row({ taxPct: 0 }), 'taxPct')).toBe('0.00');
    expect(cellText(row(), 'prTouch')).toBe('0.00');
  });

  it('Rate10gm, TaxRate and PrRate are blank until the group has a rate, then all three read 0.00 (:1802-1823, :2340-2357)', () => {
    expect(isPriced(row())).toBe(false);
    for (const column of ['rate', 'taxRate', 'prRate'] as const)
      expect(cellText(row(), column)).toBe('');
    // A saved day, or the metal's rate, gives the row its figures; a figure that is zero is then 0.00.
    const priced = row({ rate: 70420, taxRate: 70420, prRate: 0 });
    expect(isPriced(priced)).toBe(true);
    expect(['rate', 'taxRate', 'prRate'].map((c) => cellText(priced, c as never))).toEqual([
      '70420.00',
      '70420.00',
      '0.00',
    ]);
  });
});
