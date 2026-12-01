import assert from 'node:assert/strict';
import { rollbackMatrix, tenantFingerprint, changedTables, withWriteFault } from '../faults.mjs';
import { FIXTURE_MANIFEST, PARTIES, USERS, sentinelSnapshot } from '../fixtures/catalogue.mjs';

/**
 * Feature: ExtraTran → Fine Jv Entry (desktop TR_CONTRA in FINE JV mode, web /txn/fine-jv).
 *
 * Desktop authority used for the independently computed expectations:
 * - MDI_FORM.cs:8360-8365 opens TR_CONTRA only after CurBookHelp('FINE JV').
 * - TR_CONTRA.cs:1426-1446 — the grid columns Sr, Cr/Dr, AcCode, Ac Name, It Desc, CrFine, DrFine; :1530-1545 row 1
 *   is DR and a new row takes the other side; :2329-2343 Item Type (Gold/Silver); 0.000 fine (:1509-1512).
 * - TR_CONTRA.cs:2760-2847 — row i is written first (LDR_TYPE 0, own side and description, LD_CODE row 1) and row 1 is
 *   mirrored against it (LDR_TYPE 1, the opposite fine, row 1's description).
 * - Ac_Ledr.cs:846-848 keys CR_FINE legs STR(SR_NO)+'03' (+) and DR_FINE legs STR(SR_NO)+'04' (-); STR() is 10 wide,
 *   so a key is 33 characters. Ac_Rojmel.cs:342-344 projects the same rows.
 * - Ac_Tax.cs:686-694 (Vch_Remark mode 3, TR_CONTRA.cs:2890) rebuilds REMARK_DATA from rows with a description.
 * - TR_CONTRA.cs:2680-2697 refuses a date outside the current year and unequal Cr/Dr totals with its own messages.
 * - TR_CONTRA.cs:2961-2968 audits every source row, then removes remarks, identity, ledger, day book and source rows.
 * - TR_CONTRA.cs:3000-3004 needs UserPrint; :3021/:3061-3069 print FineJvBill.RPT.
 */
const BOOK = 'FJV';
const BOOK_NAME = 'Fine JV';
const FROM = PARTIES.local;
const TO = PARTIES.interState;
const THIRD = PARTIES.bank;
const STR = (n) => String(n).padStart(10, ' ');
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const OUT_OF_YEAR = `${startYear - 1}-12-31`;
const pad2 = (n) => String(n).padStart(2, '0');
const todayLocal = () => `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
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
const notApplicable = (name, group, source, reason) => ({
  ...C(`${name}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});
const isApi = (response, method, path) =>
  response.request().method() === method && new URL(response.url()).pathname === `/api${path}`;
const label = (page, text) => page.getByLabel(text, { exact: true });

async function openFineJv(page) {
  await page.goto('/txn/fine-jv');
  await page.getByRole('heading', { name: 'Fine Jv Entry', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let attempt = 0; attempt < 50 && (await book.isDisabled()); attempt++)
    await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'provisioned Fine JV book auto-selected');
  return book;
}

async function pickAccount(page, row, code) {
  const input = label(page, `AcCode row ${row}`);
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}

/** Type an account code into the AcCode box that holds the focus and wait for its list entry; the caller presses Enter. */
async function pickByKeyboard(page, row, code) {
  const input = label(page, `AcCode row ${row}`);
  await page.keyboard.type(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
}

/** Fill the TR_CONTRA grid; `code: null` types nothing, `typed` types a code without picking it. */
async function fillGrid(page, rows, { metal } = {}) {
  for (let i = 2; i < rows.length; i++)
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

const twoRows = ({ from = FROM.code, to = TO.code, fine = '12.3456', fromDesc, toDesc } = {}) => [
  { crdr: 'DR', code: from, fine, desc: fromDesc },
  { crdr: 'CR', code: to, fine, desc: toDesc },
];

async function save(page, expectedMethod = 'POST') {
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

async function create(page, rows = twoRows(), options = {}) {
  await openFineJv(page);
  await fillGrid(page, rows, options);
  const response = await save(page);
  assert.equal(response.status(), 201, await response.text());
  const { vchNo } = await response.json();
  const formatted = String(vchNo).padStart(5, '0');
  await page.getByText(`Posted — Fine JV #${vchNo}`, { exact: true }).waitFor();
  return formatted;
}

/** A voucher saved through the API the screen uses, for a shape the grid can no longer key. */
async function createViaApi(page, lines, { metal = 'G' } = {}) {
  const response = await page.request.post('/api/fine-jv', {
    data: { coBook: BOOK, vchDate: todayLocal(), metal, lines },
  });
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}

/** The aria-label (or id) of the control that holds the focus. */
const focusedName = (page) =>
  page.evaluate(
    () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? '',
  );

/** Press Enter and wait for the focus to reach `expected` (the grid moves it after the render). */
async function enterTo(page, expected) {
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
function recentRow(page, vchNo) {
  return page
    .locator('table.grid tr')
    .filter({ has: page.getByRole('cell', { name: vchNo, exact: true }) })
    .last();
}

async function load(page, vchNo) {
  await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
  const row = recentRow(page, vchNo);
  await row.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
}

async function gridValues(page) {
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

const sourceRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"AC_CODE" ac,coalesce("AC_NAME",'') name,"LD_CODE" ld,"CRDR_TYPE" crdr,"LDR_TYPE" ldr,
            coalesce("CR_FINE",0)::float crfine,coalesce("DR_FINE",0)::float drfine,"IT_TYPE" metal,
            coalesce("IT_DESC",'') "desc","VCH_TYPE" vtype,coalesce("INOUT_TYPE",'') inout,
            coalesce("ENTRY_TYPE",'') entry,coalesce("BOOK_NAME",'') book,coalesce("HD_VCH_NO",'') hidden,
            coalesce("MAIN_USER",'') mainuser
       FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );
const ledgerRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "LEDR_KEY" key,length("LEDR_KEY")::int len,right("LEDR_KEY",2) leg,"AC_CODE" ac,"LD_CODE" ld,
            "SIGN" sign,"IT_TYPE" metal,coalesce("FINE_WT",0)::float fine,coalesce("DR_AMT",0)::float dr,
            coalesce("CR_AMT",0)::float cr,coalesce("BOOK_NAME",'') book,coalesce("HD_VCH_NO",'') hidden,
            coalesce("MAIN_USER",'') mainuser
       FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );
const rojmelRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "AC_CODE" ac,"LD_CODE" ld,"SIGN" sign,"IT_TYPE" metal,
            coalesce("ITM_FINE",0)::float fine,coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr,
            coalesce("ITM_GWT",0)::float gross
       FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );
const remarkRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"AC_CODE" ac,coalesce("AC_NAME",'') name,coalesce("MAIN_BOOK",'') main,
            coalesce("VCH_REMARK",'') remark
       FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );
const deleteRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"AC_CODE" ac,"DELETE_USER" deleteuser,"MAIN_USER" mainuser,
            coalesce("VCH_FINE_CR",0)::float crfine,coalesce("VCH_FINE_DR",0)::float drfine
       FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );
const countRows = (ctx) =>
  ctx
    .rows(
      `SELECT
       (SELECT count(*)::int FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}') source,
       (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}') ledger,
       (SELECT count(*)::int FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}') rojmel,
       (SELECT count(*)::int FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}') remarks`,
    )
    .then(([row]) => row);

const accountName = (code) =>
  Object.values(PARTIES).find((party) => party.code === code)?.name ?? code;

function expectedSource({ from, to, fine, metal, mainuser, fromDesc = '', toDesc = '' }) {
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
function expectedProjection({ from, to, fine, metal }) {
  return [
    { ac: to, ld: from, sign: '+', metal, fine, dr: 0, cr: 0 },
    { ac: from, ld: to, sign: '-', metal, fine, dr: 0, cr: 0 },
  ];
}

const plainLedger = (rows) =>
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
async function assertHiddenNumber(ctx, source, ledger, message) {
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

function assertLedgerIdentity(rows, vchNo, hidden) {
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
const browserFetch = (page, method, url) =>
  page.evaluate(
    async ({ method: m, url: u }) => {
      const response = await fetch(u, { method: m, credentials: 'include' });
      return { status: response.status, body: await response.text() };
    },
    { method, url },
  );

export const fineJv = {
  feature: 'fine-jv',
  title: 'ExtraTran → Fine Jv Entry (TR_CONTRA, FINE JV)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/test/features/faults.mjs',
    'web/apps/api/src/modules/vouchers/version.ts',
    'web/apps/web/app/(app)/txn/fine-jv/page.tsx',
    'web/apps/api/src/modules/finance/fineJv.ts',
    'web/apps/api/src/modules/finance/contraVoucher.ts',
    'web/apps/api/src/modules/finance/journal.ts',
    'web/apps/api/src/routes/fineJv.ts',
    'web/apps/api/src/routes/txn.ts',
    'web/apps/api/src/modules/finance/acBalance.ts',
    'web/apps/api/src/modules/finance/fineJvList.ts',
    'web/apps/api/src/modules/vouchers/list.ts',
    'web/apps/web/components/AcBalanceLabel.tsx',
    'web/apps/web/components/FineJvF1List.tsx',
    'web/apps/web/lib/acBalance.ts',
    'web/apps/web/lib/contraKeys.ts',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
    'web/apps/web/test/features/modules/fineJv.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    C(
      'entry.fine-jv-book-and-defaults',
      'T01',
      'read-only',
      "MDI_FORM.cs:8360-8365 opens CurBookHelp('FINE JV'); TR_CONTRA.cs:1530-1545 starts row 1 DR and row 2 CR; :2329-2343 shows Item Type Gold; the date is today.",
      async (ctx) => {
        const { page } = await ctx.session();
        const book = await openFineJv(page);
        const optionValues = await book
          .locator('option')
          .evaluateAll((options) => options.map((option) => option.getAttribute('value')));
        assert.deepEqual(optionValues, ['', BOOK], 'only the FINE JV book is offered');
        assert.equal(await label(page, 'Item Type').inputValue(), 'G');
        assert.equal(await label(page, 'Vch Date').inputValue(), todayLocal());
        const sides = (await gridValues(page)).map((row) => row.crdr);
        assert.deepEqual(sides, ['DR', 'CR']);
        assert.ok(await page.locator('button[data-save-mnemonic]').isDisabled());
        await ctx.shot(page, 'entry');
        return {
          observation: `book options ${optionValues.join('/')}, Gold, rows ${sides.join('/')}, Save disabled`,
          expected: `only ${BOOK}, Gold, today's date, rows DR/CR, disabled Save`,
        };
      },
    ),
    C(
      'book.family-isolated',
      'T02',
      'read-only',
      "MDI_FORM.cs:8361 calls CurBookHelp('FINE JV'), so a journal, sales or other CONTRA_DATA book cannot be selected by this menu.",
      async (ctx) => {
        const { page } = await ctx.session();
        const book = await openFineJv(page);
        const values = await book
          .locator('option')
          .evaluateAll((options) =>
            options.map((option) => option.getAttribute('value')).filter(Boolean),
          );
        assert.deepEqual(values, [BOOK]);
        return { observation: `visible books ${values.join(', ')}`, expected: BOOK };
      },
    ),
    C(
      'formula.three-decimal-fine',
      'T03',
      'mutation',
      'TR_CONTRA.cs:1509-1512 and :1689-1692 format FINE JV fine fields as 0.000; 12.3456 therefore persists as 12.346.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '12.3456' }));
        const rows = await sourceRows(ctx, vchNo);
        assert.deepEqual(
          rows.map((row) => [row.crfine, row.drfine]),
          [
            [12.346, 0],
            [0, 12.346],
          ],
        );
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(rows.map((row) => [row.crfine, row.drfine]))}`,
          expected: '12.346 credit and 12.346 debit',
          database: { rows },
          downstream: { fineTransferred: 12.346 },
        };
      },
    ),
    C(
      'refusal.unequal-totals-no-write',
      'T04',
      'refusal',
      'TR_CONTRA.cs:2692-2697: "You Cant Save This Voucher Becouse Cr Value and Dr Value is not same...." and nothing is saved.',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await countRows(ctx);
        await openFineJv(page);
        await fillGrid(page, [
          { crdr: 'DR', code: FROM.code, fine: '5' },
          { crdr: 'CR', code: TO.code, fine: '4' },
        ]);
        assert.equal(await page.getByLabel('CrFine total').textContent(), '4.000');
        assert.equal(await page.getByLabel('DrFine total').textContent(), '5.000');
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        const message = 'You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....';
        await page.locator('.msg[role="alert"]').filter({ hasText: message }).waitFor();
        const after = await countRows(ctx);
        assert.deepEqual(after, before);
        return {
          observation: 'unequal 5.000 / 4.000 refused with the desktop message; no rows written',
          expected: 'desktop message and no business write',
          database: { before, after },
        };
      },
    ),
    C(
      'refusal.unknown-account-no-write',
      'T04',
      'refusal',
      'TR_CONTRA account help resolves AC_MAST; a typed code with no account may not create a paired ledger row.',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await countRows(ctx);
        await openFineJv(page);
        await fillGrid(page, [
          { crdr: 'DR', typed: 'NOFROM', fine: '4.5' },
          { crdr: 'CR', code: TO.code, fine: '4.5' },
        ]);
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        const after = await countRows(ctx);
        assert.deepEqual(after, before);
        return {
          observation: 'an unknown row-1 account is refused by the real route; nothing was written',
          expected: '400 and no business write',
          database: { before, after },
        };
      },
    ),
    C(
      'refusal.date-outside-year-no-write',
      'T04',
      'refusal',
      'TR_CONTRA.cs:2680-2685: "You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date..."',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await countRows(ctx);
        await openFineJv(page);
        await fillGrid(page, twoRows({ fine: '1.5' }));
        await label(page, 'Vch Date').fill(OUT_OF_YEAR);
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        const message =
          'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...';
        await page.locator('.msg[role="alert"]').filter({ hasText: message }).waitFor();
        const after = await countRows(ctx);
        assert.deepEqual(after, before);
        return {
          observation: `${OUT_OF_YEAR} refused with the desktop message; nothing written`,
          expected: 'desktop message and no business write',
          database: { before, after },
        };
      },
    ),
    C(
      'create.desktop-write-set',
      'T05',
      'mutation',
      'TR_CONTRA.cs:2760-2847, Ac_Ledr.cs:846-848, Ac_Rojmel.cs:342-344 and Ac_Tax.cs:686-694: the CR_FINE/+ receiver and DR_FINE/- giver, 33-character keys and one remark per described row.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(
          page,
          twoRows({ fine: '7.125', fromDesc: 'GOLD GIVEN', toDesc: 'GOLD RECEIVED' }),
          { metal: 'G' },
        );
        const source = await sourceRows(ctx, vchNo);
        const ledger = await ledgerRows(ctx, vchNo);
        const rojmel = await rojmelRows(ctx, vchNo);
        const remarks = await remarkRows(ctx, vchNo);
        const expected = expectedSource({
          from: FROM.code,
          to: TO.code,
          fine: 7.125,
          metal: 'G',
          mainuser: USERS.admin.user,
          fromDesc: 'GOLD GIVEN',
          toDesc: 'GOLD RECEIVED',
        });
        assert.deepEqual(
          source.map(({ hidden: _hidden, ...row }) => row),
          expected,
          JSON.stringify(source),
        );
        const hidden = await assertHiddenNumber(
          ctx,
          source,
          ledger,
          'source rows carry the hidden number',
        );
        const projection = expectedProjection({
          from: FROM.code,
          to: TO.code,
          fine: 7.125,
          metal: 'G',
        });
        assert.deepEqual(plainLedger(ledger), projection);
        assertLedgerIdentity(ledger, vchNo, hidden);
        assert.deepEqual(
          rojmel,
          projection.map((row) => ({ ...row, gross: 0 })),
        );
        assert.deepEqual(remarks, [
          { sr: 1, ac: TO.code, name: TO.name, main: 'FINE JV', remark: 'GOLD RECEIVED' },
          { sr: 2, ac: FROM.code, name: FROM.name, main: 'FINE JV', remark: 'GOLD GIVEN' },
        ]);
        await ctx.shot(page, 'posted');
        return {
          observation: `voucher ${vchNo}: two CONTRA_DATA rows, two 33-character legs, two day-book rows, two remarks`,
          expected: { source: expected, projection },
          database: { source, ledger, rojmel, remarks },
          downstream: { ledger, rojmel, remarks },
        };
      },
    ),
    C(
      'create.multi-account-grid',
      'T05',
      'mutation',
      'TR_CONTRA.cs:2760-2847 pairs row 1 with each later row: three grid rows write four CONTRA_DATA rows and four legs; :2467-2565 reopens three rows.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, [
          { crdr: 'DR', code: FROM.code, fine: '5', desc: 'POOLED' },
          { crdr: 'CR', code: TO.code, fine: '3', desc: 'FIRST SHARE' },
          { crdr: 'CR', code: THIRD.code, fine: '2' },
        ]);
        const source = await sourceRows(ctx, vchNo);
        assert.deepEqual(
          source.map((row) => [row.sr, row.ac, row.ld, row.crdr, row.ldr, row.crfine, row.drfine]),
          [
            [1, TO.code, FROM.code, 'CR', '0', 3, 0],
            [2, FROM.code, TO.code, 'DR', '1', 0, 3],
            [3, THIRD.code, FROM.code, 'CR', '0', 2, 0],
            [4, FROM.code, THIRD.code, 'DR', '1', 0, 2],
          ],
        );
        const ledger = await ledgerRows(ctx, vchNo);
        assert.deepEqual(
          ledger.map((row) => [row.ac, row.sign, row.fine]),
          [
            [TO.code, '+', 3],
            [FROM.code, '-', 3],
            [THIRD.code, '+', 2],
            [FROM.code, '-', 2],
          ],
        );
        const hidden = await assertHiddenNumber(
          ctx,
          source,
          ledger,
          'multi-account rows share the hidden number',
        );
        assertLedgerIdentity(ledger, vchNo, hidden);
        const remarks = await remarkRows(ctx, vchNo);
        assert.deepEqual(
          remarks.map((row) => [row.sr, row.remark]),
          [
            [1, 'FIRST SHARE'],
            [2, 'POOLED'],
            [4, 'POOLED'],
          ],
        );
        await load(page, vchNo);
        const grid = await gridValues(page);
        assert.deepEqual(grid, [
          { crdr: 'DR', code: FROM.code, desc: 'POOLED', fine: '5.000' },
          { crdr: 'CR', code: TO.code, desc: 'FIRST SHARE', fine: '3.000' },
          { crdr: 'CR', code: THIRD.code, desc: '', fine: '2.000' },
        ]);
        await ctx.shot(page, 'multi-account');
        return {
          observation: `voucher ${vchNo}: 4 source rows, 4 legs, 3 remarks; reopened as 3 grid rows`,
          expected: 'row 1 paired with rows 2 and 3, reopened unchanged',
          database: { source, ledger, remarks },
          downstream: { grid },
        };
      },
    ),
    notApplicable(
      'settlement',
      'T06',
      'TR_CONTRA FINE JV branch writes CR_FINE/DR_FINE and zeros money (TR_CONTRA.cs:2784-2790, :2836-2850).',
      'Fine JV has no cash, bank, cheque, card, UPI or bill-allocation branch.',
    ),
    C(
      'reopen.lossless',
      'T07',
      'mutation',
      'TR_CONTRA.cs:2430-2565 reloads Item Type and the LDR_TYPE 1 and 0 rows, with names, descriptions and 0.000 fines.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(
          page,
          twoRows({ fine: '6.875', fromDesc: 'SILVER OUT', toDesc: 'SILVER IN' }),
          { metal: 'S' },
        );
        await load(page, vchNo);
        const grid = await gridValues(page);
        assert.deepEqual(grid, [
          { crdr: 'DR', code: FROM.code, desc: 'SILVER OUT', fine: '6.875' },
          { crdr: 'CR', code: TO.code, desc: 'SILVER IN', fine: '6.875' },
        ]);
        assert.equal(await label(page, 'Item Type').inputValue(), 'S');
        const entryGrid = page.locator('form table.grid');
        await entryGrid.getByRole('cell', { name: FROM.name, exact: true }).waitFor();
        await entryGrid.getByRole('cell', { name: TO.name, exact: true }).waitFor();
        return {
          observation: `reopened ${vchNo}: ${JSON.stringify(grid)}, Silver`,
          expected: 'every grid field round-trips',
          database: { source: await sourceRows(ctx, vchNo) },
          downstream: { loaded: vchNo },
        };
      },
    ),
    C(
      'edit.unchanged-write-set',
      'T08',
      'mutation',
      'TR_CONTRA.cs:2739-2890 replaces the same voucher write set without generating a delete audit on an unchanged Save.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '8.25', toDesc: 'KEPT' }));
        await load(page, vchNo);
        const snapshot = async () => ({
          source: await sourceRows(ctx, vchNo),
          ledger: await ledgerRows(ctx, vchNo),
          rojmel: await rojmelRows(ctx, vchNo),
          remarks: await remarkRows(ctx, vchNo),
          audits: await deleteRows(ctx, vchNo),
        });
        const before = await snapshot();
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const after = await snapshot();
        assert.deepEqual(after, before);
        return {
          observation: `unchanged update ${vchNo} retained its complete business footprint`,
          expected: 'no source, ledger, Rojmel, remark or audit change',
          database: { before, after },
          downstream: { unchanged: true },
        };
      },
    ),
    C(
      'edit.reprice-metal',
      'T09',
      'mutation',
      'TR_CONTRA.cs:2739-2890 removes and rebuilds the rows, ledger, day book and remarks on edit; the same CR_FINE/DR_FINE polarity applies to silver.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '3.25', toDesc: 'OLD NOTE' }));
        await load(page, vchNo);
        await pickAccount(page, 1, THIRD.code);
        await pickAccount(page, 2, FROM.code);
        await label(page, 'It Desc row 2').fill('NEW NOTE');
        await label(page, 'Item Type').selectOption('S');
        await label(page, 'Fine row 1').fill('4.3214');
        await label(page, 'Fine row 2').fill('4.3214');
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const source = await sourceRows(ctx, vchNo);
        const ledger = await ledgerRows(ctx, vchNo);
        const rojmel = await rojmelRows(ctx, vchNo);
        const remarks = await remarkRows(ctx, vchNo);
        const expected = expectedSource({
          from: THIRD.code,
          to: FROM.code,
          fine: 4.321,
          metal: 'S',
          mainuser: USERS.admin.user,
          toDesc: 'NEW NOTE',
        });
        assert.deepEqual(
          source.map(({ hidden: _hidden, ...row }) => row),
          expected,
        );
        const hidden = await assertHiddenNumber(
          ctx,
          source,
          ledger,
          'edited rows keep the hidden number',
        );
        const projection = expectedProjection({
          from: THIRD.code,
          to: FROM.code,
          fine: 4.321,
          metal: 'S',
        });
        assert.deepEqual(plainLedger(ledger), projection);
        assertLedgerIdentity(ledger, vchNo, hidden);
        assert.deepEqual(
          rojmel,
          projection.map((row) => ({ ...row, gross: 0 })),
        );
        assert.deepEqual(remarks, [
          { sr: 1, ac: FROM.code, name: FROM.name, main: 'FINE JV', remark: 'NEW NOTE' },
        ]);
        return {
          observation: `edited ${vchNo} to 4.321 silver ${THIRD.code} -> ${FROM.code}; remark rebuilt`,
          expected: { source: expected, remarks: ['NEW NOTE'] },
          database: { source, ledger, rojmel, remarks },
          downstream: { ledger, rojmel, remarks },
        };
      },
    ),
    C(
      'delete.audit-and-reversal',
      'T10',
      'mutation',
      'TR_CONTRA.cs:2961-2968 audits every source row with DELETE_USER, then removes the remarks, temporary identity, ledger, day book and source rows.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '5.5', toDesc: 'TO BE DELETED' }));
        assert.equal((await remarkRows(ctx, vchNo)).length, 1);
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = recentRow(page, vchNo);
        await Promise.all([
          page.waitForResponse((response) => isApi(response, 'DELETE', `/fine-jv/${vchNo}`)),
          row.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        const audits = await deleteRows(ctx, vchNo);
        assert.deepEqual(audits, [
          {
            sr: 1,
            ac: TO.code,
            deleteuser: USERS.admin.user,
            mainuser: USERS.admin.user,
            crfine: 5.5,
            drfine: 0,
          },
          {
            sr: 2,
            ac: FROM.code,
            deleteuser: USERS.admin.user,
            mainuser: USERS.admin.user,
            crfine: 0,
            drfine: 5.5,
          },
        ]);
        assert.deepEqual(await sourceRows(ctx, vchNo), []);
        assert.deepEqual(await ledgerRows(ctx, vchNo), []);
        assert.deepEqual(await rojmelRows(ctx, vchNo), []);
        assert.deepEqual(await remarkRows(ctx, vchNo), []);
        return {
          observation: `deleted ${vchNo}; two desktop-style audit rows retained, remark removed`,
          expected: 'two DELETE_DATA rows with the signed-in delete user and no active effects',
          database: { audits, source: [], ledger: [], rojmel: [], remarks: [] },
          downstream: { reversed: true },
        };
      },
    ),
    C(
      'scope.sentinel-tenant',
      'T11',
      'mutation',
      'Every Fine JV query carries the authenticated tenant and company/location/year/book scope; the feature sentinel has the same visible number in another tenant.',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await sentinelSnapshot(ctx.owner);
        const vchNo = await create(page, twoRows({ fine: '2.25' }));
        const after = await sentinelSnapshot(ctx.owner);
        assert.deepEqual(after, before);
        return {
          observation: `Fine JV ${vchNo} left the cross-tenant sentinel unchanged`,
          expected: 'cross-scope sentinel byte-for-byte unchanged',
          database: { before, after },
          downstream: { isolated: true },
        };
      },
    ),
    C(
      'rights.print-denied',
      'T11',
      'refusal',
      'TR_CONTRA.cs:3000-3004: a user without UserPrint may view the form but FineJvBill printing is refused.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '2.75' }));
        const before = await sourceRows(ctx, vchNo);
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await openFineJv(viewer.page);
        await viewer.page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = recentRow(viewer.page, vchNo);
        const [printed] = await Promise.all([
          viewer.page.waitForEvent('popup'),
          row.getByRole('link', { name: 'Print', exact: true }).click(),
        ]);
        await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
        await printed.waitForLoadState();
        const text = (await printed.locator('body').textContent()) ?? '';
        await printed.close();
        assert.match(text, /forbidden/i);
        assert.match(text, /print/i);
        const after = await sourceRows(ctx, vchNo);
        assert.deepEqual(after, before);
        return {
          observation: `view-allowed user was refused FineJvBill for ${vchNo} without changing it`,
          expected: 'print permission is required; source remains unchanged',
          database: { before, after },
        };
      },
    ),
    C(
      'rights.journal-routes-refuse-fine-jv-book',
      'T11',
      'refusal',
      'MDI_FORM.cs:8360-8365: only the Fine Jv Entry menu opens a FINE JV book, so the Journal routes sharing CONTRA_DATA refuse it.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '1.75' }));
        const before = { source: await sourceRows(ctx, vchNo), counts: await countRows(ctx) };
        const answers = [];
        for (const [method, url] of [
          ['GET', `/api/journal/${vchNo}?coBook=${BOOK}`],
          ['DELETE', `/api/journal/${vchNo}?coBook=${BOOK}`],
          ['GET', `/api/journal/${vchNo}/print?coBook=${BOOK}&format=html`],
        ]) {
          const answer = await browserFetch(page, method, url);
          assert.equal(answer.status, 400, `${method} ${url} => ${answer.body}`);
          assert.match(answer.body, /MAIN_BOOK='JOURNAL'/);
          answers.push([method, url, answer.status]);
        }
        const after = { source: await sourceRows(ctx, vchNo), counts: await countRows(ctx) };
        assert.deepEqual(after, before);
        return {
          observation: `Journal read, delete and print refused the FINE JV voucher ${vchNo}: ${JSON.stringify(answers)}`,
          expected: "400 MAIN_BOOK='JOURNAL' and no change to the Fine JV voucher",
          database: { before, after },
        };
      },
    ),

    C(
      'concurrency.stale-second-save',
      'T12',
      'refusal',
      'WP-35 cases.md D2; TR_CONTRA.cs:2739 rewrites rows; D17 prevents hosted lost updates.',
      async (ctx) => {
        const { page: a } = await ctx.session();
        const { page: b } = await ctx.session(as(USERS.admin.user, 'wp35-fine-second'));
        const no = await create(a);
        await load(a, no);
        await openFineJv(b);
        await load(b, no);
        for (const n of [1, 2]) await label(a, `Fine row ${n}`).fill('11');
        assert.equal((await save(a, 'PUT')).status(), 200);
        const before = await tenantFingerprint(ctx);
        for (const n of [1, 2]) await label(b, `Fine row ${n}`).fill('10');
        const refused = await save(b, 'PUT');
        assert.equal(refused.status(), 409);
        assert.equal((await refused.json()).error, 'voucher-version-conflict');
        await b
          .locator('.msg[role="alert"]')
          .filter({
            hasText:
              'This voucher was changed by someone else after you opened it. Reload it before saving or deleting.',
          })
          .waitFor();
        assert.equal(await label(b, 'Fine row 2').inputValue(), '10.000');
        assert.deepEqual(await tenantFingerprint(ctx), before);
        const rows = await sourceRows(ctx, no);
        assert.equal(rows.find((r) => r.ac === FROM.code).drfine, 11);
        // A stale delete must also preserve the first operator's save.
        const [deleted] = await Promise.all([
          b.waitForResponse((r) => isApi(r, 'DELETE', `/fine-jv/${no}`)),
          b.locator('form').getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(deleted.status(), 409);
        assert.deepEqual(await tenantFingerprint(ctx), before);
        await openFineJv(b);
        await load(b, no);
        assert.equal(await label(b, 'Fine row 2').inputValue(), '11.000');
        return {
          observation: 'Stale save and delete refused; operator grid retained until reload.',
          expected: { status: 409, fine: 11 },
          database: rows,
        };
      },
    ),
    C(
      'retry.idempotent-replay',
      'T13',
      'mutation',
      'WP-35 cases.md D1; TR_CONTRA.cs:2723; hosted replay safety D18. A replayed Fine JV save answers with the first result and leaves exactly one voucher.',
      async (ctx) => {
        const { page } = await ctx.session();
        await openFineJv(page);
        await fillGrid(page, twoRows());
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
        const firstBody = await first.text();
        const result = JSON.parse(firstBody);
        const replay = await page.request.fetch(first.request());
        assert.equal(replay.status(), 201, await replay.text());
        assert.equal(replay.headers()['idempotency-replayed'], 'true');
        assert.equal(await replay.text(), firstBody);
        const rows = await ctx.rows(
          `SELECT "VCH_NO" vch FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          BOOK,
          String(result.vchNo).padStart(5, '0'),
        );
        assert.equal(rows.length, 2, JSON.stringify(rows));
        return {
          observation: 'replay answered the first Fine JV result',
          expected: 'one Fine JV voucher',
          database: { rows },
          downstream: { replay: 'idempotency-replayed true', rows: rows.length },
        };
      },
    ),
    ...['save', 'edit'].map((mode) =>
      C(
        `rollback.${mode}`,
        'T14',
        'refusal',
        'WP-35 cases.md; TR_CONTRA.cs:2739, :2886-2890; hosted atomic write set.',
        async (ctx) => {
          const { page } = await ctx.session();
          const before = await tenantFingerprint(ctx);
          const no = await create(
            page,
            twoRows({ fromDesc: 'MAIN NOTE', toDesc: 'BILL LINE NOTE' }),
          );
          const tables = changedTables(before, await tenantFingerprint(ctx)).filter(
            (t) => t !== 'api_command_receipt',
          );
          assert.deepEqual(
            [...tables].sort(),
            ['CONTRA_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA', 'TEMP_BOOK_DATA'].sort(),
          );
          // An edit must change the remark text too, or REMARK_DATA is rewritten to identical rows and a fingerprint
          // does not show the table the writer touches (Ac_Tax.cs:686-694 rebuilds it on every save).
          const reedit = async () => {
            for (const n of [1, 2]) await label(page, `Fine row ${n}`).fill('11');
            await label(page, 'It Desc row 1').fill('MAIN NOTE EDITED');
            await label(page, 'It Desc row 2').fill('BILL LINE NOTE EDITED');
          };
          await openFineJv(page);
          if (mode === 'edit') {
            await load(page, no);
            await reedit();
          } else await fillGrid(page, twoRows({ fromDesc: 'MAIN NOTE', toDesc: 'BILL LINE NOTE' }));
          const result = await rollbackMatrix(ctx, {
            tables,
            book: BOOK,
            headerTable: 'CONTRA_DATA',
            fixedVoucherNo: mode === 'edit',
            voucherNoOf: async (r) => (mode === 'edit' ? no : String((await r.json()).vchNo)),
            submit: async () => {
              const response = await save(page, mode === 'edit' ? 'PUT' : 'POST');
              if (response.status() >= 400) {
                await page.locator('.msg[role="alert"]').waitFor();
                if (mode === 'edit') {
                  await openFineJv(page);
                  await load(page, no);
                  assert.equal(await label(page, 'Fine row 2').inputValue(), '12.346');
                  await reedit();
                }
              }
              return response;
            },
          });
          return {
            observation: JSON.stringify(result),
            expected: 'Every fault rolls back the complete tenant',
            database: result,
          };
        },
      ),
    ),
    C(
      'rollback.delete',
      'T14',
      'refusal',
      'WP-35 cases.md; TR_CONTRA.cs:2961-2969 audit and reversal must be atomic.',
      async (ctx) => {
        const { page } = await ctx.session();
        const no = await create(page, twoRows({ toDesc: 'BILL LINE NOTE' }));
        await load(page, no);
        const submit = async () =>
          (
            await Promise.all([
              page.waitForResponse((r) => isApi(r, 'DELETE', `/fine-jv/${no}`)),
              page.locator('form').getByRole('button', { name: 'Delete', exact: true }).click(),
            ])
          )[0];
        const before = await tenantFingerprint(ctx);
        await withWriteFault(ctx, 'CONTRA_DATA', 'DELETE', async () => {
          assert.ok((await submit()).status() >= 400);
          assert.deepEqual(await tenantFingerprint(ctx), before);
          await page.locator('.msg[role="alert"]').waitFor();
        });
        await openFineJv(page);
        await load(page, no);
        const collapsed = page.getByRole('button', { name: '▸ Recent vouchers', exact: true });
        if (await collapsed.count()) await collapsed.click();
        const row = recentRow(page, no);
        const [printed] = await Promise.all([
          page.waitForEvent('popup'),
          row.getByRole('link', { name: 'Print', exact: true }).click(),
        ]);
        await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
        await printed.waitForLoadState();
        assert.match(await printed.content(), /BILL LINE NOTE/);
        await printed.close();
        assert.equal((await submit()).status(), 200);
        await page.getByText('Delete Success.', { exact: true }).waitFor();
        assert.deepEqual(await sourceRows(ctx, no), []);
        assert.deepEqual(await ledgerRows(ctx, no), []);
        assert.deepEqual(await remarkRows(ctx, no), []);
        assert.deepEqual(await rojmelRows(ctx, no), []);
        assert.equal((await deleteRows(ctx, no)).length, 2);
        return {
          observation: 'Fault preserves voucher and print; retry reverses once',
          expected: 'Atomic delete',
          database: { before, audit: await deleteRows(ctx, no) },
        };
      },
    ),
    C(
      'settings.lock-date',
      'T15',
      'refusal',
      'TR_CONTRA.cs:2686-2691: a Fine JV dated on or before CO_SET.LOCK_DATE is refused with the lock-date text after the year check passes; the setting is set for this case and cleared. Employee-code mandatory and company type B stay covered through HTTP in fineJv.routes.db.test.ts and financeLifecycle.db.test.ts.',
      async (ctx) => {
        const { page } = await ctx.session();
        const [{ op }] = await ctx.rows(
          `SELECT left("OP_DATE"::text,10) op FROM "YEAR_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
        );
        const dmy = op.split('-').reverse().join('/');
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          'feature-e2e',
          op,
        );
        try {
          const before = await countRows(ctx);
          await openFineJv(page);
          await fillGrid(page, twoRows({ fine: '1.5' }));
          await label(page, 'Vch Date').fill(op);
          const response = await save(page);
          const body = await response.text();
          assert.equal(response.status(), 400, body);
          assert.match(body, new RegExp(`Lock Date is = ${dmy} \\.\\.\\.\\.`), body);
          const after = await countRows(ctx);
          assert.deepEqual(after, before);
          return {
            observation: `dated ${op} (the lock date): 400 with the lock-date text; nothing written`,
            expected: { status: 400, lockDate: dmy, written: 0 },
            database: { before, after },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            'feature-e2e',
          );
        }
      },
    ),
    C(
      'print.fine-jv-bill',
      'T16',
      'output',
      "TR_CONTRA.cs:3021, :3061-3069 select FineJvBill.RPT: title 'Gold '/'Silver ' & BOOK_NAME, Party Name / Cr Fine / Dr Fine rows with their It Desc line, and the 'For : ' / 'Party signature.' / 'signature.' footer.",
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '7.125', toDesc: 'BILL LINE NOTE' }), {
          metal: 'G',
        });
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = recentRow(page, vchNo);
        const [printed] = await Promise.all([
          page.waitForEvent('popup'),
          row.getByRole('link', { name: 'Print', exact: true }).click(),
        ]);
        await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
        await printed.waitForLoadState();
        const html = await printed.content();
        await ctx.shot(printed, 'fine-jv-bill');
        await printed.close();
        for (const text of [
          `Gold ${BOOK_NAME}`,
          'Party Name',
          'Cr Fine',
          'Dr Fine',
          '7.125',
          'BILL LINE NOTE',
          FROM.name,
          TO.name,
          'For : ',
          'Party signature.',
          '>signature.<',
          'ORIGINAL',
          'Vch Date',
          'Vch No',
        ])
          assert(html.includes(text), `FineJvBill shows ${text}`);
        // The CR_FINE / DR_FINE fields are not suppressed (FineJvBill.xml:564-586): each row prints its zero side.
        assert.equal(html.split('>0.000<').length - 1, 2, 'one zero side per printed row');
        for (const absent of ['Total', 'Authorised Signatory', 'Bank Details'])
          assert(!html.includes(absent), `FineJvBill has no ${absent}`);
        return {
          observation: `Fine JV ${vchNo} printed as Gold ${BOOK_NAME} with its description and signatures`,
          expected:
            'the FineJvBill title, columns, It Desc line and footer, with no total or bank block',
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'TR_CONTRA Save is the desktop &Save mnemonic; N163 marks Fine JV Save with data-save-mnemonic.',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await countRows(ctx);
        await openFineJv(page);
        await fillGrid(page, twoRows({ fine: '9.75' }));
        const [response] = await Promise.all([
          page.waitForResponse((response) => isApi(response, 'POST', '/fine-jv')),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const after = await countRows(ctx);
        assert.equal(after.source - before.source, 2);
        return {
          observation: 'Alt+S posted the two Fine JV source rows',
          expected: 'desktop Save mnemonic creates one paired transfer',
          database: { before, after },
          downstream: { createdRows: 2 },
        };
      },
    ),
    C(
      'keyboard.voucher-number-enter-opens',
      'T17',
      'read-only',
      'TR_CONTRA tVchNo_KeyDown (N172): Enter in Vch No opens the typed voucher, as on Contra Entry.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await create(page, twoRows({ fine: '1.125' }));
        await openFineJv(page);
        const box = label(page, 'Vch No');
        await box.fill(vchNo);
        await box.press('Enter');
        await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
        const grid = await gridValues(page);
        assert.deepEqual(
          grid.map((row) => row.fine),
          ['1.125', '1.125'],
        );
        return {
          observation: `Enter on ${vchNo} opened it with ${JSON.stringify(grid)}`,
          expected: 'the typed voucher opens for update',
        };
      },
    ),

    C(
      'keyboard.item-type-enters-grid-and-fine-cells-walk',
      'T17',
      'read-only',
      "TR_CONTRA.cs:3419-3429: Enter on Item Type enters grid row 1; :1625-1631 only row 1's Cr/Dr is editable; :2032-2068 Enter walks CrFine then DrFine through the read-only counterpart cell and, after the last row's DrFine, adds the next account row at its AcCode; :2033 and :2040 a zero fine keeps the cursor. At 1366x768.",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openFineJv(page);
        // Date -> Item Type is the shared Enter; Item Type -> Cr/Dr of row 1 is TR_CONTRA's cboItemTyp_KeyDown.
        await label(page, 'Vch Date').focus();
        await enterTo(page, 'fine-jv-metal');
        await enterTo(page, 'Cr/Dr row 1');
        assert.equal(
          await label(page, 'Cr/Dr row 1').isEnabled(),
          true,
          'row 1 side is the operator',
        );
        assert.equal(
          await label(page, 'Cr/Dr row 2').isEditable(),
          false,
          'later sides are read-only',
        );
        assert.equal(await label(page, 'Cr/Dr row 2').inputValue(), 'CR');
        // Row 1 (DR): side, account, description, then CrFine (read-only, traversed) and DrFine (its own cell).
        await enterTo(page, 'AcCode row 1');
        await pickByKeyboard(page, 1, FROM.code);
        await enterTo(page, 'It Desc row 1');
        await enterTo(page, 'CrFine row 1');
        assert.equal(await label(page, 'CrFine row 1').isEditable(), false);
        await enterTo(page, 'Fine row 1');
        await page.keyboard.press('Enter');
        assert.equal(await focusedName(page), 'Fine row 1', 'a zero fine keeps the cursor');
        await page.keyboard.type('5.125');
        // DrFine of a row that is not the last goes on to the next row's first cell.
        await enterTo(page, 'Cr/Dr row 2');
        await enterTo(page, 'AcCode row 2');
        await pickByKeyboard(page, 2, TO.code);
        await enterTo(page, 'It Desc row 2');
        await enterTo(page, 'Fine row 2');
        await page.keyboard.press('Enter');
        assert.equal(await focusedName(page), 'Fine row 2', 'a zero CrFine keeps the cursor');
        await page.keyboard.type('5.125');
        // CrFine is this CR row's own cell, so DrFine is the counterpart; leaving it adds the next account row.
        await enterTo(page, 'DrFine row 2');
        assert.equal(await label(page, 'DrFine row 2').isEditable(), false);
        assert.equal(await label(page, 'Cr/Dr row 3').count(), 0);
        await enterTo(page, 'AcCode row 3');
        assert.equal(
          await label(page, 'Cr/Dr row 3').inputValue(),
          'CR',
          'the new row takes the other side',
        );
        assert.equal(await label(page, 'Cr/Dr row 3').isEditable(), false);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
        await ctx.shot(page, 'keyboard');
        return {
          observation:
            'Item Type -> Cr/Dr row 1 -> AcCode -> It Desc -> CrFine (read-only) -> Fine; zero stays; DrFine -> next row; the last DrFine appended row 3 at AcCode',
          expected: 'the desktop Enter chain of TR_CONTRA in FINE JV mode',
        };
      },
    ),
    C(
      'keyboard.later-rows-follow-row-one-side',
      'T17',
      'read-only',
      'TR_CONTRA.cs:1530-1545 and :1625-1631: row 1 chooses its side and every later row takes the other, read-only; a CR first row makes the later rows DR and their DrFine the cell that takes the weight.',
      async (ctx) => {
        const { page } = await ctx.session();
        await openFineJv(page);
        await page.getByRole('button', { name: '+ Add line', exact: true }).click();
        assert.deepEqual(
          (await gridValues(page)).map((row) => row.crdr),
          ['DR', 'CR', 'CR'],
        );
        await label(page, 'Cr/Dr row 1').selectOption('CR');
        assert.deepEqual(
          (await gridValues(page)).map((row) => row.crdr),
          ['CR', 'DR', 'DR'],
        );
        for (const n of [2, 3]) {
          assert.equal(await label(page, `Cr/Dr row ${n}`).isEditable(), false);
          // The weight is typed in the cell of the row's own side: DrFine for a DR row.
          assert.equal(
            await page.locator(`[data-cell="dr-${n}"] input`).getAttribute('aria-label'),
            `Fine row ${n}`,
          );
          assert.equal(await label(page, `CrFine row ${n}`).isEditable(), false);
        }
        return {
          observation:
            'rows DR/CR/CR became CR/DR/DR when row 1 was set to CR; rows 2 and 3 are read-only',
          expected: 'later rows take the other side of row 1 and cannot be edited',
        };
      },
    ),
    C(
      'typing.description-upper-case-without-apostrophe',
      'T17',
      'mutation',
      'TR_CONTRA.cs:2621-2633 (TR_CONTRA_KeyPress): every typed key is upper-cased and key 39, the apostrophe, is swallowed; the text reaches CONTRA_DATA, AC_DATA, ROJ_MEL_DATA and REMARK_DATA. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openFineJv(page);
        await fillGrid(page, twoRows({ fine: '2.5' }));
        await label(page, 'It Desc row 1').pressSequentially("k2 giver's note");
        await label(page, 'It Desc row 2').pressSequentially("k2 taker's note");
        assert.equal(await label(page, 'It Desc row 1').inputValue(), 'K2 GIVERS NOTE');
        assert.equal(await label(page, 'It Desc row 2').inputValue(), 'K2 TAKERS NOTE');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const texts = await ctx.rows(
          `SELECT 'CONTRA_DATA' t,coalesce("IT_DESC",'') d FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'AC_DATA',coalesce("IT_DESC",'') FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'ROJ_MEL_DATA',coalesce("IT_DESC",'') FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           UNION ALL SELECT 'REMARK_DATA',coalesce("VCH_REMARK",'') FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
           ORDER BY 1,2`,
          vchNo,
        );
        const byTable = {};
        for (const { t, d } of texts) (byTable[t] ??= []).push(d);
        // Each table holds both descriptions (the mirror row carries row 1's), upper case, with no apostrophe.
        assert.deepEqual(byTable, {
          AC_DATA: ['K2 GIVERS NOTE', 'K2 TAKERS NOTE'],
          CONTRA_DATA: ['K2 GIVERS NOTE', 'K2 TAKERS NOTE'],
          REMARK_DATA: ['K2 GIVERS NOTE', 'K2 TAKERS NOTE'],
          ROJ_MEL_DATA: ['K2 GIVERS NOTE', 'K2 TAKERS NOTE'],
        });
        await openFineJv(page);
        await load(page, vchNo);
        assert.equal(await label(page, 'It Desc row 1').inputValue(), 'K2 GIVERS NOTE');
        return {
          observation: `voucher ${vchNo}: "k2 giver's note" and "k2 taker's note" were held as K2 GIVERS NOTE and K2 TAKERS NOTE in all four tables`,
          expected: 'upper case, no apostrophe',
          database: { byTable },
          downstream: { reopened: await gridValues(page) },
        };
      },
    ),
    C(
      'list.f1-fine-columns-and-recent-total',
      'T17',
      'read-only',
      'TR_CONTRA.cs:3135-3156: F1 in FINE JV mode lists one line per voucher, account and description with the summed CrFine and DrFine, and Load reopens the voucher; the recent-voucher Total is the weight moved, not 0 (B109). At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const vchNo = await create(
          page,
          twoRows({ fine: '5.125', fromDesc: 'FROM LINE', toDesc: 'TO LINE' }),
        );
        await openFineJv(page);
        await label(page, 'Vch No').press('F1');
        await page.locator('[data-f1-list] thead th').first().waitFor();
        const heads = (await page.locator('[data-f1-list] thead th').allInnerTexts()).map((t) =>
          t.trim(),
        );
        assert.deepEqual(heads, [
          'Vch No',
          'Vch Date',
          'Party Name',
          'Vch Desc',
          'User',
          'CrFine',
          'DrFine',
          '',
        ]);
        await page.waitForFunction(() =>
          document.activeElement?.matches('[data-f1-list] button[data-voucher-load]'),
        );
        const mine = page.locator('[data-f1-list] tbody tr').filter({
          has: page.getByRole('cell', { name: vchNo, exact: true }),
        });
        assert.equal(await mine.count(), 2);
        const lines = await mine.evaluateAll((rows) =>
          rows.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.innerText.trim())),
        );
        const date = todayLocal().split('-').reverse().join('/');
        // The receiver (CR_FINE) and the giver (DR_FINE) are separate lines, the account names in alphabetical order.
        assert.deepEqual(lines, [
          [vchNo, date, TO.name, 'TO LINE', USERS.admin.user, '5.125', '0.000', 'Load'],
          [vchNo, date, FROM.name, 'FROM LINE', USERS.admin.user, '0.000', '5.125', 'Load'],
        ]);
        await ctx.shot(page, 'f1');
        // The recent-voucher list shows one line for the voucher and its Total is the weight moved. The F1 table above it
        // has cells of the same voucher number, so the row is read inside the Recent vouchers panel.
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const panel = page
          .getByRole('button', { name: '▾ Recent vouchers', exact: true })
          .locator('xpath=ancestor::div[contains(@class,"panel")][1]');
        const recent = panel
          .locator('tbody tr')
          .filter({ has: page.getByRole('cell', { name: vchNo, exact: true }) });
        await recent.first().waitFor();
        assert.equal(await recent.count(), 1, 'one recent line per voucher');
        assert.equal((await recent.getByRole('cell').nth(3).innerText()).trim(), '5.125');
        // Load from F1 reopens the voucher for update and closes the list.
        await mine.first().getByRole('button', { name: 'Load', exact: true }).click();
        await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
        assert.equal(await page.locator('[data-f1-list]').count(), 0);
        assert.deepEqual(
          (await gridValues(page)).map((row) => [row.crdr, row.code, row.fine]),
          [
            ['DR', FROM.code, '5.125'],
            ['CR', TO.code, '5.125'],
          ],
        );
        return {
          observation: `voucher ${vchNo}: F1 listed ${JSON.stringify(lines)}; the recent list Total reads 5.125`,
          expected:
            'the desktop help columns with CrFine and DrFine, and a fine total in the recent list',
          downstream: { lines },
        };
      },
    ),
    C(
      'downstream-report',
      'T18',
      'mutation',
      'WP-35 cases.md D8; TR_CONTRA.cs:2787-2788, :2886-2889; cell leave rounds to three decimals (:1689-1692).',
      async (ctx) => {
        const { page } = await ctx.session();
        const no = await create(page, twoRows({ toDesc: 'BILL LINE NOTE' }));
        const reports = [];
        for (const party of [TO, FROM]) {
          await page.goto('/reports/account-ledger');
          await page.locator('#al-view').selectOption('detail');
          await page.getByLabel('Account', { exact: true }).fill(party.code);
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) => new URL(r.url()).pathname === '/api/reports/account-ledger',
            ),
            page.getByRole('button', { name: 'Run', exact: true }).click(),
          ]);
          assert.equal(response.status(), 200);
          const data = await response.json();
          const entries = data.rows.filter((r) => r.vchNo === no && r.book === BOOK);
          assert.equal(entries.length, 1);
          assert.equal(entries[0].drGold, party === FROM ? 12.346 : 0);
          assert.equal(entries[0].crGold, party === TO ? 12.346 : 0);
          // The shared CI database holds other books' vouchers with the same number: pin the FINE JV row and
          // wait for its rendered weight rather than reading the first match once. The voucher is found by its own
          // cell (see recentRow): the row text runs number and date together, so voucher 00002 dated 01/12/2026 reads
          // "0000201/12/2026" and matched voucher 00020.
          const row = page
            .locator('table.grid tbody tr')
            .filter({ has: page.getByRole('cell', { name: no, exact: true }) })
            .filter({ hasText: 'FINE JV' })
            .filter({ hasText: '12.346' });
          await row.first().waitFor();
          assert.match(await row.first().innerText(), /12\.346/);
          reports.push({ account: party.code, data });
        }
        const legs = await ledgerRows(ctx, no);
        assert.deepEqual(
          legs.map((r) => [r.ac, r.sign, r.fine]).sort(),
          [
            [FROM.code, '-', 12.346],
            [TO.code, '+', 12.346],
          ].sort(),
        );
        // The frozen drill-down assertion remains executable even if the report has not wired it yet.
        await page
          .locator('table.grid tbody tr')
          .filter({ has: page.getByRole('cell', { name: no, exact: true }) })
          .filter({ hasText: 'FINE JV' })
          .first()
          .dblclick();
        await page.waitForURL(/\/txn\/fine-jv/);
        await page.getByRole('button', { name: `Update #${no}`, exact: true }).waitFor();
        assert.equal(await label(page, 'Fine row 2').inputValue(), '12.346');
        return {
          observation: 'Fine movement and voucher drill-down checked',
          expected: { dr: 12.346, cr: 12.346 },
          database: legs,
          downstream: reports,
        };
      },
    ),
    C(
      'drilldown.clicked-book',
      'T18',
      'read-only',
      'RP_LEDR.cs:10624-10644 installs the clicked row CO_BOOK; :10788-10793 opens TR_CONTRA for a FINE JV row.',
      async (ctx) => {
        const { page } = await ctx.session();
        const SECOND = 'FJ2';
        const cleanBook = async () => {
          for (const table of [
            'CONTRA_DATA',
            'AC_DATA',
            'ROJ_MEL_DATA',
            'REMARK_DATA',
            'TEMP_BOOK_DATA',
          ])
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
              ctx.tenantId,
              SECOND,
            );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
            ctx.tenantId,
            SECOND,
          );
        };
        await cleanBook();
        try {
          // A second active FINE JV book; BookSelect prefers FJV, so only the query string can select this one.
          const columns = (
            await ctx.rows(
              `SELECT column_name c FROM information_schema.columns WHERE table_schema='public' AND table_name='BOOK_DATA' AND column_name<>'row_id' AND $1::text IS NOT NULL ORDER BY ordinal_position`,
            )
          ).map((r) => `"${r.c}"`);
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "BOOK_DATA" (${columns.join(',')}) SELECT ${columns
              .map((c) =>
                c === '"CO_BOOK"' ? `'${SECOND}'` : c === '"BOOK_NAME"' ? `'Fine JV Two'` : c,
              )
              .join(',')} FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' LIMIT 1`,
            ctx.tenantId,
          );
          await openFineJv(page);
          const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
          await book.selectOption(SECOND);
          await fillGrid(page, twoRows({ fine: '4.5' }));
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const no = String((await response.json()).vchNo).padStart(5, '0');
          await page.goto(`/txn/fine-jv?vch=${no}&book=${SECOND}`);
          await page.getByRole('button', { name: `Update #${no}`, exact: true }).waitFor();
          assert.equal(await book.inputValue(), SECOND, 'the clicked book is installed');
          assert.equal(await label(page, 'Fine row 2').inputValue(), '4.500');
          return {
            observation: `?book=${SECOND} opens voucher ${no} of that book`,
            expected: { book: SECOND, voucher: no },
          };
        } finally {
          await cleanBook();
        }
      },
    ),
    C(
      'reopen.row-one-sum-cr-and-dr-fine',
      'T08',
      'mutation',
      'TR_CONTRA.cs:2467 groups the LDR_TYPE 1 records of row 1 and :2500-2513 shows Sum CrFine and Sum DrFine in its two fine columns; a row 1 paired with rows on both sides shows both. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // Row 1 (net DR 60) against CR 100 and DR 40: mirrors Dr 100 (of the CR row) and Cr 40 (of the DR row). The grid can
        // no longer key this shape (a later row's Cr/Dr is read-only, TR_CONTRA.cs:1625-1631), but vouchers of an older
        // web version and of the API have it, and the reopen has to show them as the desktop does.
        const vchNo = await createViaApi(page, [
          { crdr: 'DR', acCode: FROM.code, fine: 60, itDesc: 'NET' },
          { crdr: 'CR', acCode: TO.code, fine: 100 },
          { crdr: 'DR', acCode: THIRD.code, fine: 40 },
        ]);
        await openFineJv(page);
        await load(page, vchNo);
        const cell = (name) => page.locator(`[data-cell="${name}"]`).innerText();
        assert.equal((await cell('cr-1')).trim(), '40.000', 'row 1 Sum CrFine');
        assert.equal((await cell('dr-1')).trim(), '100.000', 'row 1 Sum DrFine');
        assert.equal(await label(page, 'CrFine total').innerText(), '100.000');
        assert.equal(await label(page, 'DrFine total').innerText(), '100.000');
        // Row 1 follows the other rows: lowering the DR row to 10 shows Cr 10 and Dr 100, and a save keeps it balanced.
        await label(page, 'Fine row 3').fill('10.000');
        assert.equal((await cell('cr-1')).trim(), '10.000');
        assert.equal((await cell('dr-1')).trim(), '100.000');
        const updated = await save(page, 'PUT');
        assert.equal(updated.status(), 200, await updated.text());
        const sums = (
          await ctx.rows(
            `SELECT coalesce(sum("CR_FINE"),0)::float cr, coalesce(sum("DR_FINE"),0)::float dr FROM "CONTRA_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND "LDR_TYPE"='1'`,
            vchNo,
          )
        )[0];
        assert.deepEqual([sums.cr, sums.dr], [10, 100]);
        await openFineJv(page);
        await load(page, vchNo);
        assert.equal((await cell('cr-1')).trim(), '10.000');
        assert.equal((await cell('dr-1')).trim(), '100.000');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
        return {
          observation: `voucher ${vchNo}: row 1 shows Cr 40 / Dr 100, then Cr 10 / Dr 100 after the edit`,
          expected: 'Sum CrFine and Sum DrFine of the mirror records',
          database: { mirrorSums: sums },
          downstream: { rowOneAfterEdit: [await cell('cr-1'), await cell('dr-1')] },
        };
      },
    ),
    C(
      'balance.fine-label-before-voucher-time',
      'T04',
      'read-only',
      'DC_Main.MsAcBal (DC_Main.cs:1463) fills LOpAmt for a FINE JV book with the gold or silver fine before the voucher time (TR_CONTRA.cs:1975-2025): "<n> : Cr Fine" / "<n> : Dr Fine". At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const read = async () => {
          await page.waitForTimeout(600);
          const text = (await page.locator('[aria-label="Account balance"]').innerText()).trim();
          if (text === ': Fine') return 0;
          const m = /^(\d+\.\d{3}) : (Cr|Dr) Fine$/.exec(text);
          assert.ok(m, `label text ${text}`);
          return (m[2] === 'Cr' ? 1 : -1) * Number(m[1]);
        };
        // Entry times have one-second resolution and the label reads strictly before the screen's clock, which the
        // server cuts to whole seconds. The case before this one saved and edited a voucher on this account moments
        // ago: read in the same second, the first figure would leave it out and the second would count it.
        await page.waitForTimeout(1200);
        await openFineJv(page);
        await pickAccount(page, 1, FROM.code);
        const before = await read();
        const vchNo = await create(page, twoRows({ fine: '5.5' }));
        await page.waitForTimeout(1200);
        await openFineJv(page);
        await pickAccount(page, 1, FROM.code);
        const after = await read();
        assert.equal(
          Math.round((after - before) * 1000) / 1000,
          -5.5,
          `before ${before} after ${after}`,
        );
        await openFineJv(page);
        await load(page, vchNo);
        assert.equal(await read(), before, 'balance before the saved voucher time');
        return {
          observation: `FROM gold fine ${before} before, ${after} after, ${before} on reopening ${vchNo}`,
          expected: 'fine opening before the voucher time, Cr minus Dr',
        };
      },
    ),
    C(
      'edit.re-trfr-flag',
      'T09',
      'mutation',
      'TR_CONTRA.cs:2454-2457 (DATA_TRFR or RE_TRFR Y on reopen counts as transferred) and :2806-2812 (save writes DATA_TRFR N and RE_TRFR Y for it, N otherwise)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const flags = async (vchNo) =>
          (
            await ctx.rows(
              `SELECT coalesce("DATA_TRFR",'') d, coalesce("RE_TRFR",'') r FROM "CONTRA_DATA"
                WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
              vchNo,
            )
          ).map((r) => `${r.d}/${r.r}`);
        const vchNo = await create(page, twoRows({ fine: '3' }));
        assert.deepEqual(await flags(vchNo), ['N/N', 'N/N']);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CONTRA_DATA" SET "DATA_TRFR"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          vchNo,
        );
        await openFineJv(page);
        await load(page, vchNo);
        const updated = await save(page, 'PUT');
        assert.equal(updated.status(), 200, await updated.text());
        assert.deepEqual(await flags(vchNo), ['N/Y', 'N/Y']);
        return {
          observation: `voucher ${vchNo}: flags ${(await flags(vchNo)).join(', ')}`,
          expected: 'N/Y on every row',
          database: { flags: await flags(vchNo) },
          downstream: {
            legs: (
              await ctx.rows(
                `SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
                vchNo,
              )
            )[0].n,
          },
        };
      },
    ),
  ],
};
