import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextHiddenVoucherNoTx, voucherTimestamp } from '../src/modules/vouchers/lifecycle.js';

const date = new Date('2026-07-27T00:00:00.000Z');
// Each zone with the offset `getTimezoneOffset()` must report once it is in effect (minutes west of UTC); Node
// re-reads TZ when it changes, so a case asserts the zone really took hold, not only that the string was set.
const ZONES = [
  ['UTC', 0],
  ['Asia/Kolkata', -330],
  ['America/New_York', 300],
] as const;
const offsetInEffect = () => new Date('2026-01-01T00:00:00Z').getTimezoneOffset();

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
  vi.useRealTimers();
  restore('TZ');
  restore('BUSINESS_TIME_ZONE');
  restore('PRINT_TIME_ZONE');
});

/**
 * VCH_TIME is "<voucher date> <wall clock>" (TR_SALE.cs:15331): Now at the first save (TR_SALE.cs:14013, :15054) and
 * the saved time on a reopened voucher (TR_SALE.cs:14242). The driver adapter stores a Date's UTC parts in a
 * `timestamp without time zone`, so the result's UTC parts must be that wall clock in every process zone (B37, B41).
 * The business clock is read through Intl with an explicit zone, so the result is independent of the process zone and
 * of BUSINESS_TIME_ZONE/PRINT_TIME_ZONE; each case asserts the process zone it set is actually in effect.
 */
describe('voucher lifecycle primitives', () => {
  it.each(ZONES)(
    'keeps a persisted wall clock on the voucher date (process zone %s)',
    (zone, offset) => {
      process.env.TZ = zone;
      delete process.env.BUSINESS_TIME_ZONE;
      delete process.env.PRINT_TIME_ZONE;
      expect(offsetInEffect()).toBe(offset);
      expect(voucherTimestamp(date, '09:08:07.123')).toEqual(new Date('2026-07-27T09:08:07.123Z'));
      // to_char(...,'HH24:MI:SS.MS') always has three digits; a bare clock or a longer fraction is normalised.
      expect(voucherTimestamp(date, '09:08:07')).toEqual(new Date('2026-07-27T09:08:07.000Z'));
      expect(voucherTimestamp(date, '00:08:07.123456')).toEqual(
        new Date('2026-07-27T00:08:07.123Z'),
      );
    },
  );

  it.each(ZONES)(
    'preserves the stored wall clock of a Date read back from VCH_TIME (process zone %s)',
    (zone, offset) => {
      process.env.TZ = zone;
      expect(offsetInEffect()).toBe(offset);
      expect(voucherTimestamp(date, new Date('2021-02-03T04:05:06.789Z'))).toEqual(
        new Date('2026-07-27T04:05:06.789Z'),
      );
    },
  );

  it('uses the business wall clock (Asia/Kolkata) when the prior value is missing', () => {
    delete process.env.BUSINESS_TIME_ZONE;
    delete process.env.PRINT_TIME_ZONE;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-02T13:14:15.678Z'));
    // 13:14:15.678 UTC is 18:44:15.678 in India (UTC+05:30, no daylight saving).
    expect(voucherTimestamp(date)).toEqual(new Date('2026-07-27T18:44:15.678Z'));
  });

  it.each(ZONES)(
    'B37/B41: a voucher dated 1 December and saved at 00:53 IST keeps 1 December (process zone %s)',
    (zone, offset) => {
      process.env.TZ = zone;
      delete process.env.BUSINESS_TIME_ZONE;
      delete process.env.PRINT_TIME_ZONE;
      expect(offsetInEffect()).toBe(offset);
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-30T19:23:45.678Z'));
      // The screen sends 2026-12-01; the API reads it as the calendar day (midnight UTC).
      expect(voucherTimestamp(new Date('2026-12-01')).toISOString()).toBe(
        '2026-12-01T00:53:45.678Z',
      );
    },
  );

  it('formats the next hidden voucher number to five digits', async () => {
    const tx = {
      $executeRawUnsafe: vi.fn().mockResolvedValue(undefined),
      $queryRawUnsafe: vi.fn().mockResolvedValue([{ max_no: 41 }]),
    };
    const result = await nextHiddenVoucherNoTx(tx, {
      tenantId: 'tenant',
      coCode: '01',
      lcCode: '02',
      coBook: 'MLT',
    });

    expect(result).toBe('00042');
    expect(tx.$executeRawUnsafe).toHaveBeenCalledWith(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      'melting-temp|tenant|01|02|MLT',
    );
    expect(tx.$queryRawUnsafe.mock.calls[0]?.slice(1)).toEqual(['tenant', '01', '02', 'MLT']);
    expect(tx.$queryRawUnsafe.mock.calls[0]?.[0]).not.toContain('CO_YEAR');
  });
});
