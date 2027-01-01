import {
  acceptQuestions,
  collectQuestions,
  grantVoucherDelete,
  readablePinnedRefusal,
} from './pinnedRefusal.mjs';
import { closePrintMenu, cursorInNumber, printMenu } from './printMenu.mjs';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import { newRow, removeRow, linkedPurchaseCell, stoneItemName } from './gridRows.mjs';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { answerOldPurchasePrint } from './oldPurchasePrint.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { salesOrderC6Cases } from './salesOrderC6.mjs';
import { salesOrderOpeningCases } from './salesOrderOpeningCases.mjs';
import { salesOrderProofCases } from './salesOrderProofs.mjs';
import { salesOrderPrintLayoutCases } from './salesOrderPrintLayout.mjs';
import { checkVoucherHelp } from './voucherHelpShared.mjs';
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { isoOfBox } from './dateBox.mjs';
import { rollbackMatrix } from '../faults.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';

/**
 * Feature: Transaction → Sales Order (desktop TR_SALE_ORD, opened with CurBookHelp("SALES ORDER"), WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 * MDI_FORM.cs:7992-8003).
 *
 * Expected values follow the desktop form, not the web code:
 * - A line's metal amount is weight × rate rounded to whole rupees, where the weight follows the company's
 *   SL_AMT_TYPE: fine for F, gross for G, otherwise net + ghat (TR_SALE_ORD.cs:6560-6672). The catalogue company
 *   has SL_AMT_TYPE N (seedCompany, Ac_Image.cs:6221), so the basis is net + ghat.
 * - Per-gram labour is net × labour rate rounded to whole rupees (:6858-6862); the line total is metal + labour +
 *   other (:6878) and the line net equals it (:7164).
 * - The bill sums the line nets, takes tax as round(net × tax %, 0) and the total as round(net + tax, 0)
 *   (:11340-11342).
 * - The advance is the sum of the tender rows: cash, UPI, cheque, card, old gold, old silver and scheme (:11368).
 *   The scheme posts no ledger leg; Order_Rojmel type 05 debits the MEMB ADJUST book's slot-1 account (Ac_Rojmel.cs:19).
 *   The header stores CASH_AMT and ADV_AMT (:9126-9142). Order_Ledr credits the customer and debits the order
 *   book's slot-1 account with the cash (legs 01/02), and posts cheque, card and UPI legs of their own
 *   (Ac_Ledr.cs:28-61). An order moves no stock.
 * - Save refuses a missing party ("Please Insert Party and try", :9040) and a date after the year closes (:9012-9015).
 */
const BOOK = 'SOR';
/** Measured on the first run: one saved order with an advance changes exactly these tables. */
// An order with an advance also writes its own '+' SL_ORD_ADJ row (TR_SALE_ORD.cs:9475-9516).
const ORDER_WRITE_SET = [
  'AC_DATA',
  'ROJ_MEL_DATA',
  'SL_ORD_ADJ',
  'SL_ORD_DATA',
  'SL_ORD_DETL',
  'TEMP_BOOK_DATA',
];
const CASH = 'CASH';
/**
 * These cases assert the 'O' book branch of Order_Ledr: legs 07-10 (old metal) and key 11 (rate cut) post only on a
 * BOOK_INOUT 'I' book (Ac_Ledr.cs:42-53). A newly provisioned company's SOR is 'I' like the desktop's standard book
 * (MS_UPDATE.cs:31987, :17799-17831), so the case sets its book to 'O' for its own run and restores it.
 */
const onOBook = (run) => async (ctx) => {
  const where = `tenant_id=$1 AND "CO_BOOK"='${BOOK}'`;
  const [saved] = await ctx.rows(`SELECT "BOOK_INOUT" io FROM "BOOK_DATA" WHERE ${where}`);
  await ctx.owner.$executeRawUnsafe(
    `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='O' WHERE ${where}`,
    ctx.tenantId,
  );
  try {
    return await run(ctx);
  } finally {
    await ctx.owner.$executeRawUnsafe(
      `UPDATE "BOOK_DATA" SET "BOOK_INOUT"=$2 WHERE ${where}`,
      ctx.tenantId,
      saved?.io ?? 'I',
    );
  }
};

const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

// Line O: GLD22 gross 10.25, net 10, touch 91.6, rate 6123.45, labour 237.5 /g, no ghat.
//   metal  = round((10 + 0) × 6,123.45 = 61,234.5, 0) = 61,234   (banker's rounding, TR_SALE_ORD.cs:6672)
//   labour = round(10 × 237.5, 0)                     =  2,375   (:6858)
//   line 63,609; tax = round(63,609 × 3% = 1,908.27, 0) = 1,908; total = round(65,517, 0) = 65,517 (:11340-11342)
const LINE_O = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '10.25',
  net: '10',
  touch: '91.6',
  rate: '6123.45',
  labour: '237.5',
};
const EXPECT_O = { metal: 61234, labour: 2375, line: 63609, tax: 1908, total: 65517 };
// Line W: touch 100 makes the fine and net bases the same, so lifecycle cases do not depend on the basis:
//   metal 5 × 1,500 = 7,500; labour 5 × 40 = 200; line 7,700; tax 231; total 7,931.
const LINE_W = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '5',
  net: '5',
  touch: '100',
  rate: '1500',
  labour: '40',
};
const EXPECT_W = { metal: 7500, labour: 200, line: 7700, tax: 231, total: 7931 };
const LINE_S = {
  item: ITEMS.silver.code,
  pcs: '2',
  gross: '50',
  net: '50',
  touch: '100',
  rate: '80',
  labour: '0',
};
const ADVANCE = 5000;

const editor = (page) => page.getByRole('form', { name: 'Sales Order editor' });
const lineRow = (page, n) =>
  editor(page)
    .locator('table.grid tbody tr')
    .nth(n - 1);

async function openOrder(page) {
  await page.goto('/txn/sales-order');
  await page.getByRole('heading', { name: 'Sales Order', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'the provisioned SALES ORDER book is selected');
  // The editor is disabled until the order's calculation settings load.
  await page.waitForFunction(() => {
    const input = document.querySelector('[aria-label="Labour rate item 1"]');
    return input && !input.matches(':disabled');
  });
}
async function pickCustomer(page, code) {
  const input = page.getByLabel('Customer account', { exact: true });
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}
async function fillLine(page, n, line) {
  const item = page.getByLabel(`Item code ${n}`, { exact: true });
  await item.fill(line.item);
  await item.press('Escape');
  // U222: Touch is not a cell of the Lite grid; it sits in the line's specifications.
  if (line.touch !== undefined) {
    const specs = editor(page)
      .locator('details')
      .filter({
        has: page.locator('summary', { hasText: `Item ${n} specifications and components` }),
      });
    // The party's balance strip can arrive during the click and move the summary, so the click is repeated until it opens.
    for (let i = 0; i < 5 && !(await specs.evaluate((el) => el.open)); i += 1)
      await specs.locator('summary').click();
  }
  // The new row's LType is MsLbrType (CO_SET.LBR_TYPE blank = 'G', TR_SALE_ORD.cs:5542); these figures were measured
  // on net-weight labour, so the operator types N in the LType cell (U222/B221).
  await page.getByLabel(`Labour type item ${n}`, { exact: true }).fill(line.labourType ?? 'N');
  for (const [label, key] of [
    ['Pieces', 'pcs'],
    ['Gross weight', 'gross'],
    ['Net weight', 'net'],
    ['Touch', 'touch'],
    ['Rate', 'rate'],
    ['Labour rate', 'labour'],
  ])
    if (line[key] !== undefined)
      await page.getByLabel(`${label} item ${n}`, { exact: true }).fill(line[key]);
  // Labour is committed when its cell loses focus.
  await page.getByLabel(`Labour rate item ${n}`, { exact: true }).press('Tab');
}
const saveResponse = (page) =>
  page.waitForResponse(
    (r) =>
      /^\/api\/sales-orders(\/\d+)?$/.test(new URL(r.url()).pathname) &&
      ['POST', 'PUT'].includes(r.request().method()),
  );
/** Saves; the Print Menu the save opens (:9640) is closed unless `keepMenu`. */
async function save(page, label = 'Save', { keepMenu = false } = {}) {
  const [response] = await Promise.all([
    saveResponse(page),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}
/** Clicks Save and reports the response, or what the browser blocked. */
async function trySave(page, label = 'Save') {
  const response = page
    .waitForResponse(
      (r) =>
        /^\/api\/sales-orders(\/\d+)?$/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
      { timeout: 4000 },
    )
    .catch(() => null);
  await page.getByRole('button', { name: label, exact: true }).click();
  const got = await response;
  if (got) return { response: got };
  const blocked = await page.evaluate(() => {
    const el = document.querySelector('form :invalid');
    return el
      ? `${el.id || el.getAttribute('aria-label') || el.tagName}: ${el.validationMessage}`
      : null;
  });
  return { response: null, blocked };
}
/** The rate cell is read-only (SOR-140, TR_SALE_ORD.cs:10762-10770): the operator picks the tax with that rate. */
async function pickTax(page, pct) {
  const list = page.locator('#sales-order-tax-code');
  const rate = page.locator('#sales-order-tax');
  await list.locator('option').nth(1).waitFor({ state: 'attached' });
  for (const option of await list.locator('option').all()) {
    await list.selectOption(await option.getAttribute('value'));
    if (Number(await rate.inputValue()) === Number(pct)) return;
  }
  throw new Error(`no ${pct}% tax in the list`);
}
async function enterOrder(
  page,
  { customer = PARTIES.local.code, lines = [LINE_W], advance, date, tax = '3' } = {},
) {
  await openOrder(page);
  if (date) await page.getByLabel('Order date', { exact: true }).fill(date);
  // The provisioned SOR book is not a 'T' book, so an order opens tax-free (B210); these cases pick 3%, as the
  // operator may (TR_SALE_ORD.cs:11054-11059 offers the tax list).
  if (tax != null) await pickTax(page, tax);
  if (customer) await pickCustomer(page, customer);
  else {
    // A new order opens on the counter party (CLEAR_DATA, TR_SALE_ORD.cs:8447); '' is the operator emptying the box.
    const party = page.getByLabel('Customer account', { exact: true });
    await party.fill('');
    await party.blur(); // an Esc here closes the unchanged order (SOR-161)
  }
  for (const [i, line] of lines.entries()) {
    if (i) await newRow(page);
    await fillLine(page, i + 1, line);
  }
  if (advance !== undefined)
    await page.getByLabel('Upi / Cash Amt', { exact: true }).fill(String(advance));
}
async function createOrder(ctx, page, options = {}) {
  await enterOrder(page, options);
  const response = await save(page);
  assert.equal(response.status(), 201, await response.text());
  const body = await response.json();
  await page.getByText(`Sales order #${body.vchNo} saved`, { exact: false }).waitFor();
  return String(body.vchNo).padStart(5, '0');
}
async function loadOrder(page, vchNo) {
  await fillVoucherNo(page, vchNo, 'Order number');
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === 'GET' &&
        new URL(r.url()).pathname === `/api/sales-orders/${vchNo}`,
    ),
    page.getByRole('button', { name: 'Load order', exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  await page.getByText(`Editing order #${vchNo}`, { exact: true }).waitFor();
}
async function deleteLoaded(page, vchNo) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === 'DELETE' &&
        new URL(r.url()).pathname === `/api/sales-orders/${vchNo}`,
    ),
    page.getByRole('button', { name: 'Delete', exact: true }).click(),
  ]);
  return response;
}
async function openDetails(page) {
  const summary = page.getByText('Order details', { exact: true });
  if (!(await summary.locator('..').evaluate((element) => element.open))) await summary.click();
}
/** U02: the recent-orders list is shown on demand (a toggle under the form); open it before reading a row. */
async function openRecentOrders(page) {
  const list = page.locator('details.panel', {
    has: page.getByRole('heading', { name: 'Recent Sales Orders' }),
  });
  if (!(await list.evaluate((element) => element.open))) await list.locator('summary').click();
}
const listRow = (page, vchNo) =>
  page
    .locator('.panel', { has: page.getByRole('heading', { name: 'Recent Sales Orders' }) })
    .locator('tbody tr', { hasText: vchNo })
    .first();

const header = (ctx, v) =>
  ctx.rows(
    `SELECT "VCH_NO","HD_VCH_NO","AC_CODE",btrim("MAIN_USER"::text) mu,"NET_AMT"::float net,"TAX_AMT"::float tax,
            "TOT_AMT"::float tot,"ADV_AMT"::float adv,"CASH_AMT"::float cash,"UPI_AMT"::float upi,
            "VCH_DATE"::date::text dt,"DEL_DATE"::date::text del,btrim("MOBILE"::text) mobile
       FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    v,
  );
const lines = (ctx, v) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"IT_CODE" it,"ITM_NWT"::float nwt,"ITM_FINE"::float fine,"ITM_AMT"::float amt,
            "LBR_AMT"::float lbr,"TOT_AMT"::float tot,"NET_AMT"::float net
       FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    v,
  );
const ledger = (ctx, v) =>
  ctx.rows(
    `SELECT btrim("AC_CODE") ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
      WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    v,
  );
const stockRows = async (ctx, v) =>
  (
    await ctx.rows(
      `SELECT count(*)::int n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
      v,
    )
  )[0].n;
const counts = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(*) FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ord,
              (SELECT count(*) FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int detl,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ac`,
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
const latest = (ctx) =>
  ctx.rows(
    `SELECT "VCH_NO","AC_CODE","NET_AMT"::float net,"TAX_AMT"::float tax,"TOT_AMT"::float tot,
            "ADV_AMT"::float adv,"CASH_AMT"::float cash,btrim("MAIN_USER"::text) mu
       FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" DESC LIMIT 2`,
  );
/** A UPI Id unique to this run (UPI_DATA.UPI_ID is checked company-wide). */
const RUN = Date.now().toString(36).slice(-6).toUpperCase();
const upiId = (tag) => `E2E${RUN}${tag}`;
/** SOR-089: the UPI rows sit in PnlUpi, opened by F1 on the UPI amount (TR_SALE_ORD.cs:10868-10878). */
async function openUpi(page) {
  if (await page.getByLabel('UPI AcCode line 1', { exact: true }).count()) return;
  await page.locator('#sales-header-upiAmount').press('F1');
  await page.getByLabel('UPI AcCode line 1', { exact: true }).waitFor();
}
async function fillUpi(page, n, { ac, type, id, amount }) {
  await openUpi(page);
  if (!(await page.getByLabel(`UPI AcCode line ${n}`, { exact: true }).count()))
    await page.getByRole('button', { name: '+ Add UPI row', exact: true }).click();
  await page.getByLabel(`UPI AcCode line ${n}`, { exact: true }).fill(ac);
  await page.getByLabel(`UPI Type line ${n}`, { exact: true }).fill(type);
  await page.getByLabel(`UPI Id line ${n}`, { exact: true }).fill(id);
  await page.getByLabel(`UPI Amt line ${n}`, { exact: true }).fill(amount);
}
const upiInputs = async (page, n) => ({
  ac: await page.getByLabel(`UPI AcCode line ${n}`, { exact: true }).inputValue(),
  name: (await page.getByTestId(`upi-name-${n}`).textContent())?.trim(),
  type: await page.getByLabel(`UPI Type line ${n}`, { exact: true }).inputValue(),
  id: await page.getByLabel(`UPI Id line ${n}`, { exact: true }).inputValue(),
  amount: await page.getByLabel(`UPI Amt line ${n}`, { exact: true }).inputValue(),
});
const tenderTotals = (ctx, v) =>
  ctx.rows(
    `SELECT "CASH_AMT"::float cash,"UPI_AMT"::float upi,"ADV_AMT"::float adv
       FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    v,
  );
const upiRows = (ctx, v) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,btrim("AC_CODE") ac,btrim("UPI_AC_CODE") "upiAc",btrim("UPI_AC_NAME") name,
            btrim("UPI_TYPE") type,btrim("UPI_ID") id,"UPI_AMT"::float amt
       FROM "UPI_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    v,
  );
/** Ledger or day-book rows with the leg type (key characters 22-23) and the STR(SR_NO) line after it. */
const keyedLegs = (ctx, table, v) =>
  ctx.rows(
    `SELECT substr("LEDR_KEY",22,2) leg,btrim(substr("LEDR_KEY",24)) line,length("LEDR_KEY")::int len,
            btrim("AC_CODE") ac,"DR_AMT"::float dr,"CR_AMT"::float cr
            ${table === 'AC_DATA' ? `,coalesce(btrim("LDR_NAME"),'') name` : ''}
       FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    v,
  );
/**
 * G206 (old metal): the order's old gold / old silver grid, TR_SALE_ORD MSG_OLD (ItCode, ItName, Pcs, GrWt, OthWt,
 * NetWt, Touch, Fine, RTyp, Rate, NetAmt). Net weight, fine, rate and amount are derived the way CommPassTotal_Old
 * does (:4427-4500); the operator types gross, other, touch, rate type and the amount.
 */
async function fillOldMetal(page, n, row) {
  const label = (name) => `Old metal ${name} line ${n}`;
  // SOR-097: the grid opens from the Old Gold / Old Silver rows of the totals (:11203-11207).
  if (!(await page.getByLabel('Old metal item line 1', { exact: true }).count()))
    await page.getByRole('button', { name: 'Old Gold entry', exact: true }).click();
  await page.getByLabel('Old metal item line 1', { exact: true }).waitFor();
  if (!(await page.getByLabel(label('item'), { exact: true }).count()))
    await newRow(
      page,
      page.locator('table', { has: page.getByLabel('Old metal item line 1') }).last(),
    );
  const item = page.getByLabel(label('item'), { exact: true });
  await item.fill(row.item);
  await item.press('Enter');
  // The picked item fills ItName and its type, which decides gold or silver in the totals.
  await page.waitForFunction(
    (testId) => !!document.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim(),
    `old-metal-name-${n}`,
  );
  for (const [name, key] of [
    ['pcs', 'pcs'],
    ['gross', 'gross'],
    ['other', 'other'],
    ['touch', 'touch'],
    ['amount', 'amount'],
  ])
    if (row[key] !== undefined) await page.getByLabel(label(name), { exact: true }).fill(row[key]);
  if (row.rateType)
    await page.getByLabel(label('rate type'), { exact: true }).selectOption(row.rateType);
}
const oldMetalInputs = async (page, n) => {
  const read = (name) =>
    page.getByLabel(`Old metal ${name} line ${n}`, { exact: true }).inputValue();
  return {
    item: await read('item'),
    pcs: await read('pcs'),
    gross: await read('gross'),
    other: await read('other'),
    net: await read('net'),
    touch: await read('touch'),
    fine: await read('fine'),
    rateType: await read('rate type'),
    rate: await read('rate'),
    amount: await read('amount'),
  };
};
const oldMetalHeader = (ctx, v) =>
  ctx.rows(
    `SELECT "CASH_AMT"::float cash,"ADV_AMT"::float adv,"OLD_GL_AMT"::float "glAmt","OLD_SL_AMT"::float "slAmt",
            "OLD_GL"::float gl,"OLD_SL"::float sl
       FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    v,
  );
const oldMetalDetail = (ctx, v) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,btrim("IT_CODE") it,btrim("IT_TYPE") typ,btrim("IT_DESC") descr,"ITM_PCS"::float pcs,
            "ITM_GWT"::float gwt,"ITM_OTH"::float oth,"ITM_NWT"::float nwt,"ITM_TOUCH"::float touch,
            "ITM_FINE"::float fine,btrim("ITM_RATE_TYPE") rtype,"ITM_RATE"::float rate,"NET_AMT"::float net,
            btrim("ENTRY_TYPE") entry,btrim("VCH_TYPE") vtype,btrim("AC_CODE") ac,btrim("MAIN_USER") mu
       FROM "SL_PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    v,
  );
/** Day-book rows with the metal columns Order_Rojmel keeps on types 04 and 06. */
const metalDayBook = (ctx, v) =>
  ctx.rows(
    `SELECT substr("LEDR_KEY",22,2) leg,btrim(substr("LEDR_KEY",24)) line,length("LEDR_KEY")::int len,
            btrim("AC_CODE") ac,btrim("LD_CODE") ld,"DR_AMT"::float dr,"CR_AMT"::float cr,
            btrim("IT_TYPE") typ,btrim(coalesce("SIGN",'')) sign,"ITM_FINE"::float fine,"ITM_NWT"::float nwt
       FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    v,
  );
const yearOf = async (ctx) =>
  (
    await ctx.rows(
      `SELECT left("OP_DATE"::text,10) op,"CL_DATE"::date::text cl FROM "YEAR_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1`,
    )
  )[0];
const dayAfter = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const legs = (rows) =>
  rows
    .map((r) => ({ ac: r.ac, dr: r.dr ?? 0, cr: r.cr ?? 0 }))
    .sort((a, b) => a.ac.localeCompare(b.ac) || a.dr - b.dr);
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * TR_SALE_ORD.cs:8967-8974 refuses an order before it writes anything once the party's cash of the whole year
 * (DC_Main.LedrCash, DC_Main.cs:2149-2165) plus the order's cash passes CO_SET.CASH_LIMIT (blank = 200,000,
 * settingsBehavior.ts). The run's one company is shared, and the modules that run before this one in a combined run
 * (Sales Invoice, Sales Return, Cash/Bank) take most of that from the fixture party, so the orders here, which take
 * 64,200 more, were refused part-way through the module ("Old Ledr Value Is 198655.04"), the fault-injection case
 * included, whose faults then never fired. No case here is about the limit (G07 is covered by
 * apps/api/test/wpT3SaleRules.test.ts), so every case runs with the limit off: CASH_LIMIT 0, for which the desktop
 * skips the check (`MsCashLimit > 0.0`, MS_OPNCOMP.cs:713). The stored value is put back after each case.
 */
const withoutCashLimit = (run) => async (ctx) => {
  const where = `tenant_id=$1 AND "CO_CODE"='01'`;
  const [saved] = await ctx.rows(`SELECT "CASH_LIMIT"::text v FROM "CO_SET" WHERE ${where}`);
  const set = (value) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_SET" SET "CASH_LIMIT"=$2::double precision WHERE ${where}`,
      ctx.tenantId,
      value,
    );
  await set('0');
  try {
    return await run(ctx);
  } finally {
    await set(saved?.v ?? null);
  }
};

const C = (id, group, kind, source, run, extra = {}) => ({
  id: `sales-order.${id}`,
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
  run: withoutCashLimit(run),
  ...extra,
});

const SCREEN = { C, BOOK, LINE_W, openOrder, pickCustomer, fillLine, loadOrder, save };
export const salesOrderSetup = Object.freeze({ openOrder, enterOrder, loadOrder, LINE_O });

export const salesOrder = {
  feature: 'sales-order',
  title: 'Transaction → Sales Order (TR_SALE_ORD)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/sales-order/page.tsx',
    'web/apps/web/lib/salesOrderForm.ts',
    'web/apps/web/lib/tourOrderForm.ts',
    'web/apps/api/src/modules/sales/salesOrder.ts',
    'web/apps/api/src/modules/sales/salesOrderTender.ts',
    'web/apps/api/src/modules/sales/salesOrderScheme.ts',
    'web/apps/api/src/modules/sales/orderDoc.ts',
    'web/apps/web/components/SalesOrderNewPicture.tsx',
    'web/apps/web/lib/shrinkPhoto.ts',
    'web/apps/web/test/features/modules/salesOrder.mjs',
    'web/apps/web/test/features/modules/oldPurchasePrint.mjs',
    'web/apps/web/test/features/modules/salesOrderC6.mjs',
    'web/apps/web/test/features/modules/salesOrderProofs.mjs',
    'web/apps/web/test/features/modules/proofShared.mjs',
    'web/apps/web/components/SalesOrderDetails.tsx',
    'web/apps/web/lib/salesOrderEscape.ts',
    'web/apps/web/test/features/faults.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { SL_AMT_TYPE: 'N (seedCompany)', TAX: '3% typed on the order' },
  cases: [
    C(
      'delete.no-rights-before-question',
      'T11',
      'refusal',
      'B377, TR_SALE_ORD.cs:9663-9676: without FRM_DELETE (and the order\'s USER_DELETE) the bar\'s Delete answers "You Have No Rights....." before "Are You Sure To Delete This Voucher now?" is asked, read at 1366x768 without scrolling; no request, the order stays',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOrder(ctx, admin.page);
        const before = await counts(ctx);
        const granted = await ctx.rows(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Transaction','Sales Order','Y','Y','N','Y') RETURNING row_id::text id`,
          USERS.clerk.user,
        );
        try {
          const clerk = await ctx.session(as(USERS.clerk.user));
          await clerk.page.setViewportSize({ width: 1366, height: 768 });
          const asked = collectQuestions(clerk.page);
          await openOrder(clerk.page);
          await loadOrder(clerk.page, vchNo);
          const sent = clerk.requests.length;
          await clerk.page.locator('.voucher-actions [data-mnemonic="delete"]').click();
          const seen = await readablePinnedRefusal(clerk.page, 'You Have No Rights.....');
          assert.deepEqual(asked, [], 'no question before the right is checked');
          const deletes = clerk.requests.slice(sent).filter((r) => r.method === 'DELETE');
          assert.deepEqual(deletes, [], 'no delete request');
          const after = await counts(ctx);
          assert.deepEqual(after, before, 'the order stays');
          return {
            observation: `"${seen.text}" at y ${seen.top}-${seen.bottom}; questions ${asked.length}; deletes ${deletes.length}`,
            expected: 'You Have No Rights..... in view, no question, no request; rows unchanged',
            database: { before, after },
          };
        } finally {
          for (const { id } of granted)
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND row_id::text=$2`,
              ctx.tenantId,
              id,
            );
        }
      },
    ),
    C(
      'delete.granted-order-without-right',
      'T11',
      'mutation',
      "B393, TR_SALE_ORD.cs:9663-9676 (`UsDelete != Y and UserDelete != Y`): an order whose own USER_DELETE is 'Y' is granted to a user without FRM_DELETE. The read returns it, so the bar's Delete asks \"Are You Sure To Delete This Voucher now?\" and the delete goes through, as the route allows it (G22)",
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOrder(ctx, admin.page);
        const flag = await grantVoucherDelete(ctx, BOOK, vchNo);
        const granted = await ctx.rows(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Transaction','Sales Order','Y','Y','N','Y') RETURNING row_id::text id`,
          USERS.clerk.user,
        );
        try {
          const clerk = await ctx.session(as(USERS.clerk.user));
          await clerk.page.setViewportSize({ width: 1366, height: 768 });
          const asked = acceptQuestions(clerk.page);
          await openOrder(clerk.page);
          await loadOrder(clerk.page, vchNo);
          const [answer] = await Promise.all([
            clerk.page.waitForResponse(
              (r) => r.request().method() === 'DELETE' && r.url().includes('/api/sales-orders/'),
            ),
            clerk.page.locator('.voucher-actions [data-mnemonic="delete"]').click(),
          ]);
          const left = await ctx.rows(
            `SELECT count(*)::int n FROM "${flag.table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const observation = `asked ${JSON.stringify(asked.slice(0, 1))}; delete ${answer.status()}; rows left ${left[0].n}`;
          const expected =
            'asked ["Are You Sure To Delete This Voucher now?"]; delete 200; rows left 0';
          assert.equal(observation, expected);
          return {
            observation,
            expected,
            database: { left: left[0].n },
            downstream: { deleteStatus: answer.status(), counts: await counts(ctx) },
          };
        } finally {
          for (const { id } of granted)
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND row_id::text=$2`,
              ctx.tenantId,
              id,
            );
        }
      },
    ),
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'CurBookHelp("SALES ORDER") (MDI_FORM.cs:7992-8003) selects the order book; a new order is dated today with one empty line and no advance',
      async (ctx) => {
        const { page } = await ctx.session();
        await openOrder(page);
        const date = isoOfBox(await page.getByLabel('Order date', { exact: true }).inputValue());
        const today = businessToday();
        const item = await page.getByLabel('Item code 1', { exact: true }).inputValue();
        const advance = await page.getByLabel('Upi / Cash Amt', { exact: true }).inputValue();
        assert.deepEqual([date, item, advance.replace(/^0$/, '')], [today, '', '']);
        return {
          observation: `book ${BOOK}, date ${date}, first line empty, advance '${advance}'`,
          expected: { book: BOOK, date: 'today', line: 'empty', advance: 'empty' },
        };
      },
    ),

    C(
      'cancel.cursor-home',
      'T17',
      'read-only',
      'B445. BtnCancel_Click is CLEAR_DATA, which ends in Voucher No (TR_SALE_ORD.cs:8521); while the UPI amount differs from the saved one it refuses (SOR-164) and the cursor stays',
      async (ctx) => {
        const { page } = await ctx.session();
        await openOrder(page);
        const customer = page.getByLabel('Customer account', { exact: true });
        const cursor = async () => {
          await customer.focus();
          await page.keyboard.press('Alt+c');
          await page.waitForTimeout(300);
          return page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        };
        const cleared = await cursor();
        await openDetails(page);
        await fillUpi(page, 1, {
          ac: PARTIES.bank.code,
          type: 'GPAY',
          id: upiId('H'),
          amount: '2000',
        });
        const refused = await cursor();
        const upi = await page.locator('#sales-header-upiAmount').inputValue();
        const expected = { cleared: 'Order number', refused: 'Customer account', upi: '2000' };
        assert.deepEqual({ cleared, refused, upi }, expected);
        return {
          observation: `Alt+C: the cursor in ${cleared}; refused over a changed UPI amount: still in ${refused}`,
          expected,
        };
      },
    ),

    C(
      'lookup.blank-customer-opens-help',
      'T04',
      'read-only',
      'B127: tAcCode_KeyDown (TR_SALE_ORD.cs:10447-10482) looks the code up and opens the party help for a code not found, blank included; Esc closes it with nothing picked',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        const customer = page.getByLabel('Customer account', { exact: true });
        await customer.fill('');
        await customer.press('Enter');
        const help = page.getByRole('dialog', { name: 'Customer account help' });
        await help.waitFor();
        assert.equal(await customer.inputValue(), '', 'a blank code picks nothing');
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        assert.equal(await customer.inputValue(), '');
        await page.waitForFunction(
          (el) => document.activeElement === el,
          await customer.elementHandle(),
        );
        return {
          observation:
            'blank Enter in Customer opened the party help; Esc closed it, the box still blank',
          expected: { help: 'Customer account help', customer: '' },
        };
      },
    ),
    C(
      'enter.header-flow',
      'T04',
      'read-only',
      'U257: TR_SALE_ORD.cs:10334-10341, :11403-11411, :10447-10535: Vch No, Vch Date, Ref No, Party Code, then the grid TagNo (the name box only for 00020).',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        const active = () =>
          page.evaluate(
            () =>
              document.activeElement?.getAttribute('aria-label') ??
              document.activeElement?.id ??
              document.activeElement?.tagName,
          );
        const number = page.getByTestId('sales-order-image-lookup');
        await number.focus();
        await number.press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Order date',
        );
        const date = page.getByLabel('Order date', { exact: true });
        await date.press('Enter');
        const afterDate = await active();
        assert.equal(
          afterDate,
          'sales-header-billNo',
          `the date goes to Ref No, landed on ${afterDate}`,
        );
        await page.getByLabel('Ref No', { exact: true }).press('Enter');
        const afterRef = await active();
        assert.equal(
          afterRef,
          'Customer account',
          `Ref No goes to the party, landed on ${afterRef}`,
        );
        await pickCustomer(page, PARTIES.local.code);
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Tag item 1',
        );
        await ctx.shot(page, 'sales-order-header-enter');
        return {
          observation: 'Vch No, Order date, Ref No, Customer account, Tag item 1',
          expected: 'Vch No, Order date, Ref No, Customer account, Tag item 1',
        };
      },
    ),
    C(
      'formula.whole-rupees',
      'T03',
      'read-only',
      'TR_SALE_ORD.cs:6672, :6858, :7164 (SL_AMT_TYPE N): net 10 at 6,123.45 with 237.5 /g labour previews a line of 61,234 + 2,375 = 63,609',
      async (ctx) => {
        const { page } = await ctx.session();
        await openOrder(page);
        await pickCustomer(page, PARTIES.local.code);
        await fillLine(page, 1, LINE_O);
        await page.waitForTimeout(400);
        // SOR-074: TotAmt is a cell the operator can type (TR_SALE_ORD.cs:6886-6967); NetAmt beside it is text.
        const line = (
          await lineRow(page, 1).getByLabel('Net amount item 1', { exact: true }).innerText()
        ).trim();
        const total = (await editor(page).locator('tfoot td.num b').first().innerText()).trim();
        assert.deepEqual(
          [line, total],
          ['63,609.00', '63,609.00'],
          `line ${line}, order total ${total}`,
        );
        return { observation: `line ${line}; order total ${total}`, expected: EXPECT_O };
      },
      {
        expected: { line: '63,609.00', total: '63,609.00' },
        observe: async (ctx) => ({ latest: await latest(ctx) }),
      },
    ),

    C(
      'create.amounts',
      'T07',
      'mutation',
      'TR_SALE_ORD.cs:6672, :6858, :11340-11342: the saved order stores 61,234 + 2,375 = 63,609, tax 1,908 and total 65,517',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page, { lines: [LINE_O] });
        const [h] = await header(ctx, vchNo);
        const [l] = await lines(ctx, vchNo);
        assert.deepEqual(
          [l.amt, l.lbr, l.net, h.net, h.tax, h.tot],
          [
            EXPECT_O.metal,
            EXPECT_O.labour,
            EXPECT_O.line,
            EXPECT_O.line,
            EXPECT_O.tax,
            EXPECT_O.total,
          ],
        );
        return {
          observation: `order ${vchNo}: ITM_AMT ${l.amt}, LBR ${l.lbr}, NET ${h.net}, TAX ${h.tax}, TOT ${h.tot}`,
          expected: EXPECT_O,
          database: { header: h, line: l },
          downstream: { total: h.tot },
        };
      },
      {
        expected: EXPECT_O,
        observe: async (ctx) => ({
          orders: await latest(ctx),
          lines: await ctx.rows(
            `SELECT "VCH_NO","ITM_FINE"::float fine,"ITM_AMT"::float amt,"LBR_AMT"::float lbr,"NET_AMT"::float net FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" DESC LIMIT 1`,
          ),
        }),
      },
    ),

    C(
      'create.advance-ledger',
      'T07',
      'mutation',
      'Order_Ledr (Ac_Ledr.cs:28-35): a 5,000 cash advance credits the customer and debits the cash account (slot 1 of the order book; the real book 020 holds 00001, cash), and no stock moves',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        const g = await ledger(ctx, vchNo);
        const stock = await stockRows(ctx, vchNo);
        assert.deepEqual(
          legs(g),
          [
            { ac: CASH, dr: ADVANCE, cr: 0 },
            { ac: PARTIES.local.code, dr: 0, cr: ADVANCE },
          ],
          `ledger ${JSON.stringify(legs(g))}`,
        );
        assert.equal(stock, 0, 'an order moves no stock');
        return {
          observation: `order ${vchNo}: legs ${JSON.stringify(legs(g))}, stock rows ${stock}`,
          expected: { cash: `Dr ${ADVANCE}`, customer: `Cr ${ADVANCE}`, stock: 0 },
          database: { ledger: g, stock },
          downstream: { legs: g.length },
        };
      },
      {
        expected: [
          { ac: CASH, dr: ADVANCE, cr: 0 },
          { ac: PARTIES.local.code, dr: 0, cr: ADVANCE },
        ],
        observe: async (ctx) => ({
          ledger: await ctx.rows(
            `SELECT "VCH_NO",btrim("AC_CODE") ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" DESC,"LEDR_KEY" LIMIT 4`,
          ),
          slot1: await ctx.rows(
            `SELECT btrim("AC_CODE") ac FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "SR_NO"=1`,
          ),
        }),
      },
    ),

    C(
      'create.header-tender',
      'T07',
      'mutation',
      'TR_SALE_ORD.cs:9126-9142, :11368: a cash advance is stored as CASH_AMT 5,000 and, as the sum of the tenders, ADV_AMT 5,000',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        const [h] = await header(ctx, vchNo);
        assert.deepEqual(
          [h.cash ?? 0, h.adv ?? 0],
          [ADVANCE, ADVANCE],
          `CASH_AMT ${h.cash}, ADV_AMT ${h.adv}`,
        );
        return {
          observation: `order ${vchNo}: CASH_AMT ${h.cash}, ADV_AMT ${h.adv}`,
          expected: { CASH_AMT: ADVANCE, ADV_AMT: ADVANCE },
          database: { header: h },
          downstream: { advance: h.adv },
        };
      },
      {
        expected: { CASH_AMT: ADVANCE, ADV_AMT: ADVANCE },
        observe: async (ctx) => ({ orders: await latest(ctx) }),
      },
    ),

    C(
      'create.records-user',
      'T07',
      'mutation',
      'A new order records the logged-in user as MAIN_USER (TR_SALE_ORD.cs SL_ORD_DATA MAIN_USER)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page);
        const [h] = await header(ctx, vchNo);
        assert.equal(h.mu, USERS.admin.user, `MAIN_USER ${h.mu}`);
        return {
          observation: `order ${vchNo}: MAIN_USER ${h.mu}`,
          expected: { mainUser: USERS.admin.user },
          database: { header: h },
          downstream: { mainUser: h.mu },
        };
      },
      {
        expected: { mainUser: USERS.admin.user },
        observe: async (ctx) => ({ orders: await latest(ctx) }),
      },
    ),

    C(
      'create.desktop-flags',
      'T07',
      'mutation',
      "A new order saves the typed bill box (blank: TR_SALE_ORD.cs:9115), the flags DATA_TRFR/USER_UPDATE/USER_DELETE 'N' (:9163-9174), each line's TAG_STK_LESS 'N' (:9268-9286) and leaves the line's DATA_TRFR unset",
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page);
        const [h] = await ctx.rows(
          `SELECT coalesce("BILL_NO",'') bill,"DATA_TRFR" trfr,"USER_UPDATE" uu,"USER_DELETE" ud
             FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const d = await ctx.rows(
          `SELECT "TAG_STK_LESS" stk,"DATA_TRFR" trfr FROM "SL_ORD_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const expected = { bill: '', trfr: 'N', uu: 'N', ud: 'N' };
        assert.deepEqual(h, expected);
        assert.ok(
          d.length > 0 && d.every((x) => x.stk === 'N' && x.trfr === null),
          JSON.stringify(d),
        );
        return {
          observation: `order ${vchNo}: bill '${h.bill}', flags ${h.trfr}/${h.uu}/${h.ud}, ${d.length} line(s) TAG_STK_LESS N`,
          expected: { header: expected, lineTagStockLess: 'N', lineDataTrfr: null },
          database: { header: h, lines: d },
          downstream: { lines: d.length },
        };
      },
    ),

    C(
      'create.no-advance',
      'T07',
      'mutation',
      'Order_Ledr posts only non-zero tenders (Ac_Ledr.cs:28-61 `<> 0`): an order without an advance has no ledger rows',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page);
        const [h] = await header(ctx, vchNo);
        const g = await ledger(ctx, vchNo);
        assert.deepEqual([h.tot, g.length], [EXPECT_W.total, 0]);
        return {
          observation: `order ${vchNo}: total ${h.tot}, ${g.length} ledger rows`,
          expected: { total: EXPECT_W.total, ledgerRows: 0 },
          database: { header: h, ledger: g },
          downstream: { ledgerRows: g.length },
        };
      },
    ),

    C(
      'create.two-groups',
      'T05',
      'mutation',
      'Gold and silver lines on one order keep their own values; the bill nets them: 7,700 + 4,000 = 11,700, tax 351, total 12,051',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page, { lines: [LINE_W, LINE_S] });
        const l = await lines(ctx, vchNo);
        const [h] = await header(ctx, vchNo);
        assert.deepEqual(
          l.map((x) => [x.it.trim(), x.net]),
          [
            [ITEMS.gold.code, 7700],
            [ITEMS.silver.code, 4000],
          ],
        );
        assert.deepEqual([h.net, h.tax, h.tot], [11700, 351, 12051]);
        return {
          observation: `order ${vchNo}: lines ${JSON.stringify(l.map((x) => x.net))}, total ${h.tot}`,
          expected: { lines: [7700, 4000], net: 11700, tax: 351, total: 12051 },
          database: { lines: l, header: h },
          downstream: { total: h.tot },
        };
      },
    ),

    C(
      'create.upi-tender',
      'T02',
      'mutation',
      'TR_SALE_ORD MSG_UPI (:3698-3711, :9520-9556), :11368, Order_Ledr legs 12/13 (Ac_Ledr.cs:55-57) and Order_Rojmel type 08 (Ac_Rojmel.cs:25): cash 3,000 and a UPI row of 2,000 make ADV_AMT 5,000; the row is stored in UPI_DATA and posted to its UPI account',
      async (ctx) => {
        const { page } = await ctx.session();
        const id = upiId('A');
        await enterOrder(page, { advance: 3000 });
        await openDetails(page);
        await fillUpi(page, 1, { ac: PARTIES.bank.code, type: 'GPAY', id, amount: '2000' });
        assert.equal(
          await page.locator('#sales-header-upiAmount').inputValue(),
          '2000',
          'UPI Amt is the total of the UPI rows (TotAmt)',
        );
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const party = PARTIES.local.code;
        const bank = PARTIES.bank.code;
        const [h] = await tenderTotals(ctx, vchNo);
        const u = await upiRows(ctx, vchNo);
        const g = await keyedLegs(ctx, 'AC_DATA', vchNo);
        const r = await keyedLegs(ctx, 'ROJ_MEL_DATA', vchNo);
        assert.deepEqual(h, { cash: 3000, upi: 2000, adv: 5000 });
        assert.deepEqual(u, [
          { sr: 1, ac: party, upiAc: bank, name: PARTIES.bank.name, type: 'GPAY', id, amt: 2000 },
        ]);
        assert.deepEqual(
          g.map((x) => [x.leg, x.line, x.len, x.ac, x.dr, x.cr]),
          [
            ['01', '', 23, party, 0, 3000],
            ['02', '', 23, CASH, 3000, 0],
            ['12', '1', 33, party, 0, 2000],
            ['13', '1', 33, bank, 2000, 0],
          ],
        );
        assert.equal(g[2].name, `UPI - ${PARTIES.local.name}`, 'leg 12 names the tender');
        assert.deepEqual(
          r.map((x) => [x.leg, x.line, x.ac, x.dr, x.cr]),
          [
            ['01', '', party, 0, 5000],
            ['08', '1', bank, 2000, 0],
          ],
        );
        await loadOrder(page, vchNo);
        await openUpi(page);
        const reopened = {
          cash: await page.getByLabel('Upi / Cash Amt', { exact: true }).inputValue(),
          upi: await page.locator('#sales-header-upiAmount').inputValue(),
          row: await upiInputs(page, 1),
        };
        assert.deepEqual(reopened, {
          cash: '3000',
          upi: '2000',
          row: { ac: bank, name: PARTIES.bank.name, type: 'GPAY', id, amount: '2000' },
        });
        return {
          observation: `order ${vchNo}: ${JSON.stringify(h)}; UPI_DATA ${u.length} row; legs ${g.map((x) => x.leg).join('/')}; day book ${r.map((x) => x.leg).join('/')}`,
          expected: { cash: 3000, upi: 2000, advance: 5000, legs: '01/02/12/13', dayBook: '01/08' },
          database: { header: h, upi: u, ledger: g, dayBook: r },
          downstream: { reopened },
        };
      },
    ),

    C(
      'edit.upi-amount-then-delete',
      'T09',
      'mutation',
      'TR_SALE_ORD rewrites UPI_DATA on every save (:9520-9556) and deletes it with the order (:9732): a UPI order can be edited (2,000 to 2,500 moves UPI_DATA, legs 12/13 and ADV_AMT together) and deleting it leaves no UPI row or leg',
      async (ctx) => {
        const { page } = await ctx.session();
        const bank = PARTIES.bank.code;
        const bankBefore = await balance(ctx, bank);
        await enterOrder(page, { advance: 1000 });
        await openDetails(page);
        await fillUpi(page, 1, { ac: bank, type: 'PHONEPE', id: upiId('B'), amount: '2000' });
        const created = await save(page);
        assert.equal(created.status(), 201, await created.text());
        const vchNo = String((await created.json()).vchNo).padStart(5, '0');
        await loadOrder(page, vchNo);
        await openUpi(page);
        await page.getByLabel('UPI Amt line 1', { exact: true }).fill('2500');
        const edited = await save(page, 'Update');
        assert.equal(edited.status(), 200, await edited.text());
        const [h] = await tenderTotals(ctx, vchNo);
        assert.deepEqual(h, { cash: 1000, upi: 2500, adv: 3500 });
        assert.deepEqual(
          (await upiRows(ctx, vchNo)).map((x) => x.amt),
          [2500],
        );
        const upiLegs = (await keyedLegs(ctx, 'AC_DATA', vchNo)).filter((x) =>
          ['12', '13'].includes(x.leg),
        );
        assert.deepEqual(
          upiLegs.map((x) => [x.leg, x.dr, x.cr]),
          [
            ['12', 0, 2500],
            ['13', 2500, 0],
          ],
        );
        const bankAfterEdit = await balance(ctx, bank);
        assert.equal(
          Math.round((bankAfterEdit - bankBefore) * 100) / 100,
          2500,
          'the UPI account is debited the edited 2,500',
        );
        await loadOrder(page, vchNo);
        const removed = await deleteLoaded(page, vchNo);
        assert.equal(removed.status(), 200, await removed.text());
        const after = {
          upi: (await upiRows(ctx, vchNo)).length,
          legs: (await keyedLegs(ctx, 'AC_DATA', vchNo)).length,
          dayBook: (await keyedLegs(ctx, 'ROJ_MEL_DATA', vchNo)).length,
        };
        assert.deepEqual(after, { upi: 0, legs: 0, dayBook: 0 });
        const bankAfterDelete = await balance(ctx, bank);
        assert.equal(bankAfterDelete, bankBefore, 'the delete takes the UPI debit back');
        return {
          observation: `order ${vchNo}: edited to ${JSON.stringify(h)}; deleted, ${JSON.stringify(after)}`,
          expected: { edited: { upi: 2500, adv: 3500 }, deleted: { upi: 0, legs: 0, dayBook: 0 } },
          database: { header: h, after },
          downstream: {
            upiAccountBalance: {
              before: bankBefore,
              afterEdit: bankAfterEdit,
              afterDelete: bankAfterDelete,
            },
          },
        };
      },
    ),

    C(
      'refusal.no-party-desktop-text',
      'T06',
      'refusal',
      'U100: Save with no party says "Please Insert Party and try" (TR_SALE_ORD.cs:9040), not "Customer is required", at 1366x768; nothing is written',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const before = await counts(ctx);
        await enterOrder(page, { customer: '' });
        const { response, blocked } = await trySave(page);
        // The screen's own check answers before any request (tourOrderPayload), with the desktop's text.
        assert.equal(response?.status() ?? null, null, `no request is sent (${blocked ?? ''})`);
        await page.getByText('Please Insert Party and try', { exact: true }).first().waitFor();
        assert.equal(await page.getByText('Customer is required').count(), 0);
        assert.deepEqual(await counts(ctx), before, 'nothing written');
        await ctx.shot(page, 'no-party');
        return {
          observation: 'refused on the screen: Please Insert Party and try',
          expected: { request: false, message: 'Please Insert Party and try', written: 0 },
          database: { before },
        };
      },
    ),
    C(
      'refusal.duplicate-upi-id',
      'T06',
      'refusal',
      'TR_SALE_ORD.cs:3913-3925: on a new order a UPI Id already in UPI_DATA is refused with "This UpiId already Exist In Book No =  <book> AND VchNo = <no> Please Change Upi Id ..." and nothing is written',
      async (ctx) => {
        const { page } = await ctx.session();
        const bank = PARTIES.bank.code;
        const id = upiId('C');
        await enterOrder(page, { advance: 500 });
        await openDetails(page);
        await fillUpi(page, 1, { ac: bank, type: 'GPAY', id, amount: '700' });
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        const firstNo = String((await first.json()).vchNo).padStart(5, '0');
        const before = await counts(ctx);
        await enterOrder(page, { advance: 500 });
        await openDetails(page);
        await fillUpi(page, 1, { ac: bank, type: 'GPAY', id, amount: '900' });
        const { response, blocked } = await trySave(page);
        assert.equal(response?.status(), 400, `answered ${response?.status()} ${blocked ?? ''}`);
        const message = `This UpiId already Exist In Book No =  ${BOOK} AND VchNo = ${firstNo} Please Change Upi Id ...`;
        const body = await response.text();
        assert(body.includes(message), `the API answers with the desktop text, got ${body}`);
        await page.getByText(message, { exact: false }).waitFor();
        assert.deepEqual(await counts(ctx), before, 'nothing written');
        return {
          observation: `refused: ${message}`,
          expected: { status: 400, message, written: 0 },
          database: { before },
        };
      },
    ),

    C(
      'create.old-metal-tenders',
      'T02',
      'mutation',
      'TR_SALE_ORD MSG_OLD (:3957-4020, :4427-4500), :9421-9475, :11345-11368, Order_Rojmel types 01/04 (Ac_Rojmel.cs:11, :17): old gold and old silver taken in are stored in SL_PR_DETL (net weight = gross - other, fine = net x touch / 100, rate back-calculated from the typed amount), summed into OLD_GL_AMT / OLD_SL_AMT / OLD_GL / OLD_SL and into ADV_AMT with the cash, and each valued row is a day-book debit keyed 04 + STR(SR_NO)',
      onOBook(async (ctx) => {
        const { page } = await ctx.session();
        const party = PARTIES.local.code;
        await enterOrder(page, { advance: 3000 });
        await openDetails(page);
        await fillOldMetal(page, 1, {
          item: ITEMS.gold.code,
          pcs: '1',
          gross: '10.5',
          other: '0.5',
          touch: '91.6',
          rateType: 'F',
          amount: '2000',
        });
        await fillOldMetal(page, 2, {
          item: ITEMS.silver.code,
          pcs: '3',
          gross: '50',
          touch: '80',
          rateType: 'N',
          amount: '3000',
        });
        const shown = [await oldMetalInputs(page, 1), await oldMetalInputs(page, 2)];
        assert.deepEqual(
          shown.map((r) => [r.net, r.fine, r.rate, r.amount]),
          [
            ['10.000', '9.160', '218.00', '2000'],
            ['50.000', '40.000', '60.00', '3000'],
          ],
          'the grid derives net, fine and rate as CommPassTotal_Old does (the typed amount stays as typed)',
        );
        assert.deepEqual(
          [
            await page.locator('#sales-header-oldGoldAmount').inputValue(),
            await page.locator('#sales-header-oldSilverAmount').inputValue(),
          ],
          ['2000', '3000'],
          'Old Gold Amt and Old Silver Amt are the grid totals',
        );
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await oldMetalHeader(ctx, vchNo);
        const d = await oldMetalDetail(ctx, vchNo);
        const day = await metalDayBook(ctx, vchNo);
        const g = await keyedLegs(ctx, 'AC_DATA', vchNo);
        assert.deepEqual(h, { cash: 3000, adv: 8000, glAmt: 2000, slAmt: 3000, gl: 9.16, sl: 40 });
        assert.deepEqual(
          d.map((r) => [
            r.sr,
            r.it,
            r.typ,
            r.pcs,
            r.gwt,
            r.oth,
            r.nwt,
            r.touch,
            r.fine,
            r.rtype,
            r.rate,
            r.net,
          ]),
          [
            [1, ITEMS.gold.code, 'G', 1, 10.5, 0.5, 10, 91.6, 9.16, 'F', 218, 2000],
            [2, ITEMS.silver.code, 'S', 3, 50, 0, 50, 80, 40, 'N', 60, 3000],
          ],
        );
        assert.deepEqual(
          d.map((r) => [r.entry, r.ac]),
          [
            ['A', party],
            ['A', party],
          ],
          'SL_PR_DETL rows are ENTRY_TYPE A for the order customer',
        );
        assert.deepEqual(
          day.map((r) => [r.leg, r.line, r.len, r.ac, r.dr, r.cr, r.fine]),
          [
            ['01', '', 23, party, 0, 8000, 0],
            ['04', '1', 33, 'PURCHASE', 2000, 0, 9.16],
            ['04', '2', 33, 'SLVPURC', 3000, 0, 40],
          ],
          'the day book credits the 8,000 advance and debits each purchase account (Ac_Rojmel.cs:17)',
        );
        // Order_Ledr posts legs 07-10 only for a book whose BOOK_INOUT is 'I' (Ac_Ledr.cs:42-50); the provisioned
        // SALES ORDER book is 'O', so the ledger carries the cash legs alone.
        assert.deepEqual(
          g.map((x) => x.leg),
          ['01', '02'],
        );
        await loadOrder(page, vchNo);
        await openDetails(page);
        const reopened = [await oldMetalInputs(page, 1), await oldMetalInputs(page, 2)];
        assert.deepEqual(
          reopened.map((r) => [
            r.item,
            r.gross,
            r.other,
            r.net,
            r.touch,
            r.fine,
            r.rateType,
            r.rate,
            r.amount,
          ]),
          [
            [
              ITEMS.gold.code,
              '10.500',
              '0.500',
              '10.000',
              '91.60',
              '9.160',
              'F',
              '218.00',
              '2000.00',
            ],
            [ITEMS.silver.code, '50.000', '', '50.000', '80.00', '40.000', 'N', '60.00', '3000.00'],
          ],
        );
        return {
          observation: `order ${vchNo}: ${JSON.stringify(h)}; SL_PR_DETL ${d.length} rows; day book ${day.map((x) => x.leg).join('/')}`,
          expected: {
            cash: 3000,
            oldGold: 2000,
            oldSilver: 3000,
            advance: 8000,
            dayBook: '01/04/04',
          },
          database: { header: h, detail: d, dayBook: day, ledger: g },
          downstream: { reopened },
        };
      }),
    ),

    C(
      'create.old-metal-unvalued-fine',
      'T02',
      'mutation',
      'Order_Rojmel type 06 (Ac_Rojmel.cs:21) and TR_SALE_ORD.cs:9421-9475: old silver taken in with no amount (NET_AMT 0, ITM_FINE <> 0) is a money-free fine row: the advance stays the cash, OLD_SL holds the fine, OLD_SL_AMT is 0, and the day book keeps a type 06 row keyed 06 + STR(SR_NO) with SIGN + and the metal letter',
      async (ctx) => {
        const { page } = await ctx.session();
        const party = PARTIES.local.code;
        await enterOrder(page, { advance: 1000 });
        await openDetails(page);
        await fillOldMetal(page, 1, {
          item: ITEMS.silver.code,
          pcs: '2',
          gross: '20',
          touch: '100',
        });
        assert.equal(
          (await oldMetalInputs(page, 1)).fine,
          '20.000',
          'touch 100 makes the fine the net weight',
        );
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await oldMetalHeader(ctx, vchNo);
        const [row] = await oldMetalDetail(ctx, vchNo);
        const day = await metalDayBook(ctx, vchNo);
        assert.deepEqual(h, { cash: 1000, adv: 1000, glAmt: 0, slAmt: 0, gl: 0, sl: 20 });
        assert.deepEqual(
          [row.it, row.typ, row.nwt, row.fine, row.rate, row.net],
          [ITEMS.silver.code, 'S', 20, 20, 0, 0],
        );
        assert.deepEqual(
          day.map((r) => [r.leg, r.line, r.ac, r.ld, r.dr, r.cr, r.typ, r.sign, r.fine]),
          [
            ['01', '', party, CASH, 0, 1000, 'A', '', 0],
            ['06', '1', party, 'SLVPURC', 0, 0, 'S', '+', 20],
          ],
        );
        return {
          observation: `order ${vchNo}: ${JSON.stringify(h)}; day book ${day.map((x) => x.leg).join('/')}`,
          expected: { advance: 1000, oldSilverFine: 20, dayBook: '01/06' },
          database: { header: h, detail: row, dayBook: day },
          downstream: { advance: h.adv },
        };
      },
    ),

    C(
      'edit.old-metal-then-delete',
      'T09',
      'mutation',
      'TR_SALE_ORD rewrites SL_PR_DETL on every save (:9421-9475) and deletes it with the order: an order with old metal can be edited (the old gold amount 2,000 to 2,500 moves SL_PR_DETL, OLD_GL_AMT, ADV_AMT and the day book together) and deleting it leaves no old-metal row or day-book row',
      async (ctx) => {
        const { page } = await ctx.session();
        await enterOrder(page, { advance: 1000 });
        await openDetails(page);
        await fillOldMetal(page, 1, {
          item: ITEMS.gold.code,
          pcs: '1',
          gross: '5',
          touch: '100',
          rateType: 'F',
          amount: '2000',
        });
        const created = await save(page);
        assert.equal(created.status(), 201, await created.text());
        const vchNo = String((await created.json()).vchNo).padStart(5, '0');
        await loadOrder(page, vchNo);
        await openDetails(page);
        await page.getByLabel('Old metal amount line 1', { exact: true }).fill('2500');
        const edited = await save(page, 'Update');
        assert.equal(edited.status(), 200, await edited.text());
        const [h] = await oldMetalHeader(ctx, vchNo);
        const [row] = await oldMetalDetail(ctx, vchNo);
        const day = await metalDayBook(ctx, vchNo);
        assert.deepEqual([h.cash, h.glAmt, h.adv], [1000, 2500, 3500]);
        assert.deepEqual([row.net, row.rate], [2500, 500]);
        assert.deepEqual(
          day.map((r) => [r.leg, r.dr, r.cr]),
          [
            ['01', 0, 3500],
            ['04', 2500, 0],
          ],
        );
        await loadOrder(page, vchNo);
        const removed = await deleteLoaded(page, vchNo);
        assert.equal(removed.status(), 200, await removed.text());
        const after = {
          detail: (await oldMetalDetail(ctx, vchNo)).length,
          dayBook: (await metalDayBook(ctx, vchNo)).length,
          legs: (await keyedLegs(ctx, 'AC_DATA', vchNo)).length,
        };
        assert.deepEqual(after, { detail: 0, dayBook: 0, legs: 0 });
        return {
          observation: `order ${vchNo}: edited to ${JSON.stringify(h)}; deleted, ${JSON.stringify(after)}`,
          expected: {
            edited: { glAmt: 2500, adv: 3500 },
            deleted: { detail: 0, dayBook: 0, legs: 0 },
          },
          database: { header: h, detail: row, after },
          downstream: { advance: h.adv },
        };
      },
    ),

    C(
      'create.rate-cut-fine-in-old-gl',
      'T06',
      'mutation',
      'TR_SALE_ORD.cs:9143 and TR_TOUR_ORD.cs:7313: the saved OLD_GL is MSG2_TOTAL[6,2] (old gold fine) plus MSG2_TOTAL[9,2] (RCUT_FINE). An order with typed old gold and a rate-cut fine saves OLD_GL = old gold + RCUT_FINE; with no old-metal grid rows it opens for editing, and a save sums the empty grid on a book that is not T (BILL_TOTAL :11310-11333), so OLD_GL is then the rate-cut fine alone',
      async (ctx) => {
        const { page } = await ctx.session();
        await enterOrder(page, { advance: 0 });
        // The rate cut and the typed old gold are desktop-only boxes (read-only on the web screen), so the request the
        // screen sends carries them as the desktop's totals grid would: no old-metal rows, old gold fine 2, fine 0.833.
        await page.route(
          (url) => url.pathname === '/api/sales-orders',
          async (route) => {
            const request = route.request();
            if (request.method() !== 'POST') return route.fallback();
            const body = JSON.parse(request.postData() ?? '{}');
            delete body.oldMetalRows;
            Object.assign(body, { oldGoldFine: 2, rateCutRate: 6000, rateCutFine: 0.833 });
            return route.continue({ postData: JSON.stringify(body) });
          },
        );
        const response = await save(page);
        await page.unroute('**/api/sales-orders');
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const rows = () =>
          ctx.rows(
            `SELECT "OLD_GL"::float gl,"RCUT_FINE"::float fine,"RCUT_RATE"::float rate
               FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
        const [saved] = await rows();
        assert.deepEqual(
          saved,
          { gl: 2.833, fine: 0.833, rate: 6000 },
          'OLD_GL = old gold + RCUT_FINE',
        );
        // Reopen and save: the desktop edits such an order; its totals come from the grid, which has no row.
        await loadOrder(page, vchNo);
        const updated = await save(page, 'Update');
        assert.equal(updated.status(), 200, await updated.text());
        const [after] = await rows();
        assert.deepEqual(after, { gl: 0.833, fine: 0.833, rate: 6000 });
        return {
          observation: `order ${vchNo}: OLD_GL ${saved.gl} = 2 + ${saved.fine}; ${after.gl} after an edit without old-metal rows`,
          expected: { oldGl: 2.833, rcutFine: 0.833, afterEdit: 0.833 },
          database: { header: saved, afterEdit: after },
          downstream: { oldGl: after.gl },
        };
      },
    ),

    C(
      'edit.rate-cut-only-old-gl-unchanged',
      'T09',
      'mutation',
      'TR_SALE_ORD.cs:9143: with no old gold the saved OLD_GL is RCUT_FINE alone; that is the rate-cut share an edit rebuilds, so such an order reopens and saves unchanged with OLD_GL, RCUT_FINE and RCUT_RATE exactly as before',
      async (ctx) => {
        const { page } = await ctx.session();
        await enterOrder(page, { advance: 0 });
        await page.route(
          (url) => url.pathname === '/api/sales-orders',
          async (route) => {
            const request = route.request();
            if (request.method() !== 'POST') return route.fallback();
            const body = JSON.parse(request.postData() ?? '{}');
            delete body.oldMetalRows;
            Object.assign(body, { rateCutRate: 6000, rateCutFine: 0.833 });
            return route.continue({ postData: JSON.stringify(body) });
          },
        );
        const created = await save(page);
        await page.unroute('**/api/sales-orders');
        assert.equal(created.status(), 201, await created.text());
        const vchNo = String((await created.json()).vchNo).padStart(5, '0');
        const rows = () =>
          ctx.rows(
            `SELECT "OLD_GL"::float gl,"RCUT_FINE"::float fine,"RCUT_RATE"::float rate,"OLD_GL_AMT"::float glamt
               FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
        const [saved] = await rows();
        assert.deepEqual(saved, { gl: 0.833, fine: 0.833, rate: 6000, glamt: 0 });
        await loadOrder(page, vchNo);
        assert.equal(await page.locator('p.msg.err').count(), 0, 'the edit is not blocked');
        const edited = await save(page, 'Update');
        assert.equal(edited.status(), 200, await edited.text());
        const [after] = await rows();
        assert.deepEqual(
          after,
          saved,
          'OLD_GL and the rate cut are unchanged by an unchanged save',
        );
        return {
          observation: `order ${vchNo}: OLD_GL ${saved.gl} = RCUT_FINE before and after the unchanged save`,
          expected: { oldGl: 0.833, rcutFine: 0.833 },
          database: { before: saved, after },
          downstream: { oldGl: after.gl },
        };
      },
    ),

    C(
      'create.rate-cut-day-book-07',
      'T02',
      'mutation',
      'Ac_Rojmel.cs:23 (Order_Rojmel type 07) and :11, Ac_Ledr.cs:53 (Order_Ledr key 11), TR_SALE_ORD.cs:9124-9128, :9558-9563, :9729-9730: a rate-cut order saves ADV_AMT 0, so the day book has no type 01; type 07 debits the party with CASH+CARD+CHQ+OLD_GL_AMT+OLD_SL_AMT+SCHM_AMT (3,000) against 00008, IT_TYPE G, SIGN +, the RCUT_FINE as gross, net and fine and RCUT_RATE as rate. The ledger key 11 needs BOOK_INOUT I, so this O book posts only the balanced cash pair 01/02. An intentional one-sided desktop entry; delete removes it with the voucher',
      onOBook(async (ctx) => {
        const { page } = await ctx.session();
        await enterOrder(page, { advance: 3000 });
        await openDetails(page);
        // The rate is read-only on the web screen; the request carries the desktop's rate-cut cells.
        await page.route(
          (url) => url.pathname === '/api/sales-orders',
          async (route) => {
            const request = route.request();
            if (request.method() !== 'POST') return route.fallback();
            const body = JSON.parse(request.postData() ?? '{}');
            Object.assign(body, { rateCutRate: 6000, rateCutFine: 0.5 });
            return route.continue({ postData: JSON.stringify(body) });
          },
        );
        const created = await save(page);
        await page.unroute('**/api/sales-orders');
        assert.equal(created.status(), 201, await created.text());
        const vchNo = String((await created.json()).vchNo).padStart(5, '0');
        const party = PARTIES.local.code;
        const dayBook = await keyedLegs(ctx, 'ROJ_MEL_DATA', vchNo);
        const ledgerLegs = await keyedLegs(ctx, 'AC_DATA', vchNo);
        assert.deepEqual(
          dayBook.map((x) => [x.leg, x.ac, x.dr, x.cr]),
          [['07', party, 3000, 0]],
          'no type 01 (ADV_AMT 0) and the type 07 debit',
        );
        const [row07] = await ctx.rows(
          `SELECT btrim("LD_CODE") ld,"IT_TYPE" it,"SIGN" sign,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt,
                  "ITM_FINE"::float fine,"ITM_RATE"::float rate,"ITM_PCS"::float pcs,"NET_AMT"::float net
             FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row07, {
          ld: '00008',
          it: 'G',
          sign: '+',
          gwt: 0.5,
          nwt: 0.5,
          fine: 0.5,
          rate: 6000,
          pcs: 0,
          net: 0,
        });
        assert.deepEqual(
          ledgerLegs.map((x) => [x.leg, x.ac, x.dr, x.cr]),
          [
            ['01', party, 0, 3000],
            ['02', CASH, 3000, 0],
          ],
          'no key 11 on an O book; the cash pair is unchanged',
        );
        await loadOrder(page, vchNo);
        const deleted = await deleteLoaded(page, vchNo);
        assert.equal(deleted.status(), 200, await deleted.text());
        const left = {
          dayBook: (await keyedLegs(ctx, 'ROJ_MEL_DATA', vchNo)).length,
          ledger: (await keyedLegs(ctx, 'AC_DATA', vchNo)).length,
        };
        assert.deepEqual(left, { dayBook: 0, ledger: 0 }, 'delete removes the rate-cut rows');
        return {
          observation: `order ${vchNo}: day book ${JSON.stringify(dayBook.map((x) => x.leg))}, ledger ${JSON.stringify(ledgerLegs.map((x) => x.leg))}; after delete ${JSON.stringify(left)}`,
          expected: { dayBook: [['07', party, 3000, 0]], ledger: ['01', '02'], afterDelete: 0 },
          database: { dayBook, row07, ledger: ledgerLegs, afterDelete: left },
          downstream: { dayBookDebit: dayBook[0].dr },
        };
      }),
    ),

    C(
      'create.scheme-tender',
      'T02',
      'mutation',
      'TR_SALE_ORD.cs:9142, :11257-11267 and :11368, Order_Rojmel type 05 (Ac_Rojmel.cs:19): on the Lite edition the Scheme Amt cell is typed and joins the advance (cash 3,000 + scheme 1,000 = ADV_AMT 4,000); the day book credits the party 4,000 (type 01) and debits the scheme account 1,000 against the party (type 05, AC_NAME MADJ - party), the MEMB ADJUST book slot-1 account the desktop names 00079 (owner decision, G206); Order_Ledr has no scheme leg (Ac_Ledr.cs:28-61), so the ledger carries the cash 3,000 only',
      async (ctx) => {
        const exec = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
        const SCHEME_AC = 'E2ESCHM';
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
           SELECT $1::text,'01','01',$2::text,'E2E SCHEME BONUS A/C','02'
            WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND btrim("AC_CODE")=$2::text)`,
          SCHEME_AC,
        );
        try {
          await exec(
            `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","MAIN_BOOK","BOOK_INOUT","BOOK_SNAME","BOOK_NAME","CUR_USE","BOOK_TBL_NAME")
             VALUES($1,'01','01','E76','MEMB ADJUST','O','MBADJ','E2E Member Adjust','Y','AD_ADJ')`,
          );
          await exec(
            `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
             VALUES($1,'01','01','E76',1,$2,'MEMB ADJUST','O')`,
            SCHEME_AC,
          );
          const { page } = await ctx.session();
          await enterOrder(page, { advance: 3000 });
          await openDetails(page);
          const scheme = page.locator('#sales-header-schemeAmount');
          assert(
            await scheme.evaluate((input) => !input.readOnly && !input.disabled),
            'the Scheme Amt cell is typed on the Lite edition (TR_SALE_ORD.cs:11257-11267)',
          );
          await scheme.fill('1000');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await ctx.rows(
            `SELECT "CASH_AMT"::float cash,"SCHM_AMT"::float schm,"ADV_AMT"::float adv
               FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const party = PARTIES.local.code;
          const day = await metalDayBook(ctx, vchNo);
          const names = await ctx.rows(
            `SELECT substr("LEDR_KEY",22,2) leg,btrim("AC_NAME") name FROM "ROJ_MEL_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
            vchNo,
          );
          const posted = await ledger(ctx, vchNo);
          assert.deepEqual(h, { cash: 3000, schm: 1000, adv: 4000 });
          assert.deepEqual(
            day.map((r) => [r.leg, r.len, r.ac, r.ld, r.dr, r.cr, r.typ]),
            [
              ['01', 23, party, CASH, 0, 4000, 'A'],
              ['05', 23, SCHEME_AC, party, 1000, 0, 'A'],
            ],
          );
          assert.equal(names[1].name, `MADJ - ${PARTIES.local.name}`);
          assert.deepEqual(legs(posted), [
            { ac: CASH, dr: 3000, cr: 0 },
            { ac: party, dr: 0, cr: 3000 },
          ]);
          // Reopened, the cash advance and the scheme come back on their own cells.
          await loadOrder(page, vchNo);
          await openDetails(page);
          const reopened = {
            advance: await page.getByLabel('Upi / Cash Amt', { exact: true }).inputValue(),
            scheme: await scheme.inputValue(),
          };
          assert.deepEqual(reopened, { advance: '3000', scheme: '1000' });
          return {
            observation: `order ${vchNo}: ${JSON.stringify(h)}; day book ${day.map((r) => `${r.leg} ${r.ac} dr ${r.dr} cr ${r.cr}`).join(', ')}; ledger cash only; reopened ${JSON.stringify(reopened)}`,
            expected: {
              cash: 3000,
              scheme: 1000,
              advance: 4000,
              dayBook: '01 cr 4000 / 05 dr 1000',
            },
            database: { header: h, dayBook: day, ledger: posted },
            downstream: { advance: h.adv, schemeAccount: SCHEME_AC },
          };
        } finally {
          await exec(`DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='E76'`);
          await exec(`DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='E76'`);
        }
      },
    ),

    C(
      'create.cheque-card-advance',
      'T02',
      'mutation',
      'TR_SALE_ORD.cs:9131-9150, :11368 and Order_Ledr (Ac_Ledr.cs:30-40): cash 3,000, cheque 2,000 and card 1,000 are stored per tender, ADV_AMT 6,000, and post legs 01-06, each carrying the order HD_VCH_NO, MAIN_USER and BILL_NO and the tender name on its party leg; the day book credits 6,000 and debits the bank and card, every row carrying the order VCH_DESC as IT_DESC and only type 01 the party name (Ac_Rojmel.cs:11-16)',
      async (ctx) => {
        const { page } = await ctx.session();
        await enterOrder(page, { advance: 3000 });
        await openDetails(page);
        for (const [label, value] of [
          ['Cheque Amt', '2000'],
          ['Bank A/c', PARTIES.bank.code],
          ['Cheque No', '123456'],
          ['Card Amt', '1000'],
          ['Card A/c', PARTIES.bank.code],
        ])
          await page.getByLabel(label, { exact: true }).fill(value);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "CASH_AMT"::float cash,"CHQ_AMT"::float chq,"CARD_AMT"::float card,"ADV_AMT"::float adv
             FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const [stamp] = await ctx.rows(
          `SELECT "HD_VCH_NO" hd,"MAIN_USER" mu,"BILL_NO" bill,coalesce("VCH_DESC",'') descr,"AC_NAME" name
             FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const legStamps = await ctx.rows(
          `SELECT DISTINCT "HD_VCH_NO" hd,"MAIN_USER" mu,"BILL_NO" bill FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const names = await ctx.rows(
          `SELECT right("LEDR_KEY",2) leg,"LDR_NAME" ldr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        const dayBookText = await ctx.rows(
          `SELECT right("LEDR_KEY",2) leg,"AC_NAME" name,"IT_DESC" descr FROM "ROJ_MEL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        const g = await ctx.rows(
          `SELECT right("LEDR_KEY",2) leg,btrim("AC_CODE") ac,"DR_AMT"::float dr,"CR_AMT"::float cr,btrim("CHQ_NO"::text) chq
             FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        const r = await ctx.rows(
          `SELECT right("LEDR_KEY",2) leg,btrim("AC_CODE") ac,"DR_AMT"::float dr,"CR_AMT"::float cr
             FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        const party = PARTIES.local.code;
        const bank = PARTIES.bank.code;
        assert.deepEqual(h, { cash: 3000, chq: 2000, card: 1000, adv: 6000 });
        assert.deepEqual(
          g.map((x) => [x.leg, x.ac, x.dr, x.cr, x.chq || '']),
          [
            ['01', party, 0, 3000, ''],
            ['02', CASH, 3000, 0, ''],
            ['03', party, 0, 2000, '123456'],
            ['04', bank, 2000, 0, '123456'],
            ['05', party, 0, 1000, '123456'],
            ['06', bank, 1000, 0, '123456'],
          ],
        );
        assert.deepEqual(
          r.map((x) => [x.leg, x.ac, x.dr, x.cr]),
          [
            ['01', party, 0, 6000],
            ['02', bank, 2000, 0],
            ['03', bank, 1000, 0],
          ],
        );
        // Every leg copies A.HD_VCH_NO, A.MAIN_USER and A.BILL_NO (Ac_Ledr.cs:30-40).
        assert.deepEqual(legStamps, [{ hd: stamp.hd, mu: stamp.mu, bill: stamp.bill }]);
        assert.deepEqual(
          names.map((x) => [x.leg, x.ldr]),
          [
            ['01', `CASH - ${stamp.name}`],
            ['02', ''],
            ['03', `BANK - ${stamp.name}`],
            ['04', ''],
            ['05', `CARD - ${stamp.name}`],
            ['06', ''],
          ],
        );
        // IT_DESC is A.VCH_DESC on 01-03; AC_NAME is the party on 01 and '' on 02/03 (Ac_Rojmel.cs:11-16).
        assert.deepEqual(
          dayBookText.map((x) => [x.leg, x.name, x.descr]),
          [
            ['01', stamp.name, stamp.descr],
            ['02', '', stamp.descr],
            ['03', '', stamp.descr],
          ],
        );
        await loadOrder(page, vchNo);
        await openDetails(page);
        const reopened = [
          await page.getByLabel('Upi / Cash Amt', { exact: true }).inputValue(),
          await page.getByLabel('Cheque Amt', { exact: true }).inputValue(),
          await page.getByLabel('Card Amt', { exact: true }).inputValue(),
        ].map(Number);
        assert.deepEqual(reopened, [3000, 2000, 1000]);
        return {
          observation: `order ${vchNo}: tenders ${JSON.stringify(h)}, ${g.length} legs, ${r.length} day-book rows; reopened ${reopened.join('/')}`,
          expected: { cash: 3000, cheque: 2000, card: 1000, advance: 6000, legs: '01-06' },
          database: { header: h, ledger: g, dayBook: r, legStamps, names, dayBookText },
          downstream: { reopened },
        };
      },
    ),

    C(
      'refusal.cheque-needs-bank',
      'T06',
      'refusal',
      'TR_SALE_ORD.cs:8988-8991: a cheque amount without a bank account is refused ("Please Select Bank Account And Try Because Chq Rec Amt <> 0") and writes nothing',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await enterOrder(page);
        await openDetails(page);
        await page.getByLabel('Cheque Amt', { exact: true }).fill('2000');
        const { response } = await trySave(page);
        assert.equal(response?.status(), 400, `answered ${response?.status()}`);
        await page.getByText('Please Select Bank Account', { exact: false }).waitFor();
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: 'refused with the desktop message',
          expected: 'refused, no write',
          database: { before },
        };
      },
    ),

    C(
      'create.delivery-details',
      'T04',
      'mutation',
      'TR_SALE_ORD.cs:9152, :9161: the delivery date and mobile number typed in the order details are saved',
      async (ctx) => {
        const { page } = await ctx.session();
        const { cl } = await yearOf(ctx);
        await enterOrder(page);
        await openDetails(page);
        await page.getByLabel('Delivery Date', { exact: true }).fill(cl);
        await page.getByLabel('Mobile', { exact: true }).fill('9876501234');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.deepEqual([h.del, h.mobile], [cl, '9876501234']);
        return {
          observation: `order ${vchNo}: DEL_DATE ${h.del}, MOBILE ${h.mobile}`,
          expected: { deliveryDate: cl, mobile: '9876501234' },
          database: { header: h },
          downstream: { deliveryDate: h.del },
        };
      },
    ),

    C(
      'refusal.no-customer',
      'T06',
      'refusal',
      'TR_SALE_ORD.cs:9040: an order without a party is refused ("Please Insert Party and try") and writes nothing',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await enterOrder(page, { customer: '' });
        const { response, blocked } = await trySave(page);
        const status = response?.status() ?? null;
        assert(status === null || status >= 400, `saved without a customer: ${status}`);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: response ? `answered ${status}` : `blocked by the browser: ${blocked}`,
          expected: 'refused, no write',
          database: { before },
        };
      },
    ),

    C(
      'refusal.date-after-year',
      'T06',
      'refusal',
      'TR_SALE_ORD.cs:9012-9015: an order dated after the year closes is refused ("Voucher Date Not In Current Year") and writes nothing',
      async (ctx) => {
        const { page } = await ctx.session();
        const { cl } = await yearOf(ctx);
        const date = dayAfter(cl);
        const before = await counts(ctx);
        await enterOrder(page, { date });
        const { response, blocked } = await trySave(page);
        const status = response?.status() ?? null;
        assert(status === null || status >= 400, `an order dated ${date} was saved: ${status}`);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: response
            ? `dated ${date}: ${status}`
            : `dated ${date}: blocked (${blocked})`,
          expected: 'refused, no write',
          database: { before },
        };
      },
    ),

    C(
      'wp-t3.prior-year-confirm',
      'T06',
      'mutation',
      'G07 / Q14, TR_SALE_ORD.cs:9017-9025: an order dated before the year opening asks "This Voucher Save In Last Year...So Amt or Fine Ledger effect Is Not Disply In Curent Year Ledger Report You Want Save This... ?"; No writes nothing, Yes saves it with that date',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const { op } = await yearOf(ctx);
        const d = new Date(`${op}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() - 1);
        const date = d.toISOString().slice(0, 10);
        const question =
          'This Voucher Save In Last Year...So Amt or Fine Ledger effect Is Not Disply In Curent Year Ledger Report You Want Save This... ?';
        const before = await counts(ctx);
        await enterOrder(page, { date });
        const seen = [];
        let answer = false;
        page.removeAllListeners('dialog');
        page.on('dialog', (dialog) => {
          seen.push(dialog.message());
          void (answer ? dialog.accept() : dialog.dismiss());
        });
        const first = await save(page);
        assert.equal(first.status(), 422, await first.text());
        for (let i = 0; i < 50 && !seen.length; i++) await page.waitForTimeout(100);
        assert.deepEqual(seen, [question]);
        assert.deepEqual(await counts(ctx), before);
        answer = true;
        // Yes: the screen sends the same order again with the answer (the 422 first, then the 201).
        const created = page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname === '/api/sales-orders' &&
            r.request().method() === 'POST' &&
            r.status() === 201,
        );
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        const confirmed = await created;
        assert.deepEqual(seen, [question, question]);
        const vchNo = String((await confirmed.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.equal(h.dt, date);
        return {
          observation: `asked "${seen[0]}"; No wrote nothing; Yes saved ${vchNo} dated ${h.dt}`,
          expected: { date },
          database: { before, header: h },
          downstream: { saved: vchNo },
        };
      },
    ),

    C(
      'wp-t3.tax-free-book',
      'T05',
      'mutation',
      'B210, TR_SALE_ORD.cs:8462-8477, :11054-11059, :9120: an order on a book whose BOOK_TYPE is not T opens with no tax and saves TAX FREE, 0, code 00',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await enterOrder(page, { tax: null });
        const shown = await page.locator('#sales-order-tax').inputValue();
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "TAX_PRC"::float pct,"TAX_AMT"::float tax,"TAX_CODE" code,"NET_AMT"::float net,"TOT_AMT"::float tot
             FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(shown, '0');
        assert.deepEqual(h, { pct: 0, tax: 0, code: '00', net: EXPECT_W.line, tot: EXPECT_W.line });
        return {
          observation: `Tax % ${shown}; saved ${vchNo} ${JSON.stringify(h)}`,
          expected: { pct: 0, tax: 0, code: '00', total: EXPECT_W.line },
          database: { header: h },
          downstream: { orderTotal: h.tot },
        };
      },
    ),

    C(
      'wp-t3.customer-name-from-code',
      'T04',
      'read-only',
      'B212, TR_SALE_ORD.cs:10505-10509: a customer code typed and entered fills Customer Name from AC_MAST, and another code replaces it',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        const customer = page.getByLabel('Customer account', { exact: true });
        const name = page.locator('#sales-order-customer-name');
        const nameIs = async (want) => {
          for (let i = 0; i < 50 && (await name.inputValue()) !== want; i++)
            await page.waitForTimeout(100);
          return name.inputValue();
        };
        // Typed in full and entered at once, before any list opens: the code is resolved exactly.
        await customer.fill(PARTIES.local.code);
        await customer.press('Enter');
        const first = await nameIs(PARTIES.local.name);
        await customer.fill(PARTIES.bank.code);
        await customer.press('Enter');
        const second = await nameIs(PARTIES.bank.name);
        assert.deepEqual([first, second], [PARTIES.local.name, PARTIES.bank.name]);
        return {
          observation: `names ${first} then ${second}`,
          expected: [PARTIES.local.name, PARTIES.bank.name],
        };
      },
    ),

    C(
      'wp-t3.number-box-focus-and-keys',
      'T17',
      'read-only',
      'U104 / B38 / U14: the form opens with the cursor in the number box holding the next number (TR_SALE_ORD.cs:8361, :8496-8521); Down / Up / F1 there step and list the book (:10295-10310)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // Its advance is open, so the F1 list has it.
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        await page.reload();
        await openOrder(page);
        const number = page.getByLabel('Order number', { exact: true });
        const expected = String(Number(vchNo) + 1).padStart(5, '0');
        // B38: the next number is the box's value (CLEAR_DATA writes tVchNo.Text), not a grey hint.
        await page.waitForFunction(
          (want) => document.getElementById('sales-order-number')?.value === want,
          expected,
        );
        const focused = await page.evaluate(() => document.activeElement?.id);
        assert.equal(focused, 'sales-order-number');
        // Down from the new-entry state opens the last saved order, then Up from it is the new entry again
        // (TR_SALE_ORD.cs:10295-10310, BtnFirst_Click / BtnLast_Click).
        await number.press('ArrowDown');
        await page.getByText(`Editing order #${vchNo}`, { exact: true }).waitFor();
        await number.press('ArrowUp');
        await page
          .getByText(`Editing order #${vchNo}`, { exact: true })
          .waitFor({ state: 'detached' });
        await number.press('F1');
        // The orders whose advance is still open (BtnF1_Click, TR_SALE_ORD.cs:10054-10066).
        await checkVoucherHelp(page, {
          heads: ['VchNo', 'VchDate', 'PartyName', 'VchDesc', 'User', 'OrdAmt', 'AdjAmt'],
          newest: vchNo,
          pick: vchNo,
        });
        await page.getByText(`Editing order #${vchNo}`, { exact: true }).waitFor();
        return {
          observation: `focus ${focused}, value ${expected}; Down and Up walked the orders; the F1 list opened ${vchNo}`,
          expected: { focus: 'sales-order-number', next: expected },
        };
      },
    ),
    C(
      'wp-t3.date-f1-user-request',
      'T17',
      'mutation',
      'U14: F1 on the date of a saved order asks for a change (UT_USER_REQUEST.cs:391-416), in the editions with User Request',
      async (ctx) => {
        const { page } = await ctx.session();
        // An advance gives the order its party ledger row, which the request reads.
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        await loadOrder(page, vchNo);
        await page.getByLabel('Order date', { exact: true }).press('F1');
        const dialog = page.getByRole('dialog', { name: 'User Request' });
        await dialog.waitFor();
        await dialog.getByRole('button', { name: 'Save', exact: true }).click();
        await dialog
          .getByText('Please Insert Reseon For Edit Or Delete in Remarks...', { exact: true })
          .waitFor();
        // With a remark the request is sent (UT_USER_REQUEST.cs:391-416) and the dialog closes.
        const alerts = [];
        page.removeAllListeners('dialog');
        page.on('dialog', (d) => {
          alerts.push(d.message());
          void d.accept();
        });
        await dialog.getByLabel('Edit Remark', { exact: true }).fill('E2E CHANGE RATE');
        const [sent] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/utilities/user-requests' &&
              r.request().method() === 'POST',
          ),
          dialog.getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        assert.ok(sent.status() < 300, await sent.text());
        await dialog.waitFor({ state: 'detached' });
        assert.deepEqual(alerts, ['Request Sent Successfully...']);
        const [request] = await ctx.rows(
          `SELECT "EDIT_RMARK" r,"REQ_TYPE" t FROM "USER_REQUEST" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(request, { r: 'E2E CHANGE RATE', t: 'E' });
        return {
          observation: 'the request refused a blank remark, then was sent with one',
          expected: { r: 'E2E CHANGE RATE', t: 'E' },
          database: { request },
          downstream: { alerts },
        };
      },
    ),

    C(
      'reopen.load',
      'T08',
      'read-only',
      'A saved order reopens by number with its customer, line and advance',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        await loadOrder(page, vchNo);
        const got = {
          customer: await page.getByLabel('Customer account', { exact: true }).inputValue(),
          net: await page.getByLabel('Net weight item 1', { exact: true }).inputValue(),
          rate: await page.getByLabel('Rate item 1', { exact: true }).inputValue(),
          advance: await page.getByLabel('Upi / Cash Amt', { exact: true }).inputValue(),
        };
        assert.deepEqual(
          [got.customer, Number(got.net), Number(got.rate), Number(got.advance)],
          [PARTIES.local.code, 5, 1500, ADVANCE],
        );
        return { observation: `order ${vchNo} reloaded: ${JSON.stringify(got)}`, expected: got };
      },
    ),

    C(
      'reopen.recent-list',
      'T08',
      'read-only',
      'The recent list shows the order with its total 7,931, advance 5,000 and the date as dd/MM/yyyy (desktop format, D19)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        await openRecentOrders(page);
        const row = listRow(page, vchNo);
        await row.waitFor();
        const cells = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
        const [h] = await header(ctx, vchNo);
        const shown = h.dt.split('-').reverse().join('/');
        assert.deepEqual(
          [cells[4], cells[5]],
          ['7,931', '5,000'],
          `total/advance ${cells[4]}/${cells[5]}`,
        );
        assert.equal(cells[1], shown, `the list shows the date as ${cells[1]}`);
        return {
          observation: `list row: ${cells.slice(0, 6).join(' | ')}`,
          expected: { date: shown, total: '7,931', advance: '5,000' },
        };
      },
      {
        expected: { date: 'dd/MM/yyyy', total: '7,931', advance: '5,000' },
        observe: async (ctx) => ({ orders: await latest(ctx) }),
      },
    ),

    C(
      'edit.reprice',
      'T09',
      'mutation',
      'TR_SALE_ORD.cs:6602-6672, :6800-6836: a new rate re-prices the metal (5 × 2,000 = 10,000) and leaves the labour, whose rate is unchanged: 10,200, tax 306, total 10,506; the number, hidden number and creator are kept',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page);
        const [before] = await header(ctx, vchNo);
        await loadOrder(page, vchNo);
        // The desktop re-prices the metal when the rate differs from the last one it priced (column 83) and
        // re-derives labour only when the labour rate or amount changes (columns 84 and 85).
        await page.getByLabel('Rate item 1', { exact: true }).fill('2000');
        await page.getByLabel('Rate item 1', { exact: true }).press('Tab');
        const response = await save(page, 'Update');
        assert.equal(response.status(), 200, await response.text());
        const [after] = await header(ctx, vchNo);
        const [l] = await lines(ctx, vchNo);
        assert.deepEqual(
          [l.amt, l.lbr, l.net, after.tax, after.tot],
          [10000, 200, 10200, 306, 10506],
        );
        assert.deepEqual(
          [after.VCH_NO, after.HD_VCH_NO, after.mu],
          [before.VCH_NO, before.HD_VCH_NO, before.mu],
        );
        return {
          observation: `order ${vchNo}: line ${l.net}, total ${after.tot}; identity kept`,
          expected: { line: 10200, total: 10506, identityKept: true },
          database: { before, after, line: l },
          downstream: { total: after.tot },
        };
      },
    ),

    C(
      'delete.reverses',
      'T10',
      'mutation',
      'Delete of a loaded order removes the order, its lines and its advance legs, and writes DELETE_DATA with the user',
      async (ctx) => {
        const { page } = await ctx.session();
        const party0 = await balance(ctx, PARTIES.local.code);
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        await loadOrder(page, vchNo);
        const removed = await deleteLoaded(page, vchNo);
        assert.equal(removed.status(), 200, await removed.text());
        assert.deepEqual(
          [await header(ctx, vchNo), await lines(ctx, vchNo), await ledger(ctx, vchNo)],
          [[], [], []],
        );
        assert.equal(round2((await balance(ctx, PARTIES.local.code)) - party0), 0);
        const audit = await ctx.rows(
          `SELECT btrim("DELETE_USER"::text) du FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY row_id DESC LIMIT 1`,
          vchNo,
        );
        assert.deepEqual(
          audit.map((a) => a.du),
          [USERS.admin.user],
        );
        return {
          observation: `order ${vchNo} deleted; DELETE_USER ${audit[0]?.du}`,
          expected: { remaining: 0, deleteUser: USERS.admin.user },
          database: { audit },
          downstream: { remaining: 0 },
        };
      },
      {
        expected: { remaining: 0, deleteUser: USERS.admin.user },
        observe: async (ctx) => ({
          audit: await ctx.rows(
            `SELECT "VCH_NO",btrim("DELETE_USER"::text) du FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY row_id DESC LIMIT 2`,
          ),
        }),
      },
    ),

    C(
      'b264.used-order-edit-then-delete',
      'T10',
      'mutation',
      "B264: an order used by a sale and flagged TAG_SALE / TAG_GEN / DESIGN_ISU saves again with no message (BtnSave_Click, TR_SALE_ORD.cs:8925-9060, checks none of them; Win(2) D3 measured it) and keeps its flags and the sale's '-' SL_ORD_ADJ row; it also deletes (BtnDelete_Click :9663-9692 refuses only a sold reserved tag)",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const party0 = await balance(ctx, PARTIES.local.code);
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        const [key] = await ctx.rows(
          `SELECT btrim("LC_CODE") lc,btrim("CO_YEAR") yr FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const SALE_BOOK = 'B64';
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "SL_ORD_ADJ"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE",
              "ORD_NO","ORD_LC","ORD_YRCD","ORD_DBCD","ORD_SIGN","ORD_AMT","ENTRY_TYPE")
           VALUES($1,'01',$2,$3,'${SALE_BOOK}',$4,1,$5::date,$6,$4,$2,$3,'${BOOK}','-',$7,'S')`,
          ctx.tenantId,
          key.lc,
          key.yr,
          vchNo,
          businessToday(),
          PARTIES.local.code,
          ADVANCE,
        );
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "SL_ORD_DETL" SET "TAG_SALE"='Y',"TAG_GEN"='Y',"DESIGN_ISU"='Y'
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          vchNo,
        );
        const flags = () =>
          ctx.rows(
            `SELECT DISTINCT "TAG_SALE" sale,"TAG_GEN" gen,"DESIGN_ISU" isu FROM "SL_ORD_DETL"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
        const adj = () =>
          ctx.rows(
            `SELECT btrim("CO_BOOK") book,"ORD_SIGN" sign,"ORD_AMT"::float amt FROM "SL_ORD_ADJ"
              WHERE tenant_id=$1 AND btrim("ORD_DBCD")='${BOOK}' AND btrim("ORD_NO")=$2 ORDER BY "ORD_SIGN"`,
            vchNo,
          );
        const used = { book: SALE_BOOK, sign: '-', amt: ADVANCE };
        try {
          const legsBefore = await ledger(ctx, vchNo);
          await loadOrder(page, vchNo);
          const seen = [];
          page.removeAllListeners('dialog');
          page.on('dialog', (dialog) => {
            seen.push(dialog.message());
            void dialog.accept();
          });
          const edited = await save(page, 'Update');
          assert.equal(edited.status(), 200, await edited.text());
          assert.deepEqual(seen, [], 'the edit asks nothing');
          const kept = { flags: await flags(), adj: await adj() };
          assert.deepEqual(kept, {
            flags: [{ sale: 'Y', gen: 'Y', isu: 'Y' }],
            adj: [{ book: BOOK, sign: '+', amt: ADVANCE }, used],
          });
          assert.deepEqual(await ledger(ctx, vchNo), legsBefore, 'the ledger is written the same');
          await loadOrder(page, vchNo);
          await ctx.shot(page, 'b264-used-order-open');
          const removed = await deleteLoaded(page, vchNo);
          assert.equal(removed.status(), 200, await removed.text());
          assert.deepEqual(seen, ['Are You Sure To Delete This Voucher now?']);
          await page.getByText('Delete Success.', { exact: true }).waitFor();
          assert.deepEqual(
            [await header(ctx, vchNo), await lines(ctx, vchNo), await ledger(ctx, vchNo)],
            [[], [], []],
          );
          assert.deepEqual(await adj(), [used]);
          assert.equal(round2((await balance(ctx, PARTIES.local.code)) - party0), 0);
          return {
            observation: `order ${vchNo}, used by a sale and flagged: Update 200 with no message, ${JSON.stringify(kept)}; then deleted, the sale's row left`,
            expected: { edit: 200, delete: 200, left: [used] },
            database: kept,
            downstream: { partyDelta: 0 },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${SALE_BOOK}' AND "VCH_NO"=$2`,
            ctx.tenantId,
            vchNo,
          );
        }
      },
    ),
    C(
      'delete.adjusted-order',
      'T10',
      'mutation',
      "B262: an order a sale already adjusted deletes as on the Lite desktop: TR_SALE_ORD.cs:9684-9690 refuses only a sold reserved tag, asks 'Are You Sure To Delete This Voucher now?' (:9696), removes the order, its AC_DATA and its own '+' SL_ORD_ADJ row and says 'Delete Success.'; the sale's '-' row stays",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const party0 = await balance(ctx, PARTIES.local.code);
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        const [key] = await ctx.rows(
          `SELECT btrim("LC_CODE") lc,btrim("CO_YEAR") yr FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        // The sale's use of the advance: a '-' row under the sale's own key with the order's key in ORD_* (TR_SALE.cs:15695-15727).
        const SALE_BOOK = 'B62';
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "SL_ORD_ADJ"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE",
              "ORD_NO","ORD_LC","ORD_YRCD","ORD_DBCD","ORD_SIGN","ORD_AMT","ENTRY_TYPE")
           VALUES($1,'01',$2,$3,'${SALE_BOOK}',$4,1,$5::date,$6,$4,$2,$3,'${BOOK}','-',$7,'S')`,
          ctx.tenantId,
          key.lc,
          key.yr,
          vchNo,
          businessToday(),
          PARTIES.local.code,
          ADVANCE,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","BILL_NO")
           VALUES($1,'01',$2,$3,'${SALE_BOOK}',$4,$5::date,$6,'B62/7')`,
          ...[ctx.tenantId, key.lc, key.yr, vchNo, businessToday(), PARTIES.local.code],
        );
        // U493 (decided by the Mac, 1 Jan 2027): the same question, after the bill and the amount.
        const used = ADVANCE.toLocaleString('en-IN', { minimumFractionDigits: 2 });
        const QUESTION = `The advance of this order is used: ${used} in bill B62/7.\n\nAre You Sure To Delete This Voucher now?`;
        const adj = () =>
          ctx.rows(
            `SELECT btrim("CO_BOOK") book,"ORD_SIGN" sign,"ORD_AMT"::float amt FROM "SL_ORD_ADJ"
              WHERE tenant_id=$1 AND btrim("ORD_DBCD")='${BOOK}' AND btrim("ORD_NO")=$2 ORDER BY "ORD_SIGN"`,
            vchNo,
          );
        try {
          assert.deepEqual(await adj(), [
            { book: BOOK, sign: '+', amt: ADVANCE },
            { book: SALE_BOOK, sign: '-', amt: ADVANCE },
          ]);
          await loadOrder(page, vchNo);
          const seen = [];
          page.removeAllListeners('dialog');
          page.on('dialog', (dialog) => {
            seen.push(dialog.message());
            void dialog.accept();
          });
          const removed = await deleteLoaded(page, vchNo);
          assert.equal(removed.status(), 200, await removed.text());
          assert.deepEqual(seen, [QUESTION]);
          await page.getByText('Delete Success.', { exact: true }).waitFor();
          assert.deepEqual(
            [await header(ctx, vchNo), await lines(ctx, vchNo), await ledger(ctx, vchNo)],
            [[], [], []],
          );
          const left = await adj();
          assert.deepEqual(left, [{ book: SALE_BOOK, sign: '-', amt: ADVANCE }]);
          // The advance leaves the party with the order (desktop 107,769 Cr case, WIN2-WORKFLOW-2 W2-01).
          assert.equal(round2((await balance(ctx, PARTIES.local.code)) - party0), 0);
          return {
            observation: `order ${vchNo} adjusted by a sale: asked "${seen[0]}", deleted, 'Delete Success.'; SL_ORD_ADJ left ${JSON.stringify(left)}`,
            expected: { dialogs: [QUESTION], left: 1 },
            database: { left },
            downstream: { partyDelta: 0 },
          };
        } finally {
          for (const table of ['SL_ORD_ADJ', 'SL_DATA'])
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${SALE_BOOK}' AND "VCH_NO"=$2`,
              ctx.tenantId,
              vchNo,
            );
        }
      },
    ),

    C(
      'rights.clerk-no-order',
      'T11',
      'refusal',
      'USER_SET grants the clerk Sales Invoice only ("You Have No Rights", TR_SALE_ORD.cs:9036): no order can be created',
      async (ctx) => {
        const clerk = await ctx.session(as(USERS.clerk.user));
        const before = await counts(ctx);
        await clerk.page.goto('/txn/sales-order');
        await clerk.page.waitForTimeout(1500);
        let status = null;
        const ready = await clerk.page
          .getByLabel('Customer account', { exact: true })
          .isEnabled()
          .catch(() => false);
        if (ready) {
          await pickCustomer(clerk.page, PARTIES.local.code).catch(() => {});
          await fillLine(clerk.page, 1, LINE_W).catch(() => {});
          status = (await trySave(clerk.page).catch(() => ({ response: null }))).response?.status();
          assert.notEqual(status, 201);
        }
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: ready
            ? `save answered ${status ?? 'nothing'}`
            : 'no order editor for the clerk',
          expected: 'no write',
          database: { before },
        };
      },
    ),

    C(
      'concurrency.double-delete',
      'T12',
      'refusal',
      'Two operators delete the same order: the second is refused and the advance is reversed once',
      async (ctx) => {
        const first = await ctx.session(as(USERS.admin.user, 'operator-1'));
        const vchNo = await createOrder(ctx, first.page, { advance: ADVANCE });
        const second = await ctx.session(as(USERS.admin.user, 'operator-2'));
        await openOrder(second.page);
        await loadOrder(second.page, vchNo);
        await loadOrder(first.page, vchNo);
        const before = await balance(ctx, PARTIES.local.code);
        const one = (await deleteLoaded(first.page, vchNo)).status();
        const two = (await deleteLoaded(second.page, vchNo)).status();
        const after = await balance(ctx, PARTIES.local.code);
        assert.equal(one, 200);
        assert.equal(round2(after - before), ADVANCE, `customer moved by ${after - before}`);
        assert(two >= 400 && two < 500, `second delete answered ${two}`);
        return {
          observation: `first delete ${one}, second ${two}; customer ${before} → ${after}`,
          expected: 'second refused; advance reversed once',
          database: { before, after },
        };
      },
      {
        expected: { first: 200, second: '4xx (the order is gone)', reversed: ADVANCE },
        observe: async (ctx) => ({ orders: await latest(ctx) }),
      },
    ),

    C(
      'retry.double-click',
      'T13',
      'mutation',
      'A double-click on Save creates one order',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await enterOrder(page);
        await page.getByRole('button', { name: 'Save', exact: true }).dblclick();
        await page.waitForTimeout(2500);
        const after = await counts(ctx);
        assert.equal(after.ord - before.ord, 1);
        return {
          observation: `${after.ord - before.ord} order created`,
          expected: 1,
          database: { before, after },
          downstream: { created: after.ord - before.ord },
        };
      },
    ),

    C(
      'retry.replayed-save',
      'T13',
      'mutation',
      'A replayed Sales Order save answers with the first result and leaves exactly one order.',
      async (ctx) => {
        const { page } = await ctx.session();
        await enterOrder(page);
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        assert.match(first.request().headers()['idempotency-key'] ?? '', /^[0-9a-f-]{36}$/);
        const firstBody = await first.text();
        const result = JSON.parse(firstBody);
        const replay = await page.request.fetch(first.request());
        assert.equal(replay.status(), 201, await replay.text());
        assert.equal(
          replay.headers()['idempotency-replayed'],
          'true',
          `replay headers ${JSON.stringify(replay.headers())}`,
        );
        assert.equal(await replay.text(), firstBody, 'replay body equals the first');
        const rows = await header(ctx, String(result.vchNo).padStart(5, '0'));
        assert.equal(rows.length, 1, `rows ${JSON.stringify(rows)}`);
        return {
          observation: `the replay answered ${replay.status()} with the first body`,
          expected: 'the first answer again; exactly one order',
          database: { rows },
          downstream: { order: rows[0] },
        };
      },
    ),

    C(
      'print.order',
      'T16',
      'output',
      'The order bill prints the customer, the total 7,931 and the advance 5,000, and its date as dd/MM/yyyy (D19)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        await openRecentOrders(page);
        const row = listRow(page, vchNo);
        await row.waitFor();
        const [printed] = await Promise.all([
          page.waitForEvent('popup'),
          row.getByRole('link', { name: 'Print', exact: true }).click(),
        ]);
        await printed.waitForURL(/order-confirmation/);
        await printed.waitForLoadState();
        const raw = await printed.locator('body').innerText();
        const text = raw.replace(/\s+/g, ' ');
        await ctx.shot(printed, 'order-bill');
        await printed.close();
        // U357: OrderBill's own formats, weights with three decimals and amounts with two.
        for (const figure of ['5.000', '7700.00', '7931.00', '5000.00'])
          assert.ok(text.split(' ').includes(figure), `${figure} in ${text}`);
        // B136: OrderBill's address formulas join strings (@AcAdd1 = AC_ADD1 + ' , ' + AC_ADD2); empty fields print
        // the separator, never a numeric 0 (report-specs/OrderBill.spec.json).
        const lines = raw.split('\n').map((l) => l.trim());
        const amount = (l) => /^-?[\d,]+(\.\d+)?$/.test(l ?? '');
        // A 0 amount cell sits among other amounts; an address formula's 0 sits among text lines.
        const zeros = lines.flatMap((l, i) =>
          l === '0' && !amount(lines[i - 1]) && !amount(lines[i + 1])
            ? [lines.slice(Math.max(0, i - 2), i + 2).join(' | ')]
            : [],
        );
        assert.deepEqual(zeros, [], 'no address line prints a bare 0');
        const [h] = await header(ctx, vchNo);
        const shown = h.dt.split('-').reverse().join('/');
        assert.match(text, new RegExp(PARTIES.local.name, 'i'));
        assert.match(text, /Total Amount/);
        assert.match(text, /\b7,?931(\.00)?\b/);
        assert.match(text, /\b5,?000(\.00)?\b/);
        assert(
          text.includes(shown),
          `the order prints its date as ${text.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? 'unknown'}, not ${shown}`,
        );
        return {
          observation: `print of ${vchNo}: ${text.slice(0, 200)}`,
          expected: `customer, total 7,931, advance 5,000, date ${shown}`,
          output: { bytes: text.length },
        };
      },
      {
        expected: {
          customer: PARTIES.local.name,
          total: 7931,
          advance: ADVANCE,
          date: 'dd/MM/yyyy',
        },
      },
    ),

    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'The desktop &Save mnemonic: Alt+S saves the order',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await enterOrder(page);
        const [response] = await Promise.all([saveResponse(page), page.keyboard.press('Alt+s')]);
        assert.equal(response.status(), 201, await response.text());
        const after = await counts(ctx);
        assert.equal(after.ord - before.ord, 1);
        return {
          observation: 'Alt+S saved the order',
          expected: 'save',
          database: { before, after },
          downstream: { created: 1 },
        };
      },
    ),

    C(
      'journey.advance-edit-delete',
      'T18',
      'mutation',
      'An order with a 5,000 advance credits the customer 5,000; editing the advance to 7,000 moves it to 7,000; deleting the order puts it back',
      async (ctx) => {
        const { page } = await ctx.session();
        const party0 = await balance(ctx, PARTIES.local.code);
        const vchNo = await createOrder(ctx, page, { advance: ADVANCE });
        const party1 = await balance(ctx, PARTIES.local.code);
        await loadOrder(page, vchNo);
        await page.getByLabel('Upi / Cash Amt', { exact: true }).fill('7000');
        const edited = await save(page, 'Update');
        assert.equal(edited.status(), 200, await edited.text());
        const party2 = await balance(ctx, PARTIES.local.code);
        await loadOrder(page, vchNo);
        assert.equal((await deleteLoaded(page, vchNo)).status(), 200);
        const party3 = await balance(ctx, PARTIES.local.code);
        const deltas = [party1 - party0, party2 - party0, party3 - party0].map(round2);
        assert.deepEqual(deltas, [-ADVANCE, -7000, 0]);
        return {
          observation: `customer Δ after save ${deltas[0]}, after edit ${deltas[1]}, after delete ${deltas[2]}`,
          expected: { afterSave: -ADVANCE, afterEdit: -7000, afterDelete: 0 },
          database: { party0, party1, party2, party3 },
          downstream: { deltas },
        };
      },
    ),

    C(
      'journey.order-to-sale',
      'T18',
      'mutation',
      'TR_SALE.cs:7299, :14735: a sale for the customer adjusts the order advance; the bill outstanding and the customer move by the sale total less 5,000, and the order has nothing left',
      async (ctx) => {
        const { page } = await ctx.session();
        const party0 = await balance(ctx, PARTIES.local.code);
        const order = await createOrder(ctx, page, { advance: ADVANCE });
        await page.goto('/txn/sales');
        await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
        const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
        for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
        const customer = page.getByPlaceholder('search accounts… (F1)').first();
        await customer.fill(PARTIES.local.code);
        await customer
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: true })
          .first()
          .waitFor();
        await customer.press('Enter');
        const grid = page
          .locator('table', { has: page.locator('th', { hasText: 'LbrRate' }) })
          .first();
        const cell = (n) =>
          // sales/page.tsx data-grid-column (SaleItemsGrid SALE_GRID_COLUMN), as td:nth-child was before U209.
          grid.locator(`[data-grid-row="0"][data-grid-column="${n - 1}"] input`).first();
        await cell(1).fill(LINE_W.item);
        await cell(1).press('Escape');
        for (const [n, v] of [
          [3, LINE_W.pcs],
          [4, LINE_W.gross],
          [5, LINE_W.net],
          [6, LINE_W.touch],
          [7, LINE_W.rate],
          [8, LINE_W.labour],
        ])
          await cell(n).fill(v);
        const orderField = (label) =>
          page
            .locator('.field', { has: page.locator('label', { hasText: label }) })
            .locator('input')
            .first();
        await orderField('Ord No (advance)').fill(String(Number(order)));
        await orderField('Order Amt').fill(String(ADVANCE));
        const [sold] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST',
          ),
          page.getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        assert.equal(sold.status(), 201, await sold.text());
        const sale = String((await sold.json()).vchNo).padStart(5, '0');
        const [s] = await ctx.rows(
          `SELECT "TOT_AMT"::float tot,"BILL_OS"::float os,"ADV_AMT"::float adv FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          sale,
        );
        // The sale's adjustment row in the desktop shape (TR_SALE.cs:15715-15718): ORD_SIGN '-', ORD_AMT = the
        // amount adjusted, PAID_AMT 0.
        const adj = await ctx.rows(
          `SELECT "ORD_SIGN" sign,"ORD_AMT"::float amt,"PAID_AMT"::float paid FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "ORD_NO"=$2 ORDER BY "ORD_SIGN"='-'`,
          order,
        );
        const party1 = await balance(ctx, PARTIES.local.code);
        assert.equal(round2(s.os), round2(s.tot - ADVANCE), `BILL_OS ${s.os} for total ${s.tot}`);
        assert.equal(
          round2(party1 - party0),
          round2(s.tot - ADVANCE),
          `customer moved by ${party1 - party0}`,
        );
        // The order's '+' advance row (TR_SALE_ORD.cs:9503) and the sale's '-' use of it (TR_SALE.cs:15712-15725).
        assert.deepEqual(
          adj.map((a) => [a.sign, a.amt, a.paid]),
          [
            ['+', ADVANCE, 0],
            ['-', ADVANCE, 0],
          ],
        );
        return {
          observation: `order ${order} + sale ${sale}: total ${s.tot}, outstanding ${s.os}, customer Δ ${round2(party1 - party0)}`,
          expected: {
            outstanding: 'total − 5,000',
            customerDelta: 'total − 5,000',
            adjusted: ADVANCE,
          },
          database: { sale: s, adjustments: adj },
          downstream: { customerDelta: round2(party1 - party0) },
        };
      },
      {
        expected: {
          outstanding: 'sale total − 5,000',
          customerDelta: 'sale total − 5,000',
          adjusted: ADVANCE,
        },
        observe: async (ctx) => ({
          sales: await ctx.rows(
            `SELECT "VCH_NO","TOT_AMT"::float tot,"BILL_OS"::float os,"ADV_AMT"::float adv FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' ORDER BY "VCH_NO" DESC LIMIT 1`,
          ),
          adjustments: await ctx.rows(
            `SELECT "ORD_NO","ORD_SIGN","ORD_AMT"::float amt,"PAID_AMT"::float paid FROM "SL_ORD_ADJ" WHERE tenant_id=$1 ORDER BY row_id DESC LIMIT 2`,
          ),
        }),
      },
    ),

    C(
      'refusal.rate-cut-advance-not-money',
      'T06',
      'refusal',
      'TR_SALE_ORD.cs:9124-9133, :9504: a rate-cut order files its tender total as RCUT_AMT with ADV_AMT 0 and its + row carries ORD_AMT 0 (the fine is in ORD_GOLD). The sale order help reads ADV_AMT and keeps SUM(+ ORD_AMT) - SUM(other) > 0 (TR_SALE.cs:7299), so a sale cannot adjust that advance as money: the save is refused and the order keeps only its + row',
      async (ctx) => {
        const { page } = await ctx.session();
        const order = await createOrder(ctx, page, { advance: ADVANCE });
        // The rate is read-only on the web screen; a desktop rate-cut order is stored so (:9124-9133, :9504, :9509).
        await ctx.rows(
          `UPDATE "SL_ORD_DATA" SET "RCUT_RATE"=6000,"RCUT_FINE"=0.833,"RCUT_AMT"="ADV_AMT","ADV_AMT"=0
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 RETURNING 1`,
          BOOK,
          order,
        );
        await ctx.rows(
          `UPDATE "SL_ORD_ADJ" SET "ORD_AMT"=0,"ORD_GOLD"=0.833
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "ORD_SIGN"='+' RETURNING 1`,
          BOOK,
          order,
        );
        await page.goto('/txn/sales');
        await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
        const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
        for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
        const customer = page.getByPlaceholder('search accounts… (F1)').first();
        await customer.fill(PARTIES.local.code);
        await customer
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: true })
          .first()
          .waitFor();
        await customer.press('Enter');
        const grid = page
          .locator('table', { has: page.locator('th', { hasText: 'LbrRate' }) })
          .first();
        const cell = (n) =>
          // sales/page.tsx data-grid-column (SaleItemsGrid SALE_GRID_COLUMN), as td:nth-child was before U209.
          grid.locator(`[data-grid-row="0"][data-grid-column="${n - 1}"] input`).first();
        await cell(1).fill(LINE_W.item);
        await cell(1).press('Escape');
        for (const [n, v] of [
          [3, LINE_W.pcs],
          [4, LINE_W.gross],
          [5, LINE_W.net],
          [6, LINE_W.touch],
          [7, LINE_W.rate],
          [8, LINE_W.labour],
        ])
          await cell(n).fill(v);
        const orderField = (label) =>
          page
            .locator('.field', { has: page.locator('label', { hasText: label }) })
            .locator('input')
            .first();
        await orderField('Ord No (advance)').fill(String(Number(order)));
        await orderField('Order Amt').fill(String(ADVANCE));
        const sales0 = await ctx.rows(
          `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
        );
        const [sold] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST',
          ),
          page.getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        const body = await sold.text();
        assert.equal(sold.status(), 409, body);
        assert.match(body, /0\.00 advance open/);
        const sales1 = await ctx.rows(
          `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
        );
        const adj = await ctx.rows(
          `SELECT "ORD_SIGN" sign,"ORD_AMT"::float amt,"ORD_GOLD"::float gold FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "ORD_NO"=$2`,
          order,
        );
        assert.equal(sales1[0].n, sales0[0].n, 'no sale written');
        assert.deepEqual(
          adj.map((a) => [a.sign, a.amt, a.gold]),
          [['+', 0, 0.833]],
        );
        return {
          observation: `rate-cut order ${order}: sale adjusting ${ADVANCE} answered ${sold.status()} "${body}"`,
          expected: 'refused (409), no sale, order keeps only its + row',
          database: { adjustments: adj, sales: [sales0[0].n, sales1[0].n] },
        };
      },
    ),

    C(
      'rollback.mid-write',
      'T14',
      'mutation',
      'TR_SALE_ORD writes the order header and lines, and with an advance its ledger and day-book legs. The desktop writes table by table with no transaction, so a fault leaves the earlier tables behind; the web must leave the whole tenant byte-for-byte as it was after a fault on any one write, take no order number, and then save normally from the same screen. The faulted tables must be exactly the tables a real save writes',
      async (ctx) => {
        const { page } = await ctx.session();
        await enterOrder(page, { advance: ADVANCE });
        const r = await rollbackMatrix(ctx, {
          tables: ORDER_WRITE_SET,
          book: BOOK,
          headerTable: 'SL_ORD_DATA',
          submit: () => save(page),
        });
        return {
          observation: `${r.attempts.map((a) => `${a.table} fault -> ${a.status}`).join(', ')}; every table of the tenant unchanged after each; then order ${r.vchNo} saved (201) with the expected number`,
          expected: { unchangedAfterEachFault: true, nextOrderNo: r.expectedNo },
          database: { attempts: r.attempts, orderNo: r.vchNo },
          downstream: {
            tablesWrittenBySuccessfulSave: r.written,
            pendingWhenTheFaultFired: Object.fromEntries(
              r.attempts.map((x) => [x.table, x.pendingElsewhere]),
            ),
          },
        };
      },
    ),
    C(
      'config.setting-variant',
      'T15',
      'mutation',
      'TR_SALE_ORD.cs:6571-6627 (DC_Main.MsSlAmtType = CO_SET.SL_AMT_TYPE, flipped in the case as salesInvoiceResiduals config.setting-change does): F prices the fine (net + ghat) × (touch + wastage) / 100 = 9.160, G the gross 10.25, at 6,123.45 rounded to whole rupees (:6672); labour stays net × rate (:6858); tax and total round to whole rupees (:11340-11342)',
      async (ctx) => {
        const [saved] = await ctx.rows(
          `SELECT "SL_AMT_TYPE" t FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const set = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "SL_AMT_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
            value,
          );
        // F: round(9.16 × 6,123.45 = 56,090.802) = 56,091; + 2,375 = 58,466; tax round(1,753.98) = 1,754; total 60,220.
        // G: round(10.25 × 6,123.45 = 62,765.3625) = 62,765; + 2,375 = 65,140; tax round(1,954.2) = 1,954; total 67,094.
        const expected = {
          F: { metal: 56091, labour: 2375, line: 58466, tax: 1754, total: 60220 },
          G: { metal: 62765, labour: 2375, line: 65140, tax: 1954, total: 67094 },
        };
        const stored = {};
        try {
          for (const type of ['F', 'G']) {
            await set(type);
            const { page } = await ctx.session(); // the screen opens under the flipped setting
            const vchNo = await createOrder(ctx, page, { lines: [LINE_O] });
            const [h] = await header(ctx, vchNo);
            const [l] = await lines(ctx, vchNo);
            stored[type] = { metal: l.amt, labour: l.lbr, line: l.net, tax: h.tax, total: h.tot };
          }
          assert.deepEqual(stored, expected);
          return {
            observation: `F ${JSON.stringify(stored.F)}; G ${JSON.stringify(stored.G)} (N is create.amounts: ${EXPECT_O.metal})`,
            expected,
            database: stored,
            downstream: { totals: [stored.F.total, stored.G.total] },
          };
        } finally {
          await set(saved?.t ?? null);
        }
      },
    ),

    C(
      'zoom.ledger-opens-sales-order',
      'T07',
      'mutation',
      "RP_LEDR.cs:10667 SALES ORDER -> TR_SALE_ORD: the address a Ledger / Cash Bank row zooms to (?vchNo=&coBook=) opens the saved order in its book and puts the cursor in the order number's own form",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const vchNo = await createOrder(ctx, page, { lines: [LINE_W] });
        await page.goto(`/txn/sales-order?vchNo=${vchNo}&coBook=${BOOK}`);
        await page.getByText(`Editing order #${vchNo}`, { exact: true }).waitFor();
        const [h] = await header(ctx, vchNo);
        assert.equal(Number(h.tot), EXPECT_W.total);
        assert.equal(
          await page.getByLabel('Item code 1', { exact: true }).inputValue(),
          LINE_W.item,
        );
        return {
          observation: `/txn/sales-order?vchNo=${vchNo}&coBook=${BOOK} loaded order ${vchNo} (total ${h.tot})`,
          expected: EXPECT_W,
          database: { header: h },
          downstream: { total: h.tot },
        };
      },
      {
        expected: EXPECT_W,
        observe: async (ctx) => ({ orders: await latest(ctx) }),
      },
    ),
    C(
      'wp-t3b.advance-spread-and-mobile',
      'T05',
      'mutation',
      'B220, TR_SALE_ORD.cs:9568-9593, :10508-10510, :9161: the party pick fills Mobile from AC_MOBILE and the save spreads the advance over the lines, ORD_REC_AMT = ROUND(line net x advance / order net, 2)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // The interstate party: the local one carries the other cases' cash, near the 200,000 cash limit (G07) in a
        // combined run.
        const party = PARTIES.interState.code;
        const where = `tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"='${party}'`;
        const [saved] = await ctx.rows(`SELECT "AC_MOBILE" m FROM "AC_MAST" WHERE ${where}`);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "AC_MAST" SET "AC_MOBILE"='9800000011' WHERE ${where}`,
          ctx.tenantId,
        );
        try {
          await enterOrder(page, {
            customer: party,
            lines: [LINE_W, LINE_O],
            advance: ADVANCE,
            tax: null,
          });
          await openDetails(page);
          const shownMobile = await page.getByLabel('Mobile', { exact: true }).inputValue();
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await header(ctx, vchNo);
          const detl = await ctx.rows(
            `SELECT "NET_AMT"::float net,"ORD_REC_AMT"::float rec FROM "SL_ORD_DETL"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          const expected = detl.map((l) => round2((l.net * ADVANCE) / h.net));
          assert.equal(shownMobile, '9800000011');
          assert.equal(h.mobile, '9800000011');
          assert.deepEqual(
            detl.map((l) => l.rec),
            expected,
          );
          assert.equal(round2(expected.reduce((a, b) => a + b, 0)), ADVANCE);
          return {
            observation: `order ${vchNo}: MOBILE ${h.mobile}; ORD_REC_AMT ${detl.map((l) => l.rec).join(', ')}`,
            expected: { mobile: '9800000011', ordRecAmt: expected },
            database: { header: h, lines: detl },
            downstream: { orderTracking: detl.map((l) => l.rec) },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "AC_MAST" SET "AC_MOBILE"=$2 WHERE ${where}`,
            ctx.tenantId,
            saved?.m ?? null,
          );
        }
      },
    ),

    C(
      'wp-t3b.row-defaults',
      'T05',
      'mutation',
      'B221, TR_SALE_ORD.cs:5537-5558, :7796-7799, :6332, :6500-6504, :9231-9261: a new row opens with LType MsLbrType (G) and RtFix N; the saved line takes PR_CODE, RATE_TYPE and IT_TYPE from the item, KR_NET_WT = GrWt and KR_FINE = KR_NET_WT',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        const opened = {
          labourType: await page.getByLabel('Labour type item 1', { exact: true }).inputValue(),
          rateFix: await page.getByLabel('Rate fix item 1', { exact: true }).inputValue(),
        };
        assert.deepEqual(opened, { labourType: 'G', rateFix: 'N' });
        await pickCustomer(page, PARTIES.local.code);
        await fillLine(page, 1, { ...LINE_W, labourType: 'G' });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [item] = await ctx.rows(
          `SELECT coalesce(btrim("PR_CODE"),'') pr,coalesce(btrim("RATE_TYPE"),'') rt,coalesce(btrim("IT_TYPE"),'') it
             FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          LINE_W.item,
        );
        const [l] = await ctx.rows(
          `SELECT coalesce(btrim("PR_CODE"),'') pr,coalesce(btrim("RATE_TYPE"),'') rt,coalesce(btrim("IT_TYPE"),'') it,
                  "KR_NET_WT"::float krn,"KR_FINE"::float krf,btrim("LBR_TYPE") lt,btrim("RATE_FIX") rf
             FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const expected = {
          ...item,
          krn: Number(LINE_W.gross),
          krf: Number(LINE_W.gross),
          lt: 'G',
          rf: 'N',
        };
        assert.deepEqual(l, expected);
        return {
          observation: `new row LType ${opened.labourType}, RtFix ${opened.rateFix}; saved ${JSON.stringify(l)}`,
          expected,
          database: { line: l, item },
          downstream: { karigarFine: l.krf, rateType: l.rt },
        };
      },
    ),

    C(
      'wp-t3b.grid-enter-order',
      'T17',
      'read-only',
      'U222, TR_SALE_ORD.cs:7894-7905, :12001-12013: Enter walks Design, Size, Remark, Pcs, GrWt (which stays on 0, then goes to the stones, whose blank ItCode returns to LsWt), LsWt, NetWt, RtFix, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt, DelDate; DelDate keeps the cursor until it holds a whole date, then TotAmt, Tax% and the next row; Esc goes to the Tax row',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        const focused = () =>
          page.evaluate(
            () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id,
          );
        await page.getByLabel('Design item 1', { exact: true }).focus();
        const walk = [];
        const step = async (times) => {
          for (let i = 0; i < times; i++) {
            await page.keyboard.press('Enter');
            walk.push(await focused());
          }
        };
        await step(4);
        // GrWt: Enter on 0 stays (:7832-7840); on a weight it opens the stones (:7841-7899).
        await step(1);
        await page.keyboard.type('10');
        await step(11);
        const expectedWalk = [
          'Size item 1',
          'Remark item 1',
          'Pieces item 1',
          'Gross weight item 1',
          'Gross weight item 1',
          'ItCode row 1',
          'Less weight item 1',
          'Net weight item 1',
          'Rate fix item 1',
          'Rate item 1',
          'Item amount item 1',
          'Labour type item 1',
          'Labour rate item 1',
          'Labour amount item 1',
          'Other amount item 1',
          'Delivery date item 1',
        ];
        assert.deepEqual(walk, expectedWalk);
        await page.keyboard.press('Enter');
        const stayedBlank = await focused();
        await page.keyboard.type('101220');
        await page.keyboard.press('Enter');
        const stayedShort = await focused();
        await page.keyboard.type('23');
        const typed = await page.getByLabel('Delivery date item 1', { exact: true }).inputValue();
        await page.keyboard.press('Enter');
        const afterDate = [await focused()];
        await page.keyboard.press('Enter');
        afterDate.push(await focused());
        await page.keyboard.press('Enter');
        // TotAmt and Tax% are cells of the desktop walk too (:7906-7924).
        assert.deepEqual(afterDate, ['Total amount item 1', 'Tax percent item 1']);
        // The new row mounts after the render; the walk focuses it within a few frames.
        for (let i = 0; i < 20 && (await focused()) !== 'Tag item 2'; i++)
          await page.waitForTimeout(50);
        const next = await focused();
        await page.getByLabel('Size item 2', { exact: true }).focus();
        await page.keyboard.press('Escape');
        const escaped = await focused();
        assert.deepEqual(
          { stayedBlank, stayedShort, typed, next, escaped },
          {
            stayedBlank: 'Delivery date item 1',
            stayedShort: 'Delivery date item 1',
            typed: '10/12/2023',
            next: 'Tag item 2',
            escaped: 'sales-order-tax-code',
          },
        );
        return {
          observation: `Enter walk ${walk.join(' > ')}; DelDate ${typed}; then ${next}; Esc ${escaped}`,
          expected: expectedWalk,
        };
      },
    ),

    C(
      'wp-t3b.totals-panel',
      'T05',
      'read-only',
      'U239, TR_SALE_ORD.cs:10716-10728, :11340-11371: the totals panel shows Net Amt, Tax, Total Amt, Tot Adv Amt and Panding Amt = Total - advance while typing',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await enterOrder(page, { tax: null, advance: ADVANCE });
        const out = async (name) =>
          (await page.getByLabel(name, { exact: true }).textContent()).trim();
        const shown = {
          net: await out('Net Amt'),
          tax: await out('Tax Amt'),
          total: await out('Total Amt'),
          advance: await out('Tot Adv Amt'),
          pending: await out('Panding Amt'),
          taxName: await page.locator('#sales-order-tax-code option:checked').textContent(),
        };
        const money = (n) => n.toLocaleString('en-IN', { minimumFractionDigits: 2 });
        const expected = {
          net: money(EXPECT_W.line),
          tax: '0.00',
          total: money(EXPECT_W.line),
          advance: money(ADVANCE),
          pending: money(EXPECT_W.line - ADVANCE),
          taxName: 'TAX FREE',
        };
        assert.deepEqual(shown, expected);
        return { observation: JSON.stringify(shown), expected };
      },
    ),

    C(
      'wp-t3b.tax-list',
      'T05',
      'mutation',
      "B210, TR_SALE_ORD.cs:11013-11026, :9120: the Tax row lists the company's TAX_MAST heads; picking one sets its rate, and the save stores its code",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const [head] = await ctx.rows(
          `SELECT btrim("TAX_CODE") code,"TAX_PRC"::float pct FROM "TAX_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "SR_NO"=0 AND coalesce("TAX_PRC",0)<>0
            ORDER BY "TAX_CODE" LIMIT 1`,
        );
        assert(head, 'the fixture company has a taxed TAX_MAST head');
        await enterOrder(page, { tax: null });
        // Options are keyed code|SR_NO: the list carries the head and its parts (TR_SALE_ORD.cs:11013).
        await page.locator('#sales-order-tax-code').selectOption(`${head.code}|0`);
        const rate = page.locator('#sales-order-tax');
        const pct = await rate.inputValue();
        // SOR-140: the rate comes from the head and cannot be typed over (:10762-10770).
        assert.equal(await rate.isEditable(), false);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT btrim("TAX_CODE") code,"TAX_PRC"::float pct FROM "SL_ORD_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(Number(pct), head.pct);
        assert.deepEqual(h, { code: head.code, pct: head.pct });
        return {
          observation: `picked ${head.code}: Tax % ${pct}; saved ${JSON.stringify(h)}`,
          expected: head,
          database: { header: h },
          downstream: { taxCode: h.code },
        };
      },
    ),
    C(
      'wp-t3b2.linked-old-gold',
      'T06',
      'mutation',
      "G06, TR_SALE_ORD.cs:11158-11240, :10010-10030, :9136-9144, :9708-9716: on a T order book (the template's 320 Order Booking, switched on) the Old Gold row opens the URD purchase 043 on the order's party; Done brings its amount into Tot Adv; the save writes both (OLD_GL_AMT / OLD_GL, ADV_AMT, PR_DATA linked by SL_BILL_* = the order); deleting the order deletes the purchase. SOR-152, :11145-11150: with PURC_WITH_HMTAX Y the purchase is TR_PURC_HM, whose Hm Amt and Hm Tax are in the amount",
      async (ctx) => {
        const exec = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
        const copyBook = async (from, to, set) => {
          for (const table of ['BOOK_DATA', 'BOOK_DETL']) {
            const cols = (
              await ctx.owner.$queryRawUnsafe(
                `SELECT column_name c FROM information_schema.columns
                  WHERE table_schema='public' AND table_name=$1 AND column_name<>'row_id' ORDER BY ordinal_position`,
                table,
              )
            ).map((r) => r.c);
            const select = cols
              .map((c) =>
                c === 'CO_BOOK'
                  ? '$3::text'
                  : table === 'BOOK_DATA' && c in set
                    ? `'${set[c]}'`
                    : `"${c}"`,
              )
              .join(',');
            await exec(
              `INSERT INTO "${table}"(${cols.map((c) => `"${c}"`).join(',')})
               SELECT ${select} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2::text
                  AND NOT EXISTS (SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$3::text)`,
              from,
              to,
            );
          }
        };
        // The template's T order book 320 "Order Booking" (CUR_USE 'N'), switched on as the Books master would.
        await copyBook(BOOK, '320', { BOOK_NAME: 'Order Booking', BOOK_TYPE: 'T', CUR_USE: 'Y' });
        await copyBook('PR', '043', {
          BOOK_NAME: 'Gold URD Purchase',
          BOOK_SNAME: 'GLURD',
          BOOK_TYPE: 'T',
          CUR_USE: 'Y',
        });
        await exec(
          `UPDATE "BOOK_DATA" SET "CUR_USE"='Y' WHERE tenant_id=$1 AND "CO_BOOK" IN ('320','043')`,
        );
        const hallmark = (value) =>
          exec(`UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"='${value}' WHERE tenant_id=$1`);
        await hallmark('Y');
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/txn/sales-order');
          await page.getByRole('heading', { name: 'Sales Order', exact: true }).waitFor();
          await page
            .getByRole('combobox', { name: 'Configured book', exact: true })
            .first()
            .selectOption('320');
          await page.waitForFunction(() => {
            const input = document.querySelector('[aria-label="Labour rate item 1"]');
            return input && !input.matches(':disabled');
          });
          await pickCustomer(page, PARTIES.local.code);
          await fillLine(page, 1, LINE_W);
          // The in-bill old metal grid is not offered on a T book; the row opens the URD purchase.
          await page.getByRole('button', { name: 'Old Gold purchase…', exact: true }).click();
          const dialog = page.getByRole('dialog', { name: 'Old Gold purchase' });
          await dialog.waitFor();
          const cell = (field) => linkedPurchaseCell(dialog, field);
          await cell('itCode').fill(ITEMS.gold.code);
          for (const [field, value] of [
            ['pcs', '1'],
            ['grossWt', '2.1'],
            ['lessWt', '0.1'],
            ['touch', '90'],
            ['rate', '5000'],
          ])
            await cell(field).fill(value);
          // Hm Amt 100 and Hm Tax 3% of it = 3 (TR_PURC_HM.cs:9985-10023).
          await dialog.getByLabel('Hm Amt', { exact: true }).fill('100');
          const hmTax = dialog.getByLabel('Hm Tax code', { exact: true });
          const gst = hmTax.locator('option', { hasText: '(3%)' }).first();
          await hmTax.selectOption(await gst.getAttribute('value'));
          await ctx.shot(page, 'order-old-gold-hallmark-1366');
          await dialog.getByRole('button', { name: 'Done', exact: true }).click();
          await dialog.waitFor({ state: 'detached' });
          // PR_AMT_TYPE F: fine 2 x 90% = 1.8 x 5,000 = 9,000.00 and 103 hallmark, which joins Tot Adv Amt (:11368).
          const totAdv = (
            await page.getByLabel('Tot Adv Amt', { exact: true }).textContent()
          ).trim();
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          assert.equal(response.request().postDataJSON().linkedOldPurchase.gold.lines.length, 1);
          await answerOldPurchasePrint(page);
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await ctx.rows(
            `SELECT "OLD_GL_AMT"::float amt,"OLD_GL"::float wt,"ADV_AMT"::float adv FROM "SL_ORD_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='320' AND "VCH_NO"=$2`,
            vchNo,
          );
          const linked = await ctx.rows(
            `SELECT "CO_BOOK" book,btrim("AC_CODE") ac,"BILL_OS"::float os FROM "PR_DATA"
              WHERE tenant_id=$1 AND "SL_BILL_DBCD"='320' AND "SL_BILL_NO"=$2`,
            vchNo,
          );
          assert.equal(totAdv, '9,103.00');
          assert.deepEqual(h, { amt: 9103, wt: 2, adv: 9103 });
          assert.deepEqual(linked, [{ book: '043', ac: PARTIES.local.code, os: 9103 }]);
          // Reopen shows the stored purchase on the row; Delete removes the order and its purchase (:9708-9716).
          await loadOrder(page, vchNo);
          const reopened = (await page.getByTestId('sales-old-gold-amount').innerText()).trim();
          // B366: a typed 0 takes the amount off the order and its advance; the purchase stays (TR_SALE_ORD.cs:11127).
          const goldBox = page.getByLabel('Old Gold Amt', { exact: true });
          await goldBox.fill('0');
          await goldBox.press('Enter');
          const takenOff = await save(page, 'Update');
          assert.equal(takenOff.status(), 200, await takenOff.text());
          const [off] = await ctx.rows(
            `SELECT "OLD_GL_AMT"::float amt,"OLD_GL"::float wt,"ADV_AMT"::float adv,
                    (SELECT count(*)::int FROM "PR_DATA" p WHERE p.tenant_id=o.tenant_id AND p."SL_BILL_DBCD"='320' AND p."SL_BILL_NO"=o."VCH_NO") purchases
               FROM "SL_ORD_DATA" o WHERE tenant_id=$1 AND "CO_BOOK"='320' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(off, { amt: 0, wt: 2, adv: 0, purchases: 1 });
          await loadOrder(page, vchNo);
          assert.equal(Number(await goldBox.inputValue()), 0);
          const deleted = await deleteLoaded(page, vchNo);
          assert.equal(deleted.status(), 200, await deleted.text());
          const left = await ctx.rows(
            `SELECT count(*)::int n FROM "PR_DATA" WHERE tenant_id=$1 AND "SL_BILL_DBCD"='320' AND "SL_BILL_NO"=$2`,
            vchNo,
          );
          assert.equal(reopened, '9,103.00');
          assert.equal(left[0].n, 0);
          return {
            observation: `order 320/${vchNo}: OLD_GL_AMT ${h.amt}, OLD_GL ${h.wt}, ADV_AMT ${h.adv}; purchase ${linked[0].book} on ${linked[0].ac} ${linked[0].os}; reopened ${reopened}; deleted with its purchase`,
            expected: { oldGoldAmount: 9103, oldGoldWt: 2, advance: 9103, purchaseBook: '043' },
            database: { header: h, purchases: linked },
            downstream: { purchaseLeftAfterDelete: left[0].n },
          };
        } finally {
          await hallmark('N');
          await exec(
            `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_BOOK" IN ('320','043')`,
          );
        }
      },
    ),
    C(
      'linked-old.typed-again-edits-the-purchase',
      'T06',
      'mutation',
      'B394 (Win(2) D8; TR_SALE_ORD.cs:11127-11175, TR_PURC.cs:13724-13741): on a reopened T order another Old Gold amount reopens the purchase already linked to the order, changed and saved under its number; no second purchase; OLD_GL_AMT and the advance follow (:10010-10030, :11368)',
      async (ctx) => {
        const exec = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
        for (const [from, to, set] of [
          [BOOK, '320', { BOOK_NAME: 'Order Booking', BOOK_TYPE: 'T', CUR_USE: 'Y' }],
          [
            'PR',
            '043',
            { BOOK_NAME: 'Gold URD Purchase', BOOK_SNAME: 'GLURD', BOOK_TYPE: 'T', CUR_USE: 'Y' },
          ],
        ])
          for (const table of ['BOOK_DATA', 'BOOK_DETL']) {
            const cols = (
              await ctx.owner.$queryRawUnsafe(
                `SELECT column_name c FROM information_schema.columns
                  WHERE table_schema='public' AND table_name=$1 AND column_name<>'row_id' ORDER BY ordinal_position`,
                table,
              )
            ).map((r) => r.c);
            const select = cols
              .map((c) =>
                c === 'CO_BOOK'
                  ? '$3::text'
                  : table === 'BOOK_DATA' && c in set
                    ? `'${set[c]}'`
                    : `"${c}"`,
              )
              .join(',');
            await exec(
              `INSERT INTO "${table}"(${cols.map((c) => `"${c}"`).join(',')})
               SELECT ${select} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2::text
                  AND NOT EXISTS (SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$3::text)`,
              from,
              to,
            );
          }
        await exec(
          `UPDATE "BOOK_DATA" SET "CUR_USE"='Y' WHERE tenant_id=$1 AND "CO_BOOK" IN ('320','043')`,
        );
        const openOn320 = async (page) => {
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/txn/sales-order');
          await page.getByRole('heading', { name: 'Sales Order', exact: true }).waitFor();
          await page
            .getByRole('combobox', { name: 'Configured book', exact: true })
            .first()
            .selectOption('320');
          await page.waitForFunction(() => {
            const input = document.querySelector('[aria-label="Labour rate item 1"]');
            return input && !input.matches(':disabled');
          });
        };
        const dialogOf = (page) => page.getByRole('dialog', { name: 'Old Gold purchase' });
        const oldGold = async (page, rate) => {
          await page.getByRole('button', { name: 'Old Gold purchase…', exact: true }).click();
          const dialog = dialogOf(page);
          await dialog.waitFor();
          const cell = (field) => linkedPurchaseCell(dialog, field);
          await cell('itCode').fill(ITEMS.gold.code);
          for (const [field, value] of [
            ['pcs', '1'],
            ['grossWt', '2.1'],
            ['lessWt', '0.1'],
            ['touch', '90'],
            ['rate', rate],
          ])
            await cell(field).fill(value);
          await dialog.getByRole('button', { name: 'Done', exact: true }).click();
          await dialog.waitFor({ state: 'detached' });
        };
        const purchases = (vchNo) =>
          ctx.rows(
            `SELECT "VCH_NO" v,"BILL_OS"::float os FROM "PR_DATA"
              WHERE tenant_id=$1 AND "SL_BILL_DBCD"='320' AND "SL_BILL_NO"=$2 ORDER BY "VCH_NO"`,
            vchNo,
          );
        try {
          const admin = (await ctx.session()).page;
          await openOn320(admin);
          await pickCustomer(admin, PARTIES.local.code);
          await fillLine(admin, 1, LINE_W);
          await oldGold(admin, '5000');
          const created = await save(admin);
          assert.equal(created.status(), 201, await created.text());
          await answerOldPurchasePrint(admin);
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const [stored] = await purchases(vchNo);
          const stamp = () =>
            ctx.rows(
              `SELECT xmin::text x,row_id::text id FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='043' AND "VCH_NO"=$2
               UNION ALL SELECT xmin::text,row_id::text FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='043' AND "VCH_NO"=$2
               ORDER BY 2`,
              stored.v,
            );
          const before = await stamp();

          await loadOrder(admin, vchNo);
          const goldBox = admin.getByLabel('Old Gold Amt', { exact: true });
          await goldBox.fill('7200');
          await goldBox.press('Enter');
          const dialog = dialogOf(admin);
          await dialog.waitFor();
          const reopened = {
            item: await linkedPurchaseCell(dialog, 'itCode').inputValue(),
            rate: Number(await linkedPurchaseCell(dialog, 'rate').inputValue()),
          };
          await linkedPurchaseCell(dialog, 'rate').fill('4000');
          await ctx.shot(admin, 'b394-order-purchase-reopened');
          await dialog.getByRole('button', { name: 'Done', exact: true }).click();
          await dialog.waitFor({ state: 'detached' });
          const updated = await save(admin, 'Update');
          assert.equal(updated.status(), 200, await updated.text());
          await answerOldPurchasePrint(admin);
          const sent = updated.request().postDataJSON().linkedOldPurchase;
          const after = await purchases(vchNo);
          const [h] = await ctx.rows(
            `SELECT "OLD_GL_AMT"::float amt,"ADV_AMT"::float adv FROM "SL_ORD_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='320' AND "VCH_NO"=$2`,
            vchNo,
          );
          const legs = await ctx.rows(
            `SELECT btrim("AC_CODE") ac,coalesce("DR_AMT",0)::float dr,coalesce("CR_AMT",0)::float cr
               FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='043' AND "VCH_NO"=$2 ORDER BY 1,2,3`,
            stored.v,
          );
          // PR_AMT_TYPE F: 1.8 x 5,000 = 9,000 saved; changed to 1.8 x 4,000 = 7,200 under the same number.
          const observation = {
            reopened: reopened.item === ITEMS.gold.code && reopened.rate === 5000,
            sentAsOne: !Array.isArray(sent?.gold),
            purchases: after.map((p) => [p.v === stored.v, p.os]),
            rewritten: JSON.stringify(await stamp()) !== JSON.stringify(before),
            order: h,
            partyCredit: legs.find((l) => l.ac === PARTIES.local.code)?.cr,
          };
          const expected = {
            reopened: true,
            sentAsOne: true,
            purchases: [[true, 7200]],
            rewritten: true,
            order: { amt: 7200, adv: 7200 },
            partyCredit: 7200,
          };
          assert.deepEqual(observation, expected);
          // The order goes with its purchases (:9708-9716), so the modules that follow see the stock as before.
          await loadOrder(admin, vchNo);
          const deleted = await deleteLoaded(admin, vchNo);
          assert.equal(deleted.status(), 200, await deleted.text());
          return {
            observation: JSON.stringify(observation),
            expected,
            database: { purchases: after, order: h, before },
            downstream: { partyCredit: observation.partyCredit, legs },
          };
        } finally {
          await exec(
            `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_BOOK" IN ('320','043')`,
          );
        }
      },
    ),
    // B369: a blank ItCode opens the item help, so no line is saved without an item by an Enter too many.
    blankEnterHelpCase(C, {
      source: 'TR_SALE_ORD.cs:7764-7790',
      boxes: [['/txn/sales-order', 'Item code 1', 'label']],
    }),
    C(
      'wp-u3.order-tag-first',
      'T07',
      'mutation',
      "U248, TR_SALE_ORD.cs:7490-7690, :9208-9215, :9262: the grid's first cell is TagNo; Enter on a stock tag fills item, design, size, pieces and weights from the tag, and the save writes SL_ORD_DETL.TAG_NO and VCH_SRNO",
      async (ctx) => {
        const { tag, serial } = await seedApprovalTag(ctx, 'U3O');
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "BAR_DETL" SET "DESIGN_NO"='D248',"ITM_SIZE"='7',"ITM_RATE"=6100,"EMP_ISU"='N' WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          ctx.tenantId,
          tag,
        );
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        const headers = await editor(page).locator('table.grid thead th').allInnerTexts();
        await pickCustomer(page, PARTIES.local.code);
        const tagBox = page.getByLabel('Tag item 1', { exact: true });
        await tagBox.fill(tag);
        await tagBox.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
        const scan = page.waitForResponse(
          (r) => new URL(r.url()).pathname === '/api/sales/tag-scan',
        );
        await tagBox.press('Enter');
        assert.equal((await scan).status(), 200);
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="Gross weight item 1"]')?.value === '10.5',
        );
        const cells = {
          item: await page.getByLabel('Item code 1', { exact: true }).inputValue(),
          design: await page.getByLabel('Design item 1', { exact: true }).inputValue(),
          size: await page.getByLabel('Size item 1', { exact: true }).inputValue(),
          pcs: await page.getByLabel('Pieces item 1', { exact: true }).inputValue(),
          gross: await page.getByLabel('Gross weight item 1', { exact: true }).inputValue(),
          net: await page.getByLabel('Net weight item 1', { exact: true }).inputValue(),
          rate: await page.getByLabel('Rate item 1', { exact: true }).inputValue(),
        };
        await ctx.shot(page, 'sales-order-tag-first');
        assert.deepEqual(headers.slice(0, 4), ['Sr', 'TagNo', 'ItCode', 'Design']);
        assert.deepEqual(cells, {
          item: ITEMS.gold.code,
          design: 'D248',
          size: '7',
          pcs: '1',
          gross: '10.5',
          net: '10',
          rate: '6100',
        });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT "TAG_NO" tag,"VCH_SRNO"::float srno,"DESIGN_NO" design,"ITM_GWT"::float gwt
             FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row, { tag, srno: serial, design: 'D248', gwt: 10.5 });
        return {
          observation: `columns ${headers.slice(0, 4).join(' > ')}; tag ${tag} filled ${JSON.stringify(cells)}; saved ${vchNo} ${JSON.stringify(row)}`,
          expected: { firstColumn: 'TagNo', tag, vchSrno: serial },
          database: { row },
          downstream: { saved: vchNo },
        };
      },
    ),
    C(
      'sor-239.tagged-order-delete',
      'T09',
      'mutation',
      'SOR-239, SOR-051, SOR-050, TR_SALE_ORD.cs:9680-9694: with the default setting (the tag is not reserved) an order holding a tag is deleted; the tag keeps its counter and is not held, and item and pieces of its row are read only (:5646-5649)',
      async (ctx) => {
        const { tag, serial } = await seedApprovalTag(ctx, 'S239');
        // The desktop writes 'N' on every tag, and its tag query (`B.EMP_ISU <> 'Y'`, :7496) leaves out a NULL.
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "BAR_DETL" SET "EMP_ISU"='N' WHERE tenant_id=$1 AND "TAG_NO"=$2 AND "VCH_SRNO"=$3`,
          ctx.tenantId,
          tag,
          serial,
        );
        const { page } = await ctx.session();
        await openOrder(page);
        await pickCustomer(page, PARTIES.local.code);
        const tagBox = page.getByLabel('Tag item 1', { exact: true });
        await tagBox.fill(tag);
        await tagBox.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
        await tagBox.press('Enter');
        await page.waitForFunction(
          () => !!document.querySelector('input[aria-label="Item code 1"]')?.value,
        );
        const locked = [
          await page.getByLabel('Item code 1', { exact: true }).getAttribute('readonly'),
          await page.getByLabel('Pieces item 1', { exact: true }).getAttribute('readonly'),
        ].map((value) => value !== null);
        const barcode = () =>
          ctx.rows(
            `SELECT btrim(coalesce("TBL_CODE"::text,'')) tbl,btrim(coalesce("ORD_NO"::text,'')) ord,btrim(coalesce("EMP_ISU"::text,'')) isu
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2 AND "VCH_SRNO"=$3`,
            tag,
            serial,
          );
        const before = await barcode();
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        await loadOrder(page, vchNo);
        const deleted = await deleteLoaded(page, vchNo);
        assert.equal(deleted.status(), 200, await deleted.text());
        const [left] = await ctx.rows(
          `SELECT (SELECT count(*)::int FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2) orders,
                  (SELECT count(*)::int FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2) lines`,
          vchNo,
        );
        const after = await barcode();
        assert.deepEqual(locked, [true, true]);
        assert.deepEqual(left, { orders: 0, lines: 0 });
        assert.deepEqual(after, before);
        return {
          observation: `order ${vchNo} with tag ${tag} deleted; tag ${JSON.stringify(after[0])}`,
          expected: { deleted: 200, tag: before[0] },
          database: { left, tag: after[0] },
          downstream: { tagUnchanged: true },
        };
      },
    ),
    C(
      'sor-066.typed-amounts',
      'T07',
      'mutation',
      'SOR-066, SOR-074, SOR-124, SOR-258, TR_SALE_ORD.cs:6680-6728, :6886-6967, :7012-7097: net 10 with ItAmt 60,000 gives the rate 6,000; TotAmt 62,300 leaves 2,300 labour; Tax% 3 is inside it, 62,300 / 103 x 100 = 60,485 NetAmt and 485 labour; the saved order prints by itself and reopens the same',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        await pickCustomer(page, PARTIES.local.code);
        const cell = (name) => page.getByLabel(`${name} item 1`, { exact: true });
        const pieces = await cell('Pieces').inputValue();
        const item = page.getByLabel('Item code 1', { exact: true });
        await item.fill(ITEMS.gold.code);
        await item.press('Escape');
        for (const [name, value] of [
          ['Gross weight', '10'],
          ['Item amount', '60000'],
          ['Total amount', '62300'],
          ['Tax percent', '3'],
        ]) {
          await cell(name).fill(value);
          await cell(name).blur();
        }
        const read = async () => ({
          net: Number(await cell('Net weight').inputValue()),
          rate: Number(await cell('Rate').inputValue()),
          metal: Number(await cell('Item amount').inputValue()),
          labour: Number(await cell('Labour amount').inputValue()),
          total: Number(await cell('Total amount').inputValue()),
          tax: Number(await cell('Tax percent').inputValue()),
          lineNet: (await cell('Net amount').innerText()).trim(),
        });
        const expected = {
          net: 10,
          rate: 6000,
          metal: 60000,
          labour: 485,
          total: 62300,
          tax: 3,
          lineNet: '60,485.00',
        };
        const typed = await read();
        assert.equal(pieces, '1', 'a new row opens with 1 piece (:5541)');
        assert.deepEqual(typed, expected);
        const response = await save(page, 'Save', { keepMenu: true });
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        // U322: the Print Menu for the saved order (TR_SALE_ORD.cs:9640, :9794); View opens its print.
        await ctx.shot(page, 'sales-order-print-menu');
        const [print] = await Promise.all([
          page.context().waitForEvent('page'),
          printMenu(page).getByRole('button', { name: 'View', exact: true }).click(),
        ]);
        await print.getByText(vchNo, { exact: false }).first().waitFor();
        await print.close();
        await cursorInNumber(page); // CLEAR_DATA, :8521
        const [row] = await ctx.rows(
          `SELECT "ITM_PCS"::float pcs,"ITM_RATE"::float rate,"ITM_AMT"::float metal,"LBR_AMT"::float labour,"TOT_AMT"::float total,
                  "TAX_PRC"::float tax,"NET_AMT"::float net FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row, {
          pcs: 1,
          rate: 6000,
          metal: 60000,
          labour: 485,
          total: 62300,
          tax: 3,
          net: 60485,
        });
        await loadOrder(page, vchNo);
        const reopened = await read();
        assert.deepEqual(reopened, expected);
        return {
          observation: `order ${vchNo}: ${JSON.stringify(typed)}; printed after the save; reopened the same`,
          expected,
          database: { row },
          downstream: { reopened },
        };
      },
    ),
    C(
      'sor-132.stones-reach-the-row',
      'T07',
      'mutation',
      'SOR-061, SOR-083, SOR-128 to SOR-133, TR_SALE_ORD.cs:5086-5166, :7841-7899: Enter on GrWt opens the stones; 2.5 at Con% 0.2 is 0.5 g and 2.5 x 400 + 10 pcs x 5 = 1,050; the row gets LsWt 0.5, NetWt 9.5 and OthAmt 1,050, so 9.5 x 6,000 + 1,050 = 58,050',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        await pickCustomer(page, PARTIES.local.code);
        const cell = (name) => page.getByLabel(`${name} item 1`, { exact: true });
        const item = page.getByLabel('Item code 1', { exact: true });
        await item.fill(ITEMS.gold.code);
        await item.press('Escape');
        await cell('Rate').fill('6000');
        await cell('Gross weight').fill('10');
        await cell('Gross weight').press('Enter');
        const landed = await page.evaluate(() =>
          document.activeElement?.getAttribute('aria-label'),
        );
        const panel = page.locator('#sales-order-stones-0');
        const stone = (name) => panel.getByLabel(`${name} row 1`, { exact: true });
        const columns = (await panel.locator('table thead th').allInnerTexts())
          .map((text) => text.trim())
          .filter(Boolean);
        await stone('ItCode').fill(ITEMS.silver.code);
        await stone('ItCode').press('Escape');
        await stoneItemName(ctx, page, ITEMS.silver.code);
        for (const [name, value] of [
          ['Pcs', '10'],
          ['Weight', '2.5'],
          ['Con%', '0.2'],
          ['Rate', '400'],
          ['LbrRate', '5'],
        ]) {
          await stone(name).fill(value);
          await stone(name).blur();
        }
        const shown = {
          stoneAmount: Number(await stone('ItAmt').inputValue()),
          stoneNet: Number(await stone('NetAmt').inputValue()),
          less: Number(await cell('Less weight').inputValue()),
          net: Number(await cell('Net weight').inputValue()),
          other: Number(await cell('Other amount').inputValue()),
          metal: Number(await cell('Item amount').inputValue()),
          lineNet: (await cell('Net amount').innerText()).trim(),
        };
        await ctx.shot(page, 'sales-order-stones');
        assert.equal(landed, 'ItCode row 1');
        assert.ok(!columns.some((name) => /^Kr|DmColor|ConWt/.test(name)), columns.join(' '));
        assert.deepEqual(shown, {
          stoneAmount: 1000,
          stoneNet: 1050,
          less: 0.5,
          net: 9.5,
          other: 1050,
          metal: 57000,
          lineNet: '58,050.00',
        });
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT d."ITM_OTH_WT"::float less,d."ITM_NWT"::float net,d."OTH_AMT"::float other,d."NET_AMT"::float total,
                  i."IT_CON_WT"::float con,i."IT_NET_AMT"::float stone
             FROM "SL_ORD_DETL" d JOIN "SL_ORD_IDTL" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."CO_BOOK"=d."CO_BOOK" AND i."VCH_NO"=d."VCH_NO" AND i."SR_NO"=d."SR_NO"
            WHERE d.tenant_id=$1 AND d."CO_BOOK"='${BOOK}' AND d."VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(row, {
          less: 0.5,
          net: 9.5,
          other: 1050,
          total: 58050,
          con: 0.5,
          stone: 1050,
        });
        return {
          observation: `stone columns ${columns.join(' ')}; row ${JSON.stringify(shown)}; saved ${JSON.stringify(row)}`,
          expected: { net: 9.5, other: 1050, total: 58050 },
          database: { row },
          downstream: { saved: vchNo },
        };
      },
    ),
    C(
      'sor-155.rate-cut-advance-without-item',
      'T07',
      'mutation',
      'SOR-155, SOR-156, SOR-158, SOR-176, SOR-021, TR_SALE_ORD.cs:10911-10927, :9089, :11334-11362: an advance of 5,000 with no item turned into fine at 6,000 is 0.833 g; Panding stays blank, the closing balance moves with the advance, and the typed fine 0.835 is saved and reopens',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOrder(page);
        await pickCustomer(page, PARTIES.local.code);
        const closing = page.getByLabel('Closing balance', { exact: true });
        await closing.waitFor();
        // Neither an item nor an advance: no order is written (:9089).
        const empty = await trySave(page);
        assert.equal(empty.response, null);
        await page.getByText('Enter at least one item line', { exact: true }).waitFor();
        const signed = async () => {
          const [amount, side] = (await closing.innerText()).split(':').map((part) => part.trim());
          return (Number(amount.replace(/,/g, '')) || 0) * (side?.startsWith('Dr') ? -1 : 1);
        };
        const opening = await signed();
        await page.getByLabel('Upi / Cash Amt', { exact: true }).fill('5000');
        const moved = Math.round(((await signed()) - opening) * 100) / 100;
        const rate = page.getByLabel('Tot Adv Rate', { exact: true });
        const fine = page.locator('#sales-order-ratecut-fine');
        await rate.fill('6000');
        await rate.press('Enter');
        const worked = await fine.inputValue();
        const pending = (await page.getByLabel('Panding Amt', { exact: true }).innerText()).trim();
        await fine.fill('0.835');
        await ctx.shot(page, 'sales-order-rate-cut');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "ADV_AMT"::float adv,"RCUT_AMT"::float cut,"RCUT_RATE"::float rate,"RCUT_FINE"::float fine,
                  (SELECT count(*)::int FROM "SL_ORD_DETL" d WHERE d.tenant_id=h.tenant_id AND d."CO_BOOK"=h."CO_BOOK" AND d."VCH_NO"=h."VCH_NO") lines
             FROM "SL_ORD_DATA" h WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        await loadOrder(page, vchNo);
        const reopened = [Number(await rate.inputValue()), Number(await fine.inputValue())];
        assert.deepEqual(
          { moved, worked, pending, h, reopened },
          {
            moved: 5000,
            worked: '0.833',
            pending: '',
            // A rate cut files the advance as RCUT_AMT (:9124-9133).
            h: { adv: 0, cut: 5000, rate: 6000, fine: 0.835, lines: 0 },
            reopened: [6000, 0.835],
          },
        );
        return {
          observation: `order ${vchNo}: fine ${worked}, then ${h.fine} typed; closing balance moved ${moved}`,
          expected: { fine: '0.833', advance: 5000 },
          database: { header: h },
          downstream: { reopened },
        };
      },
    ),
    C(
      'sor-033.column-setup-and-keys',
      'T17',
      'mutation',
      'SOR-033, SOR-078, SOR-080, SOR-065, SOR-100, SOR-094, SOR-146, SOR-028, SOR-026: the SALE_ORDER column setup hides and names the columns (:5444-5460); F1 on ItRate and on the old-metal Rate brings the day rate for a gram (:7374-7394, :4065-4084); Enter on a UPI amount adds a row (:3925-3942); the cheque account lists its groups (:10930-10966); the delivery date takes dd/MM/yyyy (:11388-11406); Enter in the description goes to Save (:10547-10557); a row is removed after the question (:7235-7291)',
      async (ctx) => {
        const exec = (sql, ...values) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...values);
        const today = businessToday();
        const savedSetup = await ctx.rows(
          `SELECT "COL_NAME" name FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='SALE_ORDER'`,
        );
        assert.deepEqual(savedSetup, [], 'the test company has no Sales Order column setup');
        await exec(
          `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO")
           VALUES($1,'01','SALE_ORDER','RtFix','RtFix','N'),($1,'01','SALE_ORDER','DelDate','DelDate','N'),($1,'01','SALE_ORDER','LbrAmt','Making','Y')`,
        );
        await exec(
          `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE") VALUES($1,'01','01',$2::date,91,$3,61234)`,
          today,
          ITEMS.gold.group,
        );
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          const messages = [];
          page.on('dialog', (dialog) => messages.push(dialog.message()));
          await openOrder(page);
          const headers = (await editor(page).locator('table.grid thead th').allInnerTexts()).map(
            (text) => text.trim(),
          );
          await pickCustomer(page, PARTIES.local.code);
          const item = page.getByLabel('Item code 1', { exact: true });
          await item.fill(ITEMS.gold.code);
          await item.press('Escape');
          const rate = page.getByLabel('Rate item 1', { exact: true });
          await rate.press('F1');
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="Rate item 1"]')?.value !== '',
          );
          const dayRate = await rate.inputValue();
          await newRow(page);
          await removeRow(page, 2, editor(page).locator('table.grid').first());
          const rowsLeft = await editor(page)
            .locator('table.grid')
            .first()
            .locator('tbody tr')
            .count();

          await openDetails(page);
          await fillOldMetal(page, 1, { item: ITEMS.gold.code, gross: '2' });
          const oldRate = page.getByLabel('Old metal rate line 1', { exact: true });
          await oldRate.press('F1');
          await page.waitForFunction(
            () =>
              Number(document.querySelector('input[aria-label="Old metal rate line 1"]')?.value) ===
              6123,
          );
          await page.getByLabel('Old metal pcs line 1', { exact: true }).press('Control+d');
          await fillUpi(page, 1, {
            ac: PARTIES.bank.code,
            type: 'GPAY',
            id: upiId('K'),
            amount: '10',
          });
          await page.getByLabel('UPI Amt line 1', { exact: true }).press('Enter');
          await page.getByLabel('UPI AcCode line 2', { exact: true }).waitFor();
          for (const line of [2, 1])
            await page.getByLabel(`UPI Id line ${line}`, { exact: true }).press('Control+d');

          const bank = page.locator('#sales-header-bankAc');
          const [accounts] = await Promise.all([
            page.waitForResponse(
              (r) => new URL(r.url()).pathname === '/api/sales-orders/settlement-accounts',
            ),
            bank.fill(PARTIES.bank.code),
          ]);
          assert.equal(accounts.status(), 200, await accounts.text());
          await bank.fill('');
          await page.locator('#sales-header-deliveryDate').fill('25/12/2026');
          await page.locator('#sales-header-vchDesc').fill('For a wedding');
          await page.locator('#sales-header-vchDesc').press('Enter');
          const onSave = await page.evaluate(() => document.activeElement?.textContent?.trim());
          await ctx.shot(page, 'sales-order-column-setup');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [row] = await ctx.rows(
            `SELECT d."RATE_FIX" fix,d."ORD_DEL_DATE"::date::text line,h."DEL_DATE"::date::text head,
                    (SELECT "VCH_REMARK" FROM "REMARK_DATA" r WHERE r.tenant_id=h.tenant_id AND r."CO_BOOK"=h."CO_BOOK" AND r."VCH_NO"=h."VCH_NO") remark
               FROM "SL_ORD_DATA" h JOIN "SL_ORD_DETL" d ON d.tenant_id=h.tenant_id AND d."CO_BOOK"=h."CO_BOOK" AND d."VCH_NO"=h."VCH_NO"
              WHERE h.tenant_id=$1 AND h."CO_BOOK"='${BOOK}' AND h."VCH_NO"=$2`,
            vchNo,
          );
          assert.ok(!headers.includes('RtFix') && !headers.includes('DelDate'), headers.join(' '));
          assert.ok(headers.includes('Making'), headers.join(' '));
          assert.equal(Number(dayRate), 6123);
          assert.equal(rowsLeft, 1);
          assert.equal(onSave, 'Save');
          assert.ok(messages.includes('This Row Record will Removed permantley ?'));
          assert.ok(messages.includes('Record is Deleted....'));
          assert.deepEqual(row, {
            fix: 'Y',
            line: '2026-12-25',
            head: '2026-12-25',
            remark: 'For a wedding',
          });
          return {
            observation: `columns ${headers.join(' ')}; day rate ${dayRate}; saved ${JSON.stringify(row)}`,
            expected: { hidden: ['RtFix', 'DelDate'], dayRate: 6123, rateFix: 'Y' },
            database: { row },
            downstream: { saved: vchNo },
          };
        } finally {
          await exec(`DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "BOOK_NAME"='SALE_ORDER'`);
          await exec(
            `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "VCH_DATE"=$2::date AND "SR_NO"=91`,
            today,
          );
        }
      },
    ),
    hiddenColumnCase(C, {
      ...{ grid: 'SALE_ORDER', table: 'SL_ORD_DETL', book: BOOK, source: 'TR_SALE_ORD.cs:5451' },
      enter: (page) => enterOrder(page),
      open: loadOrder,
      save,
      again: () => 'Update',
      rewritten: { RATE_FIX: 'Y' }, // a line with a rate, RtFix hidden (TR_SALE_ORD.cs:9235-9245)
      texts: { DESIGN_NO: 'C10D', ITM_SIZE: '12', ITM_COLOR: 'RED' },
    }),
    ...salesOrderOpeningCases({ C, openOrder, createOrder, loadOrder }),
    ...salesOrderC6Cases({ ...SCREEN, seedApprovalTag }),
    ...salesOrderProofCases({ ...SCREEN, createOrder, deleteLoaded, openDetails }),
    ...salesOrderPrintLayoutCases({ C, createOrder, openRecentOrders, listRow, ADVANCE }),
  ],
};
