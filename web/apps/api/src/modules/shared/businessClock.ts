/**
 * Business clock (B37, B41). The desktop stamps vouchers with the PC's wall-clock `Now` (TR_SALE.cs:15331); a
 * server runs in UTC, so "now" and "today" are taken in the company's business time zone instead of the process zone.
 *
 * Convention used by every voucher writer: a business date or wall-clock time is a `Date` whose UTC components are
 * the date/time shown to the operator. That is how Prisma maps `timestamp without time zone` (it reads and writes
 * the UTC components), so the stored value never depends on the process time zone.
 */

export const DEFAULT_BUSINESS_TIME_ZONE = 'Asia/Kolkata';

/**
 * The company's business time zone: `BUSINESS_TIME_ZONE`, else the print zone `PRINT_TIME_ZONE` the reports already
 * honour (reportPdf.ts printTimeZone), else India Standard Time. An invalid zone falls back to the default.
 */
export function businessTimeZone(): string {
  const configured =
    process.env.BUSINESS_TIME_ZONE?.trim() || process.env.PRINT_TIME_ZONE?.trim() || '';
  if (!configured) return DEFAULT_BUSINESS_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: configured });
    return configured;
  } catch {
    return DEFAULT_BUSINESS_TIME_ZONE;
  }
}

/** The wall clock of `now` in the business zone, as a Date whose UTC components carry that wall clock. */
export function businessWallClock(now: Date = new Date(), timeZone = businessTimeZone()): Date {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);
  const part = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return new Date(
    Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
      part('second'),
      now.getUTCMilliseconds(),
    ),
  );
}

/** Today's business date as UTC midnight (same shape as `new Date('YYYY-MM-DD')`). */
export function businessToday(now: Date = new Date(), timeZone = businessTimeZone()): Date {
  const wall = businessWallClock(now, timeZone);
  return new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate()));
}

/** Today's business date as `YYYY-MM-DD`: the default "to date" of reports and screens (desktop `Date.Today`). */
export function businessTodayIso(now: Date = new Date(), timeZone = businessTimeZone()): string {
  return businessToday(now, timeZone).toISOString().slice(0, 10);
}

/**
 * The voucher date a request asks for, or today's business date when it asks for none. Replaces
 * `value ? new Date(value) : new Date()`, whose fallback is an instant whose UTC day is wrong between
 * midnight and 05:30 IST.
 */
export function voucherDateOrToday(value?: string | Date | null, now: Date = new Date()): Date {
  return value ? new Date(value) : businessToday(now);
}
