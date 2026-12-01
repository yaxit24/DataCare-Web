/**
 * The shop's calendar day for the feature cases: the business clock of the API under test (B37, B41; WP-X3).
 *
 * The API reads every "now" and "today" in the business time zone, BUSINESS_TIME_ZONE, else PRINT_TIME_ZONE, else
 * Asia/Kolkata, whatever zone its process runs in (web/apps/api/src/modules/shared/businessClock.ts). The harness
 * runs the browser in that zone, as the shop's PC is, and keeps the processes in UTC (scripts/parity-test-env.mjs
 * sets TZ=UTC), as a production server is. So the process's own day, `new Date()` read with local getters or with
 * `toISOString()`, is not today in the shop: from 00:00 to 05:30 in India it is still yesterday. A case that
 * compares that day with a screen's default or the API's default fails in those hours (CI on 2 Dec 2026 at 00:22
 * IST: Tag Stock read Stock up to the UTC day and lost a Sales Return the API had dated the shop's day; Purchase Rpt's
 * default range, the shop's day, missed the purchases the screens had dated the UTC day).
 *
 * Read the day here. The harness checks at start-up that this clock and the API's agree, and
 * web/apps/web/test/featureBusinessClock.test.mjs keeps other clock reads out of the feature sources.
 */
export const DEFAULT_BUSINESS_TIME_ZONE = 'Asia/Kolkata';

/** The variables that set the business time zone, in the order the API reads them. */
const ZONE_VARIABLES = ['BUSINESS_TIME_ZONE', 'PRINT_TIME_ZONE'];

/** The IANA zone the shop's clock runs in, read as the API reads it; the process zone (TZ) plays no part. */
export function businessTimeZone(environment = process.env) {
  for (const name of ZONE_VARIABLES) {
    const zone = environment[name]?.trim();
    if (zone) return zone;
  }
  return DEFAULT_BUSINESS_TIME_ZONE;
}

/** Today in the shop at `instant` (default: now), `YYYY-MM-DD`. */
export function businessToday(instant = new Date(), zone = businessTimeZone()) {
  if (Number.isNaN(instant.getTime())) throw new RangeError('invalid date');
  const part = {};
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  for (const { type, value } of formatter.formatToParts(instant)) part[type] = value;
  return `${part.year}-${part.month}-${part.day}`;
}

/** The first calendar year of the April-to-March fiscal year that `day` (`YYYY-MM-DD`) falls in. */
export function fiscalYearStart(day = businessToday()) {
  const [year, month] = day.split('-').map(Number);
  return month >= 4 ? year : year - 1;
}

/** `day` (`YYYY-MM-DD`) moved by `days` calendar days. */
export function addDays(day, days) {
  const moved = new Date(`${day}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` as the desktop's dd/MM/yyyy date mask shows it. */
export const dmy = (day) => day.split('-').reverse().join('/');
