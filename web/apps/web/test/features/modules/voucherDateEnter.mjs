import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';

/** Every Lite screen that is saved under a voucher date of its own. */
const SCREENS = [
  ...['sales', 'purchase', 'wholesale-sale', 'sale-return', 'purchase-return', 'sales-order'],
  ...['order-cancel', 'receipt', 'payment', 'contra', 'fine-jv', 'tour', 'tour-return'],
  ...['stock-adjust', 'tag-cancel', 'tag-opening', 'daily-rate'],
];
const MASK = '__/__/____';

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
    const date = page
      .locator(`main input[placeholder="${MASK}"]`)
      .and(page.getByLabel(/^(vch |voucher |order )?date$/i))
      .first();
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
