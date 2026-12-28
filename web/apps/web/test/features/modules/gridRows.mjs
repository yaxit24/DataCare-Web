import assert from 'node:assert/strict';

/**
 * The rows of a Lite voucher grid as the desktop adds and removes them: Enter on the last cell opens the next row
 * (TR_SALE.cs:13138-13158, TR_PURC.cs:11640-11662, TR_CASH.cs:2311-2327, TR_CONTRA.cs:2044-2060) and Ctrl+D takes one
 * away. The screens have no "+ Add line" and no × button (C10).
 */
/** The cells Enter stops in; a box out of the walk (Cash/Bank's Remark) has tabindex -1. */
const CELLS = 'input:not([type="hidden"]):not([tabindex="-1"]), select, [data-enter-stop]';

/** The rows of a grid: `grid` is its table (or tbody); without one it is the first voucher grid of the screen. */
const rowsOf = (page, grid) =>
  (grid ?? page.locator('table.grid').first()).locator('xpath=(self::tbody | ./tbody)[1]/tr');

/** Enter on the last cell of the last row; answers the new row when it is there. */
export async function newRow(page, grid) {
  const rows = rowsOf(page, grid);
  const count = await rows.count();
  const cell = rows.last().locator(CELLS).last();
  await cell.focus();
  await cell.press('Enter');
  await rows.nth(count).waitFor();
  return rows.nth(count);
}

/** Ctrl+D in row `n` (1-based). The question it asks is the case's own dialog to answer. */
export async function removeRow(page, n, grid) {
  await rowsOf(page, grid)
    .nth(n - 1)
    .locator(CELLS)
    .first()
    .press('Control+d');
}

/**
 * A cell of the Purchase item grid by its field (`data-cell`), since the company's column setup decides which columns
 * stand before it. ItCode is the row's first box; WthStk and LType carry a label only.
 */
export function purchaseCell(page, row, field) {
  const line = page.getByTestId('purchase-line-grid').first().locator('tbody tr').nth(row);
  if (field === 'itCode') return line.locator('input').first();
  const label = { withStock: 'WthStk', lType: 'L Type' }[field];
  return label
    ? line.getByLabel(`${label} row ${row + 1}`, { exact: true })
    : line.locator(`[data-cell="${field}"]`);
}

/**
 * Runs with the named columns of a grid shown by the company's Column Setup (COL_MAST `YES_NO` 'Y'), as an operator
 * brings back a column the installer hides, and puts the setup back. `shown` 'N' hides them instead.
 */
export async function showColumns(ctx, grid, names, run, shown = 'Y') {
  const mine = `tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"=$2 AND "COL_NAME"=ANY($3::text[])`;
  const had = await ctx.rows(
    `SELECT "COL_NAME" name,"COL_NEW_NAME" caption,"COL_RPT" rpt,"YES_NO" shown FROM "COL_MAST" WHERE ${mine}`,
    grid,
    names,
  );
  const write = async (rows) => {
    await ctx.owner.$executeRawUnsafe(
      `DELETE FROM "COL_MAST" WHERE ${mine}`,
      ctx.tenantId,
      grid,
      names,
    );
    for (const row of rows)
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO") VALUES ($1,'01',$2,$3,$4,$5,$6)`,
        ctx.tenantId,
        grid,
        row.name,
        row.caption,
        row.rpt,
        row.shown,
      );
  };
  await write(names.map((name) => ({ name, caption: name, rpt: 'N', shown })));
  try {
    return await run();
  } finally {
    await write(had);
  }
}
/** A case whose company hides these columns of the Sales grid (TR_SALE.cs:8963-8979): Enter does not stop in them. */
export const withoutSaleColumns = (run) => (ctx) =>
  showColumns(
    ctx,
    'SALES',
    'Counter BagWt Ght% GhtWt Touch West% Fine RtWith Lbr% GhtAmt Mrp LDisc% LDiscAmt PrCost'.split(
      ' ',
    ),
    () => run(ctx),
    'N',
  );
/** A case whose company shows these columns of the tag grid (COL_MAST 'TAG_DETL', TR_TAG_OPBL.cs:5385-5400). */
export const withTagColumns = (names, run) => (ctx) =>
  showColumns(ctx, 'TAG_DETL', names, () => run(ctx));
/** The rows of the stone grid beside a voucher grid. */
export const stoneGrid = (page) => page.locator('.desk-subgrid table.grid').first();

/** A cell of the first row of the linked Old Gold or Old Silver purchase window, by its field as in `purchaseCell`. */
export const linkedPurchaseCell = (dialog, field) =>
  field === 'itCode'
    ? dialog.locator('table.grid tbody tr').first().locator('input').first()
    : dialog.locator(`[data-cell="${field}"]`).first();

/** U484: ItName stands right of ItCode in the stone grid. */
export async function stoneNameHeading(page) {
  await stoneGrid(page).waitFor();
  const heads = (await stoneGrid(page).locator('thead th').allInnerTexts()).map((t) => t.trim());
  assert.deepEqual(heads.slice(0, 3), ['Sr', 'ItCode', 'ItName'], heads.join(' '));
}

/** U484: the stone grid shows ItName right of ItCode, the item master's name, and Enter stops in it (MSG_IDTL col 2). */
export async function stoneItemName(ctx, page, code, at = 1) {
  const [item] = await ctx.rows(
    `SELECT "IT_NAME" name FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
    code,
  );
  const want = String(item.name).trim();
  assert.ok(want, `${code} has a name`);
  await stoneNameHeading(page);
  const name = stoneGrid(page).getByLabel(`ItName row ${at}`, { exact: true });
  for (let i = 0; i < 100 && (await name.inputValue()) !== want; i++)
    await page.waitForTimeout(100);
  assert.equal(await name.inputValue(), want, 'the name of the stone item');
  await name.focus();
  await page.keyboard.press('Enter');
  const landed = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  assert.notEqual(landed, `ItName row ${at}`, 'Enter goes on from ItName');
  return name.inputValue();
}
