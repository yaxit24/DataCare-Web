import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import { switchYear } from '../harness.mjs';
import { as } from './contraEntryShared.mjs';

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
 * U492: in a year that is over, a new voucher and the day's reports open on the year's last day, not on today: today is
 * outside the year and the save refuses it (TR_SALE.cs:15060). The desktop proposes today (MDI_FORM.cs:11138,
 * TR_SALE.cs:14012); decided by the Mac as a comfort of the web, 1 Jan 2027. Daily Rate keeps the day itself.
 */
export const oldYearOpensOnItsLastDay = async (ctx) => {
  const { page } = await ctx.session(as(USERS.admin.user, 'old-year'));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/dashboard');
  await switchYear(page, '2024-2025');
  const last = '31/03/2025';
  const seen = {};
  const settle = async (box) => {
    await box.waitFor();
    for (let i = 0; i < 30 && (await box.inputValue()) !== last; i++)
      await page.waitForTimeout(100);
    return box.inputValue();
  };
  const screens = SCREENS.filter((screen) => screen !== 'daily-rate');
  for (const screen of screens) {
    await page.goto(`/txn/${screen}`);
    seen[screen] = await settle(dateBox(page));
    if (screen === 'sales') await ctx.shot(page, 'sales-in-an-old-year-1366');
  }
  const reports = ['sales-report', 'tag-stock', 'huid'];
  for (const report of reports) {
    await page.goto(`/reports/${report}`);
    const boxes = page.locator(`main input[placeholder="${MASK}"], main #ts-from, main #ts-to`);
    seen[report] = [await settle(boxes.nth(0)), await settle(boxes.nth(1))].join(' - ');
    if (report === 'sales-report') await ctx.shot(page, 'sales-report-in-an-old-year-1366');
  }
  const expected = Object.fromEntries([
    ...screens.map((screen) => [screen, last]),
    ...reports.map((report) => [report, `${last} - ${last}`]),
  ]);
  assert.deepEqual(seen, expected);
  return { observation: JSON.stringify(seen), expected };
};
