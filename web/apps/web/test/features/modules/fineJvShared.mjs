import assert from 'node:assert/strict';
import { businessToday, fiscalYearStart } from '../fixtures/businessClock.mjs';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';

export const BOOK = 'FJV';

export const BOOK_NAME = 'Fine JV';

export const FROM = PARTIES.local;

export const TO = PARTIES.interState;

export const THIRD = PARTIES.bank;

export const STR = (n) => String(n).padStart(10, ' ');

export const startYear = fiscalYearStart();

export const OUT_OF_YEAR = `${startYear - 1}-12-31`;

export const pad2 = (n) => String(n).padStart(2, '0');

/** Today in the shop, the date the screen opens on (fixtures/businessClock.mjs). */
export const todayLocal = () => businessToday();

export const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

export const C = (id, group, kind, source, run, extra = {}) => ({
  id: `fine-jv.${id}`,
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

export const notApplicable = (name, group, source, reason) => ({
  ...C(`${name}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});

export const isApi = (response, method, path) =>
  response.request().method() === method && new URL(response.url()).pathname === `/api${path}`;

export const label = (page, text) => page.getByLabel(text, { exact: true });

export async function openFineJv(page) {
  await page.goto('/txn/fine-jv');
  await page.getByRole('heading', { name: 'Fine Jv Entry', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let attempt = 0; attempt < 50 && (await book.isDisabled()); attempt++)
    await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'provisioned Fine JV book auto-selected');
  return book;
}

export async function pickAccount(page, row, code) {
  const input = label(page, `AcCode row ${row}`);
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}

/** Type an account code into the AcCode box that holds the focus and wait for its list entry; the caller presses Enter. */
export async function pickByKeyboard(page, row, code) {
  const input = label(page, `AcCode row ${row}`);
  await page.keyboard.type(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
}

/** Fill the TR_CONTRA grid; `code: null` types nothing, `typed` types a code without picking it. */
export async function fillGrid(page, rows, { metal } = {}) {
  // The form opens with one row (TR_CONTRA.cs:1417), a loaded voucher with its own.
  for (let i = await page.getByLabel(/^AcCode row /).count(); i < rows.length; i++)
    await page.getByRole('button', { name: '+ Add line', exact: true }).click();
  for (const [index, row] of rows.entries()) {
    const n = index + 1;
    // TR_CONTRA.cs:1625-1631: only row 1's Cr/Dr is the operator's; every later row is read-only and takes the other side.
    if (n === 1) await label(page, 'Cr/Dr row 1').selectOption(row.crdr);
    else assert.equal(await label(page, `Cr/Dr row ${n}`).inputValue(), row.crdr, `row ${n} side`);
    if (row.typed) await label(page, `AcCode row ${n}`).fill(row.typed);
    else if (row.code) await pickAccount(page, n, row.code);
    if (row.desc !== undefined) await label(page, `It Desc row ${n}`).fill(row.desc);
    await label(page, `Fine row ${n}`).fill(String(row.fine));
  }
  if (metal) await label(page, 'Item Type').selectOption(metal);
}

export const twoRows = ({
  from = FROM.code,
  to = TO.code,
  fine = '12.3456',
  fromDesc,
  toDesc,
} = {}) => [
  { crdr: 'DR', code: from, fine, desc: fromDesc },
  { crdr: 'CR', code: to, fine, desc: toDesc },
];

export async function save(page, expectedMethod = 'POST') {
  const [response] = await Promise.all([
    page.waitForResponse((response) => {
      const pathname = new URL(response.url()).pathname;
      return (
        response.request().method() === expectedMethod &&
        (expectedMethod === 'POST'
          ? pathname === '/api/fine-jv'
          : /^\/api\/fine-jv\/\d+$/.test(pathname))
      );
    }),
    page.locator('button[data-save-mnemonic]').click(),
  ]);
  return response;
}

export async function create(page, rows = twoRows(), options = {}) {
  await openFineJv(page);
  await fillGrid(page, rows, options);
  const response = await save(page);
  assert.equal(response.status(), 201, await response.text());
  const { vchNo } = await response.json();
  const formatted = String(vchNo).padStart(5, '0');
  await page.getByText(`Posted — Fine JV #${vchNo}`, { exact: true }).waitFor();
  return formatted;
}

/** The aria-label (or id) of the control that holds the focus. */
export const focusedName = (page) =>
  page.evaluate(
    () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? '',
  );

/** Press Enter and wait for the focus to reach `expected` (the grid moves it after the render). */
export async function enterTo(page, expected) {
  await page.keyboard.press('Enter');
  try {
    await page.waitForFunction(
      (name) =>
        (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id) === name,
      expected,
      { timeout: 5000 },
    );
  } catch (error) {
    throw new Error(
      `Enter should reach "${expected}", the focus is on "${await focusedName(page)}"`,
      {
        cause: error,
      },
    );
  }
}

/**
 * The Recent vouchers row of one voucher, found by its Vch cell alone. Do not search the row text: its cells sit
 * together in it, so voucher 00001 beside a date that begins with 1 reads "0000116/11/2026" and matched voucher 00011.
 * That sent print.fine-jv-bill to the wrong voucher on the 10th to the 19th of every month.
 */
export function recentRow(page, vchNo) {
  return page
    .locator('table.grid tr')
    .filter({ has: page.getByRole('cell', { name: vchNo, exact: true }) })
    .last();
}

/**
 * A save prints the voucher at once (TR_CONTRA.cs:2897-2903): the preview is fetched and drawn above the recent list a
 * moment later and pushes the list down, so a click aimed at the list before then hits the preview (a local run: the
 * toggle "clicked", no /vouchers/recent read followed, the row's Load timed out). Wait for it after a save.
 */
async function savedPrintSettled(page) {
  const saved = page.getByText(/^(Posted|Updated) — Fine JV #/).first();
  if (!(await saved.isVisible().catch(() => false))) return;
  await page
    .getByTitle('Fine Jv voucher print', { exact: true })
    .or(page.getByText('You Have No Print Rights.....', { exact: true }))
    .or(page.getByText('print failed', { exact: true }))
    .first()
    .waitFor({ timeout: 10000 })
    .catch(() => {});
}

export async function load(page, vchNo) {
  await savedPrintSettled(page);
  await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
  await page.getByRole('button', { name: '▾ Recent vouchers', exact: true }).waitFor();
  const row = recentRow(page, vchNo);
  await row.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
}

export async function gridValues(page) {
  const count = await page.locator('[aria-label^="Cr/Dr row "]').count();
  const rows = [];
  for (let n = 1; n <= count; n++)
    rows.push({
      crdr: await label(page, `Cr/Dr row ${n}`).inputValue(),
      code: await label(page, `AcCode row ${n}`).inputValue(),
      desc: await label(page, `It Desc row ${n}`).inputValue(),
      fine: await label(page, `Fine row ${n}`).inputValue(),
    });
  return rows;
}

export const sourceRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"AC_CODE" ac,coalesce("AC_NAME",'') name,"LD_CODE" ld,"CRDR_TYPE" crdr,"LDR_TYPE" ldr,
            coalesce("CR_FINE",0)::float crfine,coalesce("DR_FINE",0)::float drfine,"IT_TYPE" metal,
            coalesce("IT_DESC",'') "desc","VCH_TYPE" vtype,coalesce("INOUT_TYPE",'') inout,
            coalesce("ENTRY_TYPE",'') entry,coalesce("BOOK_NAME",'') book,coalesce("HD_VCH_NO",'') hidden,
            coalesce("MAIN_USER",'') mainuser
       FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );

export const ledgerRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "LEDR_KEY" key,length("LEDR_KEY")::int len,right("LEDR_KEY",2) leg,"AC_CODE" ac,"LD_CODE" ld,
            "SIGN" sign,"IT_TYPE" metal,coalesce("FINE_WT",0)::float fine,coalesce("DR_AMT",0)::float dr,
            coalesce("CR_AMT",0)::float cr,coalesce("BOOK_NAME",'') book,coalesce("HD_VCH_NO",'') hidden,
            coalesce("MAIN_USER",'') mainuser
       FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );

export const rojmelRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "AC_CODE" ac,"LD_CODE" ld,"SIGN" sign,"IT_TYPE" metal,
            coalesce("ITM_FINE",0)::float fine,coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr,
            coalesce("ITM_GWT",0)::float gross
       FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );

export const remarkRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"AC_CODE" ac,coalesce("AC_NAME",'') name,coalesce("MAIN_BOOK",'') main,
            coalesce("VCH_REMARK",'') remark
       FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );

export const deleteRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"AC_CODE" ac,"DELETE_USER" deleteuser,"MAIN_USER" mainuser,
            coalesce("VCH_FINE_CR",0)::float crfine,coalesce("VCH_FINE_DR",0)::float drfine
       FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );

export const countRows = (ctx) =>
  ctx
    .rows(
      `SELECT
       (SELECT count(*)::int FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}') source,
       (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}') ledger,
       (SELECT count(*)::int FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}') rojmel,
       (SELECT count(*)::int FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}') remarks`,
    )
    .then(([row]) => row);

export const accountName = (code) =>
  Object.values(PARTIES).find((party) => party.code === code)?.name ?? code;

export function expectedSource({ from, to, fine, metal, mainuser, fromDesc = '', toDesc = '' }) {
  const base = { metal, vtype: 'FJV', inout: 'I', entry: 'J', book: 'FINE JV', mainuser };
  return [
    {
      sr: 1,
      ac: to,
      name: accountName(to),
      ld: from,
      crdr: 'CR',
      ldr: '0',
      crfine: fine,
      drfine: 0,
      desc: toDesc,
      ...base,
    },
    {
      sr: 2,
      ac: from,
      name: accountName(from),
      ld: to,
      crdr: 'DR',
      ldr: '1',
      crfine: 0,
      drfine: fine,
      desc: fromDesc,
      ...base,
    },
  ];
}

export function expectedProjection({ from, to, fine, metal }) {
  return [
    { ac: to, ld: from, sign: '+', metal, fine, dr: 0, cr: 0 },
    { ac: from, ld: to, sign: '-', metal, fine, dr: 0, cr: 0 },
  ];
}

export const plainLedger = (rows) =>
  rows.map(
    ({
      key: _key,
      len: _len,
      leg: _leg,
      book: _book,
      hidden: _hidden,
      mainuser: _mainuser,
      ...row
    }) => row,
  );

/**
 * TR_CONTRA.cs:2802/:2870 stamp every row with tHdVchNo, the hidden TEMP_BOOK_DATA number (its own sequence, not the
 * visible voucher number); :2430 reloads it. One non-empty value must be shared by source rows, ledger rows and
 * the TEMP_BOOK_DATA identity row.
 */
export async function assertHiddenNumber(ctx, source, ledger, message) {
  const hidden = source[0]?.hidden;
  assert(hidden, `${message}: source rows have a hidden number`);
  assert(
    [...source, ...ledger].every((row) => row.hidden === hidden),
    message,
  );
  const [identity] = await ctx.rows(
    `SELECT count(*)::int n FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    hidden,
  );
  assert.equal(identity.n, 1, `${message}: one TEMP_BOOK_DATA identity row`);
  return hidden;
}

export function assertLedgerIdentity(rows, vchNo, hidden) {
  assert.deepEqual(
    rows.map((row) => [row.len, row.book, row.hidden, row.mainuser]),
    rows.map(() => [33, 'FINE JV', hidden, USERS.admin.user]),
  );
  rows.forEach((row) =>
    assert(
      String(row.key).endsWith(
        `${vchNo}${STR(rows.indexOf(row) + 1)}${row.sign === '+' ? '03' : '04'}`,
      ),
      `ledger key ${JSON.stringify(row.key)} is VCH_NO + STR(SR_NO) + leg`,
    ),
  );
}

/** Same-origin API calls from the signed-in browser page (session cookie and headers included). */
export const browserFetch = (page, method, url) =>
  page.evaluate(
    async ({ method: m, url: u }) => {
      const response = await fetch(u, { method: m, credentials: 'include' });
      return { status: response.status, body: await response.text() };
    },
    { method, url },
  );
