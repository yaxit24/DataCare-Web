import assert from 'node:assert/strict';
import { rollbackMatrix } from '../faults.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { TENANT } from '../harness.mjs';
import { businessToday, dmy, fiscalYearStart } from '../fixtures/businessClock.mjs';
import { salesScreen as S } from './salesInvoice.mjs';
import { mustSet } from './settingsEffects.mjs';

/**
 * Feature: Sales → Sales Return, "New return" form (desktop TR_SALE_RTN, CurBookHelp("SALES RETURNE")).
 *
 * Expected values come from the desktop rules:
 * - TR_SALE_RTN.cs:4915-4931 prices a returned line by CO_SET.SL_AMT_TYPE, like the sale: 'N' (what seedCompany
 *   provisions) is (net + ghat) × rate, 'G' gross × rate, 'F' fine × rate. Making per gram is net × making.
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

// Returned line R: GLD22 gross 10.25, net 10, touch 91.6, rate 6123.45, making 237.5 /g
//   TR_SALE_RTN prices on CO_SET.SL_AMT_TYPE (N: net + ghat, TR_SALE_RTN.cs:4914-4931) and rounds each line
//   amount to whole rupees with Math.Round(x, 0), which is banker's rounding, whatever the rounding settings:
//   metal  = round(10 × 6,123.45 = 61,234.5) = 61,234   (:4955)
//   making = round(10 × 237.5)               =  2,375   (:4985)
//   net 63,609; tax = round(63,609 × 3%, TAX_ROF) = 1,908.27 (:16402; a blank TAX_ROF keeps the web's 2dp)
//   total = round(63,609 + 1,908.27, 0) = 65,517 (:16405, always whole rupees on a return)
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
const EXPECT_R = { metal: 61234, labour: 2375, net: 63609, tax: 1908.27, total: 65517 };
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

const field = (page, label) =>
  page
    .locator('.field')
    .filter({
      has: page.locator('label', { hasText: new RegExp(`^${label.replace(/[()]/g, '\\$&')}$`) }),
    })
    .locator('input,select')
    .first();
const grid = (page) =>
  page.locator('table', { has: page.locator('th', { hasText: 'Making/g' }) }).first();
const cell = (page, row, n) =>
  grid(page).locator('tbody tr').nth(row).locator(`td:nth-child(${n}) input`).first();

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
  // Columns: 1 item, 2 tag, 3 pcs, 4 gross, 5 net, 6 touch, 7 rate, 8 making/g.
  await cell(page, row, 1).fill(line.item);
  await cell(page, row, 1).press('Escape');
  for (const [n, value] of [
    [3, line.pcs],
    [4, line.gross],
    [5, line.net],
    [6, line.touch],
    [7, line.rate],
    [8, line.making],
  ])
    if (value !== undefined) await cell(page, row, n).fill(value);
}
async function saveReturn(page) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/sales-returns' && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Save Return', exact: true }).click(),
  ]);
  return response;
}
async function createReturn(
  ctx,
  page,
  // The provisioned SRT book opens with no tax (B211); these cases take the GST row from the list, as the operator does.
  { party = PARTIES.local.code, lines = [LINE_R], cash, tax = 'GST 3%' } = {},
) {
  await openReturn(page);
  await pickParty(page, party);
  if (tax) await pickTax(page, tax);
  for (const [i, line] of lines.entries()) {
    if (i) await page.getByRole('button', { name: '+ Add line', exact: true }).click();
    await fillLine(page, i, line);
  }
  if (cash) await field(page, 'Cash Amt').fill(cash);
  const response = await saveReturn(page);
  assert.equal(response.status(), 201, await response.text());
  const vchNo = String((await response.json()).vchNo).padStart(5, '0');
  await page.getByText(`Return saved — Voucher #${Number(vchNo)}`, { exact: false }).waitFor();
  return vchNo;
}
/** Load a saved return into the New return form (WP-27: Open Vch No + Open). */
async function openSaved(page, vchNo) {
  await field(page, 'Vch No').fill(vchNo);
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
 * Balanced but for the return bill's whole-rupee rounding, which is posted nowhere: the desktop return stores ROF_AMT 0
 * (TR_SALE_RTN.cs:12538) and posts no round-off leg (Ac_Ledr.cs:1321; owner decision 1B, 2026-11-27).
 */
const balanced = (rows) => {
  const dr = rows.reduce((s, r) => s + r.dr, 0);
  const cr = rows.reduce((s, r) => s + r.cr, 0);
  return dr > 0 && Math.abs(dr - cr) <= 0.5 + 1e-9;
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

export const salesReturn = {
  feature: 'sales-return',
  title: 'Sales → Sales Return, New return (TR_SALE_RTN)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/sale-return/page.tsx',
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
    'web/apps/web/lib/saleReturnEdit.ts',
    'web/apps/web/test/features/modules/salesReturn.mjs',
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
        assert.equal(await cell(page, 0, 2).getAttribute('placeholder'), 'new tag');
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
      'formula.net-basis',
      'T03',
      'read-only',
      'TR_SALE_RTN.cs:4914-4931, 4955, 4985: SL_AMT_TYPE=N prices the returned line on (net + ghat) × rate in whole rupees — 61,234 + making 2,375 = 63,609',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
        const row = grid(page).locator('tbody tr').first();
        await page.waitForTimeout(500);
        const text = await row.innerText();
        assert.match(
          text,
          /63,609(\.00)?(?![.\d])/,
          `returned line shows ${text.replace(/\s+/g, ' ')}`,
        );
        return { observation: `preview row: ${text.replace(/\s+/g, ' ')}`, expected: EXPECT_R };
      },
      { expected: EXPECT_R },
    ),

    C(
      'create.amount-net-basis',
      'T07',
      'mutation',
      'TR_SALE_RTN.cs:4914-4931, 4955, 4985, 16402-16405: the saved return stores 61,234 + 2,375, tax 1,908.27 and credits 65,517 for a 10 g line at 6,123.45 with 237.5 making',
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
        assert.equal(
          credit(g, PARTIES.local.code),
          h.tot,
          'customer credited with the return total',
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
          expected: { stock: '+10', customerCredit: 'bill total' },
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
        const item = await cell(page, 0, 1).inputValue();
        const net = await cell(page, 0, 5).inputValue();
        assert.deepEqual([party, item, net], [PARTIES.local.code, ITEMS.gold.code, '10']);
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
            net: '10',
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
          net: '10',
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
        await page.getByRole('button', { name: '+ Add line', exact: true }).click();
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
        await field(page, 'Inter-state').selectOption({ index: 1 });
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
        const item = await cell(page, 0, 1).inputValue();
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
        const shown = Number(h.tot).toLocaleString('en-IN', { minimumFractionDigits: 2 });
        assert(html.includes(shown) || html.includes(String(h.tot)), `credit note shows ${shown}`);
        // The returned line is printed: item code and its weight (the old /sales/credit-note read SL_DETL: no lines).
        assert(html.includes(ITEMS.gold.code), `credit note lists ${ITEMS.gold.code}`);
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
        return {
          observation: `saved return ${vchNo} reopened with ${ITEMS.gold.code}`,
          expected: 'reopens with its lines',
        };
      },
    ),

    C(
      'edit.numeric',
      'T09',
      'mutation',
      'TR_SALE_RTN.cs:12496 rewrites a saved return under its own number (WP-27 Gap 1, decision D12): net 10 -> 9 gives metal round(55,111.05) = 55,111, making round(2,137.5) = 2,138, net 57,249, total round(58,966.47) = 58,966',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await openSaved(page, vchNo);
        assert.equal(await cell(page, 0, 5).inputValue(), '10');
        await cell(page, 0, 5).fill('9');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === `/api/sales-returns/${vchNo}` &&
              r.request().method() === 'PUT',
          ),
          page.getByRole('button', { name: 'Save Return', exact: true }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        const [h] = await header(ctx, vchNo);
        const rows = await lines(ctx, vchNo);
        const legs = await ledger(ctx, vchNo);
        const expected = { nwt: 9, amt: 55111, lbr: 2138, net: 57249, total: 58966 };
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
        await page.getByRole('button', { name: 'Save Return', exact: true }).click();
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
          // The Counter column is in the full grid (MSG_PR column 4).
          await page.getByTestId('sale-return-grid-mode').click();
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
      'U14: tVchNo_KeyDown (TR_SALE_RTN.cs:15485-15510): Down steps to the previous saved return (BtnFirst_Click :15546), Up to the next (BtnLast_Click :15575), F1 opens the voucher list (BtnF1_Click :15297)',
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
        await page
          .locator('button[data-voucher-load]')
          .first()
          .waitFor({ state: 'visible', timeout: 10_000 });
        await page.waitForFunction(
          () => document.activeElement?.hasAttribute('data-voucher-load') === true,
          null,
          { timeout: 5000 },
        );
        return {
          observation: `Down opened ${second} then ${first}; Up opened ${second}; F1 opened the list`,
          expected: { down: [second, first], up: second, f1: 'voucher list' },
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
        const vchNo = await createReturn(ctx, page);
        const menu = page.getByRole('dialog', { name: 'Print Menu' });
        await menu.waitFor();
        assert.equal(await menu.getByLabel('Original').isChecked(), true);
        assert.equal(await menu.getByLabel('Duplicate').isChecked(), false);
        assert.equal(await menu.getByLabel('Triplicate').isChecked(), false);
        // CLEAR_DATA: the next voucher starts blank.
        assert.equal(await cell(page, 0, 1).inputValue(), '');
        assert.equal(await field(page, 'Party (AC_CODE)').inputValue(), '');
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
        assert.ok(body.toString('utf8').includes(ITEMS.gold.code));
        await menu.waitFor({ state: 'detached' });
        return {
          observation: `voucher ${vchNo}: Print Menu shown, form cleared, View opened the credit note`,
          expected: 'Print Menu after save; View prints the saved voucher',
          output: body,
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
        assert.equal(await cell(page, 0, 1).inputValue(), '');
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
        await field(page, 'Vch No').fill(vchNo);
        await field(page, 'Vch No').press('Enter');
        await page.waitForFunction(
          () => document.querySelector('table.grid tbody tr td:nth-child(5) input')?.value === '10',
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
          .getByRole('button', { name: 'Save Return', exact: true })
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
        await page.getByRole('button', { name: 'Save Return', exact: true }).dblclick();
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
        await cell(page, 0, 7).press('Alt+s');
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
      'J07: a sale and its full return put the stock back, move the customer by the sale total less the return total, and the return reaches the sales-return register',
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
        // The customer is debited the sale total and credited the return total. The two can differ by paise on
        // the desktop too (TR_SALE rounds its total with TOT_AMT_ROF, TR_SALE_RTN.cs:16405 always to whole rupees),
        // so the journey checks the ledger against the two stored documents; the amounts are checked in T03/T07.
        const total = async (book, vch) =>
          (
            await ctx.rows(
              // A sale's value is TOT_AMT, a return's RTN_TOT_AMT (TR_SALE_RTN.cs:12668, :12789).
              `SELECT (coalesce("TOT_AMT",0)+coalesce("RTN_TOT_AMT",0))::float n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
              book,
              vch,
            )
          )[0]?.n;
        const [saleTot, retTot] = [await total('SL', sale), await total(BOOK, ret)];
        assert.equal(Math.round((stock1 - stock0) * 1000) / 1000, 0, 'stock back where it was');
        assert.equal(
          Math.round((bal1 - bal0) * 100) / 100,
          Math.round((saleTot - retTot) * 100) / 100,
          `customer moved by ${bal1 - bal0}; sale ${saleTot} − return ${retTot}`,
        );
        await page.goto('/reports/sales-return-register');
        await page.getByRole('button', { name: 'Run', exact: true }).click();
        await page.locator('table.grid tbody tr').filter({ hasText: ret }).first().waitFor();
        return {
          observation: `sale ${sale} + return ${ret}: stock Δ ${stock1 - stock0}, customer Δ ${bal1 - bal0}; return in the register`,
          expected: { stockDelta: 0, customerDelta: 'sale total − return total' },
          database: { stock0, stock1, bal0, bal1, saleTot, retTot },
          downstream: { register: true },
        };
      },
      {
        expected: { stockDelta: 0, customerDelta: 'sale total − return total' },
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
          `SELECT count(*)::int n FROM "SRNO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'`,
        );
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
          const row = grid(page).locator('tbody tr').first();
          await page.waitForTimeout(500);
          assert.match(await row.innerText(), /58,466(\.00)?(?![.\d])/);
          const response = await saveReturn(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await header(ctx, vchNo);
          const [l] = await lines(ctx, vchNo);
          assert.deepEqual(
            [l.amt, l.lbr, l.net, h.net, h.tax, h.tot],
            [56091, 2375, 58466, 58466, 1753.98, 60220],
          );
          return {
            observation: `F-basis return ${vchNo}: item ${l.amt}, net ${l.net}, total ${h.tot}`,
            expected: { item: 56091, labour: 2375, net: 58466, tax: 1753.98, total: 60220 },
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
  ],
};
