import { nextTagNumber } from '../tagNumbers.mjs';
import assert from 'node:assert/strict';
import { tagPurchaseLine } from './purchaseLineTag.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { TENANT } from '../harness.mjs';
import { createIssue } from './approvalHelpers.mjs';
import { openVoucherHelp } from './voucherBox.mjs';

/**
 * Voucher flows through the real screens, shared by the inventory feature modules (Tag Stock, HuId Report): a Tag
 * Opening, a Sale of one tag, a Tag Cancel, a Sale Return of one tag and an Approval Issue, each with its Delete. They
 * are the steps of the playbook journeys (WP-15 tag-stock.journey.*, WP-18 huid-report.journey.*): every tag is
 * created by Tag Opening, so the stock rows are the ones the desktop writes, not seeded rows.
 */
export const pad = (n) => String(n).padStart(5, '0');
const isApi = (r, method, test) =>
  r.request().method() === method && test(new URL(r.url()).pathname);

/**
 * Today in the shop, the date the Tag Opening, Sale and Tag Cancel screens start on and the API gives a voucher saved
 * without one (fixtures/businessClock.mjs).
 */
export const today = () => ({ iso: businessToday() });

// ───────────── Tag Opening (TR_TAG_OPBL) ─────────────
async function openOpeningScreen(page, book = 'TOP') {
  await page.goto('/txn/tag-opening');
  await page.getByRole('heading', { name: /^Tag Opening Balance/ }).waitFor();
  const box = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 60 && (await box.inputValue()) !== book; i++) await page.waitForTimeout(100);
  assert.equal(await box.inputValue(), book, `the provisioned ${book} book is selected`);
}
async function pickCode(page, label, code) {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}
/** Open tags through Tag Opening. Each tag is { tag (typed number, else generated), gross, net, touch, item, counter, pcs }. */
export async function openTags(page, tags) {
  await openOpeningScreen(page);
  for (const [i, t] of tags.entries()) {
    const row = i + 1;
    if (row > 1) {
      await page.getByRole('button', { name: '+ Add tag', exact: true }).click();
      await page.getByLabel(`Tag no row ${row}`, { exact: true }).waitFor();
    }
    if (t.tag) await nextTagNumber(page, row, t.tag);
    await pickCode(page, `Item code row ${row}`, t.item ?? ITEMS.gold.code);
    const fields = {
      tblCode: t.counter,
      pcs: t.pcs ?? '1',
      grossWt: t.gross,
      netWt: t.net,
      touch: t.touch,
    };
    for (const [field, value] of Object.entries(fields))
      if (value !== undefined)
        await page.getByLabel(`Tag opening ${field} row ${row}`, { exact: true }).fill(value);
  }
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/stock/tag-opening',
    ),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  const body = await response.json();
  assert.equal(response.status(), 201, JSON.stringify(body));
  await page
    .getByText(/Saved — voucher #/)
    .first()
    .waitFor();
  return { vchNo: pad(body.vchNo), tagNos: body.tagNos };
}
export async function deleteOpening(page, vchNo) {
  await openOpeningScreen(page);
  const box = page.getByLabel('Voucher No', { exact: true });
  await fillVoucherNo(page, vchNo);
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', (p) => p === `/api/stock/tag-opening/${vchNo}`)),
    box.press('Enter'),
  ]);
  await page.getByTestId('tag-opening-loaded').waitFor();
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'DELETE', (p) => p === `/api/stock/tag-opening/${vchNo}`)),
    page
      .locator('button.danger')
      .filter({ hasText: /^Delete$/ })
      .click(),
  ]);
  return response;
}

// ───────────── Sales Invoice (TR_SALE) ─────────────
async function openSales(page) {
  await page.goto('/txn/sales');
  await page.getByRole('heading', { name: 'Sales Invoice', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
}
/** Sell one tag (the Tag cell of the first line, qty 1, rate as given). Returns the voucher number. */
export async function sellTag(page, tag, { rate = '6000', party = PARTIES.local.code } = {}) {
  await openSales(page);
  const input = page.getByPlaceholder('search accounts… (F1)').first();
  await input.fill(party);
  await input.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
  await input.press('Enter');
  const tagCell = page.locator('[data-grid-row="0"][data-grid-column="1"] input').first();
  await tagCell.fill(tag);
  await tagCell.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
  // A picked tag fills its row from GET /sales/tag-scan (B35/B36, TR_SALE.cs:12487-12640); typing before the answer
  // lands lets the scan overwrite the typed rate, so wait for it (and the render after it).
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', (p) => p === '/api/sales/tag-scan')),
    tagCell.press('Enter'),
  ]);
  await page.waitForTimeout(200);
  // Pcs of a tagged row is read-only (SAL-029, TR_SALE.cs:9244-9246): the scan filled it.
  const pcs = page.locator('[data-grid-row="0"][data-grid-column="2"] input').first();
  assert.deepEqual([await pcs.inputValue(), await pcs.evaluate((el) => el.readOnly)], ['1', true]);
  await page.locator('[data-grid-row="0"][data-grid-column="6"] input').first().fill(rate);
  const [sale] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'POST', (p) => p === '/api/sales')),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  assert.equal(sale.status(), 201, await sale.text());
  return pad((await sale.json()).vchNo);
}
export async function deleteSale(page, vchNo) {
  await openSales(page);
  await fillVoucherNo(page, vchNo);
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page
    .getByTestId('sales-loaded')
    .filter({ hasText: `Loaded #${vchNo}` })
    .waitFor();
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'DELETE', (p) => /^\/api\/sales\//.test(p))),
    page.getByRole('button', { name: 'Delete', exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
}

// ───────────── Tag Cancel (TR_TAG_CAN) ─────────────
async function openCancel(page) {
  await page.goto('/txn/tag-cancel');
  await page.getByRole('heading', { name: 'Tag Cancel', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== 'TGC'; i++)
    await page.waitForTimeout(100);
  const vchNo = page.getByLabel('Vch No', { exact: true });
  for (let i = 0; i < 100 && !(await vchNo.inputValue()); i++) await page.waitForTimeout(100);
}
export async function cancelTag(page, tag) {
  await openCancel(page);
  const input = page.getByLabel('TagNo line 1', { exact: true });
  await input.fill(tag);
  await input.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', (p) => p === '/api/stock/tag-cancel/source')),
    input.press('Enter'),
  ]);
  await page.waitForFunction(
    () => document.querySelector('input[aria-label="ItCode line 1"]')?.value,
  );
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'POST', (p) => p === '/api/stock/tag-cancel')),
    page.getByTestId('tag-cancel-save').click(),
  ]);
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).voucherNo);
}
export async function deleteCancel(page, voucherNo) {
  await openCancel(page);
  // The Vch No box is read-only (TR_TAG_CAN.cs:1509); F1 lists the vouchers and Enter loads the typed one (:5475-5504).
  await openVoucherHelp(page);
  await page
    .locator(`[data-testid="tag-cancel-voucher-list"] tr[data-code="${voucherNo}"]`)
    .waitFor();
  await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', (p) => p === `/api/stock/tag-cancel/${voucherNo}`)),
    (async () => {
      await page.keyboard.type(voucherNo);
      await page.keyboard.press('Enter');
    })(),
  ]);
  await page
    .getByTestId('tag-cancel-status')
    .filter({ hasText: `Loaded voucher ${voucherNo}` })
    .waitFor();
  const [response] = await Promise.all([
    page.waitForResponse((r) =>
      isApi(r, 'DELETE', (p) => p === `/api/stock/tag-cancel/${voucherNo}`),
    ),
    page.getByTestId('tag-cancel-delete').click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
}

// ───────────── Sales Return (TR_SALE_RTN) ─────────────
async function openReturn(page) {
  await page.goto('/txn/sale-return');
  await page.getByRole('heading', { name: 'Sales Return', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
  for (let i = 0; i < 50 && (await book.inputValue()) !== 'SRT'; i++)
    await page.waitForTimeout(100);
}
/**
 * Run with CO_SET.CASH_LIMIT 0, which turns the check off, then put the limit back. A Sales Return is refused for a party
 * whose earlier cash is over the limit, whatever its own cash (NextDm TR_SALE_RTN.cs:12054-12080: Cash Amt + LedrCash >
 * MsCashLimit; DC_Main.cs:2137-2152), and the sales of the modules before leave the test customer far over it.
 */
export const withoutCashLimit = (ctx, run) => withCashLimit(ctx, 0, run);
/** Run with this CO_SET.CASH_LIMIT, then put the company's own back. */
export async function withCashLimit(ctx, limit, run) {
  const [row] = await ctx.rows(
    `SELECT "CASH_LIMIT"::float n FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
  );
  const set = (value) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_SET" SET "CASH_LIMIT"=$2::text::double precision WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      TENANT,
      value == null ? null : String(value),
    );
  await set(limit);
  try {
    return await run();
  } finally {
    await set(row?.n);
  }
}
/**
 * Run these cases with the cash limit off. A Sales bill is refused in the same way, with or without cash on it
 * (TR_SALE.cs:14811-14822), and what they test is not the limit.
 */
export function runWithoutCashLimit(cases, ids) {
  for (const id of ids) {
    const found = cases.find((c) => c.id === id);
    if (!found) throw new Error(`no case ${id}`);
    const { run } = found;
    found.run = (ctx, ...rest) => withoutCashLimit(ctx, () => run(ctx, ...rest));
  }
}
/**
 * Return a sold tag: the sale's bill is imported (Orig Book, Orig Bill No, Import: TR_SALE_RTN.cs:3917 copies the sold
 * line with its tag number), which fills the customer and the line.
 */
export async function returnTag(page, saleVchNo, { book = 'SL' } = {}) {
  await openReturn(page);
  await page
    .getByRole('combobox', { name: 'Configured book', exact: true })
    .nth(1)
    .selectOption(book);
  await page
    .locator('.field')
    .filter({ has: page.locator('label', { hasText: /^Orig Bill No$/ }) })
    .locator('input')
    .first()
    .fill(saleVchNo);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  try {
    await page.waitForFunction(
      () => {
        const box = document.querySelector('[aria-label="Tag row 1"]');
        return box && box.value;
      },
      undefined,
      { timeout: 15000 },
    );
  } catch (error) {
    const notes = await page.locator('.msg').allInnerTexts();
    throw new Error(`import of sale ${saleVchNo} filled no tag: ${notes.join(' | ')}`, {
      cause: error,
    });
  }
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'POST', (p) => p === '/api/sales-returns')),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  assert.equal(response.status(), 201, await response.text());
  return pad((await response.json()).vchNo);
}
export async function deleteReturn(page, vchNo) {
  await openReturn(page);
  await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
  const row = page.locator('tr').filter({ hasText: vchNo }).first();
  await row.waitFor();
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'DELETE', (p) => p.startsWith('/api/sales-returns/'))),
    row.getByRole('button', { name: /Delete/ }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
}

// ───────────── Approval Issue (TR_APR_ISU) ─────────────
export const issueApproval = async (ctx, tag, session) =>
  createIssue(ctx, tag, 'journey approval', session);

// ───────────── Purchase of tags (TR_PURC, the Purchase screen with PURC_WITH_HMTAX = N) ─────────────
/** Run with CO_SET_NEW.PURC_WITH_HMTAX = `value`, then restore the previous value. */
export async function withPurchaseHmTax(ctx, value, run) {
  const [before] = await ctx.rows(
    `SELECT "PURC_WITH_HMTAX" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  if (before)
    await ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      ctx.tenantId,
      value,
    );
  else
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PURC_WITH_HMTAX") VALUES ($1,'01',$2)`,
      ctx.tenantId,
      value,
    );
  try {
    return await run();
  } finally {
    if (before)
      await ctx.owner.$executeRawUnsafe(
        `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ctx.tenantId,
        before.v,
      );
    else
      await ctx.owner.$executeRawUnsafe(
        `DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ctx.tenantId,
      );
  }
}
async function openTagPurchase(page) {
  await page.goto('/txn/purchase');
  await page.getByRole('heading', { name: 'Purchase Invoice', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  for (let i = 0; i < 50 && (await saveButton.isDisabled()); i++) await page.waitForTimeout(100);
}
/**
 * A purchase of tags: each line is { huid, pcs, gross, net, touch, rate }; its HuId goes into the tag grid, which
 * numbers the tag, and they become the BAR_DETL tag and its HM_ID. B243: this is the plain Purchase screen (TR_PURC, PURC_WITH_HMTAX N), whose row
 * carries the tag (TR_PURC.cs:9302-9304) and HuId (:8741); the hallmark layout (TR_PURC_HM) on a PURCHASE book has no
 * TagNo (width 0, TR_PURC_HM.cs:4789) and writes no TAG_NO (:8023-8028). Returns the voucher number
 * and the tag numbers.
 */
export async function hallmarkPurchase(ctx, page, lines, { party = PARTIES.local.code } = {}) {
  return withPurchaseHmTax(ctx, 'N', async () => {
    await openTagPurchase(page);
    const supplier = page.getByPlaceholder('search accounts… (F1)').first();
    await supplier.fill(party);
    await supplier.locator('xpath=..').getByText(party, { exact: true }).first().waitFor();
    await supplier.press('Enter');
    const grid = page.getByTestId('purchase-line-grid').first();
    for (const [i, line] of lines.entries()) {
      if (i) await page.getByRole('button', { name: '+ Add line', exact: true }).click();
      const row = grid.locator('tbody tr').nth(i);
      const cell = (n) => row.locator(`td:nth-child(${n}) input`).first();
      await cell(1).fill(line.item ?? ITEMS.gold.code);
      await cell(1).press('Escape');
      // Gross first: Oth Wt and Gross derive Net (TR_PURC.cs:7245); a typed Net then stands.
      for (const [n, value] of [
        // B260: column 2 is WthStk.
        [3, line.pcs],
        [4, line.gross],
        [6, line.net],
        [7, line.touch],
        [9, line.rate],
      ])
        if (value !== undefined) await cell(n).fill(value);
    }
    const tags = [];
    for (const [i, line] of lines.entries())
      tags.push(await tagPurchaseLine(page, i, { ...line, item: line.item ?? ITEMS.gold.code }));
    const [response] = await Promise.all([
      page.waitForResponse((r) => isApi(r, 'POST', (p) => /^\/api\/purchases?$/.test(p))),
      page.getByRole('button', { name: 'Save', exact: true }).click(),
    ]);
    assert.equal(response.status(), 201, await response.text());
    return { vchNo: pad((await response.json()).vchNo), tags };
  });
}
export async function deletePurchase(ctx, page, vchNo) {
  return withPurchaseHmTax(ctx, 'N', async () => {
    await openTagPurchase(page);
    await fillVoucherNo(page, vchNo);
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await page
      .getByTestId('purchase-loaded')
      .filter({ hasText: `Loaded #${vchNo}` })
      .waitFor();
    const [response] = await Promise.all([
      page.waitForResponse((r) => isApi(r, 'DELETE', (p) => p.startsWith('/api/purchases'))),
      page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
    ]);
    assert.equal(response.status(), 200, await response.text());
  });
}
