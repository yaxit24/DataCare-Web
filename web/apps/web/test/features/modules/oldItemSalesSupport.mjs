import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';

/** Helpers of the Old Item Sales browser module (kept apart so oldItemSales.mjs stays small). */
export const BOOK = 'OIS';
export const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
export const C = (id, group, kind, source, run, extra = {}) => ({
  id: `old-item-sales.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : ['browser', 'expected'],
  run,
  ...extra,
});

const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);

/** The e2e company has no OLD ITEM SALES book: add book OIS with the slots a TR_PURC book carries. */
export async function provisionBook(ctx) {
  await dropBook(ctx);
  await exec(
    ctx,
    `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
       "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","DATA_TYPE","MENU_NAME")
     VALUES ($1,'01','01','${BOOK}','Old Item Sales','OIS','OLD ITEM SALES','O','Y','KR_DATA','A','Old Item Sales')`,
  );
  for (const [sr, ac] of [
    [1, 'PURCHASE'],
    [2, 'CASH'],
    [3, 'ROUNDOFF'],
  ])
    await exec(
      ctx,
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","BOOK_NAME","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,'01','01','${BOOK}',${sr},'${ac}','Old Item Sales','OLD ITEM SALES','O')`,
    );
}

/** Remove the book and everything the cases saved on it. */
export async function dropBook(ctx) {
  for (const table of [
    'KR_IDTL',
    'KR_DETL',
    'KR_DATA',
    'AC_DATA',
    'ROJ_MEL_DATA',
    'MAIN_STOCK',
    'TEMP_BOOK_DATA',
    'DELETE_DATA',
    'SRNO_MAST',
    'BOOK_DETL',
    'BOOK_DATA',
  ])
    await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`).catch(
      () => {},
    );
}

export const setHallmarkPurchase = (ctx, value) =>
  exec(
    ctx,
    `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"='${value}' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );

export async function voucherRows(ctx) {
  const [row] = await ctx.rows(
    `SELECT (SELECT count(*) FROM "KR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int headers,
            (SELECT count(*) FROM "KR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int lines,
            (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ledger,
            (SELECT max("PARTY_FINE") FROM "KR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::float8 "partyFine"`,
  );
  return row;
}

export async function openScreen(page) {
  await page.goto('/txn/old-item-sales');
  await page.getByRole('heading', { name: /Old Item Sales/ }).waitFor();
  const select = page.getByRole('combobox', { name: 'Configured book', exact: true });
  await page.waitForFunction(
    (book) => document.querySelector('select[aria-label="Configured book"]')?.value === book,
    BOOK,
    { timeout: 15_000 },
  );
  assert.equal(await select.inputValue(), BOOK);
}

/**
 * Key one line (item, net weight 1) for the karigar and the party fine, press Save and answer the Yes/No question
 * the way `answer` says. Returns the final answer of the old-item-sales request.
 */
export async function saveVoucher(ctx, page, { partyFine, answer, asked }) {
  const answers = [];
  const onResponse = async (response) => {
    const request = response.request();
    if (!new URL(response.url()).pathname.endsWith('/old-item-sales')) return;
    if (request.method() !== 'POST') return;
    answers.push({ status: response.status(), text: await response.text().catch(() => '') });
  };
  page.on('response', onResponse);
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    void (answer ? dialog.accept() : dialog.dismiss());
  });
  try {
    await page.getByPlaceholder('search accounts… (F1)').first().fill(PARTIES.local.code);
    await page.getByPlaceholder('search items… (F1)').first().fill(ITEMS.gold.code);
    await page.locator('table.grid tbody tr').first().locator('td:nth-child(8) input').fill('1');
    await page
      .locator('.field', { has: page.getByText('Party Fine', { exact: true }) })
      .locator('input')
      .fill(partyFine);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const isQuestion = (a) => a.status === 400 && a.text.includes('You Want Save Whout');
    for (let i = 0; i < 150; i++) {
      await page.waitForTimeout(100);
      const first = answers[0];
      if (!first) continue;
      if (!isQuestion(first) || !answer) break;
      if (answers.length >= 2) break;
    }
    await page.waitForTimeout(300);
    const last = answers.at(-1);
    assert.ok(last, 'the save sent a request');
    let vchNo;
    try {
      vchNo = String(JSON.parse(last.text).vchNo ?? '').padStart(5, '0');
    } catch {
      vchNo = undefined;
    }
    return { status: last.status, text: last.text, vchNo };
  } finally {
    page.off('response', onResponse);
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => void dialog.accept());
  }
}

const SCOPE =
  'Out of this module: WP-Z1 (G03, G110) covers only the TR_PURC.cs:12891 question, the TR_PURC_HM refusal and the Ledger Report zoom; the rest of the Old Item Sales form has no browser module yet (plan G03 note).';
/** Dispositions of the groups the module does not exercise, so the matrix names all of T01-T18. */
export const outOfScope = () =>
  [
    ['entry', 'T01'],
    ['field', 'T02'],
    ['formula', 'T04'],
    ['required', 'T06'],
    ['create', 'T07'],
    ['reopen', 'T08'],
    ['edit', 'T09'],
    ['delete', 'T10'],
    ['rights', 'T11'],
    ['concurrency', 'T12'],
    ['retry', 'T13'],
    ['rollback', 'T14'],
    ['history', 'T15'],
    ['output', 'T16'],
    ['settings', 'T17'],
    ['journey', 'T18'],
  ].map(([name, group]) => ({
    ...C(`${name}.not-applicable`, group, 'read-only', 'WP-Z1 scope', async () => ({})),
    applicable: false,
    reason: SCOPE,
  }));
