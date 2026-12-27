import assert from 'node:assert/strict';

/** Runs `work` with the item in product GL, tag type T: NewTagNo numbers only an item that has a product. */
export async function withTagProduct(ctx, item, work) {
  const [before] = await ctx.rows(
    `SELECT "PR_CODE" pr,"TAG_TYPE" tt FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
    item,
  );
  const put = (pr, tt) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "ITEM_MAST" SET "PR_CODE"=$3,"TAG_TYPE"=$4 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
      ctx.tenantId,
      item,
      pr,
      tt,
    );
  await put('GL', 'T');
  try {
    return await work();
  } finally {
    await put(before.pr, before.tt);
  }
}

/**
 * Gives a line of the Purchase screen its tag, as the operator does: Esc from the item row goes to a new row of the tag grid
 * (TR_PURC.cs:13776-13791), which takes the item and the weights. The item row itself has no tag cell (PUR-082), and the
 * number comes from NewTagNo and is not typed (:8885-8898). Returns that number.
 */
export async function tagPurchaseLine(page, line, { item, gross, net, huid }) {
  const from = page
    .locator('[data-testid="purchase-line-grid"] tbody tr')
    .nth(line)
    .locator('[data-cell="grossWt"]');
  await from.focus();
  await from.press('Escape');
  const arrived = await page.waitForFunction(() => {
    const label = document.activeElement?.getAttribute('aria-label') ?? '';
    return label.startsWith('Tag ItCode row ') && label;
  });
  const row = Number((await arrived.jsonValue()).split(' ').pop());
  const cell = (label) =>
    page.getByTestId('purchase-tag-grid').getByLabel(`Tag ${label} row ${row}`, { exact: true });
  // A new row has the item of the row above already; Esc with no item list open would leave the grid.
  if ((await cell('ItCode').inputValue()) !== item) {
    await cell('ItCode').fill(item);
    await cell('ItCode').press('Escape');
  }
  await cell('TagNo').focus();
  for (let i = 0; i < 100 && (await cell('TagNo').inputValue()) === ''; i++)
    await page.waitForTimeout(100);
  const tagNo = await cell('TagNo').inputValue();
  assert.notEqual(tagNo, '', 'NewTagNo numbers the tag');
  await cell('GrWt').fill(gross);
  await cell('NetWt').fill(net);
  if (huid) await cell('HuId').fill(huid);
  return tagNo;
}
