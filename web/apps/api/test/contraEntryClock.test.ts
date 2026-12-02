import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ENTRY_CLOCK_PATTERN,
  entryClock,
  entryVoucherTime,
} from '../src/modules/finance/contraEntryClock.js';
import { FinanceLifecycleValidationError } from '../src/modules/finance/lifecycle.js';

/**
 * U216 (review of PR 391): the Time box of a Contra or Fine Jv header is `mTime`, which CLEAR_DATA fills with `Now` as
 * "HH:mm:ss" when the form opens (TR_CONTRA.cs:2367-2368), and the save writes `VCH_TIME = mVchDate + " " + mTime`
 * (:2800-2801, :2868-2869). What the header shows is therefore what the voucher stores. The web server is the one clock
 * (B37, B41), so it issues the clock the form opens with and keeps it when it creates the voucher with the date the
 * operator chose; an edit keeps the clock the voucher was saved with (:2447-2449).
 *
 * India Standard Time is UTC+05:30 with no daylight saving: 18:52:00.250 UTC on 1 December 2026 is 00:22:00.250 on
 * 2 December in the shop.
 */
const INSTANT = new Date('2026-12-01T18:52:00.250Z');
const saved = {
  BUSINESS_TIME_ZONE: process.env.BUSINESS_TIME_ZONE,
  PRINT_TIME_ZONE: process.env.PRINT_TIME_ZONE,
};
beforeEach(() => {
  delete process.env.BUSINESS_TIME_ZONE;
  delete process.env.PRINT_TIME_ZONE;
});
afterEach(() => {
  for (const [name, value] of Object.entries(saved))
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
});

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('entryClock (mTime on a blank form, TR_CONTRA.cs:2368)', () => {
  it('is the shop clock to the second, in the business zone and not the process zone', () => {
    expect(entryClock(INSTANT)).toEqual({ time: '00:22:00' });
    process.env.BUSINESS_TIME_ZONE = 'America/New_York';
    expect(entryClock(INSTANT)).toEqual({ time: '13:52:00' });
  });
});

describe('entry clock pattern', () => {
  const re = new RegExp(ENTRY_CLOCK_PATTERN);
  it('accepts every 24-hour HH:mm:ss', () => {
    for (const ok of ['00:00:00', '09:41:07', '12:00:00', '23:59:59'])
      expect(re.test(ok), ok).toBe(true);
  });
  it('refuses anything else', () => {
    for (const bad of [
      '24:00:00',
      '12:60:00',
      '12:00:60',
      '9:41:07',
      '09:41',
      '09:41:07.5',
      ' 09:41:07',
      'noon',
      '',
    ])
      expect(re.test(bad), bad).toBe(false);
  });
});

describe('entryVoucherTime (VCH_TIME = voucher date + the clock the form showed)', () => {
  it('is the voucher date with the clock, whatever the shop day is now', () => {
    expect(entryVoucherTime(day('2026-06-15'), '09:41:07', INSTANT)).toEqual(
      new Date('2026-06-15T09:41:07.000Z'),
    );
    // A voucher dated after today carries its clock as well.
    expect(entryVoucherTime(day('2026-12-03'), '23:59:59', INSTANT)).toEqual(
      new Date('2026-12-03T23:59:59.000Z'),
    );
  });

  it('leaves the usual save-time stamp to the writer when no clock was sent', () => {
    expect(entryVoucherTime(day('2026-12-02'), undefined, INSTANT)).toBeUndefined();
    expect(entryVoucherTime(day('2026-12-02'), '', INSTANT)).toBeUndefined();
  });

  it("never stamps the future on today's date: a clock ahead of the shop's now becomes now", () => {
    // Today in the shop is 2 December and it is 00:22:00.250.
    expect(entryVoucherTime(day('2026-12-02'), '00:21:59', INSTANT)).toEqual(
      new Date('2026-12-02T00:21:59.000Z'),
    );
    expect(entryVoucherTime(day('2026-12-02'), '00:22:00', INSTANT)).toEqual(
      new Date('2026-12-02T00:22:00.000Z'),
    );
    expect(entryVoucherTime(day('2026-12-02'), '23:59:59', INSTANT)).toEqual(
      new Date('2026-12-02T00:22:00.250Z'),
    );
    // Yesterday in the shop is the UTC process's today: the shop's day decides.
    expect(entryVoucherTime(day('2026-12-01'), '23:59:59', INSTANT)).toEqual(
      new Date('2026-12-01T23:59:59.000Z'),
    );
  });

  it('refuses a clock that is not HH:mm:ss', () => {
    for (const bad of [
      '24:00:00',
      '9:41:07',
      '09:41',
      '09:41:07.5',
      'noon',
      94107 as unknown as string,
    ])
      expect(() => entryVoucherTime(day('2026-12-02'), bad, INSTANT), String(bad)).toThrow(
        FinanceLifecycleValidationError,
      );
  });
});
