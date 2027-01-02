import { salesReturnSettlementEnterCases } from './salesReturnSettlementEnter.mjs';
import {
  acceptQuestions,
  collectQuestions,
  grantVoucherDelete,
  readablePinnedRefusal,
} from './pinnedRefusal.mjs';
import { newRow } from './gridRows.mjs';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import { closePrintMenu } from './printMenu.mjs';
import { checkPicture, withTagPicture } from './rowPictureCases.mjs';
import { checkVoucherHelp } from './voucherHelpShared.mjs';
import assert from 'node:assert/strict';
import { rollbackMatrix } from '../faults.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { TENANT } from '../harness.mjs';
import { businessToday, dmy, fiscalYearStart } from '../fixtures/businessClock.mjs';
import { salesScreen as S } from './salesInvoice.mjs';
import { DAY as TAG_DAY, seedApprovalTag } from './approvalHelpers.mjs';
import { mustSet } from './settingsEffects.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { blankGstTypeCase, cancelNumberCase } from './returnFormProofs.mjs';
import { salesReturnFormCases } from './salesReturnForm.mjs';
import { salesReturnKasarCases } from './salesReturnKasar.mjs';
import { salesReturnProofCases } from './salesReturnProofs.mjs';
import { settingsClerkReadCase } from './settingsClerkRead.mjs';

/**
 * Feature: Sales → Sales Return, "New return" form (desktop TR_SALE_RTN, CurBookHelp("SALES RETURNE")). WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 *
 * Expected values come from the desktop rules:
 * - TR_SALE_RTN.cs:4915-4931 prices a returned line by CO_SET.SL_AMT_TYPE, like the sale: 'N' (what seedCompany
 *   provisions) is (net + ghat) × rate, 'G' gross × rate, 'F' fine × rate. Labour is the LType's
 *   weight × LRate; a new row has the company's LType, G (gross) when CO_SET.LBR_TYPE is blank (:3777-3797, :4913).
 * - A return brings metal back IN (MAIN_STOCK '+'), credits the customer and debits sales returns; a cash refund
 *   pays the customer from the book's cash account. Delete reverses everything once.
 * - Return item, labour, line-net and final-total stages are whole-rupee half-even; TAX_ROF independently controls tax.
 */

const BOOK = 'SRT';
/**
 * Measured on the first run: one saved free-standing return changes exactly these tables. The provisioned SRT book has
 * no BOOK_TYPE, so it writes no GST register: Sales_Rtn_GST needs a tax-invoice book (Ac_Tax.cs:191-195, B211/B43).
 * The typed line has no tag, so it becomes a new tag: BAR_DATA and BAR_DETL, and the tag counter in SRNO_MAST (B214).
 */
const RETURN_WRITE_SET = [
  'AC_DATA',
  'BAR_DATA',
  'BAR_DETL',
  'MAIN_STOCK',
  'ROJ_MEL_DATA',
  'SL_DATA',
  'SL_DETL_RTN',
  'TEMP_BOOK_DATA',
];
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

// Returned line R: GLD22 gross 10.25, net 10, touch 91.6, rate 6123.45, LRate 237.5, LType G (blank LBR_TYPE)
//   TR_SALE_RTN prices on CO_SET.SL_AMT_TYPE (N: net + ghat, TR_SALE_RTN.cs:4914-4931) and rounds each line
//   amount to whole rupees with Math.Round(x, 0), which is banker's rounding, whatever the rounding settings:
//   metal  = round(10 × 6,123.45 = 61,234.5) = 61,234   (:4955)
//   labour = round(10.25 × 237.5 = 2,434.375) = 2,434   (a new row is LType G, on the gross weight, :3777-3797, :4913-4914)
//   net 63,668; tax = round(63,668 × 3%, TAX_ROF) = 1,910.04 (:16402; a blank TAX_ROF keeps the web's 2dp)
//   total = round(63,668 + 1,910.04, 0) = 65,578 (:16405, always whole rupees on a return)
const LINE_R = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '10.25',
  net: '10',
  touch: '91.6',
  rate: '6123.45',
  making: '237.5',
};
const LINE_SV = {
  item: ITEMS.silver.code,
  pcs: '2',
  gross: '50.4',
  net: '50',
  touch: '92.5',
  rate: '85.5',
};
const EXPECT_R = { metal: 61234, labour: 2434, net: 63668, tax: 1910.04, total: 65578 };
// Line X, the Win(2) scenario (WIN2-BATCH-3 B211, B214, G202): 1 pc, 2 g at 6,000 with 450 making per gram:
//   metal round(2 x 6,000) = 12,000 (:4955), making round(2 x 450) = 900 (:4985), net 12,900; with GST 3% on a
//   tax-invoice book tax round(12,900 x 3%, 2) = 387 (:16402) and total round(13,287, 0) = 13,287 (:16405).
const LINE_X = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '2',
  net: '2',
  rate: '6000',
  making: '450',
};

// G202, the Win(2) exchange 046/00002: 1 pc 4 g handed out at 1,500 (ItAmt round(4 x 1,500) = 6,000, :6813) with
// LbrAmt 450 typed (its rate given back, :7104-7144): NetAmt 6,450 (Ac Dr Amt); line X taken back 12,900 (Ac Cr Amt);
// BILL_TOTAL: Payment 12,900 - 6,450 = 6,450 with no tax on a plain book (:16381-16405).
const GIVEN_W = { item: ITEMS.gold.code, pcs: '1', gross: '4', rate: '1500', labourAmount: '450' };
// The customer pays: 4 g at 5,000 = 20,000 given, 12,900 back, Received 7,100 (column 4, no tax, :16387-16391).
const GIVEN_DEAR = { item: ITEMS.gold.code, pcs: '1', gross: '4', rate: '5000' };
/** A cell of the items-given grid (components/SaleReturnIssuedGrid.tsx), by its desktop column name. */
/** The grid of the items given (MSG). */
const givenGrid = (page) =>
  page.locator('table.grid', { has: page.getByLabel('TagNo given row 1', { exact: true }) });
const given = (page, label, row = 0) =>
  page.getByLabel(`${label} given row ${row + 1}`, { exact: true });
async function fillGiven(page, row, line) {
  await given(page, 'ItCode', row).fill(line.item);
  await given(page, 'ItCode', row).press('Escape');
  for (const [label, value] of [
    ['Pcs', line.pcs],
    ['GrWt', line.gross],
    ['ItRate', line.rate],
    ['LbrAmt', line.labourAmount],
  ])
    if (value !== undefined) await given(page, label, row).fill(value);
}
/** The part of LEDR_KEY after the voucher's own key: the leg's role and, for a line leg, STR(SR_NO). */
const legKey = `substr("LEDR_KEY",length(coalesce("CO_CODE",'')||coalesce("LC_CODE",'')||coalesce("CO_YEAR",'')||coalesce("CO_BOOK",'')||coalesce("VCH_NO",''))+1)`;

const field = (page, label) =>
  page
    .locator('.field')
    .filter({
      has: page.locator('label', { hasText: new RegExp(`^${label.replace(/[()]/g, '\\$&')}$`) }),
    })
    .locator('input,select')
    .first();
/** The "Receive Item" grid (components/SaleReturnReceivedGrid.tsx) and a cell of it by the desktop's column name. */
const grid = (page) => page.getByRole('table', { name: 'Receive Item', exact: true });
const cell = (page, row, label) =>
  grid(page).getByLabel(`${label} row ${row + 1}`, { exact: true });

async function openReturn(page) {
  await page.goto('/txn/sale-return');
  await page.getByRole('heading', { name: 'Sales Return', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'the provisioned SALES RETURNE book is selected');
  return book;
}
/** The totals grid's tax row: a tax picked by name from the TAX_MAST list (TR_SALE_RTN.cs:16195-16256). */
async function pickTax(page, name) {
  await page.getByRole('combobox', { name: 'Tax', exact: true }).selectOption({ label: name });
}
async function pickParty(page, code) {
  const input = page.getByPlaceholder('search accounts… (F1)').first();
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}
async function fillLine(page, row, line) {
  await cell(page, row, 'Item').fill(line.item);
  await cell(page, row, 'Item').press('Escape');
  for (const [label, value] of [
    ['Pcs', line.pcs],
    ['GrWt', line.gross],
    ['NetWt', line.net],
    ['Touch', line.touch],
    ['Rate', line.rate],
    ['LRate', line.making],
  ])
    if (value !== undefined) await cell(page, row, label).fill(value);
}
/** Saves and leaves the Print Menu by Exit: the form is out of reach until it closes (O2). `keepMenu`: the case uses the menu. */
async function saveReturn(page, { keepMenu = false } = {}) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/sales-returns' && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}
async function createReturn(
  ctx,
  page,
  // The provisioned SRT book opens with no tax (B211); these cases take the GST row from the list, as the operator does.
  { party = PARTIES.local.code, lines = [LINE_R], cash, tax = 'GST 3%', keepMenu } = {},
) {
  await openReturn(page);
  await pickParty(page, party);
  if (tax) await pickTax(page, tax);
  for (const [i, line] of lines.entries()) {
    if (i) await newRow(page, grid(page));
    await fillLine(page, i, line);
  }
  if (cash) await field(page, 'Cash Amt').fill(cash);
  const response = await saveReturn(page, { keepMenu });
  assert.equal(response.status(), 201, await response.text());
  const vchNo = String((await response.json()).vchNo).padStart(5, '0');
  const banner = page.getByText(`Return saved — Voucher #${Number(vchNo)}`, { exact: false });
  await banner.waitFor();
  // U256: the desktop shows no amount banner after a save (Print Menu only), so no "credited / received ... customer".
  assert.doesNotMatch(await banner.innerText(), /customer|credited|received/);
  return vchNo;
}
/** Load a saved return into the New return form (WP-27: Open Vch No + Open). */
async function openSaved(page, vchNo) {
  await fillVoucherNo(page, vchNo, 'Vch No');
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === `/api/sales-returns/${vchNo}` &&
        r.request().method() === 'GET',
    ),
    page.getByRole('button', { name: 'Open', exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  await page.getByText(`Editing return #${Number(vchNo)}`, { exact: false }).waitFor();
}
/** A sale through the Sales screen, to return against. */
async function sellOne(page) {
  await S.openSales(page);
  await S.pickParty(page, PARTIES.local.code);
  await S.fillLine(page, 0, S.LINE_A);
  const response = await S.save(page);
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}

const header = (ctx, v) =>
  ctx.rows(
    // B04: a return keeps its value in RTN_NET_AMT / RTN_TOT_AMT (TR_SALE_RTN.cs:12707, :12789).
    `SELECT "VCH_NO","AC_CODE","RTN_NET_AMT"::float net,"TAX_AMT"::float tax,"IGST_TAX"::float igst,"CGST_TAX"::float cgst,"RTN_TOT_AMT"::float tot,
            "NET_AMT"::float sale_net,"TOT_AMT"::float sale_tot,"RTN_CASH_AMT"::float rtn_cash,"RTN_BILL_OS"::float rtn_os
       FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    v,
  );
const lines = (ctx, v) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"IT_CODE" it,"ITM_NWT"::float nwt,"ITM_AMT"::float amt,"LBR_AMT"::float lbr,"NET_AMT"::float net
       FROM "SL_DETL_RTN" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    v,
  );
const ledger = (ctx, v) =>
  ctx.rows(
    `SELECT "AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    v,
  );
const stock = (ctx, v) =>
  ctx.rows(
    `SELECT "IT_CODE" it,"ITM_SIGN" sign,"ITM_NWT"::float nwt FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "IT_CODE"`,
    v,
  );
const counts = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(*) FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int sl,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ac,
              (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int stk`,
    )
  )[0];
/**
 * Every SaleReturn_Ledr leg is a pair (Ac_Ledr.cs:1321-1396, B43), so a return balances exactly; the bill total's
 * whole-rupee rounding stays in the party's account (ROF_AMT 0, TR_SALE_RTN.cs:12538; owner decision 1B).
 */
const balanced = (rows) => {
  const dr = rows.reduce((s, r) => s + r.dr, 0);
  const cr = rows.reduce((s, r) => s + r.cr, 0);
  return dr > 0 && Math.abs(dr - cr) <= 0.005;
};
const credit = (rows, ac) =>
  Math.round(rows.filter((r) => r.ac === ac).reduce((s, r) => s + r.cr - r.dr, 0) * 100) / 100;

const C = (id, group, kind, source, run, extra = {}) => ({
  id: `sales-return.${id}`,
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

const SCREEN = {
  ...{ C, BOOK, LINE_R, LINE_X, cell, given, openReturn, openSaved, pickParty, fillLine },
  ...{ saveReturn, createReturn, fillGiven, field },
};

/** The screen's own steps, for changedStock.mjs (E9). */
export const salesReturnSetup = Object.freeze({
  openReturn,
  pickParty,
  fillLine,
  openSaved,
  createReturn,
  LINE_R,
  EXPECT_R,
});

export const salesReturn = {
  feature: 'sales-return',
  title: 'Sales → Sales Return, New return (TR_SALE_RTN)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/sale-return/page.tsx',
    'web/apps/web/test/features/modules/salesReturnSettlementEnter.mjs',
    'web/apps/web/lib/noRateQuestion.ts',
    'web/apps/api/src/modules/sales/salesReturn.ts',
    'web/apps/api/src/modules/sales/saleReturnHeaderAmounts.ts',
    'web/apps/api/src/modules/sales/saleReturnBill.ts',
    'web/apps/web/components/SaleReturnPrintMenu.tsx',
    'web/apps/api/src/modules/sales/saleReturnSaveChecks.ts',
    'web/apps/api/src/modules/sales/saleReturnReopen.ts',
    'web/apps/api/src/routes/saleReturnVoucher.ts',
    'web/apps/api/src/modules/sales/saleReturnTax.ts',
    'web/apps/api/src/modules/sales/saleReturnTags.ts',
    'web/apps/api/src/modules/stock/tagOpeningNumbers.ts',
    'web/apps/web/components/SaleTaxField.tsx',
    'web/apps/web/lib/saleReturnReceived.ts',
    'web/apps/web/lib/saleReturnStones.ts',
    'web/apps/web/lib/saleReturnBills.ts',
    'web/apps/web/lib/gridColumnSetup.ts',
    'web/apps/web/components/SaleReturnReceivedGrid.tsx',
    'web/apps/web/components/SaleReturnTenders.tsx',
    'web/apps/web/components/SaleStoneGrid.tsx',
    'web/packages/core/src/saleReturnGrid.ts',
    'web/apps/api/src/modules/sales/saleReturnReceived.ts',
    'web/apps/api/src/modules/sales/saleReturnReceivedChecks.ts',
    'web/apps/api/src/modules/sales/saleReturnStones.ts',
    'web/apps/api/src/modules/sales/saleReturnHelps.ts',
    'web/apps/api/src/modules/shared/voucherRemark.ts',
    'web/apps/api/src/modules/sales/saleReturnPosting.ts',
    'web/apps/api/src/modules/sales/saleReturnIssued.ts',
    'web/apps/api/src/modules/sales/saleReturnLabour.ts',
    'web/apps/web/lib/saleReturnIssued.ts',
    'web/apps/web/components/SaleReturnIssuedGrid.tsx',
    'web/apps/web/components/SaleReturnSettlementGrid.tsx',
    'web/packages/core/src/saleReturnTotals.ts',
    'web/packages/core/src/saleReturnLineDiscount.ts',
    'web/apps/web/lib/salesReturnCalculation.ts',
    'web/apps/api/src/modules/sales/saleReturnPrint.ts',
    'web/apps/web/test/features/modules/salesReturn.mjs',
    'web/apps/web/test/features/modules/returnFormProofs.mjs',
    'web/apps/web/test/features/modules/salesReturnProofs.mjs',
    'web/apps/web/test/features/faults.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    SL_AMT_TYPE: 'N (seedCompany)',
    TAX_ROF: 'blank → 2dp web fallback',
    RETURN_AMOUNTS: 'whole-rupee half-even regardless of TOT_AMT_ROF',
  },
  cases: [
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Sales Return' },
      ...{ open: openReturn, grant: ['Sales', 'Sales Return'] },
    }),
    cancelNumberCase(C, {
      ...{ source: 'TR_SALE_RTN.cs:15115-15123, :9980-9991', open: openReturn, label: 'Vch No' },
      ...{ table: 'SL_DATA', book: BOOK },
    }),
    blankGstTypeCase(C, {
      ...{ source: 'TR_SALE_RTN.cs:15589', create: createReturn, reopen: openSaved },
      ...{ table: 'SL_DATA', book: BOOK },
    }),
    C(
      'b38.next-voucher-number',
      'T01',
      'mutation',
      'B38: CLEAR_DATA writes the book next number into tVchNo (TR_SALE_RTN.cs:9955-9990): Vch No holds it as its value on open and right after a save, at 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const nextNo = async () => {
          const [row] = await ctx.rows(
            `SELECT coalesce(max("VCH_NO"::int),0)+1 n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
          );
          return String(row.n).padStart(5, '0');
        };
        await openReturn(page);
        const box = page.getByLabel('Vch No', { exact: true });
        const before = await nextNo();
        for (let i = 0; i < 60 && (await box.inputValue()) !== before; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), before, 'Voucher No holds the next number on open');
        assert.equal(await box.getAttribute('placeholder'), null, 'a value, not a grey hint');
        await pickParty(page, PARTIES.local.code);
        await pickTax(page, 'GST 3%');
        await fillLine(page, 0, LINE_R);
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const saved = String((await response.json()).vchNo).padStart(5, '0');
        assert.equal(saved, before, 'the save took the number the box showed');
        const after = await nextNo();
        assert.notEqual(after, before);
        for (let i = 0; i < 60 && (await box.inputValue()) !== after; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), after, 'Vch No holds the next number after the save');
        await ctx.shot(page, 'next-number');
        return {
          observation: `Voucher No showed ${before}, then the next number after the save`,
          expected: 'the next number as the box value',
          database: { saved: before },
          downstream: { next: before },
        };
      },
    ),
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'CurBookHelp("SALES RETURNE"): only Sales Return books; New and Saved modes; B211: a book that is not a tax invoice opens with no tax (TR_SALE_RTN.cs:10017-10031)',
      async (ctx) => {
        const { page } = await ctx.session();
        const book = await openReturn(page);
        const offered = (await book.locator('option').allTextContents()).filter((t) =>
          t.includes('—'),
        );
        assert.deepEqual(offered, ['SRT — Sales Return']);
        await page.getByRole('button', { name: 'New return', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Saved returns', exact: true }).waitFor();
        await page.waitForTimeout(500);
        assert.equal(await field(page, 'Tax').inputValue(), '');
        assert.equal(await field(page, 'Tax %').inputValue(), '0');
        return {
          observation: `books ${JSON.stringify(offered)}; New/Saved modes; no tax on the plain book`,
          expected: { offered: ['SRT — Sales Return'] },
        };
      },
    ),

    C(
      'entry.opened-from-a-bill',
      'T01',
      'read-only',
      'SAL-150: opened from a bill (TR_SALE.cs:6493-6499) the return has the party of the bill and starts at the bill number (TR_SALE_RTN.cs:15140-15155); opened again it is blank',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        // The hand-over of lib/saleReturnParty.ts; fx14.picture-and-second-forms of Sales presses the bill's own key.
        await page.evaluate(
          (party) => sessionStorage.setItem('sale-return-party', JSON.stringify(party)),
          { acCode: PARTIES.local.code, acName: PARTIES.local.name },
        );
        await openReturn(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        for (let i = 0; i < 50 && !(await party.inputValue()); i++) await page.waitForTimeout(100);
        assert.equal(await party.inputValue(), PARTIES.local.code);
        const at = () => page.evaluate(() => document.activeElement?.ariaLabel ?? '');
        for (let i = 0; i < 50 && (await at()) !== 'Orig Bill No'; i++)
          await page.waitForTimeout(100);
        const focused = await at();
        assert.equal(focused, 'Orig Bill No', 'the cursor is on the bill number');
        await openReturn(page);
        assert.equal(await party.inputValue(), '', 'the hand-over is used once');
        return {
          observation: `party ${PARTIES.local.code}, cursor on ${focused}; blank the next time`,
          expected: { party: PARTIES.local.code },
        };
      },
    ),
    C(
      'tax.plain-book-tax-free',
      'T02',
      'mutation',
      'B211: a book that is not a tax invoice opens with no tax row (CLEAR_DATA presets it only for FormBookType "T", TR_SALE_RTN.cs:10017-10031), so 2 g at 6,000 with 450 making saves 12,900 with no GST, no TAX_DATA and no tax leg',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_X);
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        const [register] = await ctx.rows(
          `SELECT count(*)::int n FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const g = await ledger(ctx, vchNo);
        assert.deepEqual([h.net, h.tax, h.tot, register.n], [12900, 0, 12900, 0]);
        assert.equal(credit(g, PARTIES.local.code), 12900, 'customer credited 12,900');
        assert(!g.some((r) => r.ac === 'GST'), `no tax leg: ${JSON.stringify(g)}`);
        return {
          observation: `voucher ${vchNo}: net ${h.net}, tax ${h.tax}, total ${h.tot}, ${register.n} TAX_DATA rows`,
          expected: { net: 12900, tax: 0, total: 12900, taxRows: 0 },
          database: { header: h, ledger: g },
          downstream: { customerCredit: credit(g, PARTIES.local.code) },
        };
      },
      { expected: { net: 12900, tax: 0, total: 12900, taxRows: 0 } },
    ),

    C(
      'tax.tax-invoice-book-gst',
      'T02',
      'mutation',
      'B211: on a tax-invoice book (BOOK_TYPE T, the desktop Credit Note book) a new return opens with GST code 10 (TR_SALE_RTN.cs:10017-10031) and the same line saves tax 387, total 13,287 and two Sales_Rtn_GST rows carrying RTN_NET_AMT 12,900 and RTN_TOT_AMT 13,287 (Ac_Tax.cs:191-195)',
      async (ctx) => {
        const { page } = await ctx.session();
        const [prior] = await ctx.rows(
          `SELECT "BOOK_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
        );
        const bookType = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
            TENANT,
            value,
          );
        await bookType('T');
        try {
          await openReturn(page);
          for (let i = 0; i < 50 && (await field(page, 'Tax').inputValue()) !== '10'; i++)
            await page.waitForTimeout(100);
          const opened = [
            await field(page, 'Tax').inputValue(),
            await field(page, 'Tax %').inputValue(),
          ];
          assert.deepEqual(opened, ['10', '3']);
          await pickParty(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_X);
          const response = await saveReturn(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await header(ctx, vchNo);
          const register = await ctx.rows(
            `SELECT "TAX_TYPE" type,"TAX_AMT"::float amt,"NET_AMT"::float net,"TOT_AMT"::float tot
               FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          assert.deepEqual([h.net, h.tax, h.tot], [12900, 387, 13287]);
          assert.deepEqual(
            register.map((r) => [r.type.trim(), r.amt, r.net, r.tot]),
            [
              ['SGST', 193.5, 12900, 13287],
              ['CGST', 193.5, 12900, 13287],
            ],
          );
          return {
            observation: `opened with tax ${opened.join(' ')}; voucher ${vchNo}: tax ${h.tax}, total ${h.tot}, ${register.length} TAX_DATA rows`,
            expected: { opened: ['10', '3'], tax: 387, total: 13287, taxRows: 2 },
            database: { header: h, register },
            downstream: { gstRegister: register.length },
          };
        } finally {
          await bookType(prior?.t ?? null);
        }
      },
      { expected: { opened: ['10', '3'], tax: 387, total: 13287, taxRows: 2 } },
    ),

    C(
      'tag.typed-line-new-tag',
      'T07',
      'mutation',
      'B214: a returned item typed without a tag becomes a new tag (NewTagNo, TR_SALE_RTN.cs:4596-4722): PR_CODE + IT_TYPE + the next five-digit serial of its product and tag type, saved with one BAR_DATA and one BAR_DETL row (:13057, :13140) and a tagged MAIN_STOCK row, so Tag Stock lists it at 2.000 g',
      async (ctx) => {
        const { page } = await ctx.session();
        const [item] = await ctx.rows(
          `SELECT coalesce("PR_CODE",'') pr,coalesce("IT_TYPE",'') it,coalesce("TAG_TYPE",'') tt FROM "ITEM_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ITEMS.gold.code,
        );
        const [last] = await ctx.rows(
          `SELECT coalesce(max("TAG_SRNO"),0)::int n FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01'
             AND "LC_CODE"='01' AND coalesce("PR_CODE",'')=$2 AND coalesce("TAG_TYPE",'')=$3`,
          item.pr.trim(),
          item.tt.trim(),
        );
        const expected = `${item.pr.trim()}${item.it.trim()}${String(last.n + 1).padStart(5, '0')}`;
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_X);
        assert.equal(await cell(page, 0, 'Tag').getAttribute('placeholder'), 'new tag');
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [line] = await ctx.rows(
          `SELECT "TAG_NO" tag,"VCH_SRNO"::float id,"TAG_SRNO"::int srno FROM "SL_DETL_RTN"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const bar = await ctx.rows(
          `SELECT "TAG_NO" tag,"ENTRY_TYPE" entry,"ITM_NWT"::float nwt,"VCH_SRNO"::float id FROM "BAR_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const [header] = await ctx.rows(
          `SELECT count(*)::int n FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const [stockRow] = await ctx.rows(
          `SELECT "TAG_NO" tag,"VCH_SRNO"::float id,"ITM_SIGN" sign FROM "MAIN_STOCK"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(line.tag.trim(), expected);
        assert.equal(line.srno, last.n + 1);
        assert.deepEqual(
          bar.map((b) => [b.tag.trim(), b.entry, b.nwt, b.id]),
          [[expected, 'P', 2, line.id]],
        );
        assert.equal(header.n, 1);
        assert.deepEqual(
          [stockRow.tag.trim(), stockRow.id, stockRow.sign],
          [expected, line.id, '+'],
        );
        // The new tag's serial record: TR_SALE_RTN writes none and the desktop's Data Refresh (SrNo Mast Update) adds it;
        // the web's save writes it (owner decision, 2 Jan 2027).
        const serial = await ctx.rows(
          `SELECT trim("VCH_SRNO") v FROM "SRNO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "TAG_NO"=$2`,
          expected,
        );
        assert.ok(
          serial.some((r) => r.v === String(line.id)),
          `SRNO_MAST holds ${expected} under id ${line.id}`,
        );
        const report = await page.request.get(
          `/api/reports/tag-stock?${new URLSearchParams({
            view: 'tag',
            tab: 'stock',
            tagNo: expected,
            fromDate: `${fiscalYearStart()}-04-01`,
            toDate: businessToday(),
          })}`,
        );
        assert.equal(report.status(), 200, await report.text());
        const listed = (await report.json()).rows.filter((r) => r.tagNo === expected);
        assert.deepEqual(
          listed.map((r) => r.netWt),
          [2],
          `Tag Stock lists ${expected} at 2.000 g`,
        );
        return {
          observation: `voucher ${vchNo}: tag ${expected} (serial ${line.srno}), BAR_DETL ${bar.length}, BAR_DATA ${header.n}, Tag Stock net ${listed[0].netWt}`,
          expected: { tag: expected, barDetl: 1, barData: 1, tagStockNet: 2 },
          database: { line, bar, stockRow },
          downstream: { tagStock: listed },
        };
      },
      {
        expected: {
          tag: 'PR_CODE + IT_TYPE + next serial',
          barDetl: 1,
          barData: 1,
          tagStockNet: 2,
        },
      },
    ),

    C(
      'tag.every-line-bar-row',
      'T07',
      'mutation',
      'B214 (WIN2-BATCH-7 C1-20): every line taken back is a BAR_DETL row of its own, the sold tag and the loose N included (TR_SALE_RTN.cs:13895-14229, ENTRY_TYPE P), with a new id per row (:16644) that SL_DETL_RTN and MAIN_STOCK carry too, and BAR_DATA once (:13073); the sold tag is back in Tag Stock under that id',
      async (ctx) => {
        const { page } = await ctx.session();
        const seeded = await seedApprovalTag(ctx, 'SRB');
        await openReturn(page);
        // The bill: the tag and a loose line of the same item (the Win(2) R3 shape).
        const sold = await page.request.post('/api/sales', {
          data: {
            coBook: 'SL',
            acCode: PARTIES.local.code,
            vchDate: businessToday(),
            taxRatePct: 0,
            interState: false,
            lines: [
              {
                itCode: ITEMS.gold.code,
                tagNo: seeded.tag,
                vchSrno: seeded.serial,
                pcs: 1,
                grossWt: 10.5,
                netWt: 10,
                touch: 91.6,
                rate: 6000,
              },
              { itCode: ITEMS.gold.code, pcs: 1, grossWt: 2, netWt: 2, touch: 91.6, rate: 6000 },
            ],
          },
        });
        assert.equal(sold.status(), 201, await sold.text());
        const sale = String((await sold.json()).vchNo).padStart(5, '0');
        await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .nth(1)
          .selectOption('SL');
        await field(page, 'Orig Bill No').fill(sale);
        await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/sales-returns/import'),
          page.getByRole('button', { name: 'Import', exact: true }).click(),
        ]);
        for (
          let i = 0;
          i < 50 &&
          (await cell(page, 1, 'Tag')
            .inputValue()
            .catch(() => '')) !== 'N';
          i++
        )
          await page.waitForTimeout(100);
        assert.deepEqual(
          [await cell(page, 0, 'Tag').inputValue(), await cell(page, 1, 'Tag').inputValue()],
          [seeded.tag, 'N'],
          'the import keeps the sold tag and the loose N',
        );
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const ofReturn = (table, columns, order = '"SR_NO"') =>
          ctx.rows(
            `SELECT ${columns} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY ${order}`,
            vchNo,
          );
        const ids = (rows) => rows.map((r) => [r.tag.trim(), r.id]);
        const bar = await ofReturn(
          'BAR_DETL',
          `"TAG_NO" tag,"ENTRY_TYPE" entry,"INOUT_TYPE" io,"VCH_SRNO"::float id,"ITM_RATE"::float rate`,
        );
        const [header] = await ofReturn('BAR_DATA', 'count(*)::int n', '1');
        const detail = await ofReturn('SL_DETL_RTN', `"TAG_NO" tag,"VCH_SRNO"::float id`);
        const stockRows = await ofReturn(
          'MAIN_STOCK',
          `"TAG_NO" tag,"VCH_SRNO"::float id,"ITM_SIGN" sign`,
          '"ISR_NO"',
        );
        assert.equal(header.n, 1, 'BAR_DATA once');
        assert.deepEqual(
          bar.map((b) => [b.tag.trim(), b.entry, b.io, b.rate]),
          [
            [seeded.tag, 'P', 'I', 0],
            ['N', 'P', 'I', 0],
          ],
        );
        const [tagId, looseId] = bar.map((b) => b.id);
        assert(tagId > 0 && looseId > 0 && tagId !== looseId, `two new ids: ${tagId}, ${looseId}`);
        assert.notEqual(tagId, seeded.serial, 'the sold instance is not reused');
        assert.deepEqual(ids(detail), ids(bar), 'SL_DETL_RTN carries the BAR_DETL ids');
        assert.deepEqual(ids(stockRows), ids(bar), 'MAIN_STOCK carries the BAR_DETL ids');
        assert(stockRows.every((r) => r.sign === '+'));
        const report = await page.request.get(
          `/api/reports/tag-stock?${new URLSearchParams({
            view: 'tag',
            tab: 'stock',
            tagNo: seeded.tag,
            fromDate: `${fiscalYearStart()}-04-01`,
            toDate: businessToday(),
          })}`,
        );
        assert.equal(report.status(), 200, await report.text());
        const listed = (await report.json()).rows.filter((r) => r.tagNo === seeded.tag);
        assert.deepEqual(
          listed.map((r) => r.netWt),
          [10],
          `Tag Stock lists ${seeded.tag} once at 10.000 g`,
        );
        // The tag helps offer the piece once, under the return's id, and never the loose N (TR_WH_SALE.cs:10525).
        const help = async (entity) => {
          const answer = await page.request.get(
            `/api/lookup/${entity}?${new URLSearchParams({ q: ITEMS.gold.code, limit: '200' })}`,
          );
          assert.equal(answer.status(), 200, await answer.text());
          return answer.json();
        };
        const available = await help('available-tags');
        assert.deepEqual(
          available.filter((r) => r.code === seeded.tag).map((r) => Number(r.VCH_SRNO)),
          [tagId],
          'available-tags lists the returned instance only',
        );
        for (const [entity, rows] of [
          ['available-tags', available],
          ['tags', await help('tags')],
        ])
          assert(!rows.some((r) => String(r.code).trim() === 'N'), `${entity} never offers N`);
        return {
          observation: `bill ${sale} imported into return ${vchNo}: BAR_DATA ${header.n}, BAR_DETL ${JSON.stringify(ids(bar))} (sold id ${seeded.serial}), SL_DETL_RTN and MAIN_STOCK the same ids, Tag Stock ${listed.length} row at ${listed[0]?.netWt} g`,
          expected: { barData: 1, barDetl: [seeded.tag, 'N'], sameIds: true, tagStockNet: 10 },
          database: { bar, detail, stockRows },
          downstream: { tagStock: listed },
        };
      },
      {
        expected: {
          barData: 1,
          barDetl: ['the sold tag', 'N'],
          sameIds: 'SL_DETL_RTN, MAIN_STOCK and BAR_DETL',
          tagStockNet: 10,
        },
      },
    ),

    C(
      'exchange.payment',
      'T07',
      'mutation',
      "G202, B43: an exchange is one voucher. Items given (SL_DETL ENTRY_TYPE C, stock out) are netted against the items taken back in the Payment / Received grid (BILL_TOTAL, TR_SALE_RTN.cs:16381-16429); the Win(2) 046/00002 scenario is Payment 6,450 and the desktop rows: SL_DETL 1, SL_DETL_RTN 1, MAIN_STOCK 2, AC_DATA 6 in SaleReturn_Ledr's keys (Ac_Ledr.cs:1324-1376), ROJ_MEL_DATA 2",
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillGiven(page, 0, GIVEN_W);
        // NetWt follows GrWt - OthWt (CommPassTotal :6683) and the row's NetAmt is 6,450.
        assert.equal(await given(page, 'NetWt').inputValue(), '4');
        // U475: the amounts worked out from the rates stand in their cells: 4 g x 1,500 and 4 g x 100.
        await given(page, 'LbrRate').fill('100');
        assert.equal(await given(page, 'ItAmt').inputValue(), '6000.00');
        assert.equal(await given(page, 'LbrAmt').inputValue(), '400.00');
        await given(page, 'LbrAmt').fill(GIVEN_W.labourAmount);
        const net = given(page, 'NetAmt');
        assert.equal(await net.inputValue(), '6450.00');
        // SRT-130: a typed NetAmt is the price asked for and the labour takes the difference, paise too (:6982-7090).
        for (const [typed, labour] of [
          ['6300.5', '300.5'],
          ['6450', '450'],
        ]) {
          await net.fill(typed);
          await net.press('Tab');
          assert.equal(await net.inputValue(), Number(typed).toFixed(2));
          assert.equal(await given(page, 'LbrAmt').inputValue(), labour);
        }
        await fillLine(page, 0, LINE_X);
        const settlement = page.getByTestId('sale-return-settlement');
        await settlement.getByTestId('payment-Net Amt').getByText('6,450.00').waitFor();
        assert.equal(await settlement.getByTestId('payment-Total Amt').innerText(), '6,450.00');
        assert.equal(await settlement.getByTestId('received-Net Amt').innerText(), '');
        assert.equal(await page.locator('#sale-return-ac-cr').inputValue(), '12,900.00');
        assert.equal(await page.locator('#sale-return-ac-dr').inputValue(), '6,450.00');
        assert.equal(
          await settlement.getByTestId('sale-return-side').innerText(),
          '6,450.00 : Cr Amt',
        );
        // The screen at the desktop's 1366 x 768: both grids and the Payment / Received grid.
        await page.setViewportSize({ width: 1366, height: 768 });
        await ctx.shot(page, 'exchange-1366');
        await field(page, 'Cash Amt').fill('6450');
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.deepEqual(
          [h.sale_net, h.net, h.tot, h.sale_tot, h.rtn_cash, h.rtn_os],
          [6450, 12900, 6450, 0, 6450, 0],
        );
        const out = await ctx.rows(
          `SELECT "ENTRY_TYPE" entry,"IT_CODE" it,"ITM_GWT"::float gwt,"ITM_AMT"::float amt,"LBR_AMT"::float lbr,
                  "NET_AMT"::float net,"TAG_NO" tag FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(out, [
          { entry: 'C', it: ITEMS.gold.code, gwt: 4, amt: 6000, lbr: 450, net: 6450, tag: 'N' },
        ]);
        const stk = await ctx.rows(
          `SELECT "SR_NO"::int sr,"TR_TYPE" tr,"ITM_SIGN" sign,"ITM_GWT"::float gwt FROM "MAIN_STOCK"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        // SaleReturn_Stk: the item given goes out as SR_NO 1, the one taken back comes in as SR_NO 2 (Ac_Stock.cs:245-247).
        assert.deepEqual(stk, [
          { sr: 1, tr: 'O', sign: '-', gwt: 4 },
          { sr: 2, tr: 'I', sign: '+', gwt: 2 },
        ]);
        const legs = await ctx.rows(
          `SELECT ${legKey} k,"DR_AMT"::float dr,"CR_AMT"::float cr,"AC_CODE" ac FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        assert.deepEqual(
          legs.map((l) => [l.k, l.dr, l.cr]),
          [
            ['01         1', 0, 12900],
            ['02         1', 12900, 0],
            ['10         1', 6450, 0],
            ['11         1', 0, 6450],
            ['24', 6450, 0],
            ['25', 0, 6450],
          ],
        );
        const day = await ctx.rows(
          `SELECT ${legKey} k,"DR_AMT"::float dr,"CR_AMT"::float cr,"SIGN" sign FROM "ROJ_MEL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        assert.deepEqual(
          day.map((r) => [r.k, r.dr, r.cr, r.sign]),
          [
            ['02         1', 12900, 0, '-'],
            ['04         1', 0, 6450, '-'],
          ],
        );
        return {
          observation: `voucher ${vchNo}: Payment 6,450 (12,900 back, 6,450 given), SL_DETL ${out.length}, MAIN_STOCK ${stk.length}, AC_DATA ${legs.length}, ROJ_MEL_DATA ${day.length}`,
          expected: { payment: 6450, slDetl: 1, mainStock: 2, acData: 6, rojMel: 2 },
          database: { header: h, given: out, stock: stk, ledger: legs, dayBook: day },
          downstream: { customerOwed: 0 },
        };
      },
      { expected: { payment: 6450, slDetl: 1, mainStock: 2, acData: 6, rojMel: 2 } },
    ),

    C(
      'exchange.received',
      'T07',
      'mutation',
      "G202: when the items given are worth more the customer pays the difference in the Received column, with no tax (TR_SALE_RTN.cs:16387-16391, :16408-16419): 20,000 given, 12,900 back is Received 7,100; cash 5,000 leaves BILL_OS 2,100 and the voucher's own BILL_OS_DATA row (:13193-13372)",
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillGiven(page, 0, GIVEN_DEAR);
        await fillLine(page, 0, LINE_X);
        const settlement = page.getByTestId('sale-return-settlement');
        await settlement.getByTestId('received-Net Amt').getByText('7,100.00').waitFor();
        assert.equal(await settlement.getByTestId('payment-Total Amt').innerText(), '');
        assert.equal(
          await settlement.getByTestId('sale-return-side').innerText(),
          '7,100.00 : Dr Amt',
        );
        await field(page, 'Cash Amt').fill('5000');
        await settlement.getByTestId('received-Os Amt').getByText('2,100.00').waitFor();
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "NET_AMT"::float net,"RTN_NET_AMT"::float rtn_net,"TOT_AMT"::float tot,"RTN_TOT_AMT"::float rtn_tot,
                  "CASH_AMT"::float cash,"BILL_OS"::float os,"TAX_AMT"::float tax FROM "SL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(h, {
          net: 20000,
          rtn_net: 12900,
          tot: 7100,
          rtn_tot: 0,
          cash: 5000,
          os: 2100,
          tax: 0,
        });
        const os = await ctx.rows(
          `SELECT "BILL_AMT"::float bill,"REC_AMT"::float rec,"BILL_NO" no FROM "BILL_OS_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(os, [{ bill: 7100, rec: 5000, no: vchNo }]);
        const legs = await ctx.rows(
          `SELECT ${legKey} k,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        // Cash received: legs 22/23, party Cr (Ac_Ledr.cs:1369-1372).
        assert.deepEqual(
          legs.filter((l) => ['22', '23'].includes(l.k)).map((l) => [l.k, l.dr, l.cr]),
          [
            ['22', 0, 5000],
            ['23', 5000, 0],
          ],
        );
        return {
          observation: `voucher ${vchNo}: Received 7,100, cash 5,000, BILL_OS 2,100, BILL_OS_DATA ${JSON.stringify(os)}`,
          expected: { received: 7100, outstanding: 2100, billOsData: 1 },
          database: { header: h, outstanding: os, ledger: legs },
          downstream: { customerOwes: h.os },
        };
      },
      { expected: { received: 7100, outstanding: 2100, billOsData: 1 } },
    ),

    C(
      'import.bill-columns',
      'T04',
      'mutation',
      'B222: an imported bill line is saved as tIsuNo_KeyDown copies it (TR_SALE_RTN.cs:16562-16641): SL_DETL_RTN ENTRY_TYPE P, the item name as ITM_REMARK, the sold counter, design, size, rate type, item type (also the tag type), product, labour type and rate, the tag labour columns and TOT_AMT = NET_AMT (:14299-14509)',
      async (ctx) => {
        const { page } = await ctx.session();
        const sale = await sellOne(page);
        await openReturn(page);
        await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .nth(1)
          .selectOption('SL');
        await field(page, 'Orig Bill No').fill(sale);
        await page.getByRole('button', { name: 'Import', exact: true }).click();
        await page.waitForTimeout(1500);
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [sold] = await ctx.rows(
          `SELECT d."TBL_CODE" tbl,d."DESIGN_NO" design,d."ITM_SIZE" size,d."RATE_TYPE" rt,d."IT_TYPE" it,d."PR_CODE" pr,
                  d."LBR_TYPE" lt,d."LBR_RATE"::float lrate,d."LBR_AMT"::float lbr,i."IT_NAME" name
             FROM "SL_DETL" d JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
            WHERE d.tenant_id=$1 AND d."CO_BOOK"='SL' AND d."VCH_NO"=$2 ORDER BY d."SR_NO" LIMIT 1`,
          sale,
        );
        const [back] = await ctx.rows(
          `SELECT "ENTRY_TYPE" entry,"TBL_CODE" tbl,"DESIGN_NO" design,"ITM_SIZE" size,"RATE_TYPE" rt,"IT_TYPE" it,
                  "TAG_TYPE" tt,"PR_CODE" pr,"LBR_TYPE" lt,"LBR_RATE"::float lrate,"LBR_AMT"::float lbr,
                  "TAG_LBR_RATE"::float tlrate,"TAG_LBR_AMT"::float tlbr,"TOT_AMT"::float tot,"NET_AMT"::float net,
                  "ITM_REMARK" remark
             FROM "SL_DETL_RTN" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(back.entry, 'P');
        assert.equal(back.remark, sold.name, 'ITM_REMARK is the item name (column 3)');
        for (const key of ['tbl', 'design', 'size', 'rt', 'it', 'pr', 'lt', 'lrate', 'lbr'])
          assert.equal(back[key], sold[key], `${key} is the sold line's`);
        assert.equal(back.tt, sold.it, 'the tag type is the item type (column 54)');
        assert.deepEqual([back.tlrate, back.tlbr], [sold.lrate, sold.lbr]);
        assert.equal(back.tot, back.net);
        return {
          observation: `sale ${sale} imported into return ${vchNo}: ${JSON.stringify(back)}`,
          expected: {
            entry: 'P',
            remark: sold.name,
            totEqualsNet: true,
            copied: "the sold line's columns",
          },
          database: { sold, returned: back },
          downstream: {
            reportColumns: { remark: back.remark, prCode: back.pr, rateType: back.rt },
          },
        };
      },
      {
        expected: {
          entry: 'P',
          remark: 'the item name',
          totEqualsNet: true,
          copied: 'counter, design, size, rate type, item type, product, labour type and rate',
        },
      },
    ),

    C(
      'daybook.desktop-rows',
      'T07',
      'mutation',
      'B223: on a book that is not a tax invoice SaleReturn_RojMel writes one day-book row per line taken back, Dr NET_AMT, the item\'s IT_TYPE and SIGN "-", with its labour (Ac_Rojmel.cs:590); a cash refund writes no row and a settled return no party row (:586)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page, { lines: [LINE_X], cash: '12900', tax: '' });
        const day = await ctx.rows(
          `SELECT "IT_TYPE" it,"SIGN" sign,"DR_AMT"::float dr,"CR_AMT"::float cr,"ITM_GWT"::float gwt,
                  "LBR_RATE"::float lrate,"LBR_AMT"::float lbr,"IT_CODE" item FROM "ROJ_MEL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        assert.deepEqual(day, [
          {
            it: ITEMS.gold.type,
            sign: '-',
            dr: 12900,
            cr: 0,
            gwt: 2,
            lrate: 450,
            lbr: 900,
            item: ITEMS.gold.code,
          },
        ]);
        return {
          observation: `voucher ${vchNo}: day book ${JSON.stringify(day)}`,
          expected: { rows: 1, itType: ITEMS.gold.type, sign: '-' },
          database: { dayBook: day },
          downstream: { rojmelRows: day.length },
        };
      },
      { expected: { rows: 1, itType: 'the item type', sign: '-' } },
    ),

    C(
      'grid.received-desktop',
      'T01',
      'read-only',
      'SRT-037, 038, 039, 041-051, 090: the Receive Item grid has the columns of MSG_PR_CLEAR in the desktop order (TR_SALE_RTN.cs:3575-3697), without the ones COL_MAST "SALES RETURNE" hides and with its new captions (:3734-3748); weights show 3 decimals, money 2 (:4540-4587); a Total row (:5084-5117)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const setup = (name, caption, shown) =>
          ctx.owner.$executeRawUnsafe(
            `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO") VALUES($1,'01','SALES RETURNE',$2,$3,$4)`,
            TENANT,
            name,
            caption,
            shown,
          );
        try {
          for (const name of ['LCode', 'Style', 'Ght%', 'GhtWt', 'Touch', 'West%', 'Fine'])
            await setup(name, name, 'N');
          await setup('KrCode', 'Karigar', 'Y');
          await openReturn(page);
          await grid(page).getByRole('columnheader', { name: 'Karigar', exact: true }).waitFor();
          const headers = (await grid(page).locator('thead th').allInnerTexts()).map((t) =>
            t.trim(),
          );
          const expected =
            'Sr RecCode TagNo Receive_Item Counter Design Size HmId Pcs GrWt OthWt NetWt Rate ItAmt Lbr% Ltype LRate LAmt LDisc% LDiscAmt OthAmt RtnMrp Tag% TagLRate TagLAmt TagOtAmt TagCost TagMrp TotAmt TaxPrc NetAmt Karigar'
              .split(' ')
              .map((t) => t.replace('_', ' '));
          assert.deepEqual(headers, expected);
          await cell(page, 0, 'Item').fill(ITEMS.gold.code);
          await cell(page, 0, 'Item').press('Escape');
          for (const [label, value] of [
            ['GrWt', '2'],
            ['Rate', '6000'],
            ['LRate', '450'],
          ])
            await cell(page, 0, label).fill(value);
          await newRow(page, grid(page));
          await cell(page, 1, 'Item').fill(ITEMS.gold.code);
          await cell(page, 1, 'Item').press('Escape');
          await cell(page, 1, 'GrWt').fill('1.5');
          await cell(page, 1, 'Pcs').focus();
          const shown = [];
          for (const label of ['GrWt', 'NetWt', 'Rate', 'ItAmt', 'Ltype', 'LAmt', 'NetAmt'])
            shown.push(await cell(page, 0, label).inputValue());
          // NetWt follows GrWt (:4849-4851); LType G; 12,000 + 900 = 12,900.
          assert.deepEqual(shown, [
            '2.000',
            '2.000',
            '6000.00',
            '12000.00',
            'G',
            '900.00',
            '12900.00',
          ]);
          const total = page.getByTestId('sale-return-received-total');
          const sums = [];
          for (const key of ['pcs', 'grossWt', 'netWt', 'metalAmount', 'labourAmount', 'netAmount'])
            sums.push(await total.locator(`[data-total="${key}"]`).innerText());
          assert.deepEqual(sums, ['2', '3.500', '3.500', '12000.00', '900.00', '12900.00']);
          await ctx.shot(page, 'received-grid-1366');
          return { observation: `${headers.join(' ')}; totals ${sums.join(' / ')}`, expected };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "BOOK_NAME"='SALES RETURNE'`,
            TENANT,
          );
        }
      },
    ),

    C(
      'line.labour-amount-and-mrp',
      'T07',
      'mutation',
      'SRT-107, 108, 112, 172: a typed LAmt without a rate stays (TR_SALE_RTN.cs:4919-4943) and RtnMrp is the price of its line (:4974-4990): 25,000 + 9,999 = 34,999, both rows saved',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, { item: ITEMS.gold.code, gross: '5.5' });
        await cell(page, 0, 'LAmt').fill('25000');
        await newRow(page, grid(page));
        await fillLine(page, 1, { item: ITEMS.gold.code });
        await cell(page, 1, 'RtnMrp').fill('9999');
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const saved = await ctx.rows(
          `SELECT "LBR_AMT"::float lbr,"ITM_MRP"::float mrp,"TOT_AMT"::float tot,"NET_AMT"::float net
             FROM "SL_DETL_RTN" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(saved, [
          { lbr: 25000, mrp: 0, tot: 25000, net: 25000 },
          { lbr: 0, mrp: 9999, tot: 9999, net: 9999 },
        ]);
        const legs = await ledger(ctx, vchNo);
        assert.equal(credit(legs, PARTIES.local.code), 34999);
        assert.ok(balanced(legs));
        await openSaved(page, vchNo);
        assert.equal(await cell(page, 0, 'LAmt').inputValue(), '25000.00');
        assert.equal(await cell(page, 1, 'NetAmt').inputValue(), '9999.00');
        return {
          observation: `return ${vchNo}: ${JSON.stringify(saved)}, party credited 34,999`,
          expected: { net: [25000, 9999], credit: 34999 },
          database: { saved, legs },
          downstream: { partyCredit: 34999 },
        };
      },
    ),

    C(
      'stones.received',
      'T07',
      'mutation',
      'SRT-058-069, 206, 208: Enter on GrWt goes to the stones of the row (TR_SALE_RTN.cs:4312-4324), GrWt 0 is refused; 5 pcs, 0.5 g, Con 0.2, rate 3,000 is OthWt 0.100 and OthAmt 1,500 (:3414-3489); saved to BAR_IDTL (:13604-13774), reopened and removed with the voucher',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, { item: ITEMS.gold.code });
        const gross = cell(page, 0, 'GrWt');
        await gross.focus();
        await gross.press('Enter');
        const focused = () =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        assert.equal(await focused(), 'GrWt row 1', 'GrWt 0 is refused');
        await gross.fill('10');
        await cell(page, 0, 'Rate').fill('1000');
        await gross.press('Enter');
        assert.equal(await focused(), 'Stone ItCode 1');
        const stones = page.getByTestId('sale-return-received-stones');
        const stone = (label, row = 1) =>
          stones.getByLabel(`Stone ${label} ${row}`, { exact: true });
        await stone('ItCode').fill(ITEMS.gold.code);
        await stone('ItCode').press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Stone ItName 1',
        );
        for (const [label, value] of [
          ['Pcs', '5'],
          ['Weight', '0.5'],
          ['Con%', '0.2'],
          ['Rate', '3000'],
        ]) {
          await stone(label).focus();
          await stone(label).pressSequentially(value);
        }
        assert.equal(await stone('NetAmt').inputValue(), '1500');
        const row = [];
        for (const label of ['OthWt', 'NetWt', 'ItAmt', 'OthAmt', 'NetAmt'])
          row.push(await cell(page, 0, label).inputValue());
        // 10 - 0.1 = 9.9 g x 1,000 = 9,900; + 1,500 = 11,400.
        assert.deepEqual(row, ['0.100', '9.900', '9900.00', '1500.00', '11400.00']);
        await stone('ItCode', 2).focus();
        await stone('ItCode', 2).press('Enter');
        assert.equal(await focused(), 'NetWt row 1', 'a blank stone leaves the grid');
        await ctx.shot(page, 'stones-1366');
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const saved = () =>
          ctx.rows(
            `SELECT "IT_CODE" it,"IT_PCS"::float pcs,"IT_GWT"::float wt,"KR_WT"::float kr,"IT_CON_WT"::float con,"IT_NET_AMT"::float net
               FROM "BAR_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
        const rows = await saved();
        assert.deepEqual(rows, [
          { it: ITEMS.gold.code, pcs: 5, wt: 0.5, kr: 0.5, con: 0.1, net: 1500 },
        ]);
        await openSaved(page, vchNo);
        assert.equal(await stone('Pcs').inputValue(), '5');
        await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
        await page.getByText(`Editing return #${Number(vchNo)}`).waitFor({ state: 'detached' });
        assert.deepEqual(await saved(), []);
        return {
          observation: `return ${vchNo}: row ${row.join(' / ')}, stone ${JSON.stringify(rows)}; gone after Delete`,
          expected: { row: ['0.100', '9.900', '9900.00', '1500.00', '11400.00'] },
          database: { rows },
          downstream: { afterDelete: 0 },
        };
      },
    ),

    C(
      'import.bill-help-and-last-year',
      'T04',
      'mutation',
      'SRT-024, 025, 026, 168, 169: the bill help lists the sales bills of every year with VchNo, VchDate, PartyName, Book and BillAmt (TR_SALE_RTN.cs:16585-16604); a pick gives number, year and book; an unknown number opens it (:16422-16425); a bill already returned fills the party (:16413-16416)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const start = fiscalYearStart();
        const last = `${Number(String(start).slice(0, 4)) - 1}-${String(start).slice(0, 4)}`;
        const lastDay = `${String(start).slice(0, 4)}-02-10`;
        const key = [TENANT, last];
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TIME","AC_CODE","AC_NAME","TOT_AMT")
           SELECT $1::text,'01',"LC_CODE",$2::text,'SL','00077',$3::text::date,$3::text::timestamp,$4::text,$5::text,4321 FROM "BOOK_DATA" WHERE tenant_id=$1::text AND "CO_BOOK"='SL' LIMIT 1`,
          ...key,
          lastDay,
          PARTIES.local.code,
          PARTIES.local.name,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","SR_NO","OLD_SRNO","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","LBR_TYPE","LBR_AMT","NET_AMT","TOT_AMT","AC_CODE")
           SELECT $1::text,'01',"LC_CODE",$2::text,'SL','00077',$3::text::date,1,1,$5::text,'N',1,1,5.5,5,'G',4321,4321,4321,$4::text FROM "BOOK_DATA" WHERE tenant_id=$1::text AND "CO_BOOK"='SL' LIMIT 1`,
          ...key,
          lastDay,
          PARTIES.local.code,
          ITEMS.gold.code,
        );
        try {
          await openReturn(page);
          const bill = page.getByLabel('Orig Bill No', { exact: true });
          await page
            .getByRole('combobox', { name: 'Configured book', exact: true })
            .nth(1)
            .selectOption('SL');
          await bill.fill('99999');
          await page.getByRole('button', { name: 'Import', exact: true }).click();
          const help = page.getByRole('dialog', { name: 'Sale bill help', exact: true });
          await help.waitFor();
          await page.keyboard.press('Escape');
          await help.waitFor({ state: 'detached' });
          await bill.press('F1');
          await help.waitFor();
          assert.equal(
            await help.locator('tr[data-code]').last().getAttribute('aria-selected'),
            'true',
            'the last bill is current (HelpSelect = 0, U380)',
          );
          const row = page
            .getByTestId('sale-return-bill-help')
            .locator(`tr[data-code="SL/${last}/00077"]`);
          const text = await row.innerText();
          for (const shown of [
            '00077',
            `10/02/${lastDay.slice(0, 4)}`,
            PARTIES.local.name,
            '4321.00',
          ])
            assert.ok(text.includes(shown), `${text} shows ${shown}`);
          await ctx.shot(page, 'bill-help-1366');
          await row.dblclick();
          await help.waitFor({ state: 'detached' });
          assert.equal(await page.getByLabel('Orig Bill Year', { exact: true }).inputValue(), last);
          await page.getByRole('button', { name: 'Import', exact: true }).click();
          await page.waitForFunction(
            () => document.querySelector('[aria-label="NetAmt row 1"]')?.value === '4321.00',
          );
          assert.equal(await cell(page, 0, 'LAmt').inputValue(), '4321.00');
          const response = await saveReturn(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [head] = await ctx.rows(
            `SELECT "ISU_YRCD" yr,"ISU_NO" no,"RTN_NET_AMT"::float net FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(head, { yr: last, no: '00077', net: 4321 });
          // The same bill again: refused, with its party.
          await openReturn(page);
          await bill.press('F1');
          await row.dblclick();
          await help.waitFor({ state: 'detached' });
          await page.getByRole('button', { name: 'Import', exact: true }).click();
          await page.locator('.msg.err', { hasText: 'All ready Import' }).waitFor();
          await page.waitForFunction(
            (code) =>
              document.querySelector('input[placeholder="search accounts… (F1)"]')?.value === code,
            PARTIES.local.code,
          );
          return {
            observation: `bill 00077 of ${last} picked, returned as ${vchNo}; a second import is refused with the party filled`,
            expected: { yr: last, no: '00077', net: 4321 },
            database: { head },
            downstream: { credited: 4321 },
          };
        } finally {
          for (const table of ['SL_DATA', 'SL_DETL'])
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "VCH_NO"='00077'`,
              ...key,
            );
        }
      },
    ),

    C(
      'header.narration-cheque-party',
      'T07',
      'mutation',
      'SRT-014, 015, 017, 020, 022, 023, 032, 145, 183, 186, 236: narration in capitals, Enter to Save (TR_SALE_RTN.cs:15669-15672, :10451-10462), saved to VCH_DESC (:12784) and REMARK_DATA; cheque number to CHQ_NO (:12724); the party name is typed for the walk-in party only (:16335-16343); LOpAmt and LClAmt (:15590-15605, :16306-16330); the employee name (:15657)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await page.waitForFunction(
          () => document.querySelector('[aria-label="Customer Name"]')?.value !== '',
        );
        assert.equal(
          await page.getByLabel('Customer Name', { exact: true }).evaluate((el) => el.readOnly),
          true,
        );
        await fillLine(page, 0, LINE_X);
        const amount = async (label) => {
          const text = await page.getByLabel(label, { exact: true }).innerText();
          const [value, side] = text.split(' : ');
          return Number(value || 0) * (side === 'Dr Amt' ? -1 : 1);
        };
        await page.waitForTimeout(800);
        const opening = await amount('Account balance');
        assert.equal(
          Math.round((await amount('Closing balance')) * 100) / 100,
          Math.round((opening + 12900) * 100) / 100,
        );
        const narration = page.getByLabel('Narration', { exact: true });
        await narration.pressSequentially("return for size's");
        assert.equal(await narration.inputValue(), 'RETURN FOR SIZES');
        await page.getByLabel('Cheque No', { exact: true }).fill('004512');
        await narration.press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.mnemonic), 'save');
        await ctx.shot(page, 'header-1366');
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [head] = await ctx.rows(
          `SELECT "VCH_DESC" d,"CHQ_NO" q,"BILL_NO" bill,(SELECT count(*)::int FROM "REMARK_DATA" r WHERE r.tenant_id=$1 AND r."CO_BOOK"='${BOOK}' AND r."VCH_NO"=$2) remarks
             FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(head, { d: 'RETURN FOR SIZES', q: '004512', bill: '', remarks: 1 });
        await openSaved(page, vchNo);
        assert.equal(await narration.inputValue(), 'RETURN FOR SIZES');
        assert.equal(await page.getByLabel('Cheque No', { exact: true }).inputValue(), '004512');
        const print = await page.request.get(
          `/api/sales-returns/${vchNo}/print?coBook=${BOOK}&format=html`,
        );
        assert.ok((await print.text()).includes('RETURN FOR SIZES'), 'the credit note prints it');
        return {
          observation: `return ${vchNo}: ${JSON.stringify(head)}; opening ${opening}, closing opening + 12,900`,
          expected: { d: 'RETURN FOR SIZES', q: '004512', bill: '', remarks: 1 },
          database: { head },
          downstream: { printed: true },
        };
      },
    ),

    C(
      'given.tag-pick-and-keys',
      'T17',
      'read-only',
      'SRT-070, 071, 074, 080, 085, 125: a tag twice is "Duplicate Tag No" at once (TR_SALE_RTN.cs:8641-8646); item and pieces of a tag row are locked (:6111-6153); a typed ItAmt gives back the ItRate (:6751-6795); Ctrl+D asks first (:3837-3840, :7988-7989); Esc steps grid, grid, totals, employee (:14984-15040)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const tag = await seedApprovalTag(ctx, 'SRG');
        const said = [];
        page.on('dialog', (dialog) => said.push(dialog.message()));
        await openReturn(page);
        const pickTag = async (row) => {
          const box = given(page, 'TagNo', row);
          await box.fill(tag.tag);
          await box.locator('xpath=..').getByText(tag.tag, { exact: false }).first().waitFor();
          await box.press('Enter');
        };
        await pickTag(0);
        await page.waitForFunction(
          () => document.querySelector('[aria-label="ItCode given row 1"]')?.value !== '',
        );
        for (const label of ['ItCode', 'Pcs'])
          assert.equal(await given(page, label).evaluate((el) => el.readOnly), true, label);
        // SRT-030: the picture of the row's tag and its zoom (:15276-15345, :16671-16698).
        await withTagPicture(ctx, tag.tag, async () => {
          await given(page, 'TagNo').fill('');
          await pickTag(0);
          await checkPicture(page, 'sale-return-row-picture', tag.tag);
        });
        const net = Number(await given(page, 'NetWt').inputValue());
        await given(page, 'ItAmt').fill('60000');
        const rate = await given(page, 'ItRate').inputValue();
        assert.equal(Number(rate), Math.round(60000 / net));
        await newRow(page, givenGrid(page));
        await pickTag(1);
        for (let i = 0; i < 50 && !said.length; i++) await page.waitForTimeout(100);
        assert.deepEqual(said, ['Duplicate Tag No']);
        assert.equal(await given(page, 'TagNo', 1).inputValue(), '');
        await given(page, 'ItName', 1).press('Control+d');
        await given(page, 'ItName', 1).waitFor({ state: 'detached' });
        await cell(page, 0, 'Receive Item').fill('X');
        await cell(page, 0, 'Receive Item').press('Control+d');
        assert.deepEqual(said.slice(1), Array(2).fill('This Row Record will Removed permantley ?'));
        assert.equal(await cell(page, 0, 'Receive Item').inputValue(), '');
        const focused = () =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        const steps = [];
        await given(page, 'ItName').focus();
        for (let i = 0; i < 3; i++) {
          await page.keyboard.press('Escape');
          steps.push(await focused());
        }
        assert.deepEqual(steps, ['Item row 1', 'Cheque Amt', 'Employee']);
        return {
          observation: `ItAmt 60,000 over ${net} g gave rate ${rate}; said ${JSON.stringify(said)}; Esc went ${steps.join(', ')}`,
          expected: { steps: ['Item row 1', 'Cheque Amt', 'Employee'] },
        };
      },
    ),

    C(
      'given.hidden-mrp-tag',
      'T17',
      'read-only',
      'SRT-131, TR_SALE_RTN.cs:6061-6090, :6951-6991: with the Mrp column hidden (COL_MAST SALES) a picked tag of MRP 25,000 ends with LbrAmt 25,000 and blank ItRate, LbrRate and ItAmt',
      async (ctx) => {
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_RPT","COL_NEW_NAME","YES_NO")
           VALUES ($1::text,'01','SALES','Mrp','N','Mrp','N')`,
          ctx.tenantId,
        );
        try {
          const { tag } = await seedApprovalTag(ctx, 'SRM');
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "BAR_DETL" SET "ITM_MRP"=25000 WHERE tenant_id=$1::text AND "TAG_NO"=$2::text`,
            ctx.tenantId,
            tag,
          );
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openReturn(page);
          const box = given(page, 'TagNo');
          await box.fill(tag);
          await box.locator('xpath=..').getByText(tag, { exact: false }).first().waitFor();
          await box.press('Enter');
          await page.waitForFunction(
            () => document.querySelector('[aria-label="ItCode given row 1"]')?.value !== '',
          );
          const row = {};
          for (const label of ['LbrAmt', 'ItRate', 'LbrRate', 'ItAmt'])
            row[label] = Number(await given(page, label).inputValue());
          assert.deepEqual(row, { LbrAmt: 25000, ItRate: 0, LbrRate: 0, ItAmt: 0 });
          return { observation: JSON.stringify(row), expected: { LbrAmt: 25000 } };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "COL_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "BOOK_NAME"='SALES'`,
            ctx.tenantId,
          );
        }
      },
    ),

    C(
      'refusal.defaulter-on-exchange',
      'T04',
      'refusal',
      'SRT-154: a party in the defaulter list cannot be left owing on an exchange (TR_SALE_RTN.cs:12035-12050; DC_Main.cs:2246-2256)',
      async (ctx) => {
        const { page } = await ctx.session();
        const flag = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "AC_MAST" SET "DEFAULTER_AC"=$2 WHERE tenant_id=$1 AND "AC_CODE"=$3`,
            TENANT,
            value,
            PARTIES.local.code,
          );
        await flag('Y');
        try {
          await openReturn(page);
          await pickParty(page, PARTIES.local.code);
          await fillGiven(page, 0, GIVEN_DEAR);
          await fillLine(page, 0, LINE_X);
          const before = await counts(ctx);
          const response = await saveReturn(page);
          assert.equal(response.status(), 400, await response.text());
          const text = await page.locator('.msg.err').innerText();
          assert.match(text, /defaulter/i);
          assert.deepEqual(await counts(ctx), before);
          return {
            observation: `refused: "${text}"`,
            expected: 'the defaulter message, nothing written',
            database: { before, after: before },
          };
        } finally {
          await flag(null);
        }
      },
    ),

    C(
      'formula.net-basis',
      'T03',
      'read-only',
      "TR_SALE_RTN.cs:4914-4931, 4955, 4985: SL_AMT_TYPE=N prices the returned line on (net + ghat) × rate in whole rupees, 61,234, and a new row's labour on the gross weight, 2,434 (:3777-3797, :4913-4914): 63,668",
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
        const shown = [];
        for (const label of ['ItAmt', 'LAmt', 'TotAmt', 'NetAmt'])
          shown.push(await cell(page, 0, label).inputValue());
        assert.deepEqual(shown, ['61234.00', '2434.00', '63668.00', '63668.00']);
        return { observation: `row cells: ${shown.join(' / ')}`, expected: EXPECT_R };
      },
      { expected: EXPECT_R },
    ),

    C(
      'create.amount-net-basis',
      'T07',
      'mutation',
      'TR_SALE_RTN.cs:4914-4931, 4955, 4985, 16402-16405: the saved return stores 61,234 + 2,434, tax 1,910.04 and credits 65,578 for a 10 g line at 6,123.45 with 237.5 making',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        const [h] = await header(ctx, vchNo);
        const [l] = await lines(ctx, vchNo);
        assert.deepEqual(
          [l.amt, l.lbr, l.net, h.net, h.tax, h.tot],
          [
            EXPECT_R.metal,
            EXPECT_R.labour,
            EXPECT_R.net,
            EXPECT_R.net,
            EXPECT_R.tax,
            EXPECT_R.total,
          ],
        );
        return {
          observation: `voucher ${vchNo}: ITM_AMT ${l.amt}, total ${h.tot}`,
          expected: EXPECT_R,
          database: { header: h, line: l },
          downstream: { total: h.tot },
        };
      },
      {
        expected: EXPECT_R,
        observe: async (ctx) => ({
          returns: await ctx.rows(
            `SELECT "VCH_NO","RTN_TOT_AMT"::float tot FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" DESC LIMIT 1`,
          ),
          lines: await ctx.rows(
            `SELECT "VCH_NO","ITM_AMT"::float amt,"NET_AMT"::float net FROM "SL_DETL_RTN" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" DESC LIMIT 2`,
          ),
        }),
      },
    ),

    C(
      'create.effects',
      'T07',
      'mutation',
      'A return brings the metal back into stock (+), credits the customer with the bill total and balances',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        const [h] = await header(ctx, vchNo);
        const g = await ledger(ctx, vchNo);
        const s = await stock(ctx, vchNo);
        assert(balanced(g), `ledger must balance: ${JSON.stringify(g)}`);
        // B43: SaleReturn_Ledr credits the party each line's NET_AMT (legs 01) and the TAX_AMT (leg 12), not the
        // whole-rupee total (Ac_Ledr.cs:1324, :1349), so the 0.27 rounding of the total stays in the party's account.
        assert.equal(
          credit(g, PARTIES.local.code),
          Math.round((EXPECT_R.net + EXPECT_R.tax) * 100) / 100,
          'customer credited with the line net and the tax',
        );
        assert.deepEqual(s, [{ it: ITEMS.gold.code, sign: '+', nwt: 10 }]);
        // B04: the return side is in RTN_* and the sale side is 0 (TR_SALE_RTN.cs:12623-12809); no refund, so the
        // whole total stays outstanding in RTN_BILL_OS (:16407).
        assert.deepEqual(
          [h.net, h.tot, h.sale_net, h.sale_tot, h.rtn_cash, h.rtn_os],
          [EXPECT_R.net, EXPECT_R.total, 0, 0, 0, EXPECT_R.total],
        );
        // B22: a return-only voucher writes no BILL_OS_DATA row (TR_SALE_RTN.cs:13219 needs the Received side).
        const [os] = await ctx.rows(
          `SELECT count(*)::int n FROM "BILL_OS_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(os.n, 0, 'no BILL_OS_DATA row');
        return {
          observation: `voucher ${vchNo}: stock +10, customer credited ${h.tot}, ${g.length} balanced legs`,
          expected: { stock: '+10', customerCredit: 'line net + tax' },
          database: { header: h, ledger: g, stock: s },
          downstream: { customerCredit: credit(g, PARTIES.local.code) },
        };
      },
    ),

    C(
      'create.from-bill-import',
      'T04',
      'mutation',
      'Return against a bill: Orig Book + Orig Bill No + Import fill the customer and the sold items',
      async (ctx) => {
        const { page } = await ctx.session();
        const sale = await sellOne(page);
        await openReturn(page);
        await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .nth(1)
          .selectOption('SL');
        await field(page, 'Orig Bill No').fill(sale);
        await page.getByRole('button', { name: 'Import', exact: true }).click();
        await page.waitForTimeout(1500);
        const party = await page.getByPlaceholder('search accounts… (F1)').first().inputValue();
        const item = await cell(page, 0, 'Item').inputValue();
        // The cell format of the weights is 0.000 (MSG_PR_FORMAT, TR_SALE_RTN.cs:4540-4587).
        const net = await cell(page, 0, 'NetWt').inputValue();
        assert.deepEqual([party, item, net], [PARTIES.local.code, ITEMS.gold.code, '10.000']);
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        // The sold line is loose stock, so the returned line keeps the desktop's no-tag marker 'N'
        // (TR_SALE_RTN.cs:14326-14334 stores 'N' for a line without a tag).
        const tags = await ctx.rows(
          `SELECT "TAG_NO"::text tag FROM "SL_DETL_RTN" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        assert.deepEqual(
          tags.map((t) => t.tag.trim()),
          ['N'],
        );
        return {
          observation: `sale ${sale} imported (party ${party}, item ${item}, net ${net}); return ${vchNo} saved, total ${h.tot}, tag ${tags[0].tag}`,
          expected: {
            party: PARTIES.local.code,
            item: ITEMS.gold.code,
            net: '10.000',
            saved: 201,
            tag: 'N',
          },
          database: { header: h, tags },
          downstream: { imported: true },
        };
      },
      {
        // TR_SALE_RTN.cs:3917 copies the sold line's TAG_NO into the grid as it is, and 'N' is the loose-stock
        // sentinel that every later step skips (`TAG_NO <> 'N'`, :4773, :8585, :13387, :13395).
        expected: {
          party: PARTIES.local.code,
          item: ITEMS.gold.code,
          net: '10.000',
          saved: 201,
          tagOfLooseLine: 'N (no tag)',
        },
        observe: async (ctx) => ({
          soldLines: await ctx.rows(
            `SELECT "VCH_NO","IT_CODE","TAG_NO" FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='SL' ORDER BY row_id DESC LIMIT 2`,
          ),
          returns: await counts(ctx),
        }),
      },
    ),

    C(
      'create.two-groups',
      'T05',
      'mutation',
      'Gold and silver lines on one return keep their own values and the ledger balances (the return twin of G169)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
        await newRow(page, grid(page));
        await fillLine(page, 1, LINE_SV);
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const l = await lines(ctx, vchNo);
        const g = await ledger(ctx, vchNo);
        assert.deepEqual(
          l.map((x) => x.it),
          [ITEMS.gold.code, ITEMS.silver.code],
        );
        assert(balanced(g));
        return {
          observation: `voucher ${vchNo}: ${l.length} lines, ${g.length} balanced legs`,
          expected: 'two lines, balanced',
          database: { lines: l, ledger: g },
          downstream: { balanced: true },
        };
      },
      {
        expected: { lines: 2, balanced: true },
        observe: async (ctx) => ({ counts: await counts(ctx) }),
      },
    ),

    C(
      'create.interstate-igst',
      'T02',
      'mutation',
      'Ac_Tax: an inter-state customer (AC_GST_TYPE=I) is IGST',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.interState.code);
        // The party's AC_GST_TYPE decides it; the box only shows it (TR_SALE_RTN.cs:15589).
        assert.equal(await field(page, 'Inter-state').inputValue(), 'Yes (IGST)');
        await pickTax(page, 'GST 3%');
        await fillLine(page, 0, LINE_R);
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert(h.igst > 0 && h.cgst === 0, `IGST ${h.igst}, CGST ${h.cgst}`);
        return {
          observation: `voucher ${vchNo}: IGST ${h.igst}`,
          expected: { igst: 'tax', cgst: 0 },
          database: { header: h },
          downstream: { igst: h.igst },
        };
      },
    ),

    C(
      'create.cash-refund',
      'T02',
      'mutation',
      'Refunding 1,000 in cash now: the cash account pays out 1,000 and the customer is credited only the rest',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page, { cash: '1000' });
        const g = await ledger(ctx, vchNo);
        const cashOut =
          Math.round(g.filter((r) => r.ac === 'CASH').reduce((s, r) => s + r.cr - r.dr, 0) * 100) /
          100;
        assert(balanced(g));
        assert.equal(cashOut, 1000, `cash paid out ${cashOut}`);
        return {
          observation: `voucher ${vchNo}: cash out ${cashOut}`,
          expected: { cashOut: 1000 },
          database: { ledger: g },
          downstream: { cashOut },
        };
      },
    ),

    C(
      'refusal.no-lines',
      'T06',
      'refusal',
      'A return needs at least one item line; nothing is written',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        const response = await saveReturn(page);
        assert(response.status() >= 400 && response.status() < 500, `status ${response.status()}`);
        await page.locator('.msg.err').waitFor();
        // WP-27 decision D9: an empty grid totals 0, TR_SALE_RTN.cs:12398 -> :12405.
        assert.equal(
          (await page.locator('.msg.err').innerText()).trim(),
          'Please Insert Item Value and try',
        );
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `refused ${response.status()}: ${await page.locator('.msg.err').innerText()}`,
          expected: '4xx + "Please Insert Item Value and try" + no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'refusal.empty-form',
      'T06',
      'refusal',
      'U100: an empty Sales Return form (no party, no item) is told "Please Insert Item Value and try" (TR_SALE_RTN.cs:12398-12405): the desktop save has no party refusal, so its item-value text is the first the operator reads; nothing is written',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const before = await counts(ctx);
        await openReturn(page);
        const response = await saveReturn(page);
        assert(response.status() >= 400 && response.status() < 500, `status ${response.status()}`);
        await page.locator('.msg.err').first().waitFor();
        const shown = (await page.locator('.msg.err').first().innerText()).trim();
        assert.equal(shown, 'Please Insert Item Value and try');
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `refused ${response.status()}: ${shown}`,
          expected: '4xx + "Please Insert Item Value and try" + no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'refusal.empty-form-no-browser-bubble',
      'T06',
      'refusal',
      'U100: with Orig Book left blank an empty Save shows the desktop text "Please Insert Item Value and try" (TR_SALE_RTN.cs:12398-12405), never the browser bubble "Please select an item in the list.", at 1366x768',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const before = await counts(ctx);
        await openReturn(page);
        const orig = page.getByRole('combobox', { name: 'Configured book', exact: true }).nth(1);
        await orig.selectOption('');
        const invalid = await page.evaluate(
          () => document.querySelectorAll('form :invalid').length,
        );
        assert.equal(invalid, 0, 'no control blocks the form with a browser bubble');
        const response = await saveReturn(page);
        assert(response.status() >= 400 && response.status() < 500, `status ${response.status()}`);
        await page.locator('.msg.err').first().waitFor();
        const shown = (await page.locator('.msg.err').first().innerText()).trim();
        assert.equal(shown, 'Please Insert Item Value and try');
        assert.deepEqual(await counts(ctx), before);
        await ctx.shot(page, 'empty-no-bubble');
        return {
          observation: `Orig Book blank; refused ${response.status()}: ${shown}`,
          expected: '4xx + "Please Insert Item Value and try" + no browser bubble + no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'refusal.import-missing-bill',
      'T04',
      'refusal',
      'Importing a bill number that does not exist shows a message and fills nothing',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .nth(1)
          .selectOption('SL');
        await field(page, 'Orig Bill No').fill('99999');
        await page.getByRole('button', { name: 'Import', exact: true }).click();
        await page.locator('.msg.err').waitFor();
        const item = await cell(page, 0, 'Item').inputValue();
        assert.equal(item, '');
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `message: ${await page.locator('.msg.err').innerText()}`,
          expected: 'message, nothing filled, no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'ui.import-button-clickable',
      'T17',
      'read-only',
      'Import beside Orig Bill No must be reachable with the mouse at a normal desktop width (1600 px)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        const button = page.getByRole('button', { name: 'Import', exact: true });
        const box = await button.boundingBox();
        const onTop = await page.evaluate(
          ({ x, y }) => document.elementFromPoint(x, y)?.textContent?.trim() ?? '',
          { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        );
        await ctx.shot(page, 'import-button');
        assert.equal(onTop, 'Import', `the element on top of the Import button is "${onTop}"`);
        await button.click({ timeout: 3000 });
        return { observation: 'Import is on top and clickable', expected: 'clickable' };
      },
      { expected: { clickable: true } },
    ),

    C(
      'delete.reverses-once',
      'T10',
      'mutation',
      'Delete from the recent list reverses the stock and ledger and writes DELETE_DATA',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = page.locator('tr').filter({ hasText: vchNo }).first();
        await row.waitFor();
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/sales-returns\//.test(r.url()),
          ),
          row.getByRole('button', { name: /Delete/ }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual(
          [await header(ctx, vchNo), await ledger(ctx, vchNo), await stock(ctx, vchNo)],
          [[], [], []],
        );
        const audit = await ctx.rows(
          `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert(audit[0].n >= 1);
        return {
          observation: `voucher ${vchNo} deleted; DELETE_DATA ${audit[0].n}`,
          expected: 'removed + DELETE_DATA',
          database: { deleteData: audit[0].n },
          downstream: { remaining: 0 },
        };
      },
    ),

    C(
      'delete.no-rights-before-question',
      'T11',
      'refusal',
      'B377, TR_SALE_RTN.cs:14941-14949: without FRM_DELETE (and the voucher\'s USER_DELETE) the bar\'s Delete answers "You Have No Rights....." before "Are You Sure To Delete This Voucher now?" is asked, read at 1366x768 without scrolling; no request, the return stays',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createReturn(ctx, admin.page);
        const before = await counts(ctx);
        // e2eprint may open Sales Return and edit, never delete (catalogue.mjs).
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await viewer.page.setViewportSize({ width: 1366, height: 768 });
        const asked = collectQuestions(viewer.page);
        await openReturn(viewer.page);
        await openSaved(viewer.page, vchNo);
        const sent = viewer.requests.length;
        await viewer.page.locator('.voucher-actions [data-mnemonic="delete"]').click();
        const seen = await readablePinnedRefusal(viewer.page, 'You Have No Rights.....');
        assert.deepEqual(asked, [], 'no question before the right is checked');
        const deletes = viewer.requests.slice(sent).filter((r) => r.method === 'DELETE');
        assert.deepEqual(deletes, [], 'no delete request');
        const after = await counts(ctx);
        assert.deepEqual(after, before, 'the return stays');
        return {
          observation: `"${seen.text}" at y ${seen.top}-${seen.bottom}; questions ${asked.length}; deletes ${deletes.length}`,
          expected: 'You Have No Rights..... in view, no question, no request; rows unchanged',
          database: { before, after },
        };
      },
    ),
    C(
      'delete.granted-return-without-right',
      'T11',
      'mutation',
      "B393, TR_SALE_RTN.cs:14941-14949 (`UsDelete != Y and UserDelete != Y`): a return whose own USER_DELETE is 'Y' is granted to a user without FRM_DELETE. The read returns it, so the bar's Delete asks \"Are You Sure To Delete This Voucher now?\" and the delete goes through, as the route allows it (G22)",
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createReturn(ctx, admin.page);
        const granted = await grantVoucherDelete(ctx, BOOK, vchNo);
        // e2eprint may open Sales Return and edit, never delete (catalogue.mjs).
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await viewer.page.setViewportSize({ width: 1366, height: 768 });
        const asked = acceptQuestions(viewer.page);
        await openReturn(viewer.page);
        await openSaved(viewer.page, vchNo);
        const [answer] = await Promise.all([
          viewer.page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && r.url().includes('/api/sales-returns/'),
          ),
          viewer.page.locator('.voucher-actions [data-mnemonic="delete"]').click(),
        ]);
        const left = await ctx.rows(
          `SELECT count(*)::int n FROM "${granted.table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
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
      },
    ),
    C(
      'delete.bar-button',
      'T10',
      'mutation',
      'U254, TR_SALE_RTN.cs:15059-15112 (BtnDelete_Click; SRNO_MAST per issued row :14959 area): a saved return opened in the screen is deleted from the bar\'s Delete after "Are You Sure To Delete This Voucher now?", "Delete Success." follows and the form is cleared; at 1366x768 the bar shows Print, Save, Cancel, Delete, Exit',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const vchNo = await createReturn(ctx, page);
        await openSaved(page, vchNo);
        const bar = await page
          .locator('.voucher-actions button')
          .evaluateAll((els) => els.map((el) => el.textContent?.trim()).filter(Boolean));
        const inView = await page
          .locator('.voucher-actions')
          .last()
          .evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight + 1);
        // The delete removes SRNO_MAST rows by VCH_SRNO + TAG_NO of each issued SL_DETL row (TR_SALE_RTN.cs:14959).
        const issued = (
          await ctx.rows(
            `SELECT trunc(coalesce("VCH_SRNO"::text,'0')::numeric)::text srno, "TAG_NO" tag
               FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
                AND coalesce("TAG_NO",'') NOT IN ('','N')`,
            vchNo,
          )
        ).map((r) => ({ srno: String(r.srno).trim(), tag: String(r.tag).trim() }));
        const tagCount = async () =>
          (
            await ctx.rows(
              `SELECT count(*)::int n FROM "SRNO_MAST" m WHERE m.tenant_id=$1
                  AND EXISTS (SELECT 1 FROM jsonb_to_recordset($2::jsonb) AS t(srno text, tag text)
                               WHERE trim(coalesce(m."VCH_SRNO",''))=t.srno AND trim(m."TAG_NO")=t.tag)`,
              JSON.stringify(issued),
            )
          )[0].n;
        const srnoMastBefore = await tagCount();
        const dialogs = [];
        // The harness accepts every dialog; this only records what was asked.
        page.on('dialog', (d) => dialogs.push(`${d.type()}: ${d.message()}`));
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/sales-returns\//.test(r.url()),
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        await page.getByText(`Editing return #${Number(vchNo)}`).waitFor({ state: 'detached' });
        assert.deepEqual(
          [await header(ctx, vchNo), await ledger(ctx, vchNo), await stock(ctx, vchNo)],
          [[], [], []],
        );
        const after = {
          lines: await lines(ctx, vchNo),
          saleLines: (
            await ctx.rows(
              `SELECT count(*)::int n FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            )
          )[0].n,
          srnoMast: await tagCount(),
        };
        assert.deepEqual(after.lines, [], 'SL_DETL_RTN rows gone');
        assert.equal(after.saleLines, 0, 'SL_DETL rows gone');
        assert.equal(after.srnoMast, 0, 'SRNO_MAST rows of the issued tags gone');
        assert.deepEqual(dialogs, [
          'confirm: Are You Sure To Delete This Voucher now?',
          'alert: Delete Success.',
        ]);
        assert.equal(bar.includes('Delete'), true, bar.join('|'));
        assert.equal(inView, true, 'the bar is inside the 1366x768 viewport');
        return {
          observation: `bar ${bar.join('|')}; voucher ${vchNo} deleted via the bar; ${dialogs.join(' / ')}`,
          expected: 'Delete in the bar; confirm text; Delete Success.; voucher gone',
          database: { deleted: true },
          downstream: {
            slData: 0,
            slDetlRtn: after.lines.length,
            slDetl: after.saleLines,
            acData: 0,
            mainStock: 0,
            issuedTags: issued.length,
            srnoMastBefore,
            srnoMastAfter: after.srnoMast,
          },
        };
      },
    ),

    C(
      'create.records-user',
      'T07',
      'mutation',
      'TR_SALE_RTN.cs:9966, 12908: a new return stores the logged-in user (DC_Main.MCo_User) as SL_DATA.MAIN_USER',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        const rows = await ctx.rows(
          `SELECT "MAIN_USER"::text mu FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(
          rows.map((r) => String(r.mu ?? '').trim()),
          [USERS.admin.user],
          `MAIN_USER ${JSON.stringify(rows)}`,
        );
        return {
          observation: `voucher ${vchNo}: MAIN_USER ${rows[0].mu}`,
          expected: { mainUser: USERS.admin.user },
          database: { header: rows },
          downstream: { created: 1 },
        };
      },
      {
        expected: { mainUser: USERS.admin.user },
        observe: async (ctx) => ({
          header: await ctx.rows(
            `SELECT "VCH_NO","MAIN_USER"::text mu FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" DESC LIMIT 1`,
          ),
        }),
      },
    ),

    C(
      'delete.audit-user',
      'T10',
      'mutation',
      'TR_SALE_RTN.cs:15076: the DELETE_DATA row records the logged-in user (DC_Main.MCo_User) as DELETE_USER',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = page.locator('tr').filter({ hasText: vchNo }).first();
        await row.waitFor();
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/sales-returns\//.test(r.url()),
          ),
          row.getByRole('button', { name: /Delete/ }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        // A deleted number is reused by the next return, so read the newest audit row for it.
        const audit = await ctx.rows(
          `SELECT "DELETE_USER"::text du,"MAIN_USER"::text mu FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY row_id DESC LIMIT 1`,
          vchNo,
        );
        assert.deepEqual(
          audit.map((a) => a.du.trim()),
          [USERS.admin.user],
          `DELETE_USER ${JSON.stringify(audit)}`,
        );
        return {
          observation: `voucher ${vchNo}: DELETE_USER ${audit[0].du}`,
          expected: { deleteUser: USERS.admin.user },
          database: { audit },
          downstream: { deleted: true },
        };
      },
      {
        expected: { deleteUser: USERS.admin.user },
        observe: async (ctx) => ({
          audit: await ctx.rows(
            `SELECT "VCH_NO","DELETE_USER"::text du,"MAIN_USER"::text mu FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY row_id DESC LIMIT 2`,
          ),
        }),
      },
    ),

    C(
      'print.credit-note',
      'T16',
      'output',
      'B03: the saved return prints as a credit note from its own lines (SL_DETL_RTN) with its total (TR_SALE_RTN.cs:15188-15206 prints SalesRtnA4Gst for the voucher)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        const documentRequest = page
          .context()
          .waitForEvent('request', (r) => /\/api\/sales-returns\/\d+\/print\?/.test(r.url()), {
            timeout: 15_000,
          });
        await page.getByRole('button', { name: 'View Credit Note', exact: true }).click();
        const response = await page.request.get((await documentRequest).url());
        assert.equal(response.status(), 200, await response.text());
        const bytes = await response.body();
        const html = bytes.toString('utf8');
        const [h] = await header(ctx, vchNo);
        const shown = Number(h.tot).toFixed(2);
        assert(html.includes(shown) || html.includes(String(h.tot)), `credit note shows ${shown}`);
        // The returned line is printed: item name and its weight (the old /sales/credit-note read SL_DETL: no lines).
        // G10: SalesRtnA4 / SalesRtnA4Gst print `@ItemName` (TAG_NO - ITEM_MAST.IT_NAME), not the item code.
        assert(html.includes(ITEMS.gold.name), `credit note lists ${ITEMS.gold.name}`);
        assert(/10\.000|>10</.test(html), 'credit note shows the 10 g net weight');
        return {
          observation: `voucher ${vchNo}: credit note ${bytes.length} bytes with ${ITEMS.gold.code} and total ${shown}`,
          expected: 'credit note with the returned line and total',
          output: bytes,
        };
      },
    ),

    C(
      'print.after-access-expiry',
      'T16',
      'output',
      'G180: View Credit Note still opens after the 15-minute access cookie has expired (the session refreshes first)',
      async (ctx) => {
        // Its own login slot: the refresh rotates this slot's refresh token, which no other case may reuse.
        const { page } = await ctx.session(as(USERS.admin.user, 'access-expiry-return'));
        const vchNo = await createReturn(ctx, page);
        // As if the access cookie had expired: the browser drops it and keeps the refresh cookie.
        await page.context().clearCookies({ name: 'access' });
        const refreshed = page.waitForRequest(
          (r) => r.url().endsWith('/api/auth/refresh') && r.method() === 'POST',
          { timeout: 15_000 },
        );
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          page.getByRole('button', { name: 'View Credit Note', exact: true }).click(),
        ]);
        await refreshed;
        const document = await popup.waitForResponse(
          (r) => /\/api\/sales-returns\/\d+\/print\?/.test(r.url()),
          { timeout: 15_000 },
        );
        const body = await document.body();
        await popup.close();
        assert.equal(document.status(), 200, body.toString('utf8').slice(0, 200));
        assert.ok(
          !body.toString('utf8').includes('unauthenticated'),
          'the window shows the document',
        );
        return {
          observation: `voucher ${vchNo}: after the access cookie was dropped, View Credit Note refreshed the session and the window got ${document.status()} (${body.length} bytes)`,
          expected: 'the document opens (200), not {"error":"unauthenticated"}',
          output: body,
        };
      },
    ),

    C(
      'reopen.saved-panel',
      'T08',
      'read-only',
      'TR_SALE_RTN reopen: the saved return opens again with its customer and lines (Saved returns mode)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await page.getByRole('button', { name: 'Saved returns', exact: true }).click();
        // The panel clears the voucher box when its book settles (scope change), so pick the book first.
        const book = page.getByTestId('sale-return-saved-book').getByLabel('Configured book');
        await book.locator('option[value="SRT"]').waitFor({ state: 'attached' });
        await book.selectOption('SRT');
        await page.getByTestId('sale-return-saved-voucher').fill(vchNo);
        await page.waitForFunction(
          () => !document.querySelector('[data-testid="sale-return-saved-load"]')?.disabled,
          null,
          { timeout: 10_000 },
        );
        await page.getByTestId('sale-return-saved-load').click();
        await page
          .getByRole('heading', { name: new RegExp(`^Saved return #0*${Number(vchNo)}$`) })
          .waitFor();
        const panel = await page.locator('main.content').innerText();
        assert.match(panel, new RegExp(ITEMS.gold.code));
        // Every web return has its tag rows (B214), which this metadata panel never rewrites: it sends the edit to the
        // form, which re-saves the whole voucher as the desktop does (TR_SALE_RTN.cs:13014-13022).
        const reason =
          'Open this return in the Sales Return form to edit it: its tags and items given are re-saved with the voucher, as on the desktop.';
        assert.ok(panel.includes(reason), `the panel names the form edit: ${panel.slice(0, 400)}`);
        return {
          observation: `saved return ${vchNo} reopened with ${ITEMS.gold.code}; the panel says "${reason}"`,
          expected: 'reopens with its lines and sends the edit to the form',
        };
      },
    ),

    C(
      'edit.numeric',
      'T09',
      'mutation',
      'TR_SALE_RTN.cs:12496 rewrites a saved return under its own number (WP-27 Gap 1, decision D12): net 10 -> 9 gives metal round(55,111.05) = 55,111, labour stays 2,434 on the gross weight (LType G, :4913-4914), net 57,545, total round(59,271.35) = 59,271',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await openSaved(page, vchNo);
        assert.equal(await cell(page, 0, 'NetWt').inputValue(), '10.000');
        await cell(page, 0, 'NetWt').fill('9');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === `/api/sales-returns/${vchNo}` &&
              r.request().method() === 'PUT',
          ),
          page.getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        const [h] = await header(ctx, vchNo);
        const rows = await lines(ctx, vchNo);
        const legs = await ledger(ctx, vchNo);
        const expected = { nwt: 9, amt: 55111, lbr: 2434, net: 57545, total: 59271 };
        assert.equal(rows.length, 1);
        assert.deepEqual(
          [rows[0].nwt, rows[0].amt, rows[0].lbr, rows[0].net, h.tot],
          [expected.nwt, expected.amt, expected.lbr, expected.net, expected.total],
        );
        assert.ok(balanced(legs), 'AC_DATA stays balanced');
        return {
          observation: `return ${vchNo} edited in place: net ${rows[0].nwt}, item ${rows[0].amt}, labour ${rows[0].lbr}, total ${h.tot}`,
          expected,
          database: { header: h, lines: rows },
          downstream: { ledgerBalanced: balanced(legs) },
        };
      },
    ),

    C(
      'entry.employee-field',
      'T01',
      'read-only',
      'TR_SALE_RTN.cs:2647 {{Label3.Text = "Employee";}}: the form has an Employee box, empty by default (WP-27 Gap 5)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        const employee = field(page, 'Employee');
        await employee.waitFor();
        assert.equal(await employee.inputValue(), '');
        return { observation: 'Employee box present and empty', expected: { employee: '' } };
      },
    ),

    C(
      'entry.date-today-and-focus',
      'T01',
      'read-only',
      'B40, U104: CLEAR_DATA dates the voucher today (TR_SALE_RTN.cs:9969 mVchDate = MsSysDate) and the cursor starts in Vch No (CurActCtrl = tVchNo, :9946)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openReturn(page);
        const expected = dmy(businessToday());
        assert.equal(await field(page, 'Vch Date').inputValue(), expected);
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Vch No',
          null,
          { timeout: 5000 },
        );
        await ctx.shot(page, 'entry-1366');
        return {
          observation: `date ${expected}; focus in Vch No at 1366x768`,
          expected: { date: expected, focus: 'Vch No' },
        };
      },
    ),

    C(
      'refusal.blank-date',
      'T04',
      'refusal',
      'B40: the desktop date box is never blank (CLEAR_DATA :9969); a cleared box is refused with SetDate\'s "Date Not Valid..." (DC_Main.cs:1561-1683) and nothing is written',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
        await field(page, 'Vch Date').fill('');
        const before = await counts(ctx);
        let posted = false;
        page.on('request', (r) => {
          if (new URL(r.url()).pathname === '/api/sales-returns' && r.method() === 'POST')
            posted = true;
        });
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await page.locator('.msg.err', { hasText: 'Date Not Valid...' }).waitFor();
        assert.equal(posted, false, 'no save request');
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: 'blank date refused with "Date Not Valid..."; no request, nothing written',
          expected: 'Date Not Valid...',
          database: { before, after: before },
        };
      },
    ),

    C(
      'refusal.counter-mandatory',
      'T15',
      'refusal',
      'B16: TR_SALE_RTN.cs:12321-12347: with MsCntrStk (CO_SET_NEW.COUNTER_STK) = Y a received line with a RecCode and no Counter answers "Please Insert Tag Entry Counter Code and Try Because It is Mandatory..." and nothing is saved; with a counter it saves',
      async (ctx) => {
        const { page } = await ctx.session();
        const [prior] = await ctx.rows(
          `SELECT count(*)::int n, max("COUNTER_STK") v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const setting = (value) =>
          prior.n
            ? ctx.owner.$executeRawUnsafe(
                `UPDATE "CO_SET_NEW" SET "COUNTER_STK"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
                TENANT,
                value,
              )
            : ctx.owner.$executeRawUnsafe(
                `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","COUNTER_STK") VALUES ($1,'01',$2)`,
                TENANT,
                value,
              );
        await setting('Y');
        try {
          await openReturn(page);
          await pickParty(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_R);
          const before = await counts(ctx);
          const refused = await saveReturn(page);
          assert.equal(refused.status(), 400, await refused.text());
          const text = 'Please Insert Tag Entry Counter Code and Try Because It is Mandatory...';
          await page.locator('.msg.err', { hasText: text }).waitFor();
          assert.deepEqual(await counts(ctx), before);
          // MSG_PR column 4; a code of the counter master (:4181-4200).
          const counter = page.getByLabel('Counter row 1', { exact: true });
          await counter.fill('01');
          const saved = await saveReturn(page);
          assert.equal(saved.status(), 201, await saved.text());
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const [line] = await ctx.rows(
            `SELECT "TBL_CODE" tbl FROM "SL_DETL_RTN" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.equal(String(line.tbl).trim(), '01');
          return {
            observation: `refused without a counter; saved ${vchNo} with counter 01`,
            expected: text,
            database: { before, line },
          };
        } finally {
          if (prior.n) await setting(prior.v);
          else
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              TENANT,
            );
        }
      },
    ),

    C(
      'keyboard.vch-no-keys',
      'T17',
      'read-only',
      'U14: tVchNo_KeyDown (TR_SALE_RTN.cs:15485-15510): Down steps to the previous saved return (BtnFirst_Click :15546), Up to the next (BtnLast_Click :15575), F1 opens MS_HELP over the returns of the book (BtnF1_Click :15172-15190)',
      async (ctx) => {
        const { page } = await ctx.session();
        const first = await createReturn(ctx, page);
        const second = await createReturn(ctx, page);
        await openReturn(page);
        const box = field(page, 'Vch No');
        const editing = (no) =>
          page.getByText(`Editing return #${Number(no)}`, { exact: false }).waitFor();
        await box.focus();
        await box.press('ArrowDown');
        await editing(second);
        await box.press('ArrowDown');
        await editing(first);
        await box.press('ArrowUp');
        await editing(second);
        await box.press('F1');
        await checkVoucherHelp(page, {
          heads: ['VchNo', 'VchDate', 'PartyName', 'VchDesc', 'User'],
          newest: second,
          pick: first,
        });
        await editing(first);
        // SRT-006: the saved time of the opened return beside its date (mTime, :9886-9893).
        const [{ clock }] = await ctx.rows(
          `SELECT to_char("VCH_TIME",'HH24:MI:SS') clock FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          first,
        );
        await page.getByTestId('sale-return-time').filter({ hasText: clock }).waitFor();
        return {
          observation: `Down opened ${second} then ${first}; Up opened ${second}; F1 opened the help and ${first} from it`,
          expected: { down: [second, first], up: second, f1: first },
        };
      },
    ),

    C(
      'line.labour-discount',
      'T03',
      'mutation',
      'G115: the Receive Item line takes LDisc% / LDiscAmt (MSG_PR columns 25/26, TR_SALE_RTN.cs:3659-3664): LDiscAmt = Math.Round(LAmt x LDisc% / 100, MsLbrRof) (:5022-5025) and comes off the line total ItAmt + LAmt + OthAmt - LDiscAmt (:5071); the save writes DISC_PRC, DISC_AMT, TOT_AMT and NET_AMT (:14422-14426, :14466-14474) and SL_DATA.DISC_AMT stays 0 (:12627-12631). Line X with LDisc% 10: 900 x 10% = 90, net 12,900 - 90 = 12,810',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_X);
        await page.getByLabel('LDisc% row 1', { exact: true }).fill('10');
        const amount = page.getByLabel('LDiscAmt row 1', { exact: true });
        for (let i = 0; i < 50 && (await amount.inputValue()) !== '90.00'; i++)
          await page.waitForTimeout(100);
        assert.equal(await amount.inputValue(), '90.00');
        assert.equal(await cell(page, 0, 'NetAmt').inputValue(), '12810.00');
        await page.setViewportSize({ width: 1366, height: 768 });
        await ctx.shot(page, 'labour-discount-1366');
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const line = await ctx.rows(
          `SELECT "LBR_AMT"::float lbr,"DISC_PRC"::float prc,"DISC_AMT"::float disc,"TOT_AMT"::float tot,"NET_AMT"::float net
             FROM "SL_DETL_RTN" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(line, [{ lbr: 900, prc: 10, disc: 90, tot: 12810, net: 12810 }]);
        const [h] = await ctx.rows(
          `SELECT "RTN_NET_AMT"::float net,"RTN_TOT_AMT"::float tot,"DISC_AMT"::float disc FROM "SL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(h, { net: 12810, tot: 12810, disc: 0 });
        const legs = await ctx.rows(
          `SELECT ${legKey} k,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        const lineLegs = legs.filter((l) => ['01', '02'].includes(l.k.slice(0, 2)));
        assert.deepEqual(
          lineLegs.map((l) => [l.k, l.dr, l.cr]),
          [
            ['01         1', 0, 12810],
            ['02         1', 12810, 0],
          ],
        );
        const stock = await ctx.rows(
          `SELECT "NET_AMT"::float net FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(stock, [{ net: 12810 }]);
        return {
          observation: `voucher ${vchNo}: LDisc% 10 shows LDiscAmt 90 and line net 12,810; saved DISC_AMT 90, RTN_NET_AMT 12,810`,
          expected: { discount: 90, net: 12810 },
          database: { line, header: h, ledger: legs, stock },
          downstream: { customerCredit: 12810 },
        };
      },
      { expected: { discount: 90, net: 12810 } },
    ),

    C(
      'print.exchange-credit-note',
      'T16',
      'output',
      "G114: the credit note of an exchange stages the items given (SL_DETL, SR_NO = OLD_SRNO, 'I') and the lines taken back (SL_DETL_RTN, 'R') into RATE_CUT_ISU_REC (TR_SALE_RTN.cs:15193-15196) and prints SalesRtnA4 on a book that is not T (:15198-15205): the Win(2) 046/00002 voucher shows the item given (1 pc 4 g, 6,450) under Issue Item, the line taken back (1 pc 2 g, 12,900) under Received Item and the Paid / Received band with cash 6,450 paid",
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillGiven(page, 0, GIVEN_W);
        await fillLine(page, 0, LINE_X);
        await field(page, 'Cash Amt').fill('6450');
        const response = await saveReturn(page, { keepMenu: true });
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const menu = page.getByRole('dialog', { name: 'Print Menu' });
        await menu.waitFor();
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          menu.getByRole('button', { name: 'View', exact: true }).click(),
        ]);
        const document = await popup.waitForResponse(
          (r) => new RegExp(`/api/sales-returns/0*${Number(vchNo)}/print\\?`).test(r.url()),
          { timeout: 15_000 },
        );
        const body = await document.body();
        await popup.setViewportSize({ width: 1366, height: 768 });
        await ctx.shot(popup, 'exchange-credit-note-1366');
        await popup.close();
        assert.equal(document.status(), 200);
        const text = body.toString('utf8');
        const issue = text.indexOf('<b>Issue Item</b>');
        const received = text.indexOf('<b>Received Item</b>');
        assert.ok(issue > 0 && received > issue, 'Issue Item group before Received Item');
        const given = text.slice(issue, received);
        assert.ok(given.includes(`N - ${ITEMS.gold.name}`), 'the item given by @ItemName');
        assert.ok(given.includes('<td class="r">4.000</td>'), 'the item given, 4 g');
        assert.ok(given.includes('<td class="r">6450.00</td>'), 'the item given, 6,450');
        const back = text.slice(received);
        assert.ok(back.includes('<td class="r">2.000</td>'), 'the line taken back, 2 g');
        assert.ok(back.includes('<td class="r">12900.00</td>'), 'the line taken back, 12,900');
        assert.ok(
          text.includes(
            '<tr><td>Total Amount :</td><td class="r">12900.00</td><td class="r">6450.00</td></tr>',
          ),
          '@CrTot RTN_NET_AMT / @DrTot NET_AMT',
        );
        assert.ok(
          text.includes(
            '<tr><td>Cash Amount :</td><td class="r">6450.00</td><td class="r"></td></tr>',
          ),
          'Payment 6,450 in cash',
        );
        return {
          observation: `voucher ${vchNo}: Issue Item 4 g 6,450 and Received Item 2 g 12,900, Paid cash 6,450`,
          expected: 'SalesRtnA4 with both grids and the Paid / Received band',
          output: body,
        };
      },
    ),

    C(
      'print.menu-after-save',
      'T16',
      'output',
      'U20: after a save the form is cleared and BtnPrint_Click opens the Print Menu (TR_SALE_RTN.cs:13612-13616, :15180): Original ticked (MS_PRINT.cs:314), Duplicate only with DUP_PRINT=Y; View shows the voucher just saved',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page, { keepMenu: true });
        const menu = page.getByRole('dialog', { name: 'Print Menu' });
        await menu.waitFor();
        assert.equal(await menu.getByLabel('Original').isChecked(), true);
        assert.equal(await menu.getByLabel('Duplicate').isChecked(), false);
        assert.equal(await menu.getByLabel('Triplicate').isChecked(), false);
        // CLEAR_DATA: the next voucher starts blank.
        assert.equal(await cell(page, 0, 'Item').inputValue(), '');
        assert.equal(await field(page, 'Party Code').inputValue(), '');
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          menu.getByRole('button', { name: 'View', exact: true }).click(),
        ]);
        const document = await popup.waitForResponse(
          (r) => new RegExp(`/api/sales-returns/0*${Number(vchNo)}/print\\?`).test(r.url()),
          { timeout: 15_000 },
        );
        const body = await document.body();
        await popup.close();
        assert.equal(document.status(), 200);
        // G10: the seeded SRT book is not T, so it prints SalesRtnA4 (TR_SALE_RTN.cs:15198-15205): the received
        // item under "Received Item" by `@ItemName` (TAG_NO - IT_NAME) and the Paid Amt / Received Amt band.
        const text = body.toString('utf8');
        for (const shown of [
          'Received Item',
          ITEMS.gold.name,
          'Paid Amt',
          'Received Amt',
          'Os Bal :',
        ])
          assert.ok(text.includes(shown), shown);
        await menu.waitFor({ state: 'detached' });
        return {
          observation: `voucher ${vchNo}: Print Menu shown, form cleared, View opened the credit note`,
          expected: 'Print Menu after save; View prints the saved voucher',
          output: body,
        };
      },
    ),

    C(
      'b261.bill-line-f1-pick-and-typed-tag',
      'T05',
      'mutation',
      "B261 (WIN2-WORKFLOW-1 W1-05): with the Sale Bill chosen, F1 in the blank item column of the Receive grid lists the bill's lines whose tag is on no return of it (NextDm TR_SALE_RTN.cs:3872-3886: TagNo, ItName, ItmGwt, ItmNwt, Rate, LbrRate) and the pick fills the row from its SL_DETL line, rate, labour and amounts (:3901-3966); a sold tag of the bill typed in the Tag cell fills the same way, never at rate 0. Save credits the sale value of each line; F1 on the bill afterwards lists nothing. At 1366x768.",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const one = await seedApprovalTag(ctx, 'SRP');
        const two = await seedApprovalTag(ctx, 'SRP');
        // The sale of both tags at 5,888 with making 120 per gram (the W1 chain 3 figures).
        const sold = await page.request.post('/api/sales', {
          data: {
            coBook: 'SL',
            acCode: PARTIES.local.code,
            vchDate: TAG_DAY,
            taxRatePct: 0,
            interState: false,
            lines: [one, two].map((t) => ({
              itCode: ITEMS.gold.code,
              tagNo: t.tag,
              vchSrno: t.serial,
              pcs: 1,
              grossWt: 10.5,
              netWt: 10,
              touch: 91.6,
              rate: 5888,
              labourType: 'per_gram',
              labourRate: 120,
            })),
          },
        });
        assert.equal(sold.status(), 201, await sold.text());
        const bill = String((await sold.json()).vchNo).padStart(5, '0');
        const soldLines = await ctx.rows(
          `SELECT "TAG_NO" tag,"ITM_RATE"::float rate,"LBR_RATE"::float lbr,"NET_AMT"::float net FROM "SL_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          bill,
        );
        assert.deepEqual(
          soldLines.map((l) => [l.tag, l.rate, l.lbr]),
          [
            [one.tag, 5888, 120],
            [two.tag, 5888, 120],
          ],
        );
        await openReturn(page);
        await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .nth(1)
          .selectOption('SL');
        await field(page, 'Orig Bill No').fill(bill);
        await pickParty(page, PARTIES.local.code);
        // Row 1: F1 on the blank item cell opens the bill-line help, not the item master.
        await cell(page, 0, 'Item').focus();
        await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/sales-returns/import' &&
              new URL(r.url()).searchParams.get('remaining') === '1',
          ),
          page.keyboard.press('F1'),
        ]);
        const help = page.getByRole('dialog', { name: 'Sale bill line help', exact: true });
        await help.waitFor();
        const body = page.getByTestId('sale-return-bill-line-help');
        assert.equal(await body.getAttribute('data-rows'), '2');
        const helpText = await body.innerText();
        for (const shown of [one.tag, two.tag, '10.500', '10.000', '5888.00', '120.00'])
          assert.ok(helpText.includes(shown), `help shows ${shown}`);
        await body.locator(`tr[data-code="${two.tag}/${two.serial}"]`).dblclick();
        await help.waitFor({ state: 'detached' });
        assert.equal(await cell(page, 0, 'Item').inputValue(), ITEMS.gold.code);
        assert.equal(await cell(page, 0, 'Tag').inputValue(), two.tag);
        assert.equal(await cell(page, 0, 'Rate').inputValue(), '5888.00');
        assert.equal(await cell(page, 0, 'LRate').inputValue(), '120.00');
        // Row 2: the other sold tag typed in the Tag cell fills from its sale line (W1-05: it came back at rate 0).
        await newRow(page, grid(page));
        const tagCell = cell(page, 1, 'Tag');
        await tagCell.fill(one.tag);
        // SRT-060: plain text, no list under it (TR_SALE_RTN.cs:4137-4361, :4449-4452).
        assert.equal(await tagCell.getAttribute('maxlength'), '15');
        await page.waitForTimeout(500);
        assert.equal(await page.locator('[data-lookup-open]').count(), 0);
        await tagCell.press('Enter');
        await page.waitForFunction(
          () => document.querySelector('[aria-label="Rate row 2"]')?.value === '5888.00',
          null,
          { timeout: 10_000 },
        );
        assert.equal(await cell(page, 1, 'LRate').inputValue(), '120.00');
        await ctx.shot(page, 'b261-picked');
        const response = await saveReturn(page, { keepMenu: true });
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const returned = await ctx.rows(
          `SELECT "TAG_NO" tag,"ITM_RATE"::float rate,"NET_AMT"::float net FROM "SL_DETL_RTN"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        const soldNet = Object.fromEntries(soldLines.map((l) => [l.tag, l.net]));
        assert.deepEqual(
          returned.map((l) => [l.tag, l.rate, l.net]),
          [
            [two.tag, 5888, soldNet[two.tag]],
            [one.tag, 5888, soldNet[one.tag]],
          ],
          'each line returns at its sale value',
        );
        const legs = await ledger(ctx, vchNo);
        const partyCredit = credit(legs, PARTIES.local.code);
        assert.equal(partyCredit, soldNet[one.tag] + soldNet[two.tag]);
        // Both lines are returned: the help of the bill is empty now (TAG_NO NOT IN the returned tags, :3876).
        await page
          .getByRole('dialog', { name: 'Print Menu' })
          .getByRole('button', { name: 'Exit', exact: true })
          .click();
        await page
          .getByRole('combobox', { name: 'Configured book', exact: true })
          .nth(1)
          .selectOption('SL');
        await field(page, 'Orig Bill No').fill(bill);
        await cell(page, 0, 'Item').focus();
        await page.keyboard.press('F1');
        await help.waitFor();
        assert.equal(await body.getAttribute('data-rows'), '0');
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        return {
          observation: `bill ${bill}: F1 listed ${two.tag} and ${one.tag} at 5888 / 120; picked ${two.tag}, typed ${one.tag}; return ${vchNo} credited ${partyCredit}; F1 then listed 0 lines`,
          expected: 'the desktop bill-line pick: sale rate and labour, credit = sale value',
          database: { soldLines, returned, legs },
          downstream: { partyCredit, remainingAfter: 0 },
        };
      },
    ),
    C(
      'import.refused-after-return',
      'T04',
      'refusal',
      'TR_SALE_RTN.cs:16540 refuses a second whole-bill Import once a return of the bill exists (WP-27 Gap 4b, decision D6)',
      async (ctx) => {
        const { page } = await ctx.session();
        const sale = await sellOne(page);
        const importBill = async () => {
          await openReturn(page);
          await page
            .getByRole('combobox', { name: 'Configured book', exact: true })
            .nth(1)
            .selectOption('SL');
          await field(page, 'Orig Bill No').fill(sale);
          await page.getByRole('button', { name: 'Import', exact: true }).click();
        };
        await importBill();
        await page.waitForTimeout(1500);
        const response = await saveReturn(page);
        assert.equal(response.status(), 201, await response.text());
        const first = String((await response.json()).vchNo).padStart(5, '0');
        const before = await counts(ctx);
        await importBill();
        const message = page.locator('.msg.err');
        await message.waitFor();
        const text = await message.innerText();
        const expected = `This Sales Bill Is All ready Import...In...${first} You Cant Re Ipmport...Please Select Single Item In Receive Item...`;
        assert.equal(text.trim(), expected);
        assert.equal(await cell(page, 0, 'Item').inputValue(), '');
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `second import of sale ${sale}: "${text.trim()}"`,
          expected,
          database: { before, after: before },
        };
      },
    ),

    C(
      'keyboard.open-with-enter',
      'T17',
      'read-only',
      'TR_SALE_RTN.cs:15495 acts on keys in the voucher box; Enter in Open Vch No loads the saved return (WP-27 Gap 1)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await openReturn(page);
        await fillVoucherNo(page, vchNo, 'Vch No');
        await field(page, 'Vch No').press('Enter');
        await page.waitForFunction(
          () => document.querySelector('[aria-label="NetWt row 1"]')?.value === '10.000',
          null,
          { timeout: 10_000 },
        );
        return {
          observation: `Enter loaded return ${vchNo} (net 10)`,
          expected: { net: '10' },
        };
      },
    ),

    C(
      'rights.clerk-no-return',
      'T11',
      'refusal',
      'USER_SET grants the clerk Sales Invoice only: no return can be created',
      async (ctx) => {
        const clerk = await ctx.session(as(USERS.clerk.user));
        const before = await counts(ctx);
        await clerk.page.goto('/txn/sale-return');
        await clerk.page.waitForTimeout(1500);
        const visible = await clerk.page
          .getByRole('button', { name: 'Save', exact: true })
          .isVisible()
          .catch(() => false);
        let status = null;
        if (visible) {
          await pickParty(clerk.page, PARTIES.local.code).catch(() => {});
          await fillLine(clerk.page, 0, LINE_R).catch(() => {});
          status = (await saveReturn(clerk.page).catch(() => null))?.status() ?? null;
          assert.notEqual(status, 201);
        }
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `clerk: form ${visible ? 'shown' : 'not shown'}, save ${status ?? 'not attempted'}; nothing written`,
          expected: 'no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'rights.print-needs-frm-print',
      'T11',
      'refusal',
      'TR_SALE_RTN.cs:15045-15052: BtnPrint answers "You Have No Print Rights....." when USER_SET.FRM_PRINT is not Y.',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createReturn(ctx, admin.page);
        const before = await header(ctx, vchNo);
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await openReturn(viewer.page);
        let popups = 0;
        viewer.page.context().on('page', () => popups++);
        await viewer.page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = viewer.page.locator('table.grid tr', { hasText: vchNo }).last();
        await row.getByRole('link', { name: 'Print', exact: true }).click();
        await viewer.page.getByText('You Have No Print Rights.....').waitFor();
        assert.equal(popups, 0, 'no document window opens');
        // The server refuses both return documents on its own, whatever the screen does.
        const answers = {};
        for (const url of [
          `/api/sales-returns/${vchNo}/print?coBook=${BOOK}&format=html`,
          `/api/sales/credit-note?coBook=${BOOK}&vchNo=${vchNo}&format=html`,
        ]) {
          answers[url] = (await viewer.page.request.get(url)).status();
          assert.equal(answers[url], 403, url);
        }
        const after = await header(ctx, vchNo);
        assert.deepEqual(after, before);
        return {
          observation: `print-less user saw the message and got ${JSON.stringify(answers)}`,
          expected: 'message, no window, 403 from both print routes; return unchanged',
          database: { before, after },
        };
      },
    ),

    C(
      'concurrency.double-delete',
      'T12',
      'refusal',
      'Two operators deleting the same return: the second is refused and the stock is reversed only once',
      async (ctx) => {
        const first = await ctx.session(as(USERS.admin.user, 'operator-1'));
        const vchNo = await createReturn(ctx, first.page);
        const second = await ctx.session(as(USERS.admin.user, 'operator-2'));
        const goldStock = async () =>
          (
            await ctx.rows(
              `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='-' THEN -"ITM_NWT" ELSE "ITM_NWT" END),0)::float n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
              ITEMS.gold.code,
            )
          )[0].n;
        const before = await goldStock();
        for (const s of [first, second]) {
          await openReturn(s.page);
          await s.page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
          await s.page.locator('tr').filter({ hasText: vchNo }).first().waitFor();
        }
        const del = async (s) => {
          const [r] = await Promise.all([
            s.page.waitForResponse(
              (x) => x.request().method() === 'DELETE' && /\/api\/sales-returns\//.test(x.url()),
            ),
            s.page
              .locator('tr')
              .filter({ hasText: vchNo })
              .first()
              .getByRole('button', { name: /Delete/ })
              .click(),
          ]);
          return r.status();
        };
        const one = await del(first);
        const two = await del(second);
        const after = await goldStock();
        assert.equal(one, 200);
        assert.equal(
          Math.round((before - after) * 1000) / 1000,
          10,
          `stock fell by ${before - after}, expected exactly 10`,
        );
        assert(
          two >= 400 && two < 500,
          `second delete answered ${two} (stock reversed once: ${before} → ${after})`,
        );
        return {
          observation: `first delete ${one}, second ${two}; stock ${before} → ${after}`,
          expected: 'second refused; stock reversed once',
          database: { before, after },
        };
      },
      {
        expected: { first: 200, second: '4xx (the voucher is gone)', stockReversed: 10 },
        observe: async (ctx) => ({
          audit: await ctx.rows(
            `SELECT "VCH_NO",count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' GROUP BY "VCH_NO" ORDER BY "VCH_NO" DESC LIMIT 3`,
          ),
        }),
      },
    ),

    C(
      'retry.double-click',
      'T13',
      'mutation',
      'Duplicate submission creates one return',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
        await page.getByRole('button', { name: 'Save', exact: true }).dblclick();
        await page.getByText('Return saved — Voucher #', { exact: false }).waitFor();
        await page.waitForTimeout(1500);
        const after = await counts(ctx);
        assert.equal(after.sl - before.sl, 1);
        return {
          observation: `created ${after.sl - before.sl}`,
          expected: 1,
          database: { before, after },
          downstream: { created: after.sl - before.sl },
        };
      },
    ),

    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'TR_SALE_RTN &Save mnemonic: Alt+S saves',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
        await cell(page, 0, 'Rate').press('Alt+s');
        await page
          .getByText('Return saved — Voucher #', { exact: false })
          .waitFor({ timeout: 5000 });
        const after = await counts(ctx);
        assert.equal(after.sl - before.sl, 1);
        return {
          observation: 'Alt+S saved the return',
          expected: 'save',
          database: { before, after },
          downstream: { created: 1 },
        };
      },
    ),

    C(
      'journey.sale-then-return',
      'T18',
      'mutation',
      "J07: a sale and its full return put the stock back, move the customer by the sale total less the return's line net and tax (SaleReturn_Ledr, B43), and the return reaches the register of the sales returns (Sales Report, Sales Reg)",
      async (ctx) => {
        const { page } = await ctx.session();
        const goldStock = async () =>
          (
            await ctx.rows(
              `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='-' THEN -"ITM_NWT" ELSE "ITM_NWT" END),0)::float n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
              ITEMS.gold.code,
            )
          )[0].n;
        const balance = async () =>
          (
            await ctx.rows(
              `SELECT coalesce(sum("DR_AMT"-"CR_AMT"),0)::float n FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
              PARTIES.local.code,
            )
          )[0].n;
        const [stock0, bal0] = [await goldStock(), await balance()];
        const sale = await sellOne(page);
        const ret = await createReturn(ctx, page);
        const [stock1, bal1] = [await goldStock(), await balance()];
        // The customer is debited the sale total and credited what SaleReturn_Ledr posts: each returned line's NET_AMT
        // (legs 01) and the TAX_AMT (leg 12), not the return's whole-rupee total (Ac_Ledr.cs:1324, :1349; B43), so a
        // full return of a whole-rupee line puts the customer back exactly; the amounts are checked in T03/T07.
        const total = async (book, vch, columns) =>
          (
            await ctx.rows(
              `SELECT (${columns})::float n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
              book,
              vch,
            )
          )[0]?.n;
        const [saleTot, retTot] = [
          await total('SL', sale, 'coalesce("TOT_AMT",0)'),
          await total(BOOK, ret, 'coalesce("RTN_NET_AMT",0)+coalesce("TAX_AMT",0)'),
        ];
        assert.equal(Math.round((stock1 - stock0) * 1000) / 1000, 0, 'stock back where it was');
        assert.equal(
          Math.round((bal1 - bal0) * 100) / 100,
          Math.round((saleTot - retTot) * 100) / 100,
          `customer moved by ${bal1 - bal0}; sale ${saleTot} − return ${retTot}`,
        );
        // Sales Report > Sales Reg, whose question "Sales Return (Creditnote) Report" is answered with Yes (RP_ALL.cs:7584).
        await page.goto('/reports/sales-report');
        await page.waitForLoadState('networkidle');
        await page.getByRole('button', { name: 'Sales Reg', exact: true }).click();
        const question = page
          .getByRole('dialog')
          .filter({ hasText: 'Sales Return (Creditnote) Report' });
        const [register] = await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/sales-report'),
          question.getByRole('button', { name: 'Yes', exact: true }).click(),
        ]);
        const listed = (await register.json()).rows.map((row) => row.voucherKey);
        assert.ok(listed.includes(`01|${BOOK}|${ret}`), JSON.stringify(listed));
        assert.ok(
          !listed.includes(`01|SL|${sale}`),
          'the register of the returns, not of the sales',
        );
        await page.getByRole('cell', { name: ret, exact: true }).first().waitFor();
        return {
          observation: `sale ${sale} + return ${ret}: stock Δ ${stock1 - stock0}, customer Δ ${bal1 - bal0}; return in the register`,
          expected: { stockDelta: 0, customerDelta: 'sale total − (return net + tax)' },
          database: { stock0, stock1, bal0, bal1, saleTot, retTot },
          downstream: { register: true },
        };
      },
      {
        expected: { stockDelta: 0, customerDelta: 'sale total − (return net + tax)' },
        observe: async (ctx) => ({
          customer: await ctx.rows(
            `SELECT "CO_BOOK","VCH_NO","DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2 ORDER BY row_id DESC LIMIT 8`,
            PARTIES.local.code,
          ),
        }),
      },
    ),

    C(
      'rollback.mid-write',
      'T14',
      'mutation',
      'TR_SALE_RTN writes the return header, lines, stock in and ledger legs table by table with no transaction around them, so a fault leaves the earlier tables behind; the web must leave the whole tenant byte-for-byte as it was after a fault on any one write, take no voucher number, and then save normally from the same screen. The faulted tables must be exactly the tables a real save writes',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
        // The tag counter row exists after the earlier cases' new tags, so the save updates it in place (B214).
        const [counter] = await ctx.rows(
          `SELECT count(*)::int n FROM "SRNO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
              AND coalesce("TAG_NO",'')=''`,
        );
        // B235: the counter is the row with a blank TAG_NO; per-tag rows sit beside it.
        assert.equal(counter.n, 1, 'one tag counter row for the location');
        const r = await rollbackMatrix(ctx, {
          tables: RETURN_WRITE_SET,
          updatedTables: ['SRNO_MAST'],
          book: BOOK,
          headerTable: 'SL_DATA',
          submit: () => saveReturn(page),
        });
        return {
          observation: `${r.attempts.map((a) => `${a.table} fault -> ${a.status}`).join(', ')}; every table of the tenant unchanged after each; then return ${r.vchNo} saved (201) with the expected number`,
          expected: { unchangedAfterEachFault: true, nextVoucherNo: r.expectedNo },
          database: { attempts: r.attempts, voucherNo: r.vchNo },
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
      'config.amount-type',
      'T15',
      'mutation',
      'TR_SALE_RTN.cs:4928-4960: SL_AMT_TYPE=F prices a return on fine and still rounds item/labour/total to whole rupees',
      async (ctx) => {
        const { page } = await ctx.session();
        await mustSet(page, 'CO_SET.SL_AMT_TYPE', 'F');
        try {
          await openReturn(page);
          await pickParty(page, PARTIES.local.code);
          await pickTax(page, 'GST 3%');
          await fillLine(page, 0, LINE_R);
          assert.equal(await cell(page, 0, 'NetAmt').inputValue(), '58525.00');
          const response = await saveReturn(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await header(ctx, vchNo);
          const [l] = await lines(ctx, vchNo);
          assert.deepEqual(
            [l.amt, l.lbr, l.net, h.net, h.tax, h.tot],
            [56091, 2434, 58525, 58525, 1755.75, 60281],
          );
          return {
            observation: `F-basis return ${vchNo}: item ${l.amt}, net ${l.net}, total ${h.tot}`,
            expected: { item: 56091, labour: 2434, net: 58525, tax: 1755.75, total: 60281 },
            database: { header: h, line: l },
            downstream: { total: h.tot },
          };
        } finally {
          await mustSet(page, 'CO_SET.SL_AMT_TYPE', 'N');
        }
      },
    ),
    C(
      'config.all-rof-remove-keeps-whole-rupees',
      'T15',
      'mutation',
      'TR_SALE_RTN.cs:4955, :4985 round item and labour to 0 decimals with no ALL_ROF_REMOVE branch (the Sale has one, TR_SALE.cs:10343-10362; N235/G247)',
      async (ctx) => {
        const { page } = await ctx.session();
        await mustSet(page, 'CO_SET.ALL_ROF_REMOVE', 'Y');
        try {
          const vchNo = await createReturn(ctx, page);
          const [h] = await header(ctx, vchNo);
          const [l] = await lines(ctx, vchNo);
          // ALL_ROF_REMOVE = Y would keep 61,234.50 on a Sale line; the return still stores 61,234.
          assert.deepEqual(
            [l.amt, l.lbr, l.net, h.net, h.tax, h.tot],
            [
              EXPECT_R.metal,
              EXPECT_R.labour,
              EXPECT_R.net,
              EXPECT_R.net,
              EXPECT_R.tax,
              EXPECT_R.total,
            ],
          );
          return {
            observation: `ALL_ROF_REMOVE=Y return ${vchNo}: item ${l.amt}, labour ${l.lbr}, net ${l.net}, total ${h.tot}`,
            expected: EXPECT_R,
            database: { header: h, line: l },
            downstream: { total: h.tot },
          };
        } finally {
          await mustSet(page, 'CO_SET.ALL_ROF_REMOVE', 'N');
        }
      },
    ),
    ...salesReturnFormCases(C, SCREEN),
    ...salesReturnProofCases(SCREEN),
    ...salesReturnKasarCases(SCREEN),
    // G506 on Sales Return (review of #816): a reopened return keeps its Cheque and Card accounts.
    ...salesReturnSettlementEnterCases(SCREEN),
    hiddenColumnCase(C, {
      ...{ grid: 'SALES RETURNE', table: 'SL_DETL_RTN', book: BOOK, source: 'TR_SALE_RTN.cs:3741' },
      enter: async (page) => {
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
      },
      open: openSaved,
      save: async (page) => {
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              /^\/api\/sales-returns(\/\d+)?$/.test(new URL(r.url()).pathname) &&
              ['POST', 'PUT'].includes(r.request().method()),
          ),
          page.getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        if (response.ok()) await closePrintMenu(page, response);
        return response;
      },
      texts: { DESIGN_NO: 'C10D', ITM_SIZE: '12' },
    }),
  ],
};
