import assert from 'node:assert/strict';
import { closePrintMenu } from './printMenu.mjs';

/**
 * PUR-288, TR_PURC.cs:13283-13318: each Old Gold / Old Silver purchase a save writes asks for its print, No first.
 * Enter is No; `yes` presses Y and returns the text of the print it opens.
 */
export async function answerOldPurchasePrint(
  page,
  { metal = 'Gold', times = 1, yes = false } = {},
) {
  let printed;
  for (let i = 0; i < times; i++) {
    const ask = page.getByRole('alertdialog', { name: `Old ${metal} Purchase Print... ?` });
    await ask.waitFor();
    const key = await ask.locator('span').last().innerText(); // (043/00001)
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'No', 'No first');
    if (yes) {
      const [popup] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('y')]);
      await popup.waitForURL(/\/api\/purchases\//); // opened blank, then pointed at the print
      await popup.waitForLoadState();
      printed = { key, text: await popup.locator('body').innerText() };
      await popup.close();
    } else await page.keyboard.press('Enter');
    await ask.filter({ hasText: key }).waitFor({ state: 'detached' });
  }
  await closePrintMenu(page); // then the bill's own Print Menu
  return printed;
}
