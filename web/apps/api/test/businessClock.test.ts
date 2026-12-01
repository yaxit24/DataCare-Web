import { afterEach, describe, expect, it } from 'vitest';
import {
  BusinessTimeZoneError,
  businessDate,
  businessNow,
  businessTimeZone,
  businessTimeZoneProblems,
  businessToday,
  businessWallClock,
  DEFAULT_BUSINESS_TIME_ZONE,
  voucherDate,
} from '../src/modules/shared/businessClock.js';
import { lastDayLockDate } from '../src/modules/shared/lastDayLock.js';

/**
 * B37, B41 (WP-X3): the desktop stamps the shop PC's wall clock — the voucher date defaults to today
 * (`MsSysDate = Now`, MS_OPNCOMP.cs:1366), VCH_TIME is "<voucher date> <HH:mm:ss of Now>" (TR_SALE.cs:14013, :15054,
 * :15331). The web server runs in UTC, so "now" is read in the business time zone. India Standard Time is UTC+05:30
 * with no daylight saving, so the expected values below are the UTC instant plus 5 h 30 min.
 */
// The zone each case moves the process to, with the offset `getTimezoneOffset()` must then report (minutes west of
// UTC), so a case proves the zone really took effect and not only that the TZ string was set.
const PROCESS_ZONES = [
  ['UTC', 0],
  ['Asia/Kolkata', -330],
  ['America/New_York', 300],
] as const;
const offsetInEffect = () => new Date('2026-01-01T00:00:00Z').getTimezoneOffset();
// 00:53:45.678 on Tuesday 1 December 2026 in India: the business test of B37 saved its sale at 00:53 IST.
const AFTER_MIDNIGHT_IST = new Date('2026-11-30T19:23:45.678Z');

const saved = {
  TZ: process.env.TZ,
  BUSINESS_TIME_ZONE: process.env.BUSINESS_TIME_ZONE,
  PRINT_TIME_ZONE: process.env.PRINT_TIME_ZONE,
};
const restore = (name: keyof typeof saved) => {
  if (saved[name] === undefined) delete process.env[name];
  else process.env[name] = saved[name];
};
const clearZones = () => {
  delete process.env.BUSINESS_TIME_ZONE;
  delete process.env.PRINT_TIME_ZONE;
};
afterEach(() => {
  restore('TZ');
  restore('BUSINESS_TIME_ZONE');
  restore('PRINT_TIME_ZONE');
});

describe('business clock (B37, B41)', () => {
  it.each(PROCESS_ZONES)(
    'reads the wall clock in Asia/Kolkata whatever the process zone (%s)',
    (zone, offset) => {
      process.env.TZ = zone;
      expect(offsetInEffect()).toBe(offset);
      clearZones();
      expect(businessTimeZone()).toBe('Asia/Kolkata');
      expect(businessWallClock(AFTER_MIDNIGHT_IST)).toEqual({
        date: '2026-12-01',
        time: '00:53:45.678',
        seconds: '00:53:45',
      });
      expect(businessToday(AFTER_MIDNIGHT_IST)).toBe('2026-12-01');
      // A `date` column stores the UTC parts: the calendar day is midnight UTC.
      expect(businessDate(AFTER_MIDNIGHT_IST).toISOString()).toBe('2026-12-01T00:00:00.000Z');
      // A `timestamp without time zone` column stores the UTC parts: they are the shop's wall clock.
      expect(businessNow(AFTER_MIDNIGHT_IST).toISOString()).toBe('2026-12-01T00:53:45.678Z');
    },
  );

  it('turns the day at midnight in India, not at midnight UTC', () => {
    clearZones();
    expect(businessToday(new Date('2026-11-30T18:29:59.999Z'))).toBe('2026-11-30');
    expect(businessToday(new Date('2026-11-30T18:30:00.000Z'))).toBe('2026-12-01');
    expect(businessWallClock(new Date('2026-11-30T18:30:00.000Z')).time).toBe('00:00:00.000');
    // The UTC day is still 30 November until 05:30 in India.
    expect(businessToday(new Date('2026-12-01T00:00:00.000Z'))).toBe('2026-12-01');
    expect(businessWallClock(new Date('2026-12-01T00:00:00.000Z')).seconds).toBe('05:30:00');
  });

  it('defaults to the current instant', () => {
    clearZones();
    const before = Date.now();
    const now = businessNow();
    const after = Date.now();
    const offset = 330 * 60_000;
    expect(now.getTime()).toBeGreaterThanOrEqual(before + offset);
    expect(now.getTime()).toBeLessThanOrEqual(after + offset);
  });

  it('takes the zone from BUSINESS_TIME_ZONE, then PRINT_TIME_ZONE, then Asia/Kolkata', () => {
    process.env.BUSINESS_TIME_ZONE = 'Asia/Dubai';
    process.env.PRINT_TIME_ZONE = 'Asia/Kathmandu';
    expect(businessTimeZone()).toBe('Asia/Dubai');
    // Gulf Standard Time is UTC+04:00.
    expect(businessWallClock(AFTER_MIDNIGHT_IST)).toEqual({
      date: '2026-11-30',
      time: '23:23:45.678',
      seconds: '23:23:45',
    });
    delete process.env.BUSINESS_TIME_ZONE;
    expect(businessTimeZone()).toBe('Asia/Kathmandu');
    // Nepal Time is UTC+05:45.
    expect(businessNow(AFTER_MIDNIGHT_IST).toISOString()).toBe('2026-12-01T01:08:45.678Z');
    delete process.env.PRINT_TIME_ZONE;
    expect(businessTimeZone()).toBe(DEFAULT_BUSINESS_TIME_ZONE);
  });

  it('reads the environment it is given (tests inject one)', () => {
    expect(businessTimeZone({ BUSINESS_TIME_ZONE: ' Asia/Dubai ' })).toBe('Asia/Dubai');
    expect(businessTimeZone({ PRINT_TIME_ZONE: 'Asia/Kathmandu' })).toBe('Asia/Kathmandu');
    expect(businessTimeZone({})).toBe('Asia/Kolkata');
  });

  it('refuses a zone the runtime does not know instead of falling back', () => {
    // A blank value is unset.
    expect(businessTimeZoneProblems({ BUSINESS_TIME_ZONE: '  ' })).toEqual([]);
    expect(businessTimeZoneProblems({ BUSINESS_TIME_ZONE: 'Mars/Olympus' })).toEqual([
      'BUSINESS_TIME_ZONE must be an IANA time zone the runtime knows (got Mars/Olympus)',
    ]);
    expect(
      businessTimeZoneProblems({ BUSINESS_TIME_ZONE: 'Asia/Kolkata', PRINT_TIME_ZONE: 'UTC+5:30' }),
    ).toEqual(['PRINT_TIME_ZONE must be an IANA time zone the runtime knows (got UTC+5:30)']);
    expect(() => businessTimeZone({ BUSINESS_TIME_ZONE: 'Mars/Olympus' })).toThrow(
      BusinessTimeZoneError,
    );
    expect(() => businessTimeZone({ PRINT_TIME_ZONE: 'UTC+5:30' })).toThrow(BusinessTimeZoneError);
    expect(() => businessWallClock(AFTER_MIDNIGHT_IST, 'Mars/Olympus')).toThrow(
      BusinessTimeZoneError,
    );
  });

  it('refuses an invalid instant', () => {
    expect(() => businessWallClock(new Date(Number.NaN))).toThrow(RangeError);
  });
});

describe('voucherDate: the calendar day a voucher is dated', () => {
  it('reads a typed YYYY-MM-DD as that day at midnight UTC in every process zone (B41)', () => {
    for (const [zone, offset] of PROCESS_ZONES) {
      process.env.TZ = zone;
      expect(offsetInEffect()).toBe(offset);
      expect(voucherDate('2026-12-01').toISOString()).toBe('2026-12-01T00:00:00.000Z');
    }
  });

  it('takes the business today when the voucher carries no date (MsSysDate)', () => {
    clearZones();
    const before = businessDate();
    for (const blank of [undefined, null, '']) {
      expect(voucherDate(blank).toISOString()).toBe(before.toISOString());
    }
  });

  it('keeps a Date, and reads other text as Date does so the writer refuses it as before', () => {
    const day = new Date('2026-07-27T00:00:00.000Z');
    expect(voucherDate(day)).toEqual(day);
    expect(voucherDate(day)).not.toBe(day);
    expect(Number.isNaN(voucherDate('not a date').getTime())).toBe(true);
  });
});

describe('lastDayLockDate: the day company open locks (MS_OPNCOMP.cs:1505, MsSysDate - 1)', () => {
  it.each(PROCESS_ZONES)(
    'is yesterday in the shop, turning at midnight in India (process in %s)',
    (zone, offset) => {
      process.env.TZ = zone;
      expect(offsetInEffect()).toBe(offset);
      clearZones();
      expect(lastDayLockDate(new Date('2026-12-01T18:29:59.999Z'))).toBe('2026-11-30');
      // 00:22 IST on 2 December: the UTC day is still 1 December, and its yesterday 30 November.
      expect(lastDayLockDate(new Date('2026-12-01T18:52:00.000Z'))).toBe('2026-12-01');
      expect(lastDayLockDate(new Date('2027-01-01T00:00:00.000Z'))).toBe('2026-12-31');
      expect(lastDayLockDate(new Date('2028-03-01T00:00:00.000Z'))).toBe('2028-02-29');
    },
  );
});
