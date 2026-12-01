/**
 * The clock boxes of a desktop voucher header: `mTime` and `mDay` (TR_CONTRA.cs:1126-1143; TR_CASH has the same pair,
 * :1282-1283). Contra Entry and Fine Jv Entry show them (U216).
 */

/**
 * `mTime`: CLEAR_DATA fills it with `Now` as "HH:mm:ss" (TR_CONTRA.cs:2368); a reopened voucher shows the clock it was
 * saved with (:2448-2449) and a save stamps VCH_TIME with the voucher date and this clock (:2801, :2869). The web server
 * stamps the saved time itself, with the business clock (desktop-adaptations.md, Business clock).
 */
export function voucherClock(now: Date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

/**
 * `mDay`: `Format(date, "dddd")`, the weekday of the voucher date in full (TR_CONTRA.cs:2369, :2448). Blank while the
 * date box holds no date.
 *
 * The desktop fills mDay when the form is cleared or a voucher is shown and does not refresh it when the date is typed
 * over; the web reads it from the date box, so it never shows the weekday of another date (desktop-adaptations.md).
 */
export function weekdayOf(iso: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { weekday: 'long' });
}
