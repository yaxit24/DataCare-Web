// The voucher help of a form (components/VoucherHelp.tsx): BtnF1_Click opens MS_HELP over every voucher of the open book,
// the last one current (HelpSelect = 0, MS_HELP.cs:1243-1258).
import assert from 'node:assert/strict';

const dialogOf = (page) => page.getByRole('dialog', { name: 'Voucher help' });

/** The open help: its column heads and the voucher that is current. */
export async function readVoucherHelp(page) {
  const dialog = dialogOf(page);
  await dialog.waitFor();
  const current = dialog.locator('tbody tr[aria-selected="true"]');
  await current.waitFor();
  return {
    heads: (await dialog.locator('thead th').allTextContents()).map((t) => t.trim()),
    current: (await current.locator('td').first().innerText()).trim(),
  };
}

/** Search the voucher number in the open help and take it with Enter. */
export async function pickVoucher(page, vchNo) {
  const dialog = dialogOf(page);
  await dialog.waitFor();
  await dialog.getByLabel('Help search', { exact: true }).fill(vchNo);
  await dialog
    .locator('tbody tr[aria-selected="true"]')
    .filter({ hasText: vchNo })
    .first()
    .waitFor();
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'detached' });
}

/** The form's own columns, the newest voucher current, and the pick of an older one. */
export async function checkVoucherHelp(page, { heads, newest, pick }) {
  const help = await readVoucherHelp(page);
  assert.deepEqual(help.heads, heads);
  if (newest) assert.equal(help.current, newest, 'the newest voucher is current');
  await pickVoucher(page, pick);
}
