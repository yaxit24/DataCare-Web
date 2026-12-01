import { afterEach, describe, expect, it } from 'vitest';
import {
  businessDate,
  businessNow,
  businessTimeZone,
  businessToday,
  businessWallClock,
  DEFAULT_BUSINESS_TIME_ZONE,
} from '../src/modules/shared/businessClock.js';

/**
 * B37, B41 (WP-X3): the desktop stamps the shop PC's wall clock — the voucher date defaults to today
 * (`MsSysDate = Now`, MS_OPNCOMP.cs:1366), VCH_TIME is "<voucher date> <HH:mm:ss of Now>" (TR_SALE.cs:14013, :15054,
 * :15331). The web server runs in UTC, so "now" is read in the business time zone. India Standard Time is UTC+05:30
 * with no daylight saving, so the expected values below are the UTC instant plus 5 h 30 min.
 */
const PROCESS_ZONES = ['UTC', 'Asia/Kolkata', 'America/New_York'] as const;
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
afterEach(() => {
  restore('TZ');
  restore('BUSINESS_TIME_ZONE');
  restore('PRINT_TIME_ZONE');
});

describe('business clock (B37, B41)', () => {
  it.each(PROCESS_ZONES)(
    'reads the wall clock in Asia/Kolkata whatever the process zone (%s)',
    (zone) => {
      process.env.TZ = zone;
      delete process.env.BUSINESS_TIME_ZONE;
      delete process.env.PRINT_TIME_ZONE;
      expect(businessTimeZone()).toBe('Asia/Kolkata');
      expect(businessWallClock(AFTER_MIDNIGHT_IST)).toEqual({
        date: '2026-12-01',
        time: '00:53:45.678',
      });
      expect(businessToday(AFTER_MIDNIGHT_IST)).toBe('2026-12-01');
      // A `date` column stores the UTC parts: the calendar day is midnight UTC.
      expect(businessDate(AFTER_MIDNIGHT_IST).toISOString()).toBe('2026-12-01T00:00:00.000Z');
      // A `timestamp without time zone` column stores the UTC parts: they are the shop's wall clock.
      expect(businessNow(AFTER_MIDNIGHT_IST).toISOString()).toBe('2026-12-01T00:53:45.678Z');
    },
  );

  it('turns the day at midnight in India, not at midnight UTC', () => {
    expect(businessToday(new Date('2026-11-30T18:29:59.999Z'))).toBe('2026-11-30');
    expect(businessToday(new Date('2026-11-30T18:30:00.000Z'))).toBe('2026-12-01');
    expect(businessWallClock(new Date('2026-11-30T18:30:00.000Z')).time).toBe('00:00:00.000');
    // The UTC day is still 30 November until 05:30 in India.
    expect(businessToday(new Date('2026-12-01T00:00:00.000Z'))).toBe('2026-12-01');
    expect(businessWallClock(new Date('2026-12-01T00:00:00.000Z')).time).toBe('05:30:00.000');
  });

  it('defaults to the current instant', () => {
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
    });
    delete process.env.BUSINESS_TIME_ZONE;
    expect(businessTimeZone()).toBe('Asia/Kathmandu');
    // Nepal Time is UTC+05:45.
    expect(businessNow(AFTER_MIDNIGHT_IST).toISOString()).toBe('2026-12-01T01:08:45.678Z');
    delete process.env.PRINT_TIME_ZONE;
    expect(businessTimeZone()).toBe(DEFAULT_BUSINESS_TIME_ZONE);
  });

  it('ignores a zone the runtime does not know and keeps India Standard Time', () => {
    process.env.BUSINESS_TIME_ZONE = 'Mars/Olympus';
    process.env.PRINT_TIME_ZONE = 'UTC+5:30';
    expect(businessTimeZone()).toBe('Asia/Kolkata');
    expect(businessToday(AFTER_MIDNIGHT_IST)).toBe('2026-12-01');
  });

  it('refuses an invalid instant', () => {
    expect(() => businessWallClock(new Date(Number.NaN))).toThrow(RangeError);
  });
});
