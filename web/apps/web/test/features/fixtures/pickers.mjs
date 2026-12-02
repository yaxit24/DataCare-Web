import assert from 'node:assert/strict';

/**
 * Keyboard helpers the feature modules share for the lookup boxes (LookupPicker): taken out of the Wh Sales module,
 * whose size may not grow (engineering-standards §9).
 */

/** Type into a picker, wait for the code in its list, and take it with Enter (the desktop's F1 help). */
export async function pick(page, label, code) {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}

/** Wait for a box to show `expected`, then assert it. */
export async function value(page, label, expected) {
  const input = page.getByLabel(label, { exact: true });
  for (let i = 0; i < 50 && (await input.inputValue()) !== expected; i++)
    await page.waitForTimeout(100);
  assert.equal(await input.inputValue(), expected, label);
}
