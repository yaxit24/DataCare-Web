import { afterEach, describe, expect, it } from 'vitest';
import { monthStartLocal, openingDay, setOpenYear, todayLocal } from '../lib/localDate';

describe('local calendar date defaults', () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it('a browser in India is on the next day from 18:30 UTC (23:30 UTC = 05:00 IST)', () => {
    // CI ran the HuId Report at 20:15 UTC on 20 Dec 2026 = 01:45 IST on 21 Dec: the shop's PC shows the 21st.
    const lateUtc = new Date('2026-12-20T23:30:00Z');
    process.env.TZ = 'Asia/Kolkata';
    expect(todayLocal(lateUtc)).toBe('2026-12-21');
    expect(todayLocal(new Date('2026-12-20T18:29:59Z'))).toBe('2026-12-20');
    expect(todayLocal(new Date('2026-12-20T18:30:00Z'))).toBe('2026-12-21');
    expect(monthStartLocal(new Date('2026-11-30T19:00:00Z'))).toBe('2026-12-01');
    // The same instant read in UTC is still the 20th, which is why `toISOString().slice(0, 10)` is wrong.
    process.env.TZ = 'UTC';
    expect(todayLocal(lateUtc)).toBe('2026-12-20');
  });

  it('uses the local day, not the UTC day', () => {
    // 27 Oct 2026 02:07 local is still 26 Oct in UTC (the E2E run that found this was at 02:07 IST).
    const afterMidnight = new Date(2026, 9, 27, 2, 7, 56);
    expect(todayLocal(afterMidnight)).toBe('2026-10-27');
    expect(todayLocal(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('gives the first day of the local month', () => {
    expect(monthStartLocal(new Date(2026, 9, 1, 0, 30))).toBe('2026-10-01');
    expect(monthStartLocal(new Date(2027, 1, 28, 12))).toBe('2027-02-01');
  });
});

describe('the day a voucher opens with (U492)', () => {
  const year = { opening: '2025-04-01', closing: '2026-03-31' };
  afterEach(() => setOpenYear(null));

  it('is today inside the open year, and the nearest day of the year outside it', () => {
    setOpenYear(year);
    expect(openingDay(new Date(2025, 11, 31))).toBe('2025-12-31');
    expect(openingDay(new Date(2026, 2, 31))).toBe('2026-03-31');
    expect(openingDay(new Date(2026, 3, 1))).toBe('2026-03-31');
    expect(openingDay(new Date(2025, 2, 31))).toBe('2025-04-01');
  });

  it('is today when the year has no clear dates', () => {
    setOpenYear(null);
    expect(openingDay(new Date(2026, 3, 1))).toBe('2026-04-01');
  });
});
