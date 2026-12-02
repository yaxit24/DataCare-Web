import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { entryVoucherTime } from '../src/modules/finance/cashBankEntryState.js';

/**
 * U204: the clock of a new Cash/Bank voucher. TR_CASH fills the Time box with `Now` as "HH:mm:ss" when the form clears
 * (CLEAR_DATA, TR_CASH.cs:2624) and Save writes `VCH_TIME = mVchDate.Text + " " + mTime.Text` (:3048): the voucher date with
 * the clock the form opened with. The writer takes the clock as `vchTime` and stores it that way; no clock leaves the
 * writer's own stamp.
 *
 * The shop's clock is the business time zone's (B37): Asia/Kolkata here, set explicitly, with the instant frozen. A Date
 * the writer stores is a wall clock in UTC parts (shared/businessClock.ts), so 10:15:20 on 15 June reads
 * 2026-06-15T10:15:20.000Z.
 */
describe('entryVoucherTime (U204)', () => {
  const was = process.env.BUSINESS_TIME_ZONE;
  beforeAll(() => {
    process.env.BUSINESS_TIME_ZONE = 'Asia/Kolkata';
  });
  afterAll(() => {
    if (was === undefined) delete process.env.BUSINESS_TIME_ZONE;
    else process.env.BUSINESS_TIME_ZONE = was;
  });
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  // 2026-06-15 10:30:00 in Kolkata (UTC+5:30).
  const now = new Date('2026-06-15T05:00:00.000Z');

  it('is the voucher date and the clock the form opened with', () => {
    expect(entryVoucherTime(day('2026-06-10'), '10:15:20', now)?.toISOString()).toBe(
      '2026-06-10T10:15:20.000Z',
    );
    // A backdated voucher takes any clock of the day, even one later than the shop's clock now.
    expect(entryVoucherTime(day('2026-06-10'), '23:59:59', now)?.toISOString()).toBe(
      '2026-06-10T23:59:59.000Z',
    );
  });

  it("keeps a clock that is not ahead of the shop's now on the shop's today", () => {
    expect(entryVoucherTime(day('2026-06-15'), '09:05:00', now)?.toISOString()).toBe(
      '2026-06-15T09:05:00.000Z',
    );
    expect(entryVoucherTime(day('2026-06-15'), '10:30:00', now)?.toISOString()).toBe(
      '2026-06-15T10:30:00.000Z',
    );
  });

  it("is the shop's now when the clock is ahead of it on the shop's today (the PC clock is never ahead of the save)", () => {
    expect(entryVoucherTime(day('2026-06-15'), '23:00:00', now)?.toISOString()).toBe(
      '2026-06-15T10:30:00.000Z',
    );
  });

  it('leaves the stamp to the writer when the client sends no clock', () => {
    for (const none of [undefined, null, ''])
      expect(entryVoucherTime(day('2026-06-15'), none, now)).toBeUndefined();
  });

  it('refuses a clock that is not HH:mm:ss', () => {
    for (const bad of ['24:00:00', '10:60:00', '10:15', '10:15:20.5', '1:2:3', 'noon', 1015, {}])
      expect(() => entryVoucherTime(day('2026-06-15'), bad, now), String(bad)).toThrow(
        /entry clock must be HH:mm:ss/,
      );
  });
});
