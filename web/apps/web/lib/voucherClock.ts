/**
 * The Day box of a desktop voucher header (`mDay`, TR_CASH.cs:1282, :1365-1372; the Contra and Fine Jv forms have the same
 * pair, TR_CONTRA.cs:1126-1143). The Time box is the server's clock (`GET /receipts/entry-state`), so this file holds only
 * the weekday.
 */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * `mDay`: `Format(date, "dddd")`, the weekday of the voucher date in full (TR_CASH.cs:2625, :2762). Blank while the date box
 * holds no date, or one that is not a day of the calendar. It is read from the calendar day itself, so it is the same in
 * every time zone.
 *
 * The desktop fills mDay when the form is cleared or a voucher is shown and does not refresh it when the date is typed over;
 * the web reads it from the date box, so it never shows the weekday of another date (desktop-adaptations.md).
 */
export function weekdayOf(iso: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!parts) return '';
  const [year, month, day] = [Number(parts[1]), Number(parts[2]), Number(parts[3])] as const;
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? WEEKDAYS[date.getUTCDay()]! : '';
}
