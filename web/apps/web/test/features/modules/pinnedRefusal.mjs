import assert from 'node:assert/strict';

/**
 * B377: a refusal after the action bar's Print or Delete is read at 1366x768 without scrolling. The shell pins the
 * screen's own refusal box to the top of the work area after a press of either, as it does after a save (U100,
 * lib/shellMessage.ts `isRefusalAction`); the desktop's MsgBox is always in front. Before, Purchase's "You Have No Print
 * Rights....." sat under the fixed bar (y 728) and Sales' "You Have No Rights....." below the window (y 770) (Z1-B377).
 */

/**
 * Wait for the pinned refusal saying `text` and prove it is readable as the page stands: inside the window, above the
 * fixed action bar, and the topmost element at its centre (nothing covers it). Answers what was measured.
 */
export async function readablePinnedRefusal(page, text) {
  const box = page.locator('[data-shell-message="pinned"]').filter({ hasText: text });
  await box.first().waitFor({ timeout: 8000 });
  await page.waitForTimeout(150);
  const seen = await box.first().evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const bar = document.querySelector('.voucher-actions')?.getBoundingClientRect().top;
    return {
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
      floor: Math.round(Math.min(bar ?? window.innerHeight, window.innerHeight)),
      height: window.innerHeight,
      width: window.innerWidth,
      right: Math.round(rect.right),
      covered: !(hit && element.contains(hit)),
      text: element.textContent?.trim() ?? '',
    };
  });
  assert.equal(seen.text, text, 'the refusal');
  assert.ok(
    seen.top >= 0 && seen.bottom <= seen.floor,
    `in view above the bar: ${JSON.stringify(seen)}`,
  );
  assert.ok(seen.right <= seen.width + 1, `inside the window: ${JSON.stringify(seen)}`);
  assert.equal(seen.covered, false, `nothing covers the refusal: ${JSON.stringify(seen)}`);
  return seen;
}

/** Answer every dialog with No and keep its text: a refusal must come before any question. */
export function collectQuestions(page) {
  const asked = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  return asked;
}

/**
 * B393: the voucher's own USER_DELETE = 'Y' on every header row of it, in its book's header table, as the delete route's
 * override reads it (G22, saveGuards.voucherRightFlagTx). Answers the header table and the rows set.
 */
export async function grantVoucherDelete(ctx, book, vchNo) {
  const [row] = await ctx.rows(
    `SELECT NULLIF(btrim(coalesce("BOOK_TBL_NAME"::text,'')),'') t, upper(btrim(coalesce("MAIN_BOOK"::text,''))) m
       FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2 LIMIT 1`,
    book,
  );
  const table = row?.t ?? { SALES: 'SL_DATA', PURCHASE: 'PR_DATA' }[row?.m] ?? '';
  assert.match(table, /^[A-Z_]+$/, `header table of book ${book}`);
  const rows = await ctx.owner.$executeRawUnsafe(
    `UPDATE "${table}" SET "USER_DELETE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
    ctx.tenantId,
    book,
    vchNo,
  );
  assert.ok(rows > 0, `USER_DELETE set on ${table} ${book} ${vchNo}`);
  return { table, rows };
}

/** Answer every dialog with Yes and keep its text. */
export function acceptQuestions(page) {
  const asked = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    void dialog.accept();
  });
  return asked;
}

/** /me answers 503 while `work` runs: the screens do not know the session's rights. */
export async function withoutRights(page, work) {
  // A 4xx, not a 5xx: the harness counts a 5xx in the console as a page error (harness.mjs, page.on('console')), and
  // any failed read leaves the rights unknown (useFormRights). 429 has no meaning of its own in lib/api.ts (401 and
  // 409 have).
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 429, contentType: 'application/json', body: '{"error":"busy"}' }),
  );
  try {
    return await work();
  } finally {
    await page.unroute('**/api/me');
  }
}
