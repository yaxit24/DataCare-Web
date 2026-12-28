import { newRow as newGridRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { closePrintMenu } from './printMenu.mjs';

export const BOOK = 'CON';

export const DATE_OUTSIDE_YEAR_MESSAGE =
  'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...';

export const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

export const C = (id, group, kind, source, run, extra = {}) => ({
  id: `contra.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : kind === 'output'
          ? ['browser', 'expected', 'output']
          : ['browser', 'expected'],
  run,
  ...extra,
});

export const pending = (name, group, reason) => ({
  ...C(`${name}.pending`, group, 'read-only', `Playbook ${group}`, async () => ({})),
  blocked: reason,
});

/** B108: the book's BOOK_INOUT, the condition Contra_Ledr joins on (Ac_Ledr.cs:842, :844). */
export const setDirection = (ctx, inout) =>
  ctx.owner.$executeRawUnsafe(
    `UPDATE "BOOK_DATA" SET "BOOK_INOUT"=$3 WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
    ctx.tenantId,
    BOOK,
    inout,
  );

/**
 * Run a case under the direction it names (`inout` in its extras), outward unless it says otherwise. The vouchers of an
 * inward case have no ledger leg, which Data Refresh rightly lists once the book is outward again: they go with the case,
 * so the modules after this one start from a clean book whatever the order.
 */
export const withDirection = (testCase) => ({
  ...testCase,
  run: async (ctx) => {
    if (testCase.inout !== 'I') {
      await setDirection(ctx, 'O');
      return testCase.run(ctx);
    }
    const numbers = () =>
      ctx.rows(
        `SELECT DISTINCT "VCH_NO" no FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
      );
    const before = new Set((await numbers()).map((r) => r.no));
    await setDirection(ctx, 'I');
    try {
      return await testCase.run(ctx);
    } finally {
      const mine = (await numbers()).map((r) => r.no).filter((no) => !before.has(no));
      for (const table of ['CONTRA_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA'])
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=ANY($2::text[])`,
          ctx.tenantId,
          mine,
        );
      await setDirection(ctx, 'O');
    }
  },
});

export async function openContra(page) {
  await page.goto('/txn/contra');
  await page
    .getByRole('heading', { name: /Contra/ })
    .first()
    .waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
}

/** Enter on the last cell adds a row and the cursor goes to its account (TR_CONTRA.cs:2044-2060): typing waits for it. */
export async function newRow(page) {
  await newGridRow(page);
  await page.waitForFunction(() => {
    const accounts = document.querySelectorAll('[aria-label^="Account row "]');
    return document.activeElement === accounts[accounts.length - 1];
  });
}

export async function pickAccount(page, row, code) {
  const picker = page.getByLabel(`Account row ${row}`, { exact: true });
  await picker.fill(code);
  const exact = picker.locator('xpath=..').getByText(code, { exact: true }).first();
  await exact.waitFor();
  await exact.dispatchEvent('mousedown');
}

/** Fill grid row `row` (1-based): Dr/Cr, account and amount; adds the row when it does not exist yet. */
export async function fillRow(page, row, { crdr, account, amount }) {
  if (!(await page.getByLabel(`Account row ${row}`, { exact: true }).count())) await newRow(page);
  // TR_CONTRA.cs:1538, :1630: only row 1 takes a side; every later row is read-only and opposite.
  const side = page.getByLabel(`Dr/Cr row ${row}`, { exact: true });
  if (row === 1) await side.selectOption(crdr);
  else assert.equal(await side.inputValue(), crdr, `row ${row} side`);
  await pickAccount(page, row, account);
  await page.getByLabel(`Amount row ${row}`, { exact: true }).fill(String(amount));
}

export async function save(page, label = 'Save', { keepMenu = false } = {}) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        /\/api\/contra(\/|$)/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
    ),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}

export async function enter(page, rows, options) {
  await openContra(page);
  for (const [i, row] of rows.entries()) await fillRow(page, i + 1, row);
  const response = await save(page, 'Save', options);
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}

export const contraRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"LDR_TYPE" ldr,"CRDR_TYPE" crdr,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr
       FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );

export const legs = (ctx, vchNo) =>
  ctx.rows(
    `SELECT right("LEDR_KEY",2) code,trim(substr("LEDR_KEY",length("LEDR_KEY")-11,10)) sr,"AC_CODE" ac,"LD_CODE" ld,
            "DR_AMT"::float dr,"CR_AMT"::float cr
       FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );

export const counts = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(DISTINCT "VCH_NO") FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int vch,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ac`,
    )
  )[0];

export const balance = async (ctx, ac) =>
  (
    await ctx.rows(
      `SELECT round(coalesce(sum(coalesce("DR_AMT",0)-coalesce("CR_AMT",0)),0)::numeric,2)::float n
         FROM "AC_DATA" WHERE tenant_id=$1 AND btrim("AC_CODE")=$2`,
      ac,
    )
  )[0].n;

export const yearOf = async (ctx) =>
  (
    await ctx.rows(
      `SELECT left("OP_DATE"::text,10) op,"CL_DATE"::date::text cl FROM "YEAR_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
    )
  )[0];

export const shift = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const dmy = (iso) => iso.split('-').reverse().join('/');

/** The number the next save of the book takes: CLEAR_DATA writes it into Voucher No (TR_CONTRA.cs:2396-2404; U242). */
export const nextNumber = async (ctx, book = BOOK) =>
  String(
    (
      await ctx.rows(
        `SELECT coalesce(max("VCH_NO"::int),0)::int top FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${book}'`,
      )
    )[0].top + 1,
  ).padStart(5, '0');

/** Voucher No holds `value` and has the cursor: CLEAR_DATA writes the number and focuses the box (TR_CONTRA.cs:2417; U242). */
export const voucherNoHolds = (page, value) =>
  page.waitForFunction((n) => {
    const box = document.querySelector('[aria-label="Voucher No"]');
    return box?.value === n && document.activeElement === box;
  }, value);

export const recentRow = async (page, vchNo) => {
  // A save returns before the screen is done with it: it still prints the voucher (TR_CONTRA.cs:2902) and reloads
  // the list. Wait until the Save button is enabled again, then open the list and confirm it is open.
  await page.locator('button[data-save-mnemonic]:enabled').waitFor();
  const opened = page.getByRole('button', { name: '▾ Recent vouchers', exact: true });
  const closed = page.getByRole('button', { name: '▸ Recent vouchers', exact: true });
  await opened.or(closed).waitFor();
  for (let i = 0; i < 3 && !(await opened.isVisible()); i++) {
    if (await closed.isVisible()) await closed.click();
    await opened.waitFor({ timeout: 2_000 }).catch(() => {});
  }
  await opened.waitFor({ timeout: 1_000 });
  // The list loads once when it opens. A load that fails under a busy database (the read's 2 s start wait, 503
  // transaction-timeout) leaves its message and no rows, and the list never retries by itself; the operator presses
  // Refresh. Do the same, then read the row the page shows.
  const cell = page.getByRole('cell', { name: vchNo, exact: true }).last();
  const panel = opened.locator('xpath=ancestor::div[contains(@class,"panel")][1]');
  for (let i = 0; i < 6 && !(await cell.isVisible()); i++) {
    if (
      await cell.waitFor({ timeout: 4_000 }).then(
        () => true,
        () => false,
      )
    )
      break;
    await panel.getByRole('button', { name: 'Refresh', exact: true }).click();
  }
  if (!(await cell.isVisible()))
    throw new Error(
      `voucher ${vchNo} is not in the recent list: ${(await panel.innerText()).slice(0, 1500)}`,
    );
  return cell.locator('xpath=..');
};

export const loadFromList = async (page, vchNo) => {
  const row = await recentRow(page, vchNo);
  await row.getByRole('button', { name: 'Load' }).click();
  await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
};

export const deleteLoaded = async (page, vchNo) => {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === `/api/contra/${vchNo}` && r.request().method() === 'DELETE',
    ),
    page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click(),
  ]);
  return response;
};

/** A delete carries the voucher version, so it is done from the opened voucher (D7), as the desktop does. */
export const deleteFromList = async (page, vchNo) => {
  await loadFromList(page, vchNo);
  return deleteLoaded(page, vchNo);
};

/** Clicks Save and reports the response, or null when the screen sent nothing within 4 s. */
export const trySave = async (page) => {
  const response = page
    .waitForResponse(
      (r) =>
        /\/api\/contra(\/|$)/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
      { timeout: 4000 },
    )
    .catch(() => null);
  const button = page.getByRole('button', { name: 'Save', exact: true });
  if (await button.isEnabled()) await button.click();
  return response;
};

export const DEPOSIT = [
  { crdr: 'DR', account: 'BANK', amount: 12345.67 },
  { crdr: 'CR', account: 'CASH', amount: 12345.67 },
];

export const label = (page, text) => page.getByLabel(text, { exact: true });

/** The aria-label (or id) of the control that holds the focus. */
export const focusedName = (page) =>
  page.evaluate(
    () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? '',
  );

/** Press Enter and wait for the focus to reach `expected`. */
export const enterTo = (page, expected) => pressTo(page, 'Enter', expected);

/** Press `key` and wait for the focus to reach `expected` (the grid moves it after the render). */
export async function pressTo(page, key, expected) {
  await page.keyboard.press(key);
  try {
    await page.waitForFunction(
      (name) =>
        (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id) === name,
      expected,
      { timeout: 5000 },
    );
  } catch (error) {
    throw new Error(
      `${key} should reach "${expected}", the focus is on "${await focusedName(page)}"`,
      { cause: error },
    );
  }
}

/** Type an account code into the Account box that holds the focus and wait for its list entry; the caller presses Enter. */
export async function typeAccount(page, row, code) {
  await page.keyboard.type(code);
  const picker = label(page, `Account row ${row}`).locator('xpath=..');
  await picker.getByText(code, { exact: true }).first().waitFor();
  // The list holds every account that contains the text and the exact code is not always its first row (B140: 'CASH'
  // lists 00045 first). The list no longer opens before the typing (U200), so Enter would take its first row: the
  // cursor goes down to the exact row first, as the operator who reads the list does.
  const codes = (await picker.locator('b').allInnerTexts()).map((t) => t.trim());
  for (let i = 0; i < codes.indexOf(code); i++) await page.keyboard.press('ArrowDown');
}
