import assert from 'node:assert/strict';

/** The Print Menu a save opens over the cleared form (MS_PRINT; TR_SALE.cs:16079, TR_SALE_ORD.cs:9640). */
export const printMenu = (page) => page.getByRole('dialog', { name: 'Print Menu', exact: true });

/**
 * Exit closes it without a print, so a case that goes on with the screen starts from the cleared form. `saved` is the
 * save's answer: read now, for a form a report opened leaves the page and takes the answer with it.
 */
export async function closePrintMenu(page, saved) {
  await saved?.body().catch(() => null);
  const menu = printMenu(page);
  // "Old Gold Purchase Print... ?" comes first; its answer closes the menu (oldPurchasePrint.mjs).
  const question = page.getByRole('alertdialog');
  try {
    await menu.or(question).first().waitFor({ timeout: 5000 });
  } catch {
    return; // a user without the print right gets none
  }
  if (await question.count()) return;
  await leavePrintMenuByEnter(page);
}

/** A question that starts on No (MsgBoxStyle 260, 292): Enter answers No, and Yes is pressed. */
export async function answerNoFirst(page, text, yes) {
  const question = page.getByRole('alertdialog', { name: text });
  await question.waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent === 'No', null, {
    timeout: 5000,
  });
  if (yes) await question.getByRole('button', { name: 'Yes', exact: true }).click();
  else await page.keyboard.press('Enter');
  await question.waitFor({ state: 'detached' });
}

/**
 * O2: MS_PRINT is a window in the centre of the screen (StartPosition CenterScreen) over a form the mouse does not reach
 * until it closes (`ShowDialog`).
 */
async function centredOverForm(page) {
  const seen = await printMenu(page).evaluate((menu) => {
    const box = menu.getBoundingClientRect();
    const reached = document.elementFromPoint(4, innerHeight / 2);
    return {
      across: Math.abs(box.left + box.width / 2 - document.documentElement.clientWidth / 2) <= 2,
      down: Math.abs(box.top + box.height / 2 - innerHeight / 2) <= 2,
      covers:
        !menu.contains(reached) && Boolean(reached?.contains(menu)) && reached !== document.body,
    };
  });
  assert.deepEqual(seen, { across: true, down: true, covers: true });
}

/** B446: what a print opened is seen at once: its top edge and its bottom edge (or a point `down` px lower) lie on top. */
export async function assertInSight(locator, down) {
  const seen = await locator.evaluate((element, height) => {
    const box = element.getBoundingClientRect();
    const at = (y) => element.contains(document.elementFromPoint(box.left + box.width / 2, y));
    return { top: at(box.top + 4), bottom: at(height ? box.top + height : box.bottom - 4) };
  }, down);
  assert.deepEqual(seen, { top: true, bottom: true }, 'the print is out of sight');
}

/** The menu starts on Exit (MS_PRINT.cs:398-411 with the installed PRINT_FORM_BTN = E): Enter closes it without a print. */
export async function leavePrintMenuByEnter(page) {
  const menu = printMenu(page);
  await menu.waitFor();
  assert.deepEqual(await menu.getByRole('button').allTextContents(), ['View', 'Print', 'Exit']);
  await page.waitForFunction(() => document.activeElement?.textContent === 'Exit', null, {
    timeout: 5000,
  });
  await centredOverForm(page);
  const windows = page.context().pages().length;
  await page.keyboard.press('Enter');
  await menu.waitFor({ state: 'detached' });
  assert.equal(page.context().pages().length, windows, 'Enter opened a print');
}

/**
 * Z11 (G347): Tab walks MS_PRINT's TabIndex order, Exit 0, Print 1, View 2, Original 3, Duplicate 4, Triplicate 5
 * (MS_PRINT.cs:282-341), and wraps inside the window; Shift+Tab walks it back. Starts and ends on Exit.
 */
export async function printMenuTabWalk(page) {
  const menu = printMenu(page);
  await menu.waitFor();
  const stop = () => page.evaluate(() => document.activeElement?.getAttribute('data-print-stop'));
  const forward = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    forward.push(await stop());
  }
  const back = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Shift+Tab');
    back.push(await stop());
  }
  return { forward: forward.join(''), back: back.join('') };
}

/** The cursor is in the number box again after the menu (CLEAR_DATA: TR_SALE.cs:14069, TR_SALE_ORD.cs:8521). */
export const cursorInNumber = (page) =>
  page.waitForFunction(() => document.activeElement?.hasAttribute('data-initial-focus'), null, {
    timeout: 5000,
  });

/** The menu's Print, for the report a form shows in the page. */
export async function printFromMenu(page) {
  const menu = printMenu(page);
  await menu.waitFor();
  await menu.getByRole('button', { name: 'Print', exact: true }).click();
  await menu.waitFor({ state: 'detached' });
}

/** The menu's Print, for the report a form opens in its own window: its address and its HTML. */
export async function printedFromMenu(page) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), printFromMenu(page)]);
  await popup.waitForURL((url) => url.pathname.startsWith('/api/')); // opened blank, then pointed at the print
  const url = popup.url();
  const html = await (await page.request.get(url)).text();
  await popup.close();
  return { url, html };
}
