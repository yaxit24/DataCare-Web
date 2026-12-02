import assert from 'node:assert/strict';

/**
 * U132: the desktop shows each master's refusal as a modal MsgBox (MS_GROUP.cs:2094-2103, MS_ADD_MAST.cs:3867-3886,
 * MS_ITEM.cs:3603-3611, MS_EMP.cs:1372-1389, MS_TAX.cs:1742-1759, MS_PRODUCT.cs:2588-2603, MS_AUTO_ITEM.cs:3179-3183). A
 * modal box takes the operator's key: OK closes it and the form behind it never sees that key, so the Esc that answers the
 * message does not also close the form (MS_ITEM.cs:3603-3611 against :3141-3150) and the Alt+S that answers it does not
 * also save.
 *
 * The web banner has no OK to press, so the first key after a refusal is the OK. Called with the refusal showing, this
 * checks the two keys the old banner let through:
 * - Escape clears the banner and the page stays where it is;
 * - the refusal is raised again, and then the first Alt+S clears the banner and does nothing else: no request, and no second
 *   banner from a Save attempt (which the unfixed screen made, saving or refusing again).
 * It leaves the refusal showing again for the caller's own correction (which proves the other half: a character typed into
 * the box goes on into it and clears the banner).
 *
 * @param {import('playwright').Page} page
 * @param {Array<{ method: string }>} requests the API requests the case recorded
 * @param {{ text: string, here: string, again: () => Promise<unknown> }} refusal
 *   `text` the banner text, `here` the pathname of the screen, `again` the key or click that raises the same refusal again
 */
export async function assertRefusalBarrier(page, requests, { text, here, again }) {
  const banner = page.getByText(text, { exact: true });
  const writes = () => requests.filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method)).length;
  assert.equal(await banner.count(), 1, 'the refusal is on the screen');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.equal(
    new URL(page.url()).pathname,
    here,
    'Escape answers the refusal and stays on the form',
  );
  assert.equal(await banner.count(), 0, 'Escape cleared the banner');

  await again();
  await banner.waitFor();
  const sent = writes();
  await page.keyboard.press('Alt+s');
  await page.waitForTimeout(400);
  assert.equal(writes(), sent, 'the first Alt+S sends no request');
  assert.equal(await page.locator('.msg').count(), 0, 'the first Alt+S only cleared the banner');
  assert.equal(new URL(page.url()).pathname, here, 'the first Alt+S stays on the form');

  await again();
  await banner.waitFor();
}

/**
 * The operator's OK of a refusal: the first key after it clears the banner and does nothing else (U132), so a case that goes
 * on from one refusal to the next action with a key presses it first. Escape is the key used: it is consumed, and where the
 * barrier is missing it would leave the form and fail the case.
 *
 * @param {import('playwright').Page} page
 * @param {string} text the banner text on the screen
 */
export async function answerRefusal(page, text) {
  await page.keyboard.press('Escape');
  await page.getByText(text, { exact: true }).waitFor({ state: 'detached' });
}
