import { openByHeading, settingsClerkReadCase } from './settingsClerkRead.mjs';
import { closePrintMenu, leavePrintMenuByEnter } from './printMenu.mjs';
import { assertPaper, measurePaper, shootSheets, withCompanyHead } from './desktopPaperCases.mjs';
import { newRow } from './gridRows.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { cancelNumberCase } from './returnFormProofs.mjs';
import assert from 'node:assert/strict';
import { pickVoucher, readVoucherHelp } from './voucherHelpShared.mjs';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { businessToday, fiscalYearStart } from '../fixtures/businessClock.mjs';
import {
  FIXTURE_MANIFEST,
  ITEMS,
  PARTIES,
  USERS,
  sentinelSnapshot,
} from '../fixtures/catalogue.mjs';
import { rollbackMatrix } from '../faults.mjs';
import { TENANT, seedApprovalTag } from './approvalHelpers.mjs';
import { isoOfBox } from './dateBox.mjs';
import { zoomCases } from './orderCancelZoom.mjs';
import { desktopBookCases } from './orderCancelDesktopBook.mjs';

/**
 * Feature: Other → Order Cancel (desktop TR_SL_ORD_ADJ, opened with CurBookHelp('ORDER CANCEL'), MDI_FORM.cs:8628-8639;
 * web /txn/order-cancel).
 *
 * Expected values come from the desktop source, not from the web:
 * - Grid MSG (MSG_CLEAR, TR_SL_ORD_ADJ.cs:2140-2218): Sr, OrdNo, AcCode, Ac Name, It Desc, OrdAmt, AdjAmt, KsarAmt,
 *   PaidAmt, PaiidAc, Paid Ac Name; a new row's PaiidAc is the cash account (CommPassAdd :2255-2263).
 * - The OrdNo help lists the orders whose advance is not used up (:2499-2526); picking one puts the open advance in
 *   OrdAmt and AdjAmt (:2542-2560). PaidAmt = AdjAmt - KsarAmt (CommPassTotal :2447). Totals per column (:2220-2253).
 * - Save (:3410-3680): one SL_ORD_ADJ row per grid row with ENTRY_TYPE 'C', ORD_SIGN '-', ORD_AMT = AdjAmt,
 *   ORD_BAL_AMT = OrdAmt, PAID_AC/PAID_AMT/KASAR_AMT and the order key; TEMP_BOOK_DATA; Order_Adj_Ledr legs
 *   STR(SR_NO)+'01'/'02' for the refund and '03'/'04' for the kasar (Ac_Ledr.cs:928-937); Order_Adj_Rojmel the same
 *   without the cash account's own row (Ac_Rojmel.cs:392-400).
 * - Delete (:3726-3756): "Are You Sure To Delete This Voucher now?", then "Delete Success."; no DELETE_DATA row.
 * - Print (:3794-3849): OrderCancelVch, one receipt per grid row (report-specs/OrderCancelVch.spec.json).
 * - Year check (:3452-3457): "You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...".
 * AdjAmt and KsarAmt have no bound on the desktop (:2447, :2729-2736, :3527-3585), and the web takes them as typed. What
 * it still refuses is an amount above an advance that another voucher used meanwhile; that text is the web's own.
 */
const BOOK = 'ORC';
const ORDER_BOOK = 'SOR';
const CASH = 'CASH';
const KASAR = 'KASAR';
const BANK = PARTIES.bank;
const CUSTOMER = PARTIES.local;
const OTHER = PARTIES.interState;
const WRITE_SET = ['AC_DATA', 'ROJ_MEL_DATA', 'SL_ORD_ADJ', 'TEMP_BOOK_DATA'];
const OUT_OF_YEAR =
  'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...';
const startYear = fiscalYearStart();
/** Today in the shop, the date the screen opens on (fixtures/businessClock.mjs). */
const todayLocal = () => businessToday();
const STR = (n) => String(n).padStart(10, ' ');
const RUN = Date.now().toString(36).slice(-6).toUpperCase();
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `order-cancel.${id}`,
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
const label = (page, text) => page.getByLabel(text, { exact: true });
/** The harness accepts every confirm; this records what each one asked. */
const dialogs = (page) => {
  const asked = [];
  page.on('dialog', (dialog) => asked.push(dialog.message()));
  return asked;
};
const pathOf = (response) => new URL(response.url()).pathname;

// ───────────── the Sales Order screen makes the orders (the thing under test is never seeded) ─────────────
const LINE = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '5',
  net: '5',
  touch: '100',
  rate: '1500',
  labour: '40',
};

async function createOrder(page, { customer = CUSTOMER.code, advance = 0, upi, cheque } = {}) {
  await page.goto('/txn/sales-order');
  await page.getByRole('heading', { name: 'Sales Order', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
  for (let i = 0; i < 50 && (await book.inputValue()) !== ORDER_BOOK; i++)
    await page.waitForTimeout(100);
  await page.waitForFunction(() => {
    const input = document.querySelector('[aria-label="Labour rate item 1"]');
    return input && !input.matches(':disabled');
  });
  const party = label(page, 'Customer account');
  await party.fill(customer);
  await party.locator('xpath=..').getByText(customer, { exact: true }).first().waitFor();
  await party.press('Enter');
  const item = label(page, 'Item code 1');
  await item.fill(LINE.item);
  await item.press('Escape');
  // U222: Touch is not a cell of the Lite Sales Order grid; it sits in the line's specifications.
  {
    const specs = page
      .getByRole('form', { name: 'Sales Order editor' })
      .locator('details')
      .filter({
        has: page.locator('summary', { hasText: `Item 1 specifications and components` }),
      });
    for (let i = 0; i < 5 && !(await specs.evaluate((el) => el.open)); i += 1)
      await specs.locator('summary').click();
  }
  // The new row's LType is MsLbrType (CO_SET.LBR_TYPE blank = 'G', TR_SALE_ORD.cs:5542); these figures were measured
  // on net-weight labour, so the operator types N in the LType cell (U222/B221).
  await label(page, 'Labour type item 1').fill('N');
  for (const [name, key] of [
    ['Pieces', 'pcs'],
    ['Gross weight', 'gross'],
    ['Net weight', 'net'],
    ['Touch', 'touch'],
    ['Rate', 'rate'],
    ['Labour rate', 'labour'],
  ])
    await label(page, `${name} item 1`).fill(LINE[key]);
  await label(page, 'Labour rate item 1').press('Tab');
  if (advance) await label(page, 'Upi / Cash Amt').fill(String(advance));
  if (cheque) {
    await label(page, 'Cheque Amt').fill(String(cheque));
    await label(page, 'Bank A/c').fill(BANK.code);
    await label(page, 'Cheque No').fill('654321');
  }
  if (upi) {
    await page.locator('#sales-header-upiAmount').press('F1'); // PnlUpi (TR_SALE_ORD.cs:10868-10878)
    await label(page, 'UPI AcCode line 1').fill(BANK.code);
    await label(page, 'UPI Type line 1').fill('GPAY');
    await label(page, 'UPI Id line 1').fill(`OC${RUN}${Math.random().toString(36).slice(2, 7)}`);
    await label(page, 'UPI Amt line 1').fill(String(upi));
  }
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => pathOf(r) === '/api/sales-orders' && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}

// ───────────── the Order Cancel screen ─────────────
async function openCancel(page) {
  await page.goto('/txn/order-cancel');
  await page.getByRole('heading', { name: 'Order Cancel', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'the provisioned ORDER CANCEL book is selected');
  // A new row's PaiidAc comes from the book (slot 1).
  for (let i = 0; i < 50 && (await label(page, 'PaiidAc row 1').inputValue()) !== CASH; i++)
    await page.waitForTimeout(100);
  return book;
}

/** Enter on the OrdNo cell opens the pending-order help; typing the number and Enter picks it. */
async function pickOrder(page, row, ordNo) {
  const cell = label(page, `OrdNo row ${row}`);
  const [list] = await Promise.all([
    page.waitForResponse((r) => pathOf(r) === '/api/order-cancel/pending-orders'),
    cell.press('Enter'),
  ]);
  assert.equal(list.status(), 200, await list.text());
  const help = page.getByRole('dialog', { name: 'Pending orders' });
  await help.waitFor();
  await label(page, 'Search pending orders').fill(ordNo);
  await help.locator(`tr[data-order="${ordNo}"]`).first().waitFor();
  await label(page, 'Search pending orders').press('Enter');
  await help.waitFor({ state: 'detached' });
  assert.equal(await cell.inputValue(), ordNo);
}

async function setAmount(page, name, row, value) {
  const input = label(page, `${name} row ${row}`);
  await input.fill(String(value));
  await input.press('Tab');
}

async function setPaidAc(page, row, code) {
  const input = label(page, `PaiidAc row ${row}`);
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
  await page.waitForFunction(
    (name) => document.querySelector(`[aria-label="${name}"]`)?.value.trim(),
    `Paid Ac Name row ${row}`,
  );
}

async function addRow(page) {
  await newRow(page);
}

async function fillRow(page, row, { ordNo, desc, adj, kasar, paidAc }) {
  if (row > 1 && !(await label(page, `OrdNo row ${row}`).count())) await addRow(page);
  await pickOrder(page, row, ordNo);
  if (desc !== undefined) await label(page, `It Desc row ${row}`).fill(desc);
  if (adj !== undefined) await setAmount(page, 'AdjAmt', row, adj);
  if (kasar !== undefined) await setAmount(page, 'KsarAmt', row, kasar);
  if (paidAc) await setPaidAc(page, row, paidAc);
}

async function save(page, method = 'POST', { keepMenu } = {}) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === method &&
        (method === 'POST'
          ? pathOf(r) === '/api/order-cancel'
          : /^\/api\/order-cancel\/\d+$/.test(pathOf(r))),
    ),
    page.locator('button[data-save-mnemonic]').click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}

async function create(page, rows) {
  await openCancel(page);
  for (const [i, row] of rows.entries()) await fillRow(page, i + 1, row);
  const response = await save(page);
  assert.equal(response.status(), 201, await response.text());
  const { vchNo } = await response.json();
  await page.getByText(`Posted — Order Cancel #${vchNo}`).waitFor();
  return String(vchNo).padStart(5, '0');
}

async function load(page, vchNo) {
  const box = page.locator('#order-cancel-vch-no');
  await box.fill(vchNo);
  const [response] = await Promise.all([
    page.waitForResponse((r) => pathOf(r) === `/api/order-cancel/${vchNo}`),
    box.press('Enter'),
  ]);
  assert.equal(response.status(), 200, await response.text());
  await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
}

// ───────────── database reads ─────────────
const adjRows = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"ORD_NO" ord,"AC_CODE" ac,"ENTRY_TYPE" entry,"ORD_SIGN" sign,"VCH_TYPE" vtype,
            "BOOK_NAME" book,"ORD_YRCD" yr,"ORD_DBCD" ordbook,"ORD_LC" lc,"ORD_AC_CODE" ordac,
            "ORD_AMT"::float adj,"ORD_BAL_AMT"::float bal,"KASAR_AMT"::float kasar,"PAID_AMT"::float paid,
            "PAID_AC" paidac,coalesce("IT_DESC",'') "desc",btrim("MAIN_USER") mainuser,"HD_VCH_NO" hidden
       FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );
const ledger = (ctx, vchNo) =>
  ctx.rows(
    `SELECT right("LEDR_KEY",12) tail,length("LEDR_KEY")::int len,btrim("AC_CODE") ac,btrim("LD_CODE") ld,
            "DR_AMT"::float dr,"CR_AMT"::float cr,coalesce("IT_DESC",'') "desc",btrim("PARTY_AC_CODE") party
       FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );
const dayBook = (ctx, vchNo) =>
  ctx.rows(
    `SELECT substr("LEDR_KEY",22,2) type,btrim(substr("LEDR_KEY",24)) line,btrim("AC_CODE") ac,
            "DR_AMT"::float dr,"CR_AMT"::float cr,"AC_NAME" name
       FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );
const counts = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(*) FROM "SL_ORD_ADJ" WHERE tenant_id=$1)::int adj,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ledger,
              (SELECT count(*) FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int rojmel,
              (SELECT count(*) FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int hidden`,
    )
  )[0];
const balance = async (ctx, ac) =>
  (
    await ctx.rows(
      `SELECT round(coalesce(sum(coalesce("DR_AMT",0)-coalesce("CR_AMT",0)),0)::numeric,2)::float n
         FROM "AC_DATA" WHERE tenant_id=$1 AND btrim("AC_CODE")=$2`,
      ac,
    )
  )[0].n;
const pendingOf = (page) =>
  page.evaluate(async () => {
    const r = await fetch('/api/order-cancel/pending-orders?coBook=ORC', {
      credentials: 'include',
    });
    return r.json();
  });
const browserFetch = (page, method, url, body) =>
  page.evaluate(
    async ({ m, u, b }) => {
      const response = await fetch(u, {
        method: m,
        credentials: 'include',
        headers: b ? { 'content-type': 'application/json' } : {},
        body: b ? JSON.stringify(b) : undefined,
      });
      return { status: response.status, body: await response.text() };
    },
    { m: method, u: url, b: body },
  );
const yearOf = async (ctx) =>
  (
    await ctx.rows(
      `SELECT "CO_YEAR" y FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${ORDER_BOOK}' ORDER BY row_id DESC LIMIT 1`,
    )
  )[0]?.y;

/** The screen's own steps, for changedStock.mjs (E9). */
export const orderCancelSetup = Object.freeze({ createOrder, openCancel, fillRow, load });

export const orderCancel = {
  feature: 'order-cancel',
  title: 'Other → Order Cancel (TR_SL_ORD_ADJ, ORDER CANCEL)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/order-cancel/page.tsx',
    'web/apps/web/components/OrderCancelGridRow.tsx',
    'web/apps/web/components/OrderCancelOrderHelp.tsx',
    'web/apps/api/src/modules/sales/orderCancel.ts',
    'web/apps/api/src/modules/sales/orderCancelTags.ts',
    'web/apps/api/src/modules/sales/orderCancelPrint.ts',
    'web/apps/api/src/routes/orderCancel.ts',
    'web/apps/api/src/modules/sales/orderCancelList.ts',
    'web/apps/api/src/modules/finance/acBalance.ts',
    'web/apps/web/components/AcBalanceLabel.tsx',
    'web/apps/web/components/VoucherLinesHelp.tsx',
    'web/apps/web/lib/acBalance.ts',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
    'web/apps/web/test/features/modules/orderCancel.mjs',
    'web/apps/web/test/features/modules/returnFormProofs.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    // B407: a failed settings read is no longer "nothing is set" here; the clerk without the Settings row reads them.
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Order Cancel' },
      ...{
        open: openByHeading('/txn/order-cancel', 'Order Cancel'),
        grant: ['Other', 'Order Cancel'],
      },
    }),
    cancelNumberCase(C, {
      ...{ source: 'TR_SL_ORD_ADJ.cs:3851-3856, :3155-3165', open: openCancel, label: 'Vch No' },
      ...{ table: 'SL_ORD_ADJ', book: BOOK },
    }),
    blankEnterHelpCase(C, {
      source: 'TR_SL_ORD_ADJ.cs:4098 tEmpCode_KeyDown',
      boxes: [['/txn/order-cancel', 'Employee', 'label']],
    }),
    C(
      'save.renumber-notice-when-shown-number-taken',
      'T12',
      'mutation',
      'TR_SL_ORD_ADJ.cs:3480-3492 (ORC-042): when another operator has saved the shown number, the voucher takes the next one and says "Current Voucher No has been changd New Voucher No is"',
      async (ctx) => {
        const { page } = await ctx.session();
        const first = await createOrder(page, { advance: 500 });
        const second = await createOrder(page, { advance: 700 });
        await openCancel(page);
        const box = page.locator('#order-cancel-vch-no');
        await page.waitForFunction(() =>
          /^\d+$/.test(document.querySelector('#order-cancel-vch-no')?.value ?? ''),
        );
        const shown = await box.inputValue();
        await fillRow(page, 1, { ordNo: first });
        const other = await ctx.session(as(USERS.admin.user, `${USERS.admin.user}#oc-renumber`));
        const taken = await create(other.page, [{ ordNo: second }]);
        assert.equal(Number(taken), Number(shown), 'the other operator took the shown number');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const saved = String((await response.json()).vchNo).padStart(5, '0');
        assert.equal(Number(saved), Number(taken) + 1);
        const notice = `Current Voucher No has been changd New Voucher No is  '${saved}'`;
        await page.waitForFunction((text) => document.body.textContent.includes(text), notice);
        const rows = await adjRows(ctx, saved);
        assert.ok(rows.length > 0);
        return {
          observation: `shown ${shown}, taken by another operator, saved ${saved} with the notice`,
          expected: notice,
          database: { rows },
          downstream: { taken, saved },
        };
      },
    ),
    C(
      'entry.book-grid-and-defaults',
      'T01',
      'read-only',
      "MDI_FORM.cs:8628-8639 opens CurBookHelp('ORDER CANCEL'); MSG_CLEAR (TR_SL_ORD_ADJ.cs:2140-2218) shows Sr, OrdNo, AcCode, Ac Name, It Desc, OrdAmt, AdjAmt, KsarAmt, PaidAmt, PaiidAc, Paid Ac Name; CommPassAdd (:2255-2263) puts the cash account in a new row's PaiidAc; CLEAR_DATA (:3125-3127) shows today's date and its day.",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.goto('/');
        await page.getByRole('link', { name: 'Order Cancel', exact: true }).first().click();
        await page.waitForURL('**/txn/order-cancel');
        const book = await openCancel(page);
        const books = await book
          .locator('option')
          .evaluateAll((options) => options.map((o) => o.getAttribute('value')).filter(Boolean));
        assert.deepEqual(books, [BOOK], 'only the ORDER CANCEL book is offered');
        const headers = await page
          .getByRole('table', { name: 'Orders to cancel' })
          .locator('thead th')
          .allTextContents();
        assert.deepEqual(headers, [
          'Sr',
          'OrdNo',
          'AcCode',
          'Ac Name',
          'It Desc',
          'OrdAmt',
          'AdjAmt',
          'KsarAmt',
          'PaidAmt',
          'PaiidAc',
          'Paid Ac Name',
        ]);
        assert.equal(await label(page, 'PaiidAc row 1').inputValue(), CASH);
        assert.equal(await label(page, 'Paid Ac Name row 1').inputValue(), 'CASH ON HAND');
        assert.equal(isoOfBox(await page.locator('#order-cancel-date').inputValue()), todayLocal());
        const day = new Date(`${todayLocal()}T00:00:00`).toLocaleDateString('en-GB', {
          weekday: 'long',
        });
        assert.equal(await page.locator('#order-cancel-day').inputValue(), day);
        assert.ok(await page.locator('button[data-save-mnemonic]').isDisabled());
        assert.equal(await page.locator('button.primary').count(), 1, 'Save is the only primary');
        await ctx.shot(page, 'entry');
        return {
          observation: `book ${books.join('/')}; columns ${headers.join(', ')}; PaiidAc CASH / CASH ON HAND; ${day}; Save disabled`,
          expected:
            'ORDER CANCEL book only, the desktop grid columns, cash PaiidAc, today, disabled Save',
        };
      },
    ),
    C(
      'route.date-and-description',
      'T02',
      'mutation',
      'mVchDate (:3527 VCH_DATE, VCH_TIME = date + time) and the It Desc cell (:3577 IT_DESC, 150 characters, :2324-2327) reach SL_ORD_ADJ, the day book (Ac_Rojmel.cs:392 A.IT_DESC) and the reopened voucher; AC_DATA keeps IT_DESC blank (Ac_Ledr.cs:928).',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 610 });
        const date = `${startYear}-04-01`;
        await openCancel(page);
        await page.locator('#order-cancel-date').fill(date);
        await pickOrder(page, 1, ordNo);
        const desc = `ROUTE ${RUN} ${'x'.repeat(150)}`.slice(0, 150);
        assert.equal(await label(page, 'It Desc row 1').getAttribute('maxlength'), '150');
        await label(page, 'It Desc row 1').fill(desc);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT "VCH_DATE"::date::text d,"VCH_TIME"::date::text t,"IT_DESC" "desc" FROM "SL_ORD_ADJ"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row, { d: date, t: date, desc });
        // The description is the Account Ledger's remark from the save on: the web writes the REMARK_DATA row that only
        // Data Refresh > Account writes on the desktop (Ac_Tax.cs:707; owner decision, 2 Jan 2027).
        const remark = await ctx.rows(
          `SELECT "SR_NO"::int sr,"VCH_REMARK" r FROM "REMARK_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND btrim("VCH_NO")=$2`,
          vchNo,
        );
        assert.deepEqual(remark, [{ sr: 1, r: desc }]);
        const days = await dayBook(ctx, vchNo);
        const legs = await ledger(ctx, vchNo);
        assert.ok(legs.every((l) => l.desc === ''));
        await load(page, vchNo);
        assert.equal(isoOfBox(await page.locator('#order-cancel-date').inputValue()), date);
        assert.equal(await label(page, 'It Desc row 1').inputValue(), desc);
        return {
          observation: `voucher ${vchNo}: date ${date} and a 150-character description saved, shown in the day book and reopened`,
          expected: { date, descLength: 150 },
          database: { row, days: days.length },
          downstream: { reopened: true },
        };
      },
    ),
    C(
      'formula.paid-is-adj-less-kasar',
      'T03',
      'mutation',
      'Picking the order puts the open advance in OrdAmt and AdjAmt (:2542-2560); PaidAmt = AdjAmt - KsarAmt (CommPassTotal :2447); MSG_TOT_FILL sums each amount column (:2220-2253). Order advance 5,000 cash; AdjAmt 4,000, KsarAmt 150 -> PaidAmt 3,850; saved ORD_AMT 4,000, ORD_BAL_AMT 5,000, KASAR 150, PAID 3,850.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 5000 });
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        const picked = {
          ac: await label(page, 'AcCode row 1').inputValue(),
          ord: await label(page, 'OrdAmt row 1').inputValue(),
          adj: await label(page, 'AdjAmt row 1').inputValue(),
          paid: await label(page, 'PaidAmt row 1').inputValue(),
        };
        assert.deepEqual(picked, {
          ac: CUSTOMER.code,
          ord: '5000.00',
          adj: '5000.00',
          paid: '5000.00',
        });
        await setAmount(page, 'AdjAmt', 1, 4000);
        await setAmount(page, 'KsarAmt', 1, 150);
        assert.equal(await label(page, 'PaidAmt row 1').inputValue(), '3850.00');
        const totals = {};
        for (const k of ['OrdAmt', 'AdjAmt', 'KsarAmt', 'PaidAmt'])
          totals[k] = await page.getByLabel(`${k} total`).textContent();
        assert.deepEqual(totals, {
          OrdAmt: '5000.00',
          AdjAmt: '4000.00',
          KsarAmt: '150.00',
          PaidAmt: '3850.00',
        });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await adjRows(ctx, vchNo);
        assert.deepEqual(
          [row.adj, row.bal, row.kasar, row.paid, row.paidac],
          [4000, 5000, 150, 3850, CASH],
        );
        const legs = await ledger(ctx, vchNo);
        assert.deepEqual(
          legs.map((l) => [l.tail, l.ac, l.ld, l.dr, l.cr]),
          [
            [`${STR(1)}01`, CUSTOMER.code, CASH, 3850, 0],
            [`${STR(1)}02`, CASH, CUSTOMER.code, 0, 3850],
            [`${STR(1)}03`, CUSTOMER.code, KASAR, 150, 0],
            [`${STR(1)}04`, KASAR, CUSTOMER.code, 0, 150],
          ],
        );
        const open = (await pendingOf(page)).find((o) => o.ordNo === ordNo);
        assert.equal(open?.openAmt, 1000, '1,000 of the advance is still open');
        return {
          observation: `order ${ordNo} -> cancel ${vchNo}: AdjAmt 4000, KsarAmt 150, PaidAmt 3850; ledger ${legs.length} legs; 1000 left open`,
          expected: { paid: 3850, ordBal: 5000, legs: '01/02/03/04', open: 1000 },
          database: { row, legs },
          downstream: { openAdvance: open?.openAmt },
        };
      },
    ),
    C(
      'lookup.pending-orders-help',
      'T04',
      'read-only',
      'The OrdNo help lists PartyName, AcCode, VchNo, OrderDt, Amount (ADV_AMT), AdjAmt (what is used), Year and Book (U263) for the orders with advance still open, by date and number (:2499-2526); an order with nothing open is not offered; Esc leaves the cell as it was.',
      async (ctx) => {
        const { page } = await ctx.session();
        const open = await createOrder(page, { customer: OTHER.code, advance: 2500 });
        const none = await createOrder(page, { customer: OTHER.code, advance: 0 });
        await openCancel(page);
        await label(page, 'OrdNo row 1').press('F1');
        const help = page.getByRole('dialog', { name: 'Pending orders' });
        await help.waitFor();
        const headers = await help.locator('thead th').allTextContents();
        assert.deepEqual(headers, [
          'Party Name',
          'AcCode',
          'VchNo',
          'Order Dt',
          'Amount',
          'AdjAmt',
          // U263: YearL and BookL (TR_SL_ORD_ADJ.cs:2523).
          'Year',
          'Book',
        ]);
        await label(page, 'Search pending orders').fill(OTHER.code);
        const listed = await help
          .locator('tbody tr')
          .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-order')));
        assert.ok(listed.includes(open), `order ${open} is offered`);
        assert.ok(!listed.includes(none), `order ${none} without advance is not offered`);
        const cells = await help.locator(`tr[data-order="${open}"] td`).allTextContents();
        assert.deepEqual(
          [cells[0], cells[1], cells[2], cells[4], cells[5]],
          [OTHER.name, OTHER.code, open, '2500.00', '0.00'],
        );
        await label(page, 'Search pending orders').press('Escape');
        await help.waitFor({ state: 'detached' });
        assert.equal(await label(page, 'OrdNo row 1').inputValue(), '');
        assert.equal(await label(page, 'AcCode row 1').inputValue(), '');
        return {
          observation: `help columns ${headers.join('/')}; ${open} listed with 2500.00/0.00; ${none} not listed; Esc left the row blank`,
          expected: 'desktop help columns, only orders with open advance, Esc cancels',
        };
      },
    ),
    C(
      'b38.next-voucher-number',
      'T01',
      'mutation',
      'B38: CLEAR_DATA writes the book next number into tVchNo (TR_SL_ORD_ADJ.cs): Vch No holds it as its value on open and right after a save, at 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const ordNo = await createOrder(page, { advance: 700 });
        const maxNo = async () =>
          Number(
            (
              await ctx.rows(
                `SELECT coalesce(max("VCH_NO"::int),0) n FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
              )
            )[0].n,
          );
        const want = async () => String((await maxNo()) + 1).padStart(5, '0');
        await openCancel(page);
        const box = page.locator('#order-cancel-vch-no');
        const before = await want();
        await page.waitForFunction(
          (v) => document.getElementById('order-cancel-vch-no')?.value === v,
          before,
        );
        await fillRow(page, 1, { ordNo });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const saved = String((await response.json()).vchNo).padStart(5, '0');
        assert.equal(saved, before, 'the save took the number the box showed');
        const after = await want();
        assert.notEqual(after, before);
        await page.waitForFunction(
          (v) => document.getElementById('order-cancel-vch-no')?.value === v,
          after,
        );
        assert.equal(await box.getAttribute('placeholder'), null, 'a value, not a grey hint');
        await ctx.shot(page, 'next-number');
        return {
          observation: `Vch No showed ${before}, the save took it, then ${after}`,
          expected: 'the next number as the box value on open and after the save',
          database: { saved },
          downstream: { next: after },
        };
      },
    ),
    C(
      'children.two-orders-cash-and-bank',
      'T05',
      'mutation',
      'One voucher, two grid rows (:3527-3585): SR_NO 1 and 2, each its own order key; row 1 refunds through cash, row 2 through the bank. Order_Adj_Ledr keys STR(SR_NO)+leg (Ac_Ledr.cs:928); Order_Adj_Rojmel leaves out the cash account row 02 and keeps the bank row 02 (Ac_Rojmel.cs:394). A third row removed with Ctrl+D is not saved.',
      async (ctx) => {
        const { page } = await ctx.session();
        const first = await createOrder(page, { advance: 1200 });
        const second = await createOrder(page, { customer: OTHER.code, advance: 800 });
        const third = await createOrder(page, { advance: 300 });
        await openCancel(page);
        await fillRow(page, 1, { ordNo: first, desc: 'first order' });
        await fillRow(page, 2, { ordNo: second, paidAc: BANK.code, desc: 'second order' });
        await fillRow(page, 3, { ordNo: third });
        const asked = dialogs(page);
        await label(page, 'OrdNo row 3').press('Control+d');
        await label(page, 'OrdNo row 3').waitFor({ state: 'detached' });
        assert.deepEqual(asked, ['This Row Record will Removed permantley ?']);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = await adjRows(ctx, vchNo);
        assert.deepEqual(
          rows.map((r) => [r.sr, r.ord, r.ac, r.adj, r.paid, r.paidac, r.desc]),
          [
            [1, first, CUSTOMER.code, 1200, 1200, CASH, 'first order'],
            [2, second, OTHER.code, 800, 800, BANK.code, 'second order'],
          ],
        );
        assert.equal(rows[0].hidden, rows[1].hidden, 'one hidden number for the voucher');
        const legs = await ledger(ctx, vchNo);
        assert.deepEqual(
          legs.map((l) => [l.tail, l.ac, l.dr, l.cr]),
          [
            [`${STR(1)}01`, CUSTOMER.code, 1200, 0],
            [`${STR(1)}02`, CASH, 0, 1200],
            [`${STR(2)}01`, OTHER.code, 800, 0],
            [`${STR(2)}02`, BANK.code, 0, 800],
          ],
        );
        const days = await dayBook(ctx, vchNo);
        assert.deepEqual(
          days.map((d) => [d.type, d.line, d.ac, d.dr, d.cr]),
          [
            ['01', '1', CUSTOMER.code, 1200, 0],
            ['01', '2', OTHER.code, 800, 0],
            ['02', '2', BANK.code, 0, 800],
          ],
        );
        const third300 = (await pendingOf(page)).find((o) => o.ordNo === third);
        assert.equal(third300?.openAmt, 300, 'the removed row cancelled nothing');
        return {
          observation: `voucher ${vchNo}: rows ${rows.map((r) => r.ord).join(', ')}; ledger ${legs.length} legs; day book ${days.map((d) => d.type).join('/')}`,
          expected:
            'two SL_ORD_ADJ rows, 4 legs, day book 01/01/02 (bank only), third order untouched',
          database: { rows, legs, days },
          downstream: { thirdOrderOpen: third300?.openAmt },
        };
      },
    ),
    C(
      'amount.above-open-advance',
      'T06',
      'mutation',
      'TEXT_ENTRY_KeyDown (TR_SL_ORD_ADJ.cs:2729-2736) only keeps the cursor on an AdjAmt of 0; Save (:3527-3585) checks no bound. AdjAmt 700.01 on an advance of 700 is saved and posted as typed: customer Dr 700.01, cash Cr 700.01.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 700 });
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        const adj = label(page, 'AdjAmt row 1');
        await adj.fill('0');
        await adj.press('Enter');
        assert.ok(
          await adj.evaluate((el) => el === document.activeElement),
          'Enter on 0 stays in AdjAmt',
        );
        await setAmount(page, 'AdjAmt', 1, 700.01);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await adjRows(ctx, vchNo);
        assert.deepEqual([row.adj, row.kasar, row.paid], [700.01, 0, 700.01]);
        const legs = await ledger(ctx, vchNo);
        assert.deepEqual(
          legs.map((l) => [l.ac, l.dr, l.cr]),
          [
            [CUSTOMER.code, 700.01, 0],
            [CASH, 0, 700.01],
          ],
        );
        const stillOpen = (await pendingOf(page)).some((o) => o.ordNo === ordNo);
        assert.equal(stillOpen, false, 'the order is not offered again');
        return {
          observation: `order ${ordNo}, advance 700: voucher ${vchNo} took 700.01`,
          expected: { customerDr: 700.01, cashCr: 700.01 },
          database: { row, legs },
          downstream: { stillOpen },
        };
      },
    ),
    C(
      'amount.kasar-above-adjusted',
      'T06',
      'mutation',
      'PaidAmt = AdjAmt - KsarAmt (TR_SL_ORD_ADJ.cs:2447) without a check: 600 - 650 = -50. Order_Adj_Ledr (Ac_Ledr.cs:928) posts PaidAmt to customer and paid account and KsarAmt to customer and kasar account as they stand; the customer ends with Dr 600.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 600 });
        const before = await balance(ctx, CUSTOMER.code);
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        await setAmount(page, 'KsarAmt', 1, 650);
        assert.equal(await label(page, 'PaidAmt row 1').inputValue(), '-50.00');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const legs = await ledger(ctx, vchNo);
        assert.deepEqual(
          legs.map((l) => [l.ac, l.dr, l.cr]),
          [
            [CUSTOMER.code, -50, 0],
            [CASH, 0, -50],
            [CUSTOMER.code, 650, 0],
            [KASAR, 0, 650],
          ],
        );
        const moved = Math.round((await balance(ctx, CUSTOMER.code)) * 100 - before * 100) / 100;
        assert.equal(moved, 600, 'the advance is taken off the customer in full');
        return {
          observation: `order ${ordNo}: kasar 650 on 600 saved as ${vchNo}, PaidAmt -50`,
          expected: { paid: -50, customer: 600 },
          database: { legs },
          downstream: { customerMoved: moved },
        };
      },
    ),
    C(
      'save.emptied-voucher-is-deleted',
      'T10',
      'mutation',
      'TR_SL_ORD_ADJ.cs:3504-3530 deletes the old rows and legs of an edited voucher first and then writes the rows of the grid: with every row taken off nothing is left, and the order is open again.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 450 });
        const vchNo = await create(page, [{ ordNo }]);
        await load(page, vchNo);
        await label(page, 'OrdNo row 1').press('Control+d');
        await page.waitForFunction(
          () => !document.querySelector('[aria-label="OrdNo row 1"]')?.value,
        );
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const rows = await adjRows(ctx, vchNo);
        const legs = await ledger(ctx, vchNo);
        assert.deepEqual([rows.length, legs.length], [0, 0]);
        const open = (await pendingOf(page)).find((o) => o.ordNo === ordNo)?.openAmt;
        assert.equal(open, 450);
        return {
          observation: `voucher ${vchNo} saved without rows is gone; order ${ordNo} is open with 450`,
          expected: { rows: 0, legs: 0, open: 450 },
          database: { rows, legs },
          downstream: { open },
        };
      },
    ),
    C(
      'refusal.company-type-b',
      'T06',
      'refusal',
      'TR_SL_ORD_ADJ.cs:3447-3451 (EntryMode A): a new voucher in a company of type B is refused with "You Cant Save This Voucher Becouse This Company Type is B......" and nothing is saved',
      async (ctx) => {
        const TYPE_B = 'You Cant Save This Voucher Becouse This Company Type is B......';
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 400 });
        const before = await counts(ctx);
        const saved = await ctx.rows(
          `SELECT "CO_CODE" co, "LC_CODE" lc, "CO_TYPE" AS type FROM "CO_MAST" WHERE tenant_id=$1`,
        );
        await ctx.rows(`UPDATE "CO_MAST" SET "CO_TYPE"='B' WHERE tenant_id=$1`);
        try {
          await openCancel(page);
          await pickOrder(page, 1, ordNo);
          const response = await save(page);
          assert.equal(response.status(), 400, await response.text());
          await page.getByRole('alert').filter({ hasText: TYPE_B }).waitFor();
          assert.deepEqual(await counts(ctx), before);
        } finally {
          for (const row of saved)
            await ctx.rows(
              `UPDATE "CO_MAST" SET "CO_TYPE"=$4 WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3`,
              row.co,
              row.lc,
              row.type,
            );
        }
        return {
          observation:
            'a new voucher in a type B company refused with the desktop text; nothing written',
          expected: TYPE_B,
          database: { before, after: await counts(ctx) },
        };
      },
    ),
    C(
      'refusal.date-outside-year',
      'T06',
      'refusal',
      `TR_SL_ORD_ADJ.cs:3452-3457: "${OUT_OF_YEAR}" and nothing is saved.`,
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 400 });
        const before = await counts(ctx);
        await openCancel(page);
        await page.locator('#order-cancel-date').fill(`${startYear - 1}-12-31`);
        await pickOrder(page, 1, ordNo);
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        await page.getByRole('alert').filter({ hasText: OUT_OF_YEAR }).waitFor();
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: 'a date before the year refused with the desktop text; nothing written',
          expected: OUT_OF_YEAR,
          database: { before, after: await counts(ctx) },
        };
      },
    ),
    C(
      'refusal.already-cancelled-order',
      'T06',
      'refusal',
      'An order whose advance is fully cancelled is no longer in the help (:2499-2526, HAVING ... > 0). A request that still names it (an old page, a replay) is refused by the server and writes nothing.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 450 });
        await create(page, [{ ordNo }]);
        assert.equal(
          (await pendingOf(page)).find((o) => o.ordNo === ordNo),
          undefined,
          'not pending any more',
        );
        const before = await counts(ctx);
        const year = await yearOf(ctx);
        const answer = await browserFetch(page, 'POST', '/api/order-cancel', {
          coBook: BOOK,
          vchDate: todayLocal(),
          rows: [{ ordNo, ordYear: year, ordBook: ORDER_BOOK, adjAmt: 450, kasarAmt: 0 }],
        });
        assert.equal(answer.status, 400, answer.body);
        assert.match(JSON.parse(answer.body).message, /only 0\.00 open advance is left/);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `order ${ordNo} cancelled once; a second cancel of it answered 400 "${JSON.parse(answer.body).message}"`,
          expected: 'not offered, refused, no write',
          database: { before, after: await counts(ctx) },
        };
      },
    ),
    C(
      'refusal.rate-cut-advance-is-metal',
      'T06',
      'refusal',
      'A rate-cut order (RCUT_RATE <> 0) files its tender total as RCUT_AMT with ADV_AMT 0 (TR_SALE_ORD.cs:9124-9133) and its + row has ORD_AMT 0 and the fine in ORD_GOLD (:9504, :9509). The OrdNo help reads ADV_AMT and keeps SUM(+ ORD_AMT) - SUM(other ORD_AMT) > 0 (:2499-2526), so the order is never offered; a request that names it is refused and writes nothing. Also an order whose rate-cut total still sits in ADV_AMT (saved before the split).',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 600 });
        assert.ok(
          (await pendingOf(page)).some((o) => o.ordNo === ordNo),
          'pending as money first',
        );
        // The rate is not entered on the web screen (it is read-only there); a desktop rate-cut order is stored so.
        const year = await yearOf(ctx);
        await ctx.rows(
          `UPDATE "SL_ORD_DATA" SET "RCUT_RATE"=6000,"RCUT_FINE"=0.1,"RCUT_AMT"="ADV_AMT","ADV_AMT"=0
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 RETURNING 1`,
          ORDER_BOOK,
          ordNo,
        );
        await ctx.rows(
          `UPDATE "SL_ORD_ADJ" SET "ORD_AMT"=0,"ORD_GOLD"=0.1
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "ORD_SIGN"='+' RETURNING 1`,
          ORDER_BOOK,
          ordNo,
        );
        assert.equal(
          (await pendingOf(page)).find((o) => o.ordNo === ordNo),
          undefined,
          'a rate-cut order is not offered',
        );
        const before = await counts(ctx);
        const ask = () =>
          browserFetch(page, 'POST', '/api/order-cancel', {
            coBook: BOOK,
            vchDate: todayLocal(),
            rows: [{ ordNo, ordYear: year, ordBook: ORDER_BOOK, adjAmt: 600, kasarAmt: 0 }],
          });
        const answer = await ask();
        assert.equal(answer.status, 400, answer.body);
        assert.match(JSON.parse(answer.body).message, /only 0\.00 open advance is left/);
        // A web order saved before the split kept the rate-cut total in ADV_AMT: still no money to refund.
        await ctx.rows(
          `UPDATE "SL_ORD_DATA" SET "ADV_AMT"=600 WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 RETURNING 1`,
          ORDER_BOOK,
          ordNo,
        );
        assert.equal(
          (await pendingOf(page)).find((o) => o.ordNo === ordNo),
          undefined,
        );
        const legacy = await ask();
        assert.equal(legacy.status, 400, legacy.body);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `rate-cut order ${ordNo} not offered; cancel answered ${answer.status} "${JSON.parse(answer.body).message}"; legacy ADV_AMT shape answered ${legacy.status}`,
          expected: 'not offered, refused, no write',
          database: { before, after: await counts(ctx) },
        };
      },
    ),
    C(
      'create.write-set',
      'T07',
      'mutation',
      'Save (:3527-3585, Ac_Ledr.cs:928-937, Ac_Rojmel.cs:392-400): SL_ORD_ADJ ENTRY_TYPE C, ORD_SIGN -, VCH_TYPE SADJ, BOOK_NAME ORDER CANCEL, the order key (ORD_NO/ORD_LC/ORD_YRCD/ORD_DBCD/ORD_AC_CODE), MAIN_USER the operator; AC_DATA 33-character keys, IT_DESC blank, PARTY_AC_CODE the customer, balanced; ROJ_MEL_DATA: no cash row 02, kasar rows named "KSR - " + party; one TEMP_BOOK_DATA row. Exactly these four tables change.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 2000 });
        const year = await yearOf(ctx);
        const before = await counts(ctx);
        const vchNo = await create(page, [
          { ordNo, adj: 2000, kasar: 125, desc: 'cancelled at counter' },
        ]);
        const [row] = await adjRows(ctx, vchNo);
        assert.deepEqual(
          { ...row, hidden: undefined },
          {
            sr: 1,
            ord: ordNo,
            ac: CUSTOMER.code,
            entry: 'C',
            sign: '-',
            vtype: 'SADJ',
            book: 'ORDER CANCEL',
            yr: year,
            ordbook: ORDER_BOOK,
            lc: '01',
            ordac: CUSTOMER.code,
            adj: 2000,
            bal: 2000,
            kasar: 125,
            paid: 1875,
            paidac: CASH,
            desc: 'cancelled at counter',
            mainuser: USERS.admin.user,
            hidden: undefined,
          },
        );
        const legs = await ledger(ctx, vchNo);
        assert.ok(legs.every((l) => l.len === 33 && l.desc === '' && l.party === CUSTOMER.code));
        assert.equal(
          legs.reduce((s, l) => s + l.dr - l.cr, 0),
          0,
          'balanced',
        );
        const days = await dayBook(ctx, vchNo);
        assert.deepEqual(
          days.map((d) => [d.type, d.ac, d.dr, d.cr, d.name]),
          [
            ['01', CUSTOMER.code, 1875, 0, CUSTOMER.name],
            ['03', CUSTOMER.code, 125, 0, `KSR - ${CUSTOMER.name}`],
            ['04', KASAR, 0, 125, `KSR - ${CUSTOMER.name}`],
          ],
        );
        const after = await counts(ctx);
        assert.deepEqual(
          {
            adj: after.adj - before.adj,
            ledger: after.ledger - before.ledger,
            rojmel: after.rojmel - before.rojmel,
            hidden: after.hidden - before.hidden,
          },
          { adj: 1, ledger: 4, rojmel: 3, hidden: 1 },
        );
        return {
          observation: `voucher ${vchNo}: SL_ORD_ADJ 1, AC_DATA 4, ROJ_MEL_DATA 3, TEMP_BOOK_DATA 1`,
          expected: 'the desktop write set',
          database: { row, legs, days },
          downstream: { customerBalance: await balance(ctx, CUSTOMER.code) },
        };
      },
    ),
    C(
      'reopen.unchanged-save',
      'T08',
      'mutation',
      'DISPLAY_DATA (:3184-3326) shows the saved grid (OrdAmt from ORD_BAL_AMT, AdjAmt from ORD_AMT, KsarAmt, PaidAmt, PaiidAc and its name); saving it unchanged rebuilds the same rows (:3504-3680) and keeps the number and the hidden number.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 900 });
        const vchNo = await create(page, [
          { ordNo, adj: 900, kasar: 40, paidAc: BANK.code, desc: 'reopen me' },
        ]);
        const strip = (rows) => rows.map(({ hidden, ...r }) => r);
        const before = {
          adj: await adjRows(ctx, vchNo),
          legs: await ledger(ctx, vchNo),
          days: await dayBook(ctx, vchNo),
        };
        await load(page, vchNo);
        const shown = {
          ord: await label(page, 'OrdNo row 1').inputValue(),
          ordAmt: await label(page, 'OrdAmt row 1').inputValue(),
          adj: await label(page, 'AdjAmt row 1').inputValue(),
          kasar: await label(page, 'KsarAmt row 1').inputValue(),
          paid: await label(page, 'PaidAmt row 1').inputValue(),
          paidAc: await label(page, 'PaiidAc row 1').inputValue(),
          paidName: await label(page, 'Paid Ac Name row 1').inputValue(),
          desc: await label(page, 'It Desc row 1').inputValue(),
        };
        assert.deepEqual(shown, {
          ord: ordNo,
          ordAmt: '900.00',
          adj: '900.00',
          kasar: '40.00',
          paid: '860.00',
          paidAc: BANK.code,
          paidName: BANK.name,
          desc: 'reopen me',
        });
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const after = {
          adj: await adjRows(ctx, vchNo),
          legs: await ledger(ctx, vchNo),
          days: await dayBook(ctx, vchNo),
        };
        assert.deepEqual(strip(after.adj), strip(before.adj));
        assert.equal(after.adj[0].hidden, before.adj[0].hidden, 'hidden number kept');
        assert.deepEqual(after.legs, before.legs);
        assert.deepEqual(after.days, before.days);
        return {
          observation: `voucher ${vchNo} reopened as saved and saved unchanged: rows, legs and day book identical`,
          expected: 'no change',
          database: { before, after },
          downstream: { hidden: after.adj[0].hidden },
        };
      },
    ),
    C(
      'edit.kasar-change',
      'T09',
      'mutation',
      'Edit (:3504-3680 with EntryMode E): the voucher keeps its number, hidden number and MAIN_USER; its rows and legs are rebuilt from the new grid; other vouchers do not change.',
      async (ctx) => {
        const { page } = await ctx.session();
        const a = await createOrder(page, { advance: 1000 });
        const b = await createOrder(page, { advance: 500 });
        const other = await create(page, [{ ordNo: b }]);
        const otherBefore = await ledger(ctx, other);
        const vchNo = await create(page, [{ ordNo: a, kasar: 0 }]);
        await load(page, vchNo);
        await setAmount(page, 'KsarAmt', 1, 75);
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const [row] = await adjRows(ctx, vchNo);
        assert.deepEqual(
          [row.adj, row.kasar, row.paid, row.mainuser],
          [1000, 75, 925, USERS.admin.user],
        );
        const legs = await ledger(ctx, vchNo);
        assert.deepEqual(
          legs.map((l) => [l.ac, l.dr, l.cr]),
          [
            [CUSTOMER.code, 925, 0],
            [CASH, 0, 925],
            [CUSTOMER.code, 75, 0],
            [KASAR, 0, 75],
          ],
        );
        assert.deepEqual(await ledger(ctx, other), otherBefore, 'the other voucher is untouched');
        return {
          observation: `voucher ${vchNo}: kasar 0 -> 75, paid 1000 -> 925, legs rebuilt; voucher ${other} untouched`,
          expected: { kasar: 75, paid: 925 },
          database: { row, legs },
          downstream: { otherVoucher: otherBefore.length },
        };
      },
    ),
    C(
      'edit.after-the-order-is-deleted',
      'T09',
      'mutation',
      'SOR-239: the Sales Order delete leaves the Order Cancel row behind (TR_SALE_ORD.cs:9697-9727), and the Order Cancel save (TR_SL_ORD_ADJ.cs:3504-3680) never reads the order again, so the voucher still opens and edits; it cannot take more than it held.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 900 });
        const vchNo = await create(page, [{ ordNo, kasar: 0 }]);
        await page.goto('/txn/sales-order');
        await page.waitForFunction(() => {
          const input = document.querySelector('[aria-label="Labour rate item 1"]');
          return input && !input.matches(':disabled');
        });
        await fillVoucherNo(page, ordNo, 'Order number');
        await page.getByRole('button', { name: 'Load order', exact: true }).click();
        await page.getByText(`Editing order #${ordNo}`, { exact: true }).waitFor();
        const [deleted] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && pathOf(r) === `/api/sales-orders/${ordNo}`,
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(deleted.status(), 200, await deleted.text());
        await openCancel(page);
        await load(page, vchNo);
        await setAmount(page, 'KsarAmt', 1, 40);
        const response = await save(page, 'PUT');
        assert.equal(response.status(), 200, await response.text());
        const [row] = await adjRows(ctx, vchNo);
        const legs = await ledger(ctx, vchNo);
        assert.deepEqual([row.ord, row.adj, row.kasar, row.paid], [ordNo, 900, 40, 860]);
        assert.deepEqual(
          legs.map((l) => [l.ac, l.dr, l.cr]),
          [
            [CUSTOMER.code, 860, 0],
            [CASH, 0, 860],
            [CUSTOMER.code, 40, 0],
            [KASAR, 0, 40],
          ],
        );
        // The voucher goes too: the next order takes the freed number, and its advance would count as cancelled.
        await load(page, vchNo);
        const asked = dialogs(page);
        const [gone] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && pathOf(r) === `/api/order-cancel/${vchNo}`,
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(gone.status(), 200, await gone.text());
        assert.deepEqual(asked, ['Are You Sure To Delete This Voucher now?']);
        assert.deepEqual(await adjRows(ctx, vchNo), []);
        return {
          observation: `order ${ordNo} deleted; voucher ${vchNo} edited to kasar 40, paid 860, then deleted`,
          expected: { kasar: 40, paid: 860 },
          database: { row, legs },
          downstream: { order: ordNo },
        };
      },
    ),
    C(
      'delete.order-pending-again',
      'T10',
      'mutation',
      'BtnDelete_Click (:3726-3756): "Are You Sure To Delete This Voucher now?", then the hidden number, AC_DATA, ROJ_MEL_DATA, MAIN_STOCK, SL_ORD_ADJ, APR_DETL, BAR_DETL, BAR_IDTL rows go and "Delete Success." shows; no DELETE_DATA row. The order is pending again with its whole advance.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 650 });
        const vchNo = await create(page, [{ ordNo, kasar: 50 }]);
        assert.equal(
          (await pendingOf(page)).find((o) => o.ordNo === ordNo),
          undefined,
        );
        await load(page, vchNo);
        const asked = dialogs(page);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && pathOf(r) === `/api/order-cancel/${vchNo}`,
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        await page.getByRole('status').filter({ hasText: 'Delete Success.' }).waitFor();
        assert.deepEqual(asked, ['Are You Sure To Delete This Voucher now?']);
        const left = await ctx.rows(
          `SELECT (SELECT count(*) FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2)::int adj,
                  (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2)::int ledger,
                  (SELECT count(*) FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2)::int rojmel,
                  (SELECT count(*) FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int audit`,
          vchNo,
        );
        assert.deepEqual(left, [{ adj: 0, ledger: 0, rojmel: 0, audit: 0 }]);
        const again = (await pendingOf(page)).find((o) => o.ordNo === ordNo);
        assert.equal(again?.openAmt, 650);
        return {
          observation: `voucher ${vchNo} deleted; no rows left, no DELETE_DATA; order ${ordNo} pending with 650 again`,
          expected: 'Delete Success. and the order pending again',
          database: left[0],
          downstream: { openAdvance: again?.openAmt },
        };
      },
    ),
    C(
      'scope.other-family-book-and-tenant',
      'T11',
      'refusal',
      "CurBookHelp('ORDER CANCEL') (MDI_FORM.cs:8629) offers only that family's books: a request on the Sales Order book is refused; the second tenant's same-numbered voucher stays as it was; a user without the Order Cancel right is turned away.",
      async (ctx) => {
        const { page } = await ctx.session();
        const sentinelBefore = await sentinelSnapshot(ctx.owner);
        const before = await counts(ctx);
        const wrongBook = await browserFetch(page, 'POST', '/api/order-cancel', {
          coBook: ORDER_BOOK,
          vchDate: todayLocal(),
          rows: [{ ordNo: '00001', adjAmt: 1, kasarAmt: 0 }],
        });
        assert.equal(wrongBook.status, 400, wrongBook.body);
        assert.match(JSON.parse(wrongBook.body).message, /MAIN_BOOK='ORDER CANCEL'/);
        const clerk = await ctx.session(as(USERS.clerk.user));
        await clerk.page.goto('/');
        const denied = await browserFetch(
          clerk.page,
          'GET',
          `/api/order-cancel/pending-orders?coBook=${BOOK}`,
        );
        assert.equal(denied.status, 403, denied.body);
        assert.deepEqual(await counts(ctx), before);
        assert.deepEqual(await sentinelSnapshot(ctx.owner), sentinelBefore);
        return {
          observation: `SOR book -> 400; clerk -> ${denied.status}; counts and the other tenant unchanged`,
          expected: 'refused, nothing written, nothing leaked',
          database: { before, after: await counts(ctx) },
        };
      },
    ),
    C(
      'keys.arrows-esc-delete-and-print-menu',
      'T17',
      'mutation',
      "TR_SL_ORD_ADJ.cs:2777-2842 (arrows walk the cells), :3758-3790 (Esc: order grid -> tag grid -> Employee), :3683 and :3794-3848 (the print choice after the save), :4146-4149 (hidden number on a double click), :3733-3741 (Delete tests the lock date before it asks), :3152-3156 (the user's own employee).",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01','OCU','OWN EMPLOYEE',$2)`,
          TENANT,
          USERS.admin.user,
        );
        await ctx.rows(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`);
        const active = (id) =>
          page.waitForFunction(
            (want) =>
              document.activeElement?.getAttribute('aria-label') === want ||
              document.activeElement?.id === want,
            id,
          );
        try {
          const ordNo = await createOrder(page, { advance: 260 });
          await openCancel(page);
          await page.waitForFunction(
            () => document.querySelector('[aria-label="Employee"]')?.value === 'OCU',
          );
          await pickOrder(page, 1, ordNo);
          await label(page, 'KsarAmt row 1').focus();
          await page.keyboard.press('End');
          await label(page, 'AdjAmt row 1').focus();
          await page.keyboard.press('End');
          await page.keyboard.press('ArrowRight');
          await active('KsarAmt row 1');
          await page.keyboard.press('Escape');
          await active('order-cancel-tag-0');
          await page.keyboard.press('Escape');
          await active('Employee');
          const response = await save(page, 'POST', { keepMenu: true });
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const menu = page.getByRole('dialog', { name: 'Print Menu' });
          await menu.waitFor();
          await menu.getByRole('button', { name: 'Exit', exact: true }).click();
          const [row] = await ctx.rows(
            `SELECT "EMP_CODE" emp FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.equal(row.emp, 'OCU');
          const asked = dialogs(page);
          await ctx.rows(
            `UPDATE "CO_SET" SET "LOCK_DATE"='${startYear + 1}-03-31' WHERE tenant_id=$1`,
          );
          await load(page, vchNo);
          await page.getByRole('heading', { name: 'Order Cancel', exact: true }).dblclick();
          await page.getByText(/^Hidden No \d+/).waitFor();
          await page.getByRole('button', { name: 'Delete', exact: true }).click();
          await page.getByRole('alert').filter({ hasText: 'Lock Date is =' }).waitFor();
          assert.deepEqual(asked, [], 'no question');
          const left = (await adjRows(ctx, vchNo)).length;
          assert.equal(left, 1);
          return {
            observation: `arrows, Esc chain, Print Menu after ${vchNo}, hidden number, lock date before the question`,
            expected: 'the desktop keys and order of checks',
            database: { row },
            downstream: { left },
          };
        } finally {
          await ctx.rows(`UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1`);
          await ctx.rows(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='N' WHERE tenant_id=$1`);
          await ctx.rows(`DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "EMP_CODE"='OCU'`);
        }
      },
    ),
    C(
      'rights.edit-delete-print-denied',
      'T11',
      'refusal',
      'TR_SL_ORD_ADJ.cs:3465-3470 (edit), :3737-3741 (delete) and :3798-3802 (print) each test their own right of the menu: a user with only the view right opens the voucher and may not change, delete or print it.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 310 });
        const vchNo = await create(page, [{ ordNo }]);
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Sales','Order Cancel','Y','N','N','N')`,
          TENANT,
          USERS.printViewer.user,
        );
        try {
          const viewer = (await ctx.session(as(USERS.printViewer.user))).page;
          await viewer.goto('/');
          const url = `/api/order-cancel/${vchNo}`;
          const read = await browserFetch(viewer, 'GET', `${url}?coBook=${BOOK}`);
          assert.equal(read.status, 200, read.body);
          const view = JSON.parse(read.body);
          const before = await counts(ctx);
          const answers = {
            edit: await browserFetch(viewer, 'PUT', url, {
              coBook: BOOK,
              vchDate: view.vchDate,
              expectedVersion: view.version,
              rows: [{ ordNo, adjAmt: 310, kasarAmt: 0 }],
            }),
            delete: await browserFetch(viewer, 'DELETE', `${url}?coBook=${BOOK}`),
            print: await browserFetch(viewer, 'GET', `${url}/print?coBook=${BOOK}&format=html`),
          };
          for (const [name, answer] of Object.entries(answers))
            assert.equal(answer.status, 403, `${name}: ${answer.body}`);
          assert.deepEqual(await counts(ctx), before);
          return {
            observation: `voucher ${vchNo}: view 200, edit/delete/print 403, nothing changed`,
            expected: { view: 200, edit: 403, delete: 403, print: 403 },
            database: { before, after: await counts(ctx) },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Order Cancel'`,
            TENANT,
            USERS.printViewer.user,
          );
        }
      },
    ),
    C(
      'concurrency.stale-version',
      'T12',
      'refusal',
      "Two operators open the same voucher; the first saves; the second one's save and delete carry the old version and are refused with 409 before anything changes (N51 version tokens; the desktop has no such guard).",
      async (ctx) => {
        const one = await ctx.session();
        const ordNo = await createOrder(one.page, { advance: 820 });
        const vchNo = await create(one.page, [{ ordNo }]);
        const two = await ctx.session();
        await openCancel(two.page);
        await load(two.page, vchNo);
        await load(one.page, vchNo);
        await setAmount(one.page, 'KsarAmt', 1, 20);
        assert.equal((await save(one.page, 'PUT')).status(), 200);
        const before = await adjRows(ctx, vchNo);
        await setAmount(two.page, 'KsarAmt', 1, 30);
        const stale = await save(two.page, 'PUT');
        assert.equal(stale.status(), 409, await stale.text());
        await two.page
          .getByRole('alert')
          .filter({ hasText: 'This voucher was changed by someone else after you opened it.' })
          .waitFor();
        const [gone] = await Promise.all([
          two.page.waitForResponse((r) => r.request().method() === 'DELETE'),
          two.page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(gone.status(), 409);
        assert.deepEqual(await adjRows(ctx, vchNo), before);
        return {
          observation: `stale save and stale delete of ${vchNo} answered 409; the first save (kasar 20) stands`,
          expected: '409, no change',
          database: { rows: before },
        };
      },
    ),
    C(
      'retry.double-click-one-voucher',
      'T13',
      'mutation',
      'A double click on Save must make one voucher: the button is disabled while the save runs (the desktop disables BtnSave at :3451).',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 330 });
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        const before = await counts(ctx);
        await page.locator('button[data-save-mnemonic]').dblclick();
        await page.getByText(/Posted — Order Cancel #\d+/).waitFor();
        const after = await counts(ctx);
        assert.equal(after.adj - before.adj, 1, 'one SL_ORD_ADJ row');
        assert.equal(after.hidden - before.hidden, 1, 'one hidden number');
        return {
          observation: 'double click -> one voucher',
          expected: 'one voucher',
          database: { before, after },
          downstream: {
            openAdvance: (await pendingOf(page)).find((o) => o.ordNo === ordNo)?.openAmt ?? 0,
          },
        };
      },
    ),
    C(
      'retry.replayed-save',
      'T13',
      'mutation',
      'N52 (D18): the save request replayed byte for byte (a lost answer, a proxy retry) answers the first save again with Idempotency-Replayed; it does not refund the advance twice (the replay would otherwise be refused for want of open advance, or with a partial cancel refund a second time).',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 1100 });
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        await setAmount(page, 'AdjAmt', 1, 500);
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
        const before = await counts(ctx);
        const replay = await page.request.fetch(first.request());
        assert.equal(replay.status(), 201, await replay.text());
        assert.equal(replay.headers()['idempotency-replayed'], 'true');
        assert.equal(await replay.text(), await first.text());
        assert.deepEqual(await counts(ctx), before);
        const open = (await pendingOf(page)).find((o) => o.ordNo === ordNo)?.openAmt;
        assert.equal(open, 600, 'only the first 500 was refunded');
        return {
          observation: `the replay answered ${replay.status()} with the first body; ${open} still open`,
          expected: 'the first answer again; one voucher; 600 open',
          database: { counts: before },
          downstream: { openAdvance: open },
        };
      },
    ),
    C(
      'rollback.mid-write',
      'T14',
      'mutation',
      'The desktop writes SL_ORD_ADJ, TEMP_BOOK_DATA, AC_DATA and ROJ_MEL_DATA one by one with no transaction (:3504-3680); the web must leave the tenant exactly as it was after a fault on any one of them, take no number, then save from the same screen.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 1500 });
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        await setAmount(page, 'KsarAmt', 1, 10);
        const r = await rollbackMatrix(ctx, {
          tables: WRITE_SET,
          book: BOOK,
          headerTable: 'SL_ORD_ADJ',
          submit: () => save(page),
        });
        return {
          observation: `${r.attempts.map((a) => `${a.table} fault -> ${a.status}`).join(', ')}; tenant unchanged after each; then voucher ${r.vchNo} saved with the expected number`,
          expected: { unchangedAfterEachFault: true, nextNo: r.expectedNo },
          database: { attempts: r.attempts, vchNo: r.vchNo },
          downstream: { written: r.written },
        };
      },
    ),
    C(
      'history.reopen-after-party-rename',
      'T15',
      'mutation',
      "DISPLAY_DATA shows SL_ORD_ADJ.AC_NAME as saved (:3216-3217), not the account master's current name; the print uses the same column ({SL_ORD_ADJ.AC_NAME}).",
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { customer: OTHER.code, advance: 210 });
        const vchNo = await create(page, [{ ordNo }]);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "AC_MAST" SET "AC_NAME"='RENAMED AFTER CANCEL' WHERE tenant_id=$1 AND "AC_CODE"=$2`,
          ctx.tenantId,
          OTHER.code,
        );
        try {
          await load(page, vchNo);
          assert.equal(await label(page, 'Ac Name row 1').inputValue(), OTHER.name);
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "AC_MAST" SET "AC_NAME"=$3 WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            ctx.tenantId,
            OTHER.code,
            OTHER.name,
          );
        }
        return {
          observation: `voucher ${vchNo} reopened with the saved party name after the master was renamed`,
          expected: OTHER.name,
          database: { rows: await adjRows(ctx, vchNo) },
          downstream: { name: OTHER.name },
        };
      },
    ),
    C(
      'output.order-cancel-voucher',
      'T16',
      'output',
      'BtnPrint_Click (:3794-3849) prints OrderCancelVch: one receipt per grid row with the book name, company block, "ORIGINAL", Vch Date, Vch No, Chq No, Party Name, Amt Bal, "Rs :" PAID_AMT, "Ruppes : " + ucase(ToWords(PAID_AMT, 0)), Net Due Amount, Vch Desc, "For : " + CO_NAME, Party signature., signature.',
      async (ctx) => {
        const { page } = await ctx.session();
        const a = await createOrder(page, { advance: 1250 });
        const b = await createOrder(page, { customer: OTHER.code, advance: 300 });
        const vchNo = await create(page, [{ ordNo: a, kasar: 50, desc: 'print me' }, { ordNo: b }]);
        const html = await page.evaluate(
          async (url) => (await fetch(url, { credentials: 'include' })).text(),
          `/api/order-cancel/${vchNo}/print?coBook=${BOOK}&format=html`,
        );
        const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        const receipts = (html.match(/<section class="rcpt"/g) ?? []).length;
        assert.equal(receipts, 2, 'one receipt per grid row');
        for (const part of [
          'Order Cancel',
          'ORIGINAL',
          `Vch No : ${vchNo}`,
          'Chq No :',
          `Party Name : ${CUSTOMER.name}`,
          `Party Name : ${OTHER.name}`,
          'Rs : 1200.00',
          'Ruppes : ONE THOUSAND TWO HUNDRED',
          'Rs : 300.00',
          'Ruppes : THREE HUNDRED',
          'Net Due Amount :',
          'Vch Desc : print me',
          'For : E2E Jeweller',
          'Party signature.',
          'signature.',
        ])
          assert.ok(text.includes(part), `print shows "${part}"`);
        // The section of the page number is suppressed (OrderCancelVch.xml:357, U440).
        assert.ok(!html.includes('counter(page)'), 'no page number');
        const printPage = await page.context().newPage();
        await printPage.goto(`/api/order-cancel/${vchNo}/print?coBook=${BOOK}&format=html`);
        // G394: each grid row on its own A4 sheet of the desktop's paper, in the rounded frame (Box1).
        assertPaper(await measurePaper(printPage), {
          lines: [0, 0],
          rounded: true,
          pageNumbers: false,
          head: ['ORIGINAL', 'Chq No :', 'Rs :', 'Net Due Amount :'],
        });
        await ctx.shot(printPage, 'print');
        await printPage.close();
        return {
          observation: `voucher ${vchNo}: ${receipts} receipts with the template's captions and amounts in words`,
          expected: 'OrderCancelVch regions and captions',
          output: Buffer.from(html),
        };
      },
    ),
    C(
      'output.order-cancel-voucher-sheet',
      'T16',
      'output',
      'G394 (decided by the Mac, 1 Jan 2027), OrderCancelVch.xml: one row on the 11476 x 7835 twip page of an A4 sheet; the title over the rounded frame Box1 (no box of its own), the Rs box Box2 (2760 x 555 twips), the Net Due band (Section7, printed at the bottom of the page) at the foot over the page footer, the stamp box Box3 (1155 x 870) beside For.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 5000 });
        const vchNo = await create(page, [{ ordNo }]);
        const view = await page.context().newPage();
        try {
          return await withCompanyHead(ctx, async () => {
            await view.setViewportSize({ width: 834, height: 1123 });
            await view.goto(`/api/order-cancel/${vchNo}/print?coBook=${BOOK}&format=html`);
            const sheets = await measurePaper(view);
            assertPaper(sheets, {
              lines: [0],
              rounded: true,
              pageNumbers: false,
              head: ['Party Name :', 'Rs :'],
            });
            const boxes = await view.evaluate(() => {
              const at = (selector) => {
                const el = document.querySelector(selector);
                const r = el.getBoundingClientRect();
                const s = getComputedStyle(el);
                return {
                  top: Math.round(r.top),
                  bottom: Math.round(r.bottom),
                  width: Math.round(r.width),
                  height: Math.round(r.height),
                  border: s.borderTopWidth,
                };
              };
              return {
                title: getComputedStyle(document.querySelector('.dp-title')).borderTopWidth,
                rs: at('.occ-rs'),
                stamp: at('.occ-stamp'),
                due: at('.occ-due'),
                foot: at('.occ-foot'),
                frame: at('.dp-frame'),
              };
            });
            assert.equal(boxes.title, '0px', 'the title has no box of its own');
            assert.deepEqual(
              [boxes.rs.width, boxes.rs.height, boxes.rs.border],
              [184, 37, '1px'],
              'the Rs box, 2760 x 555 twips',
            );
            assert.deepEqual(
              [boxes.stamp.width, boxes.stamp.height],
              [77, 58],
              'the stamp box, 1155 x 870 twips',
            );
            assert.ok(
              Math.abs(boxes.due.bottom - boxes.foot.top) <= 1,
              'the Net Due band sits on the page footer',
            );
            assert.ok(
              Math.abs(boxes.foot.bottom - (boxes.frame.bottom - 2)) <= 1,
              'the page footer closes the frame',
            );
            await shootSheets(ctx, view, 'order-cancel-one-row');
            return {
              observation: `voucher ${vchNo}: one A4 sheet, rounded frame ${sheets[0].frameRadius}, Rs box ${boxes.rs.width}x${boxes.rs.height}, stamp ${boxes.stamp.width}x${boxes.stamp.height}, Net Due band at the foot`,
              expected: { rs: [184, 37], stamp: [77, 58], sheets: 1 },
              output: Buffer.from(
                JSON.stringify({ sheets: sheets.map(({ text: _t, ...r }) => r), boxes }, null, 2),
              ),
            };
          });
        } finally {
          await view.close();
        }
      },
    ),
    C(
      'keyboard.reference-workflow',
      'T17',
      'mutation',
      'tVchNo Enter -> mVchDate (:3951-3977), mVchDate Enter -> grid OrdNo (:3985-4012); TEXT_ENTRY_KeyDown Enter on a blank OrdNo opens the help (:2499), then every cell is a stop (U263: Col + 1 at :2774-2779): AcCode, Ac Name, It Desc, OrdAmt, AdjAmt (0 stays, :2733), KsarAmt, PaidAmt, PaiidAc, Paid Ac Name, and the last cell opens the next row (:2740-2758); Alt+S saves. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const ordNo = await createOrder(page, { advance: 777 });
        await openCancel(page);
        const box = page.locator('#order-cancel-vch-no');
        await box.focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.activeElement?.id === 'order-cancel-date');
        await page.keyboard.press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'OrdNo row 1',
        );
        await page.keyboard.press('Enter');
        await page.getByRole('dialog', { name: 'Pending orders' }).waitFor();
        await page.keyboard.type(ordNo);
        await page.locator(`tr[data-order="${ordNo}"]`).first().waitFor();
        await page.keyboard.press('Enter');
        const at = (name) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            name,
            { timeout: 5000 },
          );
        const walk = [];
        // U263: the pick goes on to AcCode (case 1 breaks to Col + 1), and every cell is a stop.
        await at('AcCode row 1');
        walk.push('AcCode row 1');
        await page.keyboard.press('Enter');
        await at('Ac Name row 1');
        walk.push('Ac Name row 1');
        await page.keyboard.press('Enter');
        await at('It Desc row 1');
        walk.push('It Desc row 1');
        await page.keyboard.type('KEYBOARD CANCEL');
        await page.keyboard.press('Enter');
        await at('OrdAmt row 1');
        walk.push('OrdAmt row 1');
        await page.keyboard.press('Enter');
        await at('AdjAmt row 1');
        walk.push('AdjAmt row 1');
        await page.keyboard.press('Enter');
        await at('KsarAmt row 1');
        walk.push('KsarAmt row 1');
        await page.keyboard.type('7');
        await page.keyboard.press('Enter');
        await at('PaidAmt row 1');
        walk.push('PaidAmt row 1');
        await page.keyboard.press('Enter');
        await at('PaiidAc row 1');
        walk.push('PaiidAc row 1');
        await page.keyboard.press('Enter');
        await at('Paid Ac Name row 1');
        walk.push('Paid Ac Name row 1');
        await page.keyboard.press('Enter');
        await at('OrdNo row 2');
        walk.push('OrdNo row 2');
        await ctx.shot(page, 'keyboard');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'POST' && pathOf(r) === '/api/order-cancel',
          ),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await adjRows(ctx, vchNo);
        assert.deepEqual(
          [row.ord, row.adj, row.kasar, row.paid, row.desc],
          [ordNo, 777, 7, 770, 'KEYBOARD CANCEL'],
        );
        // The print choice opens over the cleared form (:3681-3683) on Exit; Enter closes it without a print.
        await leavePrintMenuByEnter(page);
        // U263: CLEAR_DATA ends in tVchNo.Focus() (TR_SL_ORD_ADJ.cs:3181): the cursor is in Vch No with the next number.
        await page.waitForFunction(
          (taken) => {
            const el = document.activeElement;
            return el?.id === 'order-cancel-vch-no' && el.value && Number(el.value) > Number(taken);
          },
          vchNo,
          { timeout: 8000 },
        );
        const next = await box.inputValue();
        const selected = await box.evaluate(
          (el) => el.selectionStart === 0 && el.selectionEnd === el.value.length,
        );
        assert.ok(selected, 'the next number is selected');
        await ctx.shot(page, 'after-save');
        return {
          observation: `keyboard only: ${walk.join(' > ')}; voucher ${vchNo} for order ${ordNo}, kasar 7, paid 770; then the cursor in Vch No on ${next}`,
          expected: 'the desktop Enter walk over every cell, Alt+S, and the cursor back in Vch No',
          database: { row },
          downstream: { walk, focusAfterSave: 'order-cancel-vch-no', next },
        };
      },
    ),
    C(
      'keyboard.loose-goods-row',
      'T17',
      'mutation',
      'ORC-032: the tag grid cells are typed (MSG_TAG_LeaveCell, TR_SL_ORD_ADJ.cs:1666-1713). Right arrow leaves a blank TagNo (:1887-1907); ItCode fills ItName, a code not found opens the item help and the pick stays in the cell (:2047-2075); Counter likewise (:2076-2103); Enter stays on GrWt 0 (:2104-2109); Mrp goes on to the next row (:2110-2128). Save: a row without a tag has TAG_NO N, VCH_SRNO 0 and no order line (:3617-3621); Ord_Adj_Stk writes MAIN_STOCK from BAR_DETL only (Ac_Stock.cs:597-607), so none for it. Keyboard alone at 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const COUNTER = 'OCX';
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "TABLE_MAST"(tenant_id,"CO_CODE","LC_CODE","TABLE_CODE","TABLE_NAME") VALUES ($1,'01','01',$2,'ORDER CANCEL QA')`,
          TENANT,
          COUNTER,
        );
        const at = (name) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            name,
            { timeout: 8000 },
          );
        const enter = async (text, next) => {
          if (text) await page.keyboard.type(text);
          await page.keyboard.press('Enter');
          await at(next);
        };
        const saveKey = async (method) => {
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) => r.request().method() === method && pathOf(r).startsWith('/api/order-cancel'),
            ),
            page.keyboard.press('Alt+s'),
          ]);
          assert.ok(response.ok(), await response.text());
          return String((await response.json()).vchNo).padStart(5, '0');
        };
        const goods = (vchNo) =>
          ctx.rows(
            `SELECT "SR_NO"::int sr,"TAG_NO" tag,"VCH_SRNO"::int vsr,"ISU_NO" ord,"IT_CODE" it,"ITM_REMARK" name,"TBL_CODE" ctr,"DESIGN_NO" dsn,
                    "ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_OTH_WT"::float ls,"ITM_NWT"::float nwt,"ITM_MRP"::float mrp
               FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY 1`,
            vchNo,
          );
        const stockOf = async (vchNo) =>
          (
            await ctx.rows(
              `SELECT count(*)::int n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            )
          )[0].n;
        try {
          await openCancel(page);
          await label(page, 'OrdNo row 1').focus();
          await page.keyboard.press('Escape');
          await at('TagNo 1');
          await page.keyboard.press('ArrowRight');
          await at('Tag OrdNo 1');
          await page.keyboard.press('ArrowRight');
          await at('ItCode 1');
          // A code the item master does not have opens the item help; Enter takes its row and stays in the cell.
          await page.keyboard.type('QQQQQ');
          await page.keyboard.press('Enter');
          const help = page.getByTestId('lookup-help');
          await help.waitFor();
          await page.keyboard.press('Enter');
          await help.waitFor({ state: 'detached' });
          await at('ItCode 1');
          assert.notEqual(await label(page, 'ItCode 1').inputValue(), 'QQQQQ');
          assert.notEqual(await label(page, 'ItName 1').inputValue(), '');
          await label(page, 'ItCode 1').evaluate((el) => el.select());
          await enter(ITEMS.silver.code, 'ItName 1');
          assert.equal(await label(page, 'ItName 1').inputValue(), ITEMS.silver.name);
          await enter('', 'Counter 1');
          await page.keyboard.press('Enter');
          await help.waitFor();
          await page.keyboard.press('Escape');
          await help.waitFor({ state: 'detached' });
          await at('Counter 1');
          await enter(COUNTER, 'Design 1');
          await enter('CHAIN-7', 'Pcs 1');
          await enter('2', 'GrWt 1');
          await page.keyboard.press('Enter');
          await page.waitForTimeout(200);
          await at('GrWt 1');
          await enter('12.5', 'LsWt 1');
          await enter('0.5', 'NetWt 1');
          await enter('12', 'Mrp 1');
          await enter('900', 'TagNo 2');
          await ctx.shot(page, 'loose-goods');
          const vchNo = await saveKey('POST');
          const row = {
            sr: 1,
            tag: 'N',
            vsr: 0,
            ord: '',
            it: ITEMS.silver.code,
            name: ITEMS.silver.name,
            ctr: COUNTER,
            dsn: 'CHAIN-7',
            pcs: 2,
            gwt: 12.5,
            ls: 0.5,
            nwt: 12,
            mrp: 900,
          };
          const saved = await goods(vchNo);
          assert.deepEqual(saved, [row]);
          assert.equal(await stockOf(vchNo), 0);
          // Reopened, a weight typed over and saved again; the other cells stay.
          await openCancel(page);
          await load(page, vchNo);
          assert.equal(await label(page, 'GrWt 1').inputValue(), '12.500');
          await label(page, 'GrWt 1').focus();
          await label(page, 'GrWt 1').evaluate((el) => el.select());
          await enter('11', 'LsWt 1');
          await saveKey('PUT');
          const edited = await goods(vchNo);
          assert.deepEqual(edited, [{ ...row, gwt: 11 }]);
          await openCancel(page);
          await load(page, vchNo);
          const [gone] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.request().method() === 'DELETE' && pathOf(r) === `/api/order-cancel/${vchNo}`,
            ),
            page.getByRole('button', { name: 'Delete', exact: true }).click(),
          ]);
          assert.equal(gone.status(), 200, await gone.text());
          assert.deepEqual(await goods(vchNo), []);
          return {
            observation: `voucher ${vchNo}: a loose row typed by keyboard, saved with TAG_NO N, reopened, GrWt 11 saved, deleted`,
            expected: row,
            database: { saved, edited },
            downstream: { mainStockRows: 0, afterDelete: 0 },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "TABLE_MAST" WHERE tenant_id=$1 AND "TABLE_CODE"=$2`,
            TENANT,
            COUNTER,
          );
        }
      },
    ),
    C(
      'keyboard.typed-order-cells',
      'T17',
      'mutation',
      "ORC-017: AcCode, Ac Name and OrdAmt are typed over and saved (TR_SL_ORD_ADJ.cs:2286-2390, :3536-3552): AC_CODE and ORD_AC_CODE, the debit legs (Ac_Ledr.cs:928-937), AC_NAME and the day book's name, ORD_BAL_AMT. Enter on AcCode fills Ac Name from the master (:2615-2692). A typed PaidAmt gives way to AdjAmt - KsarAmt (:2385, :2447); a typed Paid Ac Name is not saved (:3553). Another party than the order's needs a confirmation (owner decision 3B). Keyboard alone at 1366x768.",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const ordNo = await createOrder(page, { advance: 800 });
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        const at = (name) =>
          page.waitForFunction(
            (want) => document.activeElement?.getAttribute('aria-label') === want,
            name,
            { timeout: 8000 },
          );
        const enter = async (text, next) => {
          if (text) await page.keyboard.type(text);
          await page.keyboard.press('Enter');
          await at(next);
        };
        await at('AcCode row 1');
        await enter(OTHER.code, 'Ac Name row 1');
        assert.equal(await label(page, 'Ac Name row 1').inputValue(), OTHER.name);
        await enter('TYPED PARTY NAME', 'It Desc row 1');
        await enter('', 'OrdAmt row 1');
        await enter('650', 'AdjAmt row 1');
        await enter('', 'KsarAmt row 1');
        await enter('30', 'PaidAmt row 1');
        await enter('5', 'PaiidAc row 1');
        assert.equal(await label(page, 'PaidAmt row 1').inputValue(), '770.00');
        await enter('', 'Paid Ac Name row 1');
        await enter('TYPED CASH NAME', 'OrdNo row 2');
        const before = await counts(ctx);
        const ask = page.getByRole('alertdialog', { name: 'Confirm order advance' });
        await page.keyboard.press('Alt+s');
        await ask.waitFor();
        const question = await ask.textContent();
        assert.ok(question.includes(`Order ${ordNo} (${ORDER_BOOK}) belongs to`), question);
        assert.ok(question.includes(OTHER.code) && question.includes('800.00'), question);
        await ctx.shot(page, 'other-party-question');
        // No has the cursor: nothing is saved and the cursor is back on the account.
        await page.keyboard.press('Enter');
        await ask.waitFor({ state: 'detached' });
        assert.deepEqual(await counts(ctx), before);
        await at('AcCode row 1');
        await page.keyboard.press('Alt+s');
        await ask.waitFor();
        await page.keyboard.press('Shift+Tab');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'POST' && pathOf(r) === '/api/order-cancel',
          ),
          page.keyboard.press('Enter'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await adjRows(ctx, vchNo);
        assert.deepEqual(
          [row.ord, row.ac, row.ordac, row.bal, row.adj, row.kasar, row.paid, row.paidac],
          [ordNo, OTHER.code, OTHER.code, 650, 800, 30, 770, CASH],
        );
        const legs = (await ledger(ctx, vchNo)).map((l) => [l.ac, l.dr, l.cr]);
        assert.deepEqual(legs, [
          [OTHER.code, 770, 0],
          [CASH, 0, 770],
          [OTHER.code, 30, 0],
          [KASAR, 0, 30],
        ]);
        const names = (await dayBook(ctx, vchNo))
          .filter((d) => d.ac === OTHER.code)
          .map((d) => d.name);
        assert.deepEqual(names, ['TYPED PARTY NAME', 'KSR - TYPED PARTY NAME']);
        const audit = await ctx.rows(
          `SELECT count(*)::int n FROM "USER_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND "COL_TYPE"='ORD_ADV_CONFIRM'`,
          vchNo,
        );
        assert.equal(audit[0].n, 1);
        assert.equal(
          (await pendingOf(page)).find((o) => o.ordNo === ordNo),
          undefined,
          'the order has no advance left',
        );
        await openCancel(page);
        await load(page, vchNo);
        const shown = {};
        for (const k of ['AcCode', 'Ac Name', 'OrdAmt', 'PaidAmt', 'Paid Ac Name'])
          shown[k] = await label(page, `${k} row 1`).inputValue();
        assert.deepEqual(shown, {
          AcCode: OTHER.code,
          'Ac Name': 'TYPED PARTY NAME',
          OrdAmt: '650.00',
          PaidAmt: '770.00',
          'Paid Ac Name': 'CASH ON HAND',
        });
        return {
          observation: `order ${ordNo} cancelled by ${vchNo} on ${OTHER.code} after the confirmation; ${JSON.stringify(shown)}`,
          expected: { ac: OTHER.code, bal: 650, paid: 770 },
          database: { row, legs, names },
          downstream: { reopened: shown, pending: false },
        };
      },
    ),
    C(
      'employee.unknown-code-saved',
      'T06',
      'mutation',
      'ORC-041: TR_SL_ORD_ADJ.cs:3568 stores tEmpCode as it stands; a code EMP_MAST does not have opens the help on Enter (:4098) and is not refused by the save (:3440-3445 asks for a code only when it is mandatory).',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 90 });
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        const box = label(page, 'Employee');
        assert.equal(await box.getAttribute('maxlength'), '3', 'U303: TR_SL_ORD_ADJ.cs:1396');
        await box.focus();
        await page.keyboard.type('ZQ9');
        await page.keyboard.press('Enter');
        const help = page.getByTestId('lookup-help');
        await help.waitFor();
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT "EMP_CODE" emp FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(row.emp, 'ZQ9');
        await openCancel(page);
        await load(page, vchNo);
        assert.equal(await box.inputValue(), 'ZQ9');
        return {
          observation: `voucher ${vchNo} saved and reopened with employee ZQ9, which the master does not have`,
          expected: 'EMP_CODE ZQ9',
          database: { row },
          downstream: { reopened: 'ZQ9' },
        };
      },
    ),
    C(
      'journey.order-advance-refunded',
      'T18',
      'mutation',
      "Sales Order (cash 1,000 + UPI 500 = ADV_AMT 1,500, Order_Ledr credits the customer) -> Order Cancel refunds 1,400 by bank with 100 kasar (Order_Adj_Ledr debits the customer 1,500): the customer's ledger balance returns to what it was before the order, the bank is credited 1,400, the kasar account 100, and the order leaves the help so a sale can no longer use its advance.",
      async (ctx) => {
        const { page } = await ctx.session();
        const before = {
          customer: await balance(ctx, CUSTOMER.code),
          bank: await balance(ctx, BANK.code),
          kasar: await balance(ctx, KASAR),
        };
        const ordNo = await createOrder(page, { advance: 1000, upi: 500 });
        const [{ adv }] = await ctx.rows(
          `SELECT "ADV_AMT"::float adv FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$2`,
          ordNo,
        );
        assert.equal(adv, 1500, 'the order took a 1,500 advance (cash + bank)');
        const mid = await balance(ctx, CUSTOMER.code);
        assert.equal(mid, before.customer - 1500);
        const vchNo = await create(page, [{ ordNo, kasar: 100, paidAc: BANK.code }]);
        const after = {
          customer: await balance(ctx, CUSTOMER.code),
          bank: await balance(ctx, BANK.code),
          kasar: await balance(ctx, KASAR),
        };
        assert.equal(after.customer, before.customer, 'customer back to where it was');
        assert.equal(after.bank, before.bank + 500 - 1400, 'bank: +500 UPI advance, -1,400 refund');
        assert.equal(after.kasar, before.kasar - 100, 'kasar account credited 100');
        assert.equal(
          (await pendingOf(page)).find((o) => o.ordNo === ordNo),
          undefined,
        );
        return {
          observation: `order ${ordNo} (advance 1500) cancelled by ${vchNo}: customer ${before.customer} -> ${mid} -> ${after.customer}; bank ${before.bank} -> ${after.bank}; kasar ${before.kasar} -> ${after.kasar}`,
          expected: {
            customer: before.customer,
            bank: before.bank - 900,
            kasar: before.kasar - 100,
          },
          database: { before, after },
          downstream: { pending: false },
        };
      },
    ),
    C(
      'stock.held-tag-released',
      'T18',
      'mutation',
      'TR_SL_ORD_ADJ.cs:2598-2631 (picking an order lists its lines TAG_SALE N, TAG_STK_LESS Y), :3610-3660 (APR_DETL ISU_REC Y, a BAR_DETL/BAR_IDTL copy with a new VCH_SRNO and the order link cleared, SL_ORD_DETL.TAG_SALE Y) and Ac_Stock.cs:610-622 (Ord_Adj_Stk: MAIN_STOCK SR_NO 2, TR_TYPE I, +): a tag the order holds comes back to stock. The order is made on the Sales Order screen; only the tag hold is seeded, because the web Sales Order never saves a tagged line (SL_ORD_DETL.TAG_NO "N").',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 700 });
        const year = await yearOf(ctx);
        const source = await seedApprovalTag(ctx, 'OCT');
        const held = await ctx.owner.$executeRawUnsafe(
          `UPDATE "SL_ORD_DETL" SET "TAG_NO"=$2,"VCH_SRNO"=$3,"TAG_STK_LESS"='Y',"TAG_SALE"='N'
            WHERE tenant_id=$1 AND "CO_YEAR"=$4 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$5 AND "SR_NO"=1`,
          TENANT,
          source.tag,
          source.serial,
          year,
          ordNo,
        );
        assert.equal(held, 1, 'the order line now holds the tag');
        const stock = async () =>
          (
            await ctx.rows(
              `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN "ITM_QTY" ELSE -"ITM_QTY" END),0)::float n
                 FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
              source.tag,
            )
          )[0].n;
        const stockBefore = await stock();
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        const tagRow = page
          .getByRole('table', { name: 'Order tags' })
          .locator(`tr[data-tag="${source.tag}"]`);
        await tagRow.waitFor();
        // Every cell is a text box (MSG_TAG_EnterCell; G123, ORC-032).
        const shown = await tagRow
          .locator('td input')
          .evaluateAll((boxes) => boxes.map((box) => box.value));
        assert.deepEqual(shown.slice(0, 3), [source.tag, ordNo, ITEMS.gold.code]);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const apr = await ctx.rows(
          `SELECT "ENTRY_TYPE" e,"ISU_NO" isu,"ISU_DBCD" book,"ISU_SRNO"::int isr,"ISU_REC" rec,"TAG_NO" tag
             FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(apr, [
          { e: 'I', isu: ordNo, book: ORDER_BOOK, isr: 1, rec: 'Y', tag: source.tag },
        ]);
        const bar = await ctx.rows(
          `SELECT "ENTRY_TYPE" e,"TAG_NO" tag,"VCH_SRNO"::bigint::text vsr,coalesce("ORD_NO",'') ord,"ITM_GWT"::float gwt
             FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(bar.length, 1);
        assert.deepEqual(
          [bar[0].e, bar[0].tag, bar[0].ord, bar[0].gwt],
          ['D', source.tag, '', 10.5],
        );
        assert.notEqual(bar[0].vsr, String(source.serial), 'a new tag instance');
        const ms = await ctx.rows(
          `SELECT "SR_NO"::int sr,"TR_TYPE" t,"ITM_SIGN" sign,"ITM_QTY"::float qty,"VCH_SRNO"::bigint::text vsr
             FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(ms, [{ sr: 2, t: 'I', sign: '+', qty: 1, vsr: bar[0].vsr }]);
        const [line] = await ctx.rows(
          `SELECT "TAG_SALE" sale FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$2 AND "SR_NO"=1`,
          ordNo,
        );
        assert.equal(line.sale, 'Y', 'the order line is marked sold (:3659)');
        const stockAfter = await stock();
        assert.equal(stockAfter, stockBefore + 1, 'the tag is back in stock');
        return {
          observation: `order ${ordNo} holding tag ${source.tag} cancelled by ${vchNo}: APR_DETL I/Y, BAR_DETL copy D with instance ${bar[0].vsr}, MAIN_STOCK +1; tag stock ${stockBefore} -> ${stockAfter}`,
          expected: {
            apr: 'I, ISU_REC Y',
            bar: 'D, ORD_NO cleared',
            stock: '+1 (SR_NO 2, TR_TYPE I)',
          },
          database: { apr, bar, ms, line },
          downstream: { tagStock: stockAfter },
        };
      },
    ),
    C(
      'tags.order-without-advance',
      'T18',
      'mutation',
      'TR_SL_ORD_ADJ.cs:3507, 3589-3671: Save goes on when the grid has no order row but a tag row: APR_DETL, the BAR_DETL copy, MAIN_STOCK + and SL_ORD_DETL.TAG_SALE Y are written, no SL_ORD_ADJ and no ledger. So a tag held by an order without an advance is released.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page);
        const year = await yearOf(ctx);
        const source = await seedApprovalTag(ctx, 'OCN');
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "SL_ORD_DETL" SET "TAG_NO"=$2,"VCH_SRNO"=$3,"TAG_STK_LESS"='Y',"TAG_SALE"='N'
            WHERE tenant_id=$1 AND "CO_YEAR"=$4 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$5 AND "SR_NO"=1`,
          TENANT,
          source.tag,
          source.serial,
          year,
          ordNo,
        );
        const [line] = await ctx.rows(
          `SELECT coalesce("OLD_SRNO",0)::int old FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$2 AND "SR_NO"=1`,
          ordNo,
        );
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "BAR_DETL" SET "ORD_NO"=$2,"ORD_YRCD"=$3,"ORD_DBCD"='${ORDER_BOOK}',"ORD_SRNO"=$4,"ORD_AC"=$5
            WHERE tenant_id=$1 AND "TAG_NO"=$6`,
          TENANT,
          ordNo,
          year,
          line.old,
          CUSTOMER.code,
          source.tag,
        );
        await openCancel(page);
        const tag1 = label(page, 'TagNo 1');
        await tag1.press('Enter');
        const help = page.getByRole('dialog', { name: 'TagNo help' });
        await help.waitFor();
        await label(page, 'Search order tags').fill(source.tag);
        await help.locator(`tr[data-help-tag="${source.tag}"]`).waitFor();
        await label(page, 'Search order tags').press('Enter');
        await help.waitFor({ state: 'detached' });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const read = async () => ({
          adj: (await adjRows(ctx, vchNo)).length,
          legs: (await ledger(ctx, vchNo)).length,
          tags: await ctx.rows(
            `SELECT "TAG_NO" tag FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          ),
          stock: await ctx.rows(
            `SELECT "ITM_SIGN" sign,"TAG_NO" tag FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          ),
          sold: (
            await ctx.rows(
              `SELECT "TAG_SALE" sale FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$2 AND "SR_NO"=1`,
              ordNo,
            )
          )[0].sale,
        });
        const saved = await read();
        assert.deepEqual(saved, {
          adj: 0,
          legs: 0,
          tags: [{ tag: source.tag }],
          stock: [{ sign: '+', tag: source.tag }],
          sold: 'Y',
        });
        // It opens again by its number and Delete gives the tag back to the order.
        await openCancel(page);
        await load(page, vchNo);
        assert.equal(await tag1.inputValue(), source.tag);
        const [gone] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && pathOf(r) === `/api/order-cancel/${vchNo}`,
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(gone.status(), 200, await gone.text());
        const after = await read();
        assert.deepEqual([after.tags, after.stock, after.sold], [[], [], 'N']);
        return {
          observation: `order ${ordNo} without advance: voucher ${vchNo} released ${source.tag}; delete gave it back`,
          expected: 'tag rows and stock +, no SL_ORD_ADJ, no ledger',
          database: { saved },
          downstream: { after },
        };
      },
    ),
    C(
      'tags.editable-grid',
      'T18',
      'mutation',
      'G123: TR_SL_ORD_ADJ.cs:1838-1853 Ctrl+D "This Row Record will Removed permantley ?" blanks the row and says "Please Save This Voucher Then Effect...."; :1955 Enter on a blank or changed TagNo opens the help over BAR_DETL tags whose order line has TAG_SALE N and TAG_STK_LESS Y; :1990-1998 "Duplicate Tag No"; :2000-2015 a pick fills the row from the order line; :3610-3652 Save writes only the rows left',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const asked = dialogs(page);
        const ordNo = await createOrder(page, { advance: 700 });
        const year = await yearOf(ctx);
        const source = await seedApprovalTag(ctx, 'OCG');
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "SL_ORD_DETL" SET "TAG_NO"=$2,"VCH_SRNO"=$3,"TAG_STK_LESS"='Y',"TAG_SALE"='N'
            WHERE tenant_id=$1 AND "CO_YEAR"=$4 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$5 AND "SR_NO"=1`,
          TENANT,
          source.tag,
          source.serial,
          year,
          ordNo,
        );
        const [line] = await ctx.rows(
          `SELECT coalesce("OLD_SRNO",0)::int old FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$2 AND "SR_NO"=1`,
          ordNo,
        );
        // The tag's BAR_DETL row carries the order link the TagNo help joins on (:1955).
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "BAR_DETL" SET "ORD_NO"=$2,"ORD_YRCD"=$3,"ORD_DBCD"='${ORDER_BOOK}',"ORD_SRNO"=$4,"ORD_AC"=$5
            WHERE tenant_id=$1 AND "TAG_NO"=$6`,
          TENANT,
          ordNo,
          year,
          line.old,
          CUSTOMER.code,
          source.tag,
        );
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        const grid = page.getByRole('table', { name: 'Order tags' });
        await grid.locator(`tr[data-tag="${source.tag}"]`).waitFor();
        const tag1 = label(page, 'TagNo 1');
        // Ctrl+D asks, blanks the row and says to save.
        await tag1.focus();
        await page.keyboard.press('Control+d');
        await page.getByText('Please Save This Voucher Then Effect....', { exact: true }).waitFor();
        assert.equal(await tag1.inputValue(), '');
        assert.ok(asked.includes('This Row Record will Removed permantley ?'), asked.join(' | '));
        // Enter on the blank TagNo opens the help; the order's tag is there; a pick fills the row again.
        await tag1.press('Enter');
        const help = page.getByRole('dialog', { name: 'TagNo help' });
        await help.waitFor();
        await label(page, 'Search order tags').fill(source.tag);
        await help.locator(`tr[data-help-tag="${source.tag}"]`).waitFor();
        await label(page, 'Search order tags').press('Enter');
        await help.waitFor({ state: 'detached' });
        assert.equal(await tag1.inputValue(), source.tag);
        const cells = await grid
          .locator('tbody tr')
          .first()
          .locator('td input')
          .evaluateAll((boxes) => boxes.map((box) => box.value));
        assert.deepEqual([cells[1], cells[2]], [ordNo, ITEMS.gold.code]);
        // The same tag on the entry row is refused.
        const tag2 = label(page, 'TagNo 2');
        await tag2.press('Enter');
        await help.waitFor();
        await label(page, 'Search order tags').fill(source.tag);
        await label(page, 'Search order tags').press('Enter');
        await page.getByText('Duplicate Tag No', { exact: true }).waitFor();
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        assert.equal(await tag2.inputValue(), '');
        // HelpClose returns the cursor to the cell it opened from (:1984-1987); the screen moves it on the next frame,
        // so wait for it before moving to row 1, or that frame takes focus back to the blank row and Ctrl+D lands there.
        const onTag2 = () => tag2.evaluate((el) => el === document.activeElement);
        for (let i = 0; i < 50 && !(await onTag2()); i++) await page.waitForTimeout(100);
        assert.ok(await onTag2(), 'Escape on the help puts the cursor back in TagNo 2');
        // Blank the row again and save: no tag row is written and the order keeps holding its tag.
        await tag1.focus();
        await page.keyboard.press('Control+d');
        // The prompt is accepted asynchronously and the notice from the first Ctrl+D is still showing, so wait for the
        // second prompt and the blanked cell before Save; otherwise Save can go before the row is blanked.
        const prompts = () => asked.filter((m) => m.startsWith('This Row Record')).length;
        for (let i = 0; i < 80 && (prompts() < 2 || (await tag1.inputValue()) !== ''); i++)
          await page.waitForTimeout(100);
        assert.equal(prompts(), 2, asked.join(' | '));
        assert.equal(await tag1.inputValue(), '');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const apr = await ctx.rows(
          `SELECT count(*)::int n FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const [held] = await ctx.rows(
          `SELECT "TAG_SALE" sale FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$2 AND "SR_NO"=1`,
          ordNo,
        );
        assert.deepEqual([apr[0].n, held.sale], [0, 'N']);
        await ctx.shot(page, 'order-cancel-tag-grid');
        return {
          observation: `order ${ordNo} tag ${source.tag}: Ctrl+D blanked, help refilled, duplicate refused, saved ${vchNo} without the row`,
          expected: { aprRows: 0, tagSale: 'N', duplicate: 'Duplicate Tag No' },
          database: { apr, held },
          downstream: { tagStillHeld: held.sale === 'N' },
        };
      },
    ),
    C(
      'create.cheque-advance-partly-adjusted',
      'T02',
      'mutation',
      'An order whose advance came by cash and cheque (TR_SALE_ORD.cs:9131-9150, ADV_AMT 1,500) is cancelled in two vouchers: 1,000 first; the help then shows AdjAmt 1,000 (SUM of ORD_AMT where ORD_SIGN is -, :2499-2526) and picking it puts the 500 left in OrdAmt and AdjAmt (:2542-2560), saved with ORD_BAL_AMT 500.',
      async (ctx) => {
        const { page } = await ctx.session();
        const ordNo = await createOrder(page, { advance: 300, cheque: 1200 });
        const [{ adv, chq }] = await ctx.rows(
          `SELECT "ADV_AMT"::float adv,"CHQ_AMT"::float chq FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${ORDER_BOOK}' AND "VCH_NO"=$2`,
          ordNo,
        );
        assert.deepEqual({ adv, chq }, { adv: 1500, chq: 1200 });
        const first = await create(page, [{ ordNo, adj: 1000, paidAc: BANK.code }]);
        await openCancel(page);
        await label(page, 'OrdNo row 1').press('F1');
        const help = page.getByRole('dialog', { name: 'Pending orders' });
        await label(page, 'Search pending orders').fill(ordNo);
        const cells = await help.locator(`tr[data-order="${ordNo}"] td`).allTextContents();
        assert.deepEqual([cells[4], cells[5]], ['1500.00', '1000.00']);
        await label(page, 'Search pending orders').press('Enter');
        await help.waitFor({ state: 'detached' });
        assert.equal(await label(page, 'OrdAmt row 1').inputValue(), '500.00');
        assert.equal(await label(page, 'AdjAmt row 1').inputValue(), '500.00');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const second = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await adjRows(ctx, second);
        assert.deepEqual([row.adj, row.bal, row.paid], [500, 500, 500]);
        assert.equal(
          (await pendingOf(page)).find((o) => o.ordNo === ordNo),
          undefined,
        );
        return {
          observation: `order ${ordNo} (cash 300 + cheque 1200) cancelled by ${first} (1000) and ${second} (the 500 left)`,
          expected: { firstAdj: 1000, secondOrdAmt: 500 },
          database: { adv, chq, second: row },
          downstream: { pending: false },
        };
      },
    ),
    C(
      'list.f1-party-description-user-amounts',
      'T04',
      'read-only',
      'TR_SL_ORD_ADJ.BtnF1_Click (:3885-3901): F1 lists Vch No, Vch Date, Party Name, Vch Desc, User, OrdAmt and PaidAmt of the book; Load fills the grid (:3905-3911). At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const ordNo = await createOrder(page, { advance: 650 });
        const vchNo = await create(page, [{ ordNo, desc: 'F1 LIST ROW', adj: 650 }]);
        await openCancel(page);
        await page.locator('#order-cancel-vch-no').press('F1');
        const help = await readVoucherHelp(page);
        assert.deepEqual(help.heads, [
          'VchNo',
          'VchDate',
          'PartyName',
          'VchDesc',
          'User',
          'OrdAmt',
          'PaidAmt',
        ]);
        const mine = page.getByTestId('voucher-help').locator('tr', { hasText: 'F1 LIST ROW' });
        assert.equal(await mine.count(), 1);
        const cells = (await mine.locator('td').allInnerTexts()).map((x) => x.trim());
        assert.equal(cells[0], vchNo);
        const shown = isoOfBox(await page.locator('#order-cancel-date').inputValue());
        assert.equal(cells[1], shown.split('-').reverse().join('/'));
        assert.equal(cells[2], CUSTOMER.name);
        assert.equal(cells[3], 'F1 LIST ROW');
        assert.equal(cells[5], '650.00');
        assert.equal(cells[6], '650.00');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
        await pickVoucher(page, vchNo);
        await page.getByRole('button', { name: `Update #${vchNo}`, exact: true }).waitFor();
        assert.equal(await label(page, 'OrdNo row 1').inputValue(), ordNo);
        return {
          observation: `voucher ${vchNo}: ${cells.join(' | ')}`,
          expected: 'the desktop F1 columns with party, description, user and amounts',
        };
      },
    ),
    C(
      'balance.label-before-voucher-time',
      'T04',
      'read-only',
      'DC_Main.MsAcBal (DC_Main.cs:1463) fills LOpAmt (TR_SL_ORD_ADJ.cs:2674-2690, :3917): Sum(CR_AMT-DR_AMT) of the row account before the voucher time, "<n> : Cr Amt" / "<n> : Dr Amt"; a reopened voucher uses its saved time. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const label0 = async () => {
          await page.waitForTimeout(600);
          const text = (await page.locator('[aria-label="Account balance"]').innerText()).trim();
          if (text === ': Amt') return 0;
          const m = /^(\d+\.\d{2}) : (Cr|Dr) Amt$/.exec(text);
          assert.ok(m, `label text ${text}`);
          return (m[2] === 'Cr' ? 1 : -1) * Number(m[1]);
        };
        const ordNo = await createOrder(page, { advance: 800 });
        // Entry times have one-second resolution and the label reads strictly before the screen's clock.
        await page.waitForTimeout(1200);
        await openCancel(page);
        await pickOrder(page, 1, ordNo);
        const open = await label0();
        const saved = await (async () => {
          await setAmount(page, 'AdjAmt', 1, 800);
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          return String((await response.json()).vchNo).padStart(5, '0');
        })();
        await page.waitForTimeout(1200);
        await openCancel(page);
        await load(page, saved);
        const reopened = await label0();
        // The independent expectation: the customer's Cr minus Dr strictly before the voucher's own entry time.
        const expected = (
          await ctx.rows(
            `SELECT coalesce(sum(coalesce("CR_AMT",0)-coalesce("DR_AMT",0)),0)::float v FROM "AC_DATA"
              WHERE tenant_id=$1 AND btrim("AC_CODE")=$2
                AND "CO_YEAR"=(SELECT min("CO_YEAR") FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$3)
                AND "ENTRY_TIME" < (SELECT min("VCH_TIME") FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$3)`,
            CUSTOMER.code,
            saved,
          )
        )[0].v;
        assert.equal(
          reopened,
          Math.round(expected * 100) / 100,
          `label ${reopened} expected ${expected}`,
        );
        assert.equal(reopened, open, 'the same opening before and after the voucher is saved');
        return {
          observation: `customer opening ${open} before saving, ${reopened} on reopening ${saved}`,
          expected: 'Cr minus Dr before the voucher time',
        };
      },
    ),
    C(
      'help.u263-year-book-columns',
      'T17',
      'read-only',
      'U263: the pending-orders help lists PartyName, AcCode, VchNo, OrderDt, Amount, AdjAmt, Year and Book (SELECT ... A.CO_YEAR AS YearL, A.CO_BOOK as BookL, TR_SL_ORD_ADJ.cs:2523; widths :2526-2534). At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const ordNo = await createOrder(page, { advance: 321 });
        await openCancel(page);
        const cell = label(page, 'OrdNo row 1');
        await cell.focus();
        await cell.press('Enter');
        const help = page.getByRole('dialog', { name: 'Pending orders' });
        await help.waitFor();
        const headers = (await help.locator('thead th').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(headers, [
          'Party Name',
          'AcCode',
          'VchNo',
          'Order Dt',
          'Amount',
          'AdjAmt',
          'Year',
          'Book',
        ]);
        await label(page, 'Search pending orders').fill(ordNo);
        const row = help.locator(`tr[data-order="${ordNo}"]`).first();
        await row.waitFor();
        const cells = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
        const [order] = await ctx.rows(
          `SELECT "CO_YEAR" y, "CO_BOOK" b FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_BOOK"=$3`,
          ordNo,
          ORDER_BOOK,
        );
        assert.deepEqual(cells.slice(6), [order.y, order.b]);
        await ctx.shot(page, 'help');
        return {
          observation: `columns ${headers.join(', ')}; order ${ordNo} shows Year ${cells[6]} Book ${cells[7]}`,
          expected: 'eight columns with the order year and book as SL_ORD_DATA holds them',
        };
      },
    ),
    ...zoomCases({ C, createOrder, create, label, BOOK, CUSTOMER }),
    ...desktopBookCases({
      C,
      createOrder,
      create,
      label,
      adjRows,
      ledger,
      dayBook,
      BOOK,
      CUSTOMER,
      TENANT,
    }),
  ],
};
