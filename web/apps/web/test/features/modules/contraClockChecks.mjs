import { businessTimeZone } from '../fixtures/businessClock.mjs';

/**
 * What the browser cases of Contra Entry and Fine Jv Entry share about the header's Time box (`mTime`, TR_CONTRA.cs:2367-2368):
 * the box shows the clock the server issued for the blank form, and the save stores that clock (:2800-2801, :2869).
 * The cases read no clock of their own: the shop's now comes from the database in the business zone
 * (fixtures/businessClock.mjs), and every other reading is the screen's.
 */

const secondsOf = (clock) => {
  const [h = 0, m = 0, s = 0] = clock.split(':').map(Number);
  return h * 3600 + m * 60 + s;
};

/** The seconds between two readings of the shop's clock, the short way round midnight. */
export const clockGap = (a, b) => {
  const apart = Math.abs(secondsOf(a) - secondsOf(b));
  return Math.min(apart, 86_400 - apart);
};

/** The shop's clock now as the database reads it in the business zone, `HH:mm:ss`. */
export const shopClock = async (ctx) =>
  (
    await ctx.owner.$queryRawUnsafe(
      `SELECT to_char(now() AT TIME ZONE $1, 'HH24:MI:SS') t`,
      businessTimeZone(),
    )
  )[0].t;

const hasClock = (previous) => {
  const value = document.querySelector('[aria-label="Time"]')?.value ?? '';
  return /^\d\d:\d\d:\d\d$/.test(value) && value !== previous;
};

/** The Time box once the server has given the blank form its clock. */
export async function shownClock(page) {
  await page.waitForFunction(hasClock, '');
  return page.getByLabel('Time', { exact: true }).inputValue();
}

/** The Time box once it shows a clock other than `previous`: a blank form after a save asks the server again. */
export async function clockAfter(page, previous) {
  await page.waitForFunction(hasClock, previous);
  return page.getByLabel('Time', { exact: true }).inputValue();
}

/** The date and clock a saved voucher keeps: VCH_TIME on every CONTRA_DATA row and ENTRY_TIME on every ledger leg. */
export async function storedStamps(ctx, book, vchNo) {
  const read = async (table, column) =>
    (
      await ctx.rows(
        `SELECT DISTINCT to_char("${column}",'YYYY-MM-DD HH24:MI:SS') t FROM "${table}"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        book,
        vchNo,
      )
    ).map((row) => row.t);
  return {
    source: await read('CONTRA_DATA', 'VCH_TIME'),
    ledger: await read('AC_DATA', 'ENTRY_TIME'),
  };
}
