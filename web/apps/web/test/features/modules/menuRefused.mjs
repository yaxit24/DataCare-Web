import assert from 'node:assert/strict';

/**
 * O12: the address of a menu whose View right the user has not. The page shows the desktop's words before it opens
 * (MDI_FORM.cs:7028-7050) and none of its boxes, and the API refuses the page's own read for itself.
 */
export async function menuRefused(page, address, api) {
  await page.goto(address);
  await page
    .getByTestId('menu-refused')
    .filter({ hasText: 'You Have No Rights.....' })
    .waitFor();
  assert.equal(await page.locator('main input').count(), 0, `${address}: no box is shown`);
  const refused = await page.request.get(`/api${api}`);
  assert.equal(refused.status(), 403, `${api} refuses`);
  return refused;
}
