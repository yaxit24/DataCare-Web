/**
 * The operator's calendar day as `yyyy-mm-dd`.
 *
 * `toISOString().slice(0, 10)` on the current time is the UTC day: between 00:00 and 05:30 in India it is still
 * yesterday, so a voucher opened after midnight defaulted to the previous date (found in the 2026-10-26 E2E run,
 * 02:07 IST, when new vouchers defaulted to 26 October). The desktop fills its date masks from the workstation's
 * local `DateAndTime.Today`. Use this for every "today" default.
 */
export function todayLocal(now: Date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The open year's first and last day (YEAR_MAST), as `/me` names them. */
export interface OpenYear {
  opening: string;
  closing: string;
}
let openYear: OpenYear | null = null;
/** The page frame (app/(app)/layout.tsx) tells it with the session, before any screen is shown. */
export function setOpenYear(year: OpenYear | null | undefined): void {
  openYear = year ?? null;
}

/**
 * The day a report opens with: today, or the nearest day of the open year when today is outside it (U492, a web change
 * decided by the Mac, 1 Jan 2027). Not for a voucher: it proposes today in every year, as the desktop (MDI_FORM.cs:11138,
 * TR_SALE.cs:14012), and the save refuses a date outside the year (:15060), so the clerk sees that the year must be changed.
 */
export function openingDay(now: Date = new Date()): string {
  const today = todayLocal(now);
  if (!openYear) return today;
  if (today < openYear.opening) return openYear.opening;
  return today > openYear.closing ? openYear.closing : today;
}

/** The first day of the operator's current month as `yyyy-mm-dd`. */
export function monthStartLocal(now: Date = new Date()): string {
  return todayLocal(new Date(now.getFullYear(), now.getMonth(), 1));
}
