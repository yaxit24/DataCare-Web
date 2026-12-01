/**
 * The business clock (B37, B41): one "now" for every voucher date, VCH_TIME, ENTRY_TIME and audit stamp.
 *
 * The desktop runs on the shop's PC and stamps that PC's wall clock. The voucher date defaults to today
 * (`DC_Main.MsSysDate = Now`, MS_OPNCOMP.cs:1366, MDI_FORM.cs:11138; TR_SALE.cs:14012); VCH_TIME is
 * "<voucher date> <HH:mm:ss of Now>" (TR_SALE.cs:14013, :15054, :15331); AC_DATA.ENTRY_TIME and MAIN_STOCK.ENTRY_TIME
 * copy VCH_TIME (Ac_Ledr.cs:64, Ac_Stock.cs:28); DELETE_DATA and USER_DATA stamp Now (TR_SALE.cs:16320,
 * TR_SALE_RTN.cs:13541). A web server runs in UTC, so the shop's wall clock is read in the business time zone:
 * `BUSINESS_TIME_ZONE` (an IANA zone), else `PRINT_TIME_ZONE`, else Asia/Kolkata, whatever the process zone is.
 *
 * Storage: the PostgreSQL driver adapter writes a JavaScript Date into a `date` or `timestamp without time zone`
 * column from its UTC parts and reads it back the same way (`@prisma/adapter-pg` formatDate / formatDateTime), for
 * model writes and raw queries alike. So a calendar day is the Date at midnight UTC (`new Date('2026-12-01')`), and a
 * wall-clock time is the Date whose UTC parts are that clock. The helpers below return Dates in exactly that form;
 * never build one from local parts (`new Date(y, m, d)`, `getHours()`, an ISO text without `Z`). Their `instant`
 * argument is a real moment (default: now); a Date they returned is a wall clock, not a moment, so never pass it back.
 */
export const DEFAULT_BUSINESS_TIME_ZONE = 'Asia/Kolkata';

export interface BusinessWallClock {
  /** The calendar day, `YYYY-MM-DD`. */
  readonly date: string;
  /** The time of day, `HH:mm:ss.SSS` (24-hour). */
  readonly time: string;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat | undefined {
  const cached = formatters.get(zone);
  if (cached) return cached;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return undefined;
  }
  formatters.set(zone, formatter);
  return formatter;
}

/** The IANA zone the shop's clock runs in. A zone the runtime does not know is skipped, never guessed at. */
export function businessTimeZone(
  environment: Record<string, string | undefined> = process.env,
): string {
  for (const configured of [environment.BUSINESS_TIME_ZONE, environment.PRINT_TIME_ZONE]) {
    const zone = configured?.trim();
    if (zone && formatterFor(zone)) return zone;
  }
  return DEFAULT_BUSINESS_TIME_ZONE;
}

/** The shop's calendar day and time of day at `instant`. */
export function businessWallClock(
  instant: Date = new Date(),
  zone: string = businessTimeZone(),
): BusinessWallClock {
  if (Number.isNaN(instant.getTime())) throw new RangeError('invalid date');
  const formatter = formatterFor(zone) ?? formatterFor(DEFAULT_BUSINESS_TIME_ZONE)!;
  const part: Record<string, string> = {};
  for (const { type, value } of formatter.formatToParts(instant)) part[type] = value;
  // Zone offsets are whole minutes, so the milliseconds are the instant's own.
  const ms = String(instant.getUTCMilliseconds()).padStart(3, '0');
  return {
    date: `${part.year}-${part.month}-${part.day}`,
    time: `${part.hour}:${part.minute}:${part.second}.${ms}`,
  };
}

/** Today in the shop, `YYYY-MM-DD`: the desktop's MsSysDate. */
export function businessToday(instant: Date = new Date()): string {
  return businessWallClock(instant).date;
}

/** Today in the shop as a calendar date (midnight UTC): the voucher date when a request carries none. */
export function businessDate(instant: Date = new Date()): Date {
  return new Date(`${businessToday(instant)}T00:00:00.000Z`);
}

/**
 * Now in the shop as a wall-clock timestamp (its UTC parts are the shop's clock): DELETE_DATE / DELETE_TIME,
 * USER_DATA.ENTRY_TIME and the like. Written to a `date` column it stores the shop's day.
 */
export function businessNow(instant: Date = new Date()): Date {
  const clock = businessWallClock(instant);
  return new Date(`${clock.date}T${clock.time}Z`);
}
