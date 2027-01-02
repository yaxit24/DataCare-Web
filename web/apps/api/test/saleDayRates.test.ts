import { describe, expect, it } from 'vitest';
import { groupDayRate } from '../src/modules/sales/saleDayRates.js';

/** G505: the day rate the Sales save question reads, as the desktop fills the Rate cell (TR_SALE.cs:12721-12733). */
describe('G505 groupDayRate', () => {
  const BILL = '2027-01-02';
  const TODAY = '2027-01-05';
  it("the bill date's row first, else today's, else 0", () => {
    const rates = [
      { d: BILL, gr: 'GLD', rate: 70000 },
      { d: TODAY, gr: 'GLD', rate: 71000 },
      { d: TODAY, gr: 'SLV', rate: 900 },
    ];
    expect(groupDayRate(rates, 'GLD', BILL, TODAY)).toBe(70000);
    expect(groupDayRate(rates, 'SLV', BILL, TODAY)).toBe(900);
    expect(groupDayRate(rates, 'DJB', BILL, TODAY)).toBe(0); // a group made after the Daily Rate
    expect(groupDayRate([], 'GLD', BILL, TODAY)).toBe(0); // a day without any rate
  });
  it("a bill date row of 0 is that day's rate: today's is not read", () => {
    const rates = [
      { d: BILL, gr: 'GLD', rate: 0 },
      { d: TODAY, gr: 'GLD', rate: 71000 },
    ];
    expect(groupDayRate(rates, 'GLD', BILL, TODAY)).toBe(0);
  });
});
