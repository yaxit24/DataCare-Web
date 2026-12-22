// The shared MS_HELP dialog behind a report's code boxes (components/CodeHelp.tsx).
import assert from 'node:assert/strict';

/** Take the row of `code` in the open help, scrolling a long list to it (only the rows in view are drawn). */
export async function pickHelpRow(page, code) {
  const dialog = page.locator('[role="dialog"][data-lookup-open]');
  await dialog.waitFor();
  const row = dialog.locator(`tr[data-code="${code}"]`).first();
  for (let step = 0; step < 400 && (await row.count()) === 0; step += 1) {
    const atEnd = await dialog.locator('table').evaluate((table) => {
      const box = table.parentElement;
      const before = box.scrollTop;
      box.scrollTop += Math.max(40, box.clientHeight - 40);
      return box.scrollTop === before;
    });
    await page.waitForTimeout(30);
    if (atEnd) break;
  }
  await row.dblclick();
  await dialog.waitFor({ state: 'detached' });
}

/** Column heads, number of rows, search box and the codes in view of the open help; Esc closes it. */
export async function readHelp(page) {
  const dialog = page.locator('[role="dialog"][data-lookup-open]');
  await dialog.waitFor();
  assert.equal(await dialog.getByLabel('Help search', { exact: true }).count(), 1, 'a search box');
  const heads = (await dialog.locator('thead th').allTextContents()).map((t) => t.trim());
  const rows = Number(await dialog.locator('tbody').getAttribute('data-rows'));
  const codes = await dialog
    .locator('tbody tr[data-code]')
    .evaluateAll((trs) => trs.map((tr) => tr.dataset.code));
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  return { heads, rows, codes };
}

/** Open a box's help with a code no master holds and check its columns and that it holds every row, not one page. */
export async function checkHelp(page, box, heads, least) {
  await box.fill('ZZQ');
  await box.press('Enter');
  const help = await readHelp(page);
  assert.deepEqual(help.heads, heads);
  assert.ok(help.rows >= least, `every row: ${help.rows} of at least ${least}`);
  assert.equal(await box.inputValue(), 'ZZQ', 'Esc leaves the box as typed');
  await box.fill('');
  return help;
}
