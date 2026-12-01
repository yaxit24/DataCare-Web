/**
 * The business clock (B37, B41): one "now" for every voucher date, VCH_TIME, ENTRY_TIME and audit stamp.
 *
 * The desktop runs on the shop's PC and stamps that PC's wall clock. The voucher date defaults to today
 * (`DC_Main.MsSysDate = Now`, MS_OPNCOMP.cs:1366, MDI_FORM.cs:11138; TR_SALE.cs:14012); VCH_TIME is
 * "<voucher date> <HH:mm:ss of Now>" (TR_SALE.cs:14013, :15054, :15331); AC_DATA.ENTRY_TIME and MAIN_STOCK.ENTRY_TIME
 * copy VCH_TIME (Ac_Ledr.cs:64, Ac_Stock.cs:28); DELETE_DATA and USER_DATA stamp Now (TR_SALE.cs:16320,
 * TR_SALE_RTN.cs:13541). A web server runs in UTC, so the shop's wall clock is read in the business time zone:
 * `BUSINESS_TIME_ZONE` (an IANA zone), else `PRINT_TIME_ZONE`, else Asia/Kolkata, whatever the process zone is. A
 * configured zone the runtime does not know refuses start-up (ops/runtimeConfig.ts) and throws here; it never falls
 * back silently to another zone.
 *
 * Storage: the PostgreSQL driver adapter writes a JavaScript Date into a `date` or `timestamp without time zone`
 * column from its UTC parts and reads it back the same way (`@prisma/adapter-pg` formatDate / formatDateTime), for
 * model writes and raw queries alike. So a calendar day is the Date at midnight UTC (`new Date('2026-12-01')`), and a
 * wall-clock time is the Date whose UTC parts are that clock. The helpers below return Dates in exactly that form;
 * never build one from local parts (`new Date(y, m, d)`, `getHours()`, an ISO text without `Z`). Their `instant`
 * argument is a real moment (default: now); a Date they returned is a wall clock, not a moment, so never pass it back.
 */
export const DEFAULT_BUSINESS_TIME_ZONE = 'Asia/Kolkata';

/** The variables that set the business time zone, in the order they are read. */
const ZONE_VARIABLES = ['BUSINESS_TIME_ZONE', 'PRINT_TIME_ZONE'] as const;

type Environment = Record<string, string | undefined>;

export class BusinessTimeZoneError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = 'BusinessTimeZoneError';
  }
}

export interface BusinessWallClock {
  /** The calendar day, `YYYY-MM-DD`. */
  readonly date: string;
  /** The time of day, `HH:mm:ss.SSS` (24-hour). */
  readonly time: string;
  /** The time of day to the second, `HH:mm:ss` (24-hour): the desktop's `Format(Now, "HH:mm:ss")`. */
  readonly seconds: string;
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

/** Every configured zone variable whose value the runtime does not know; empty when the configuration is usable. */
export function businessTimeZoneProblems(environment: Environment = process.env): string[] {
  const problems: string[] = [];
  for (const name of ZONE_VARIABLES) {
    const zone = environment[name]?.trim();
    if (zone && !formatterFor(zone))
      problems.push(`${name} must be an IANA time zone the runtime knows (got ${zone})`);
  }
  return problems;
}

/**
 * The IANA zone the shop's clock runs in: BUSINESS_TIME_ZONE, else PRINT_TIME_ZONE, else Asia/Kolkata. An unknown
 * configured zone throws instead of being skipped; start-up refuses it first (ops/runtimeConfig.ts).
 */
export function businessTimeZone(environment: Environment = process.env): string {
  const problems = businessTimeZoneProblems(environment);
  if (problems.length) throw new BusinessTimeZoneError(problems.join('; '));
  for (const name of ZONE_VARIABLES) {
    const zone = environment[name]?.trim();
    if (zone) return zone;
  }
  return DEFAULT_BUSINESS_TIME_ZONE;
}

/** The shop's calendar day and time of day at `instant`. */
export function businessWallClock(
  instant: Date = new Date(),
  zone: string = businessTimeZone(),
): BusinessWallClock {
  if (Number.isNaN(instant.getTime())) throw new RangeError('invalid date');
  const formatter = formatterFor(zone);
  if (!formatter) throw new BusinessTimeZoneError(`unknown business time zone ${zone}`);
  const part: Record<string, string> = {};
  for (const { type, value } of formatter.formatToParts(instant)) part[type] = value;
  // Zone offsets are whole minutes, so the milliseconds are the instant's own.
  const ms = String(instant.getUTCMilliseconds()).padStart(3, '0');
  const seconds = `${part.hour}:${part.minute}:${part.second}`;
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${seconds}.${ms}`, seconds };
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
 * The calendar day a voucher is dated: a typed `YYYY-MM-DD` is that day at midnight UTC (what a `date` column
 * stores); a Date is copied; no date is today in the shop (`MsSysDate`, MS_OPNCOMP.cs:1366). Other text is read as
 * `new Date(text)` reads it, so a writer that refuses an invalid date still sees one.
 */
export function voucherDate(value?: string | Date | null): Date {
  if (value == null || value === '') return businessDate();
  if (value instanceof Date) return new Date(value.getTime());
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(`${text}T00:00:00.000Z`);
  return new Date(text);
}

/**
 * Now in the shop as a wall-clock timestamp (its UTC parts are the shop's clock): DELETE_DATE / DELETE_TIME,
 * USER_DATA.ENTRY_TIME and the like. Written to a `date` column it stores the shop's day.
 */
export function businessNow(instant: Date = new Date()): Date {
  const clock = businessWallClock(instant);
  return new Date(`${clock.date}T${clock.time}Z`);
}
