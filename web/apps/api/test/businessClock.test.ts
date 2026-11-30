import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  businessToday,
  businessWallClock,
  voucherDateOrToday,
} from '../src/modules/shared/businessClock.js';
import { voucherTimestamp } from '../src/modules/vouchers/lifecycle.js';

afterEach(() => {
  vi.useRealTimers();
  delete process.env.BUSINESS_TIME_ZONE;
});

// 00:53 IST on 1 Dec 2026 is 19:23 UTC on 30 Nov (business test of 1 Dec, B37).
const lateNight = new Date('2026-11-30T19:23:45.678Z');

describe('business clock (B37, B41)', () => {
  it('reads the wall clock in Asia/Kolkata whatever the process zone', () => {
    expect(businessWallClock(lateNight)).toEqual(new Date('2026-12-01T00:53:45.678Z'));
  });

  it('takes today in the business zone, not the UTC day', () => {
    expect(businessToday(lateNight)).toEqual(new Date('2026-12-01T00:00:00.000Z'));
    expect(voucherDateOrToday(undefined, lateNight)).toEqual(new Date('2026-12-01T00:00:00.000Z'));
    expect(voucherDateOrToday('2026-12-01', lateNight)).toEqual(
      new Date('2026-12-01T00:00:00.000Z'),
    );
  });

  it('honours BUSINESS_TIME_ZONE and ignores an invalid one', () => {
    process.env.BUSINESS_TIME_ZONE = 'America/New_York';
    expect(businessWallClock(lateNight)).toEqual(new Date('2026-11-30T14:23:45.678Z'));
    process.env.BUSINESS_TIME_ZONE = 'Not/AZone';
    expect(businessWallClock(lateNight)).toEqual(new Date('2026-12-01T00:53:45.678Z'));
  });

  it.each(['UTC', 'Asia/Kolkata', 'America/Los_Angeles'])(
    'stamps a typed date with the business wall clock when the process runs in %s',
    (zone) => {
      const original = process.env.TZ;
      process.env.TZ = zone;
      try {
        vi.useFakeTimers();
        vi.setSystemTime(lateNight);
        // The stored value is the wall clock the operator sees: 1 Dec 00:53 on the typed voucher date.
        expect(voucherTimestamp(new Date('2026-12-01'))).toEqual(
          new Date('2026-12-01T00:53:45.678Z'),
        );
        expect(voucherTimestamp(new Date('2026-12-01'), '09:08:07.123')).toEqual(
          new Date('2026-12-01T09:08:07.123Z'),
        );
      } finally {
        if (original === undefined) delete process.env.TZ;
        else process.env.TZ = original;
      }
    },
  );
});
