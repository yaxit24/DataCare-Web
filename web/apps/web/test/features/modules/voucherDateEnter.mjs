import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { switchYear } from '../harness.mjs';
import { as, DATE_OUTSIDE_YEAR_MESSAGE } from './contraEntryShared.mjs';
import { salesScreen } from './salesInvoice.mjs';

/** Every Lite screen that is saved under a voucher date of its own. */
const SCREENS = [
  ...['sales', 'purchase', 'wholesale-sale', 'sale-return', 'purchase-return', 'sales-order'],
  ...['order-cancel', 'receipt', 'payment', 'contra', 'fine-jv', 'tour', 'tour-return'],
  ...['stock-adjust', 'tag-cancel', 'tag-opening', 'daily-rate'],
];
const MASK = '__/__/____';
const dateBox = (page) =>
  page
    .locator(`main input[placeholder="${MASK}"]`)
    .and(page.getByLabel(/^(vch |voucher |order )?date$/i))
    .first();

/**
 * B352: Enter on an emptied date box fills in today's day and month with the year of the open financial year and goes on
 * (DC_Main.SetDate case 1, DC_Main.cs:1561-1600, from mVchDate_KeyDown), so an empty date meets the save only when the
 * box is left without Enter.
 */
export const enterFillsToday = async (ctx) => {
  const { page } = await ctx.session();
  const today = businessToday().split('-').reverse().join('/');
  const seen = {};
  for (const screen of SCREENS) {
    await page.goto(`/txn/${screen}`);
    const date = dateBox(page);
    await date.waitFor();
    for (let i = 0; i < 50 && (await date.inputValue()) !== today; i++)
      await page.waitForTimeout(100);
    // A form is locked while it loads (Sales Order).
    await page.waitForFunction((el) => !el.matches(':disabled'), await date.elementHandle());
    await date.focus();
    await date.selectText();
    await page.keyboard.press('Delete');
    const emptied = await date.inputValue();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const left = await date.evaluate((el) => el !== document.activeElement);
    seen[screen] = [emptied, await date.inputValue(), left];
  }
  const expected = Object.fromEntries(SCREENS.map((screen) => [screen, [MASK, today, true]]));
  assert.deepEqual(seen, expected);
  return { observation: JSON.stringify(seen), expected };
};

/**
 * U492: in a year that is over, a new voucher proposes today, as the desktop (MDI_FORM.cs:11138, TR_SALE.cs:14012), and
 * Save refuses it (TR_SALE.cs:15060): on 1 April the clerk still signed in to the old year sees that the year must be
 * changed, and no bill gets a date of 31 March by itself. The day's reports write nothing and open on the last day of that
 * year (decided by the Mac, 1 Jan 2027).
 */
export const oldYearKeepsToday = async (ctx) => {
  const { page } = await ctx.session(as(USERS.admin.user, 'old-year'));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/dashboard');
  await switchYear(page, '2024-2025');
  const last = '31/03/2025';
  const today = businessToday().split('-').reverse().join('/');
  const seen = {};
  // One reading gives the value and says whether the form is unlocked: Sales Order opens without a book and starts afresh when
  // the book arrives, and for that moment its locked box is empty.
  const settle = async (box, want) => {
    await box.waitFor();
    const read = () =>
      box.evaluate((el) => [el.value, el.checkVisibility() && !el.matches(':disabled')]);
    let [value, loaded] = await read();
    for (const end = Date.now() + 15_000; (!loaded || value !== want) && Date.now() < end;) {
      await page.waitForTimeout(100);
      [value, loaded] = await read();
    }
    return loaded ? value : `${value}, form not loaded`;
  };
  for (const screen of SCREENS) {
    await page.goto(`/txn/${screen}`);
    seen[screen] = await settle(dateBox(page), today);
  }
  const reports = ['sales-report', 'tag-stock', 'huid'];
  for (const report of reports) {
    await page.goto(`/reports/${report}`);
    const boxes = page.locator(`main input[placeholder="${MASK}"], main #ts-from, main #ts-to`);
    seen[report] = [await settle(boxes.nth(0), last), await settle(boxes.nth(1), last)].join(' - ');
    if (report === 'sales-report') await ctx.shot(page, 'sales-report-in-an-old-year-1366');
  }

  const written = async () =>
    (
      await ctx.rows(
        `SELECT (SELECT count(*)::int FROM "SL_DATA" WHERE tenant_id=$1) bills,
                (SELECT count(*)::int FROM "SL_DETL" WHERE tenant_id=$1) lines,
                (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1) ledger,
                (SELECT count(*)::int FROM "MAIN_STOCK" WHERE tenant_id=$1) stock`,
      )
    )[0];
  const before = await written();
  await salesScreen.openSales(page);
  await salesScreen.pickParty(page, PARTIES.local.code);
  await salesScreen.fillLine(page, 0, {
    ...{ item: ITEMS.gold.code, pcs: '1', gross: '10', net: '10', rate: '6000' },
  });
  seen.bill = await settle(dateBox(page), today);
  const answer = await salesScreen.save(page);
  seen.refusal = [answer.status(), (await answer.json()).message];
  await page.getByText(DATE_OUTSIDE_YEAR_MESSAGE).first().waitFor();
  await ctx.shot(page, 'sales-refused-in-an-old-year-1366');
  const after = await written();

  const expected = {
    ...Object.fromEntries(SCREENS.map((screen) => [screen, today])),
    ...Object.fromEntries(reports.map((report) => [report, `${last} - ${last}`])),
    bill: today,
    refusal: [400, DATE_OUTSIDE_YEAR_MESSAGE],
  };
  assert.deepEqual(seen, expected);
  assert.deepEqual(after, before, 'nothing written');
  return {
    observation: JSON.stringify(seen),
    expected,
    database: { before, after },
    downstream: { ledger: after.ledger, stock: after.stock },
  };
};
