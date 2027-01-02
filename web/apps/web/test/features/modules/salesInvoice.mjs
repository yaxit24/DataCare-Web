import { neighbourTaxRaceCase } from './bookTaxRace.mjs';
import { openSettlement } from './salesFold.mjs';
import { closePrintMenu } from './printMenu.mjs';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { OWN_COMPANY_RIGHTS, ownCompanyRights } from './companyRights.mjs';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import {
  FIXTURE_MANIFEST,
  ITEMS,
  PARTIES,
  USERS,
  sentinelSnapshot,
} from '../fixtures/catalogue.mjs';
import {
  DAY as APPROVAL_DAY,
  ISSUE_BOOK as APPROVAL_BOOK,
  YEAR as APPROVAL_YEAR,
  approvalRows,
  createIssue as createApprovalIssue,
  deleteSaleInScreen,
  seedApprovalTag,
  tagState,
} from './approvalHelpers.mjs';
import { rollbackMatrix } from '../faults.mjs';
import { salesInvoiceResidualCases } from './salesInvoiceResiduals.mjs';
import { voucherShellCases } from './voucherShell.mjs';
import { salesInvoiceOrderAdvanceCases } from './salesInvoiceOrderAdvance.mjs';
import { salesInvoiceLinkedOldCases } from './salesInvoiceLinkedOld.mjs';
import { salesInvoicePrintCases } from './salesInvoicePrint.mjs';
import { salesInvoiceWpT3Cases } from './salesInvoiceWpT3.mjs';
import { salesSettlementEnterCases } from './salesSettlementEnter.mjs';
// WP-T3F and U135 (the Party Name box's F1 address help and mobile search, TR_SALE.cs:19484-19580).
import { salesInvoiceWpT3fCases } from './salesInvoiceWpT3f.mjs';
import { salesInvoiceWpT3gCases } from './salesInvoiceWpT3g.mjs';
import { salesInvoiceLiteMrpCases } from './salesInvoiceLiteMrp.mjs';
import { salesInvoiceFx4Cases } from './salesInvoiceFx4.mjs';
import { salesInvoiceFx12Cases } from './salesInvoiceFx12.mjs';
import { salesInvoiceNwtLockCases } from './salesInvoiceNwtLock.mjs';
import { salesInvoiceC8Cases } from './salesInvoiceC8.mjs';
import { salesInvoiceRoughCases } from './salesInvoiceRough.mjs';
import { salesInvoiceFx15Cases } from './salesInvoiceFx15.mjs';
import { salesProofCases } from './salesProofs.mjs';
import { salesNoRateCases } from './salesNoRate.mjs';
import { salesInvoiceFx14Cases } from './salesInvoiceFx14.mjs';
import { settingsClerkReadCase } from './settingsClerkRead.mjs';
import { collectQuestions, readablePinnedRefusal, withoutRights } from './pinnedRefusal.mjs';

/**
 * Feature: Sales → Sales Invoice (desktop TR_SALE, opened by MDI_FORM.cs:7918-7919 CurBookHelp("SALES")). WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 *
 * Expected values are computed here from the desktop rules, not read from the web code:
 * - TR_SALE.cs CommPassTotal (10716-10936): with CO_SET.SL_AMT_TYPE='N' (what seedCompany provisions) a line is
 *   priced on net weight: ITM_AMT = netWt × rate; labour per gram LBR_AMT = netWt × making; fine =
 *   round(netWt × touch / 100, 3). ITM_AMT and LBR_AMT are each ONE Math.Round to the Sale line precision, which
 *   CommPassTotal hardcodes: 0 decimals, or 2 under ALL_ROF_REMOVE = 'Y' (TR_SALE.cs:10343-10362; N235/G247). The
 *   seeded company leaves ALL_ROF_REMOVE blank, so line amounts are whole rupees (.NET Math.Round: half to even).
 *   TOT_AMT_ROF and TAX_ROF, blank on a web-provisioned company, round the bill totals and tax at 2 decimals
 *   (packages/core/src/roundingPolicy.ts; the desktop itself always stores the flag, MS_OPNCOMP.cs:991).
 * - GST on (Σ line net − discount); intra-state splits into CGST = SGST = tax / 2, inter-state is IGST.
 * - Delete writes DELETE_DATA (TR_SALE.cs:16316-16322) and reverses stock and ledger.
 * Every amount below is a hand calculation; the comment beside it shows the arithmetic.
 */

const BOOK = 'SL';
/** Read at use time: the runner sets the per-run password after this module is imported. */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

// --- independent expectations ---------------------------------------------------------------------------------
// Line amounts in whole rupees (blank ALL_ROF_REMOVE); bill totals and tax at 2 decimals (blank TOT_AMT_ROF / TAX_ROF).
// Line A: GLD22, 10.000 g, touch 91.6, rate 6123.45, making 237.5 /g
//   metal  = Math.Round(10 × 6123.45 = 61,234.5, 0) = 61,234 (half to even)
//   labour = Math.Round(10 × 237.5, 0)               =  2,375
//   net    = 63,609;  fine = 9.160
// Line B: SLV92, 50.000 g, touch 92.5, rate 85.5, no making
//   metal  = 50 × 85.5                =  4,275.00;  fine = 46.250
const LINE_A = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '10.25',
  net: '10',
  touch: '91.6',
  rate: '6123.45',
  making: '237.5',
};
const LINE_B = {
  item: ITEMS.silver.code,
  pcs: '2',
  gross: '50.4',
  net: '50',
  touch: '92.5',
  rate: '85.5',
};
const EXPECT_A = { metal: 61234, labour: 2375, net: 63609, fine: 9.16 };
const EXPECT_B = { metal: 4275, labour: 0, net: 4275, fine: 46.25 };

/** Single line A, 3% GST intra-state: tax = 63,609 × 3% = 1,908.27.
 *  TR_SALE.cs stores SGST_TAX = CGST_TAX = Val(tax) / 2.0 WITHOUT rounding: 954.135 each.
 *  total = 63,609 + 1,908.27 = 65,517.27. */
const ONE_LINE = {
  net: 63609,
  taxable: 63609,
  tax: 1908.27,
  cgst: 954.135,
  sgst: 954.135,
  igst: 0,
  total: 65517.27,
};
/** Lines A + B: net 67,884; tax 3% = 2,036.52. */
const TWO_LINES = { net: 67884, taxable: 67884, tax: 2036.52 };

// --- screen helpers -----------------------------------------------------------------------------------------
const cell = (page, row, column) =>
  page.locator(`[data-grid-row="${row}"][data-grid-column="${column}"] input`).first();
const field = (page, label) =>
  page
    .locator('.field')
    .filter({ has: page.locator('label', { hasText: new RegExp(`^${label}$`) }) })
    .locator('input,select')
    .first();

/** `viaMenu`: by the Sales menu link from the page already open (a client navigation; the layout stays). */
async function openSales(page, { viaMenu = false } = {}) {
  if (viaMenu) await page.locator('nav a[href="/txn/sales"]').click();
  else await page.goto('/txn/sales');
  await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'the provisioned SALES book is selected');
  // B100: a new bill holds no tax until the book's tax list answers (components/SaleTaxField.tsx), so a case that
  // types and saves at once does not save a bill the list has not reached yet.
  await page.waitForFunction(
    () => (document.querySelector('select[aria-label="Tax"]')?.options.length ?? 0) > 1,
  );
  return book;
}

async function pickParty(page, code) {
  const party = page.getByPlaceholder('search accounts… (F1)').first();
  await party.fill(code);
  await party.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await party.press('Enter');
  // The cursor goes on to TagNo (or the name); a cell filled before that would lose its item list again.
  const box = await party.elementHandle();
  await page.waitForFunction((el) => document.activeElement !== el, box);
}

async function fillLine(page, row, line) {
  // Grid columns (sales/page.tsx gridCell): 0 item, 2 pcs, 3 gross, 4 net, 5 touch, 6 rate, 7 making/g.
  await cell(page, row, 0).fill(line.item);
  await cell(page, row, 0).press('Escape');
  const values = {
    2: line.pcs,
    3: line.gross,
    4: line.net,
    5: line.touch,
    6: line.rate,
    7: line.making,
  };
  for (const [column, value] of Object.entries(values))
    if (value !== undefined) await cell(page, row, Number(column)).fill(value);
}

/** The Totals panel values as numbers, keyed by their caption. */
async function valueIs(box, want) {
  for (let i = 0; i < 80 && (await box.inputValue()) !== want; i++)
    await box.page().waitForTimeout(100);
  assert.equal(await box.inputValue(), want);
}
async function screenTotals(page) {
  const list = page.getByRole('group', { name: 'Totals', exact: true });
  const read = async (caption) =>
    Number(
      (
        await list.locator('.totals-line', { hasText: caption }).locator('.kpi').innerText()
      ).replace(/,/g, ''),
    );
  // SAL-526: the labels of MSG2_TOTAL (TR_SALE.cs:17826-17871).
  return {
    net: await read('Net Amt :'),
    tax: await read('Tax Amt :'),
    total: await read('Total Amt :'),
  };
}

/** Saves; the Print Menu the save opens is closed unless `keepMenu`. */
async function save(page, label = 'Save', { keepMenu = false } = {}) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        /\/api\/sales(\/|$)/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
    ),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}

/** The bar's Print, the Print Menu (MS_PRINT, TR_SALE.cs:16260) with Original ticked, and its Print. */
async function printFromMenu(page, alsoTick = []) {
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Print Menu' });
  for (const copy of alsoTick) await menu.getByLabel(copy, { exact: true }).check();
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    menu.getByRole('button', { name: 'Print', exact: true }).click(),
  ]);
  return popup;
}

async function loadVoucher(page, vchNo) {
  await fillVoucherNo(page, vchNo);
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page
    .getByTestId('sales-loaded')
    .filter({ hasText: `Loaded #${vchNo}` })
    .waitFor();
}

/** The bill's Tax list (components/SaleTaxField.tsx): TAX_MAST header rows by name, each option's value its code. */
const taxBox = (page) => page.getByRole('combobox', { name: 'Tax', exact: true });
/** The Tax list once it shows `code`: a new bill takes the book's default when GET /sales/taxes answers. */
/** Pick a book and wait for its tax list (B100: GET /sales/taxes?coBook=). */
async function chooseSaleBook(page, book, code) {
  await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === '/api/sales/taxes' &&
        new URL(r.url()).searchParams.get('coBook') === code,
    ),
    book.selectOption(code),
  ]);
}
async function shownTax(page, code) {
  const box = taxBox(page);
  for (let i = 0; i < 50 && (await box.inputValue()) !== code; i++) await page.waitForTimeout(100);
  return {
    code: await box.inputValue(),
    name: (await box.locator('option:checked').innerText()).trim(),
    pct: await field(page, 'Tax %').inputValue(),
  };
}

// --- database observers ---------------------------------------------------------------------------------------
const header = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "VCH_NO","AC_CODE","NET_AMT"::float net,"DISC_AMT"::float disc,"TAX_AMT"::float tax,"CGST_TAX"::float cgst,
            "SGST_TAX"::float sgst,"IGST_TAX"::float igst,"TOT_AMT"::float tot,"CASH_AMT"::float cash,"CHQ_AMT"::float chq,
            "BANK_AC","BILL_NO","VCH_TIME"
       FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    vchNo,
  );
const lines = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"IT_CODE" it,"ITM_NWT"::float nwt,"ITM_FINE"::float fine,"ITM_AMT"::float amt,
            "LBR_AMT"::float lbr,"NET_AMT"::float net,"ITM_RATE"::float rate
       FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    vchNo,
  );
const ledger = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
      WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    vchNo,
  );
const stock = (ctx, vchNo) =>
  ctx.rows(
    `SELECT "IT_CODE" it,"ITM_SIGN" sign,"ITM_NWT"::float nwt FROM "MAIN_STOCK"
      WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "IT_CODE"`,
    vchNo,
  );
const counts = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(*) FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int sl,
              (SELECT count(*) FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int detl,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ac,
              (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int stk`,
    )
  )[0];
const balanced = (rows) => {
  const dr = rows.reduce((s, r) => s + r.dr, 0);
  const cr = rows.reduce((s, r) => s + r.cr, 0);
  return Math.abs(dr - cr) < 0.005 && dr > 0;
};

/** Create a one-line sale through the screen and return its voucher number. */
async function createOneLine(ctx, page, { party = PARTIES.local.code, cash } = {}) {
  await openSales(page);
  await pickParty(page, party);
  await fillLine(page, 0, LINE_A);
  if (cash) await field(page, 'Cash ₹').fill(cash);
  const response = await save(page);
  assert.equal(response.status(), 201, await response.text());
  const body = await response.json();
  await page.getByText(`Saved — Voucher #${body.vchNo}`, { exact: false }).waitFor();
  return String(body.vchNo).padStart(5, '0');
}

async function registerRow(page, vchNo) {
  await page.goto('/reports/sales-register');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  const row = page.locator('table.grid tbody tr').filter({ hasText: vchNo }).first();
  await row.waitFor();
  return row.innerText();
}

// --- the matrix ----------------------------------------------------------------------------------------------
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `sales-invoice.${id}`,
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

export const salesInvoice = {
  feature: 'sales-invoice',
  title: 'Sales → Sales Invoice (TR_SALE)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/sales/page.tsx',
    'web/apps/api/src/modules/sales/sales.ts',
    'web/apps/api/src/modules/sales/approvalSaleReferences.ts',
    'web/apps/api/src/routes/txn.ts',
    'web/apps/web/test/features/modules/salesInvoice.mjs',
    'web/apps/web/test/features/modules/salesInvoiceResiduals.mjs',
    'web/apps/web/test/features/modules/salesInvoiceFx14.mjs',
    'web/apps/web/test/features/modules/salesInvoiceNwtLock.mjs',
    'web/apps/web/components/SaleItemsGrid.tsx',
    'web/apps/web/lib/saleWeightLock.ts',
    'web/apps/web/test/features/modules/salesProofs.mjs',
    'web/apps/web/test/features/modules/salesNoRate.mjs',
    'web/apps/web/lib/noRateQuestion.ts',
    'web/apps/web/app/(app)/txn/sales/useSaleNoRate.tsx',
    'web/apps/api/src/modules/sales/saleDayRates.ts',
    'web/apps/web/app/(app)/txn/sales/SaleSettlementPanel.tsx',
    'web/apps/web/app/(app)/txn/sales/SaleVoucherNo.tsx',
    'web/apps/web/app/(app)/txn/sales/useSaleRowHelps.tsx',
    'web/apps/api/src/modules/sales/saleHelps.ts',
    'web/apps/web/test/features/modules/voucherShell.mjs',
    'web/apps/web/test/features/modules/salesInvoiceLinkedOld.mjs',
    'web/apps/web/test/features/modules/oldPurchasePrint.mjs',
    'web/apps/web/components/OldPurchasePrintQuestion.tsx',
    'web/apps/web/test/features/modules/salesInvoicePrint.mjs',
    'web/apps/api/src/modules/sales/invoice.ts',
    'web/apps/api/src/modules/documents/docChrome.ts',
    'web/apps/api/src/modules/documents/saleSettlement.ts',
    'web/apps/web/components/LinkedOldPurchaseModal.tsx',
    'web/apps/web/components/SaleOldGoldGrid.tsx',
    'web/apps/web/components/PurchaseEntryForm.tsx',
    'web/apps/api/src/modules/sales/linkedOldPurchaseSale.ts',
    'web/apps/web/components/SaleResidualPanel.tsx',
    'web/apps/web/components/SaleTaxField.tsx',
    'web/apps/web/lib/saleTax.ts',
    'web/apps/api/src/modules/shared/taxPolicy.ts',
    'web/apps/api/src/routes/saleVoucher.ts',
    'web/apps/web/lib/saleResidual.ts',
    'web/apps/api/src/modules/sales/saleResiduals.ts',
    'web/apps/api/src/modules/sales/saleRead.ts',
    'web/apps/api/src/modules/sales/salePrintChoice.ts',
    'web/apps/web/test/features/faults.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    SL_AMT_TYPE: 'N (seedCompany)',
    NEGATIVE_STK_SALE: 'blank → Y',
    TOT_AMT_ROF: 'blank → default',
  },
  cases: [
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Sales', open: openSales },
      // The same loose line on both screens: labour without ghat (LBR_WITH_GHT=N) shows in the totals.
      figures: async (page) => {
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        return page.getByRole('group', { name: 'Totals', exact: true }).innerText();
      },
    }),
    blankEnterHelpCase(C, {
      source: 'TR_SALE.cs:17877 tEmpCode_KeyDown',
      boxes: [['/txn/sales', 'Employee', 'label']],
    }),
    C('rights.own-company-rows', 'T11', 'refusal', OWN_COMPANY_RIGHTS, async (ctx) =>
      ownCompanyRights(ctx, {
        login: as(USERS.clerk.user),
        main: 'Sales',
        sub: 'Sales Return',
        href: '/txn/sale-return',
        probe: '/api/vouchers/recent?table=SL_DATA&book=SRT',
      }),
    ),
    C(
      'rights.voucher-list-follows-book-rights',
      'T11',
      'refusal',
      'N207 (G220): the recent-voucher list reads a book only for a user who may open its menu (MDI_FORM.cs CurBookHelp).',
      async (ctx) => {
        const clerk = await ctx.session(as(USERS.clerk.user));
        await clerk.page.goto('/txn/sales');
        const status = (url) =>
          clerk.page.evaluate(
            async (u) => (await fetch(u, { credentials: 'include' })).status,
            url,
          );
        const own = await status(`/api/vouchers/recent?table=SL_DATA&book=${BOOK}`);
        const contra = await status('/api/vouchers/recent?table=CONTRA_DATA&book=CON');
        assert.equal(own, 200);
        assert.equal(contra, 403);
        return {
          observation: `clerk: SL_DATA ${BOOK} ${own}, CONTRA_DATA CON ${contra}`,
          expected: 'the clerk lists only books whose menu it may open',
          database: { unchanged: true },
        };
      },
    ),
    C(
      'rights.old-gold-window-reads',
      'T11',
      'refusal',
      "B389: the Sale's Old Gold cell opens TR_PURC without the Purchase menu's View check (TR_SALE.cs:18756-18834, MDI_FORM.cs:7039). The clerk's Sales right reads the window's entry helps, and only what the window draws (tax help and Column Setup, no narrations or employee); the stored purchases stay closed.",
      async (ctx) => {
        const clerk = await ctx.session(as(USERS.clerk.user));
        await openSales(clerk.page);
        // The session context headers, as every voucher read sends them (purchaseProofs.mjs removeVoucher); without
        // them a voucher read answers 409 before its rights are looked at.
        const me = await (await clerk.page.request.get('/api/me')).json();
        const headers = {
          'x-session-context-id': me.context.sessionId,
          'x-session-context-epoch': String(me.context.contextEpoch),
        };
        const helps = await clerk.page.request.get('/api/purchases/entry-helps', { headers });
        const voucher = await clerk.page.request.get('/api/purchases/00001?coBook=PR', {
          headers,
        });
        const read = {
          helps: helps.status(),
          keys: Object.keys(await helps.json()).sort(),
          voucher: voucher.status(),
        };
        assert.deepEqual(read, {
          helps: 200,
          keys: ['columns', 'oldGoldWindowOnly', 'tagColumns', 'tagStoneColumns', 'taxes'],
          voucher: 403,
        });
        return {
          observation: `clerk: entry helps ${read.helps} with ${read.keys.join(', ')}; purchase voucher ${read.voucher}`,
          expected: 'the window reads open with the Sales right, the purchase voucher does not',
          database: { unchanged: true },
        };
      },
    ),
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'MDI_FORM.cs:7918-7919 CurBookHelp("SALES"): only SALES books; the only one is preselected. TR_SALE.cs:14168-14184 CLEAR_DATA: a T book opens with MsTaxCode, CO_SET.TAX_CODE or 10 when blank (MS_OPNCOMP.cs:704, :869-872), its name and rate',
      async (ctx) => {
        const { page } = await ctx.session();
        const book = await openSales(page);
        const offered = (await book.locator('option').allTextContents()).filter((t) =>
          t.includes('—'),
        );
        assert.deepEqual(offered, ['SL — Sales'], 'only SALES-family books are offered');
        const tax = await shownTax(page, '10');
        assert.deepEqual(tax, { code: '10', name: 'GST 3%', pct: '3' }, 'default tax');
        const party = await page.getByPlaceholder('search accounts… (F1)').first().inputValue();
        assert.equal(party, 'WALKIN', 'walk-in party default (G124)');
        await ctx.shot(page, 'defaults');
        return {
          observation: `book list ${JSON.stringify(offered)}, tax ${JSON.stringify(tax)}, party WALKIN`,
          expected: {
            offered: ['SL — Sales'],
            tax: { code: '10', name: 'GST 3%', pct: '3' },
            party: 'WALKIN',
          },
        };
      },
    ),

    C(
      'entry.book-list-search',
      'T01',
      'read-only',
      'B439: with several SALES books the screen opens on the list of them. MS_BOOKLIST.cs:545-660 tSearchText_TextChanged: a letter of the code or the name puts the cursor on the book that starts with it and hides none; Enter takes that book, not the first.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        let real;
        // The shop has one SALES book; two more around it in the list, as a shop with an estimate book has.
        await page.route(/\/context\/books$/, async (route) => {
          const response = await route.fetch();
          const rows = await response.json();
          real = rows.find((row) => row.MAIN_BOOK === 'SALES');
          const more = (CO_BOOK, BOOK_NAME) => ({ ...real, CO_BOOK, BOOK_NAME });
          await route.fulfill({
            response,
            json: [...rows, more('Z91', 'AAA ESTIMATE'), more('Z92', 'ZZZ SALES')],
          });
        });
        await page.goto('/txn/sales');
        const current = page.getByTestId('book-list').locator('tr[aria-selected="true"]');
        await current.waitFor();
        assert.equal(await current.getAttribute('data-code'), 'Z91', 'opens on the first by name');
        for (const [text, code] of [
          ['zzz', 'Z92'],
          [real.CO_BOOK, real.CO_BOOK],
        ]) {
          await page.getByLabel('Help search', { exact: true }).fill('');
          await page.keyboard.type(text);
          await page
            .getByTestId('book-list')
            .locator(`tr[aria-selected="true"][data-code="${code}"]`)
            .waitFor({ timeout: 5_000 })
            .catch(() => undefined);
          assert.equal(await current.getAttribute('data-code'), code, `typing ${text}`);
          assert.equal(await page.getByTestId('book-list').locator('tr').count(), 3, 'none hidden');
        }
        await ctx.shot(page, 'book-list-search');
        // The form behind is drawn again with each answer that comes: no letter typed meanwhile is lost.
        const search = page.getByLabel('Help search', { exact: true });
        const typed = 'SL'.repeat(150);
        let n = 0;
        await page.route(
          (url) => url.pathname.startsWith('/api/') && !url.pathname.endsWith('/context/books'),
          async (route) => {
            await new Promise((done) => setTimeout(done, (n += 1) * 37));
            await route.continue().catch(() => undefined);
          },
        );
        for (let i = 0; i < 4; i++) {
          n = 0;
          await page.reload();
          await current.waitFor();
          await page.keyboard.type(typed, { delay: 4 });
          assert.equal(await search.inputValue(), typed, 'every letter typed');
        }
        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await search.fill('');
        await page.keyboard.type(real.CO_BOOK);
        await page
          .getByTestId('book-list')
          .locator(`tr[aria-selected="true"][data-code="${real.CO_BOOK}"]`)
          .waitFor();
        await page.keyboard.press('Enter');
        await page.getByTestId('book-list').waitFor({ state: 'detached' });
        assert.equal(await page.getByLabel('Configured book').inputValue(), real.CO_BOOK);
        return {
          expected: { first: 'Z91', taken: real.CO_BOOK, rows: 3 },
          observation: `the list opened on Z91; "zzz" went to Z92 and "${real.CO_BOOK}" to ${real.CO_BOOK}, which Enter took`,
        };
      },
    ),
    C(
      'tax.second-master-same-rate',
      'T15',
      'mutation',
      'B100: TR_SALE takes the bill tax by CODE. CLEAR_DATA opens a T book with MsTaxCode (TR_SALE.cs:14168-14184); a name picks a header row, rate and code (:18660-18724, help :18668 SR_NO = 0 ORDER BY TAX_CODE); the save stores MSG2_TOTAL[2, 4] as TAX_CODE (:15203); Ac_Tax Sales_GST and Ac_Ledr Sales_Ledr read that code (D.SR_NO = 0 for TAX_AC). A second 3% master must not stop a 3% sale. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const second = { code: '21', name: 'GST 3% SECOND', account: 'TXB21' };
        const exec = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
        const clean = async () => {
          await exec(`DELETE FROM "TAX_MAST" WHERE tenant_id=$1 AND "TAX_CODE"=$2`, second.code);
          await exec(`DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`, second.account);
        };
        const saved = [];
        await clean();
        // The operator's second 3% tax as MS_TAX writes it: a header row and its SGST / CGST / IGST rows.
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
           VALUES ($1,'01','01',$2,'GST 3% SECOND OUTPUT','12')`,
          second.account,
        );
        for (const [sr, group, name, pct] of [
          [0, 'N', second.name, 3],
          [1, 'SGST', 'SGST 1.5%', 1.5],
          [2, 'CGST', 'CGST 1.5%', 1.5],
          [3, 'IGST', 'IGST 3%', 3],
        ])
          await exec(
            `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC","TAX_AC")
             VALUES ($1,'01',$2,$3,$4,$5,$6,$7)`,
            second.code,
            sr,
            group,
            name,
            pct,
            second.account,
          );
        const facts = async (vchNo) => {
          const [h] = await ctx.rows(
            `SELECT btrim("TAX_CODE"::text) code,"TAX_PRC"::float pct,"TAX_AMT"::float tax FROM "SL_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const register = await ctx.rows(
            `SELECT btrim("TAX_TYPE"::text) type,btrim("TAX_CODE"::text) code,"TAX_AMT"::float amt FROM "TAX_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          const legs = await ctx.rows(
            `SELECT btrim("AC_CODE"::text) ac,"CR_AMT"::float cr FROM "AC_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND btrim("AC_CODE"::text) IN ('GST',$3)`,
            vchNo,
            second.account,
          );
          return { header: h, register, legs };
        };
        const bill = async () => {
          await pickParty(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_A);
        };
        const saveBill = async () => {
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          saved.push(vchNo);
          return vchNo;
        };
        // Cleanup never throws: a failure is collected and asserted after it, so it cannot hide the case's own
        // failure, and the tax master is removed even when a sale could not be.
        const cleanupFailures = [];
        let outcome;
        try {
          await openSales(page);
          const opening = await shownTax(page, '10');
          const offered = await taxBox(page).locator('option').allTextContents();
          assert.deepEqual(opening, { code: '10', name: 'GST 3%', pct: '3' }, 'the book default');
          assert.ok(offered.includes(second.name), `the second master is offered: ${offered}`);
          await bill();
          // Before B100 the screen sent only 3% and the save answered 400 "tax rate maps to multiple
          // configurations: 3".
          const byDefault = await saveBill();
          const first = await facts(byDefault);
          // 63,609 x 3% = 1,908.27 (ONE_LINE); SGST = CGST = 954.135.
          assert.deepEqual(first, {
            header: { code: '10', pct: 3, tax: ONE_LINE.tax },
            register: [
              { type: 'SGST', code: '10', amt: ONE_LINE.sgst },
              { type: 'CGST', code: '10', amt: ONE_LINE.cgst },
            ],
            legs: [{ ac: 'GST', cr: ONE_LINE.tax }],
          });

          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await bill();
          await taxBox(page).selectOption({ label: second.name });
          assert.equal(
            await field(page, 'Tax %').inputValue(),
            '3',
            'the picked header row sets the rate',
          );
          const byName = await saveBill();
          const picked = await facts(byName);
          assert.deepEqual(picked, {
            header: { code: second.code, pct: 3, tax: ONE_LINE.tax },
            register: [
              { type: 'SGST', code: second.code, amt: ONE_LINE.sgst },
              { type: 'CGST', code: second.code, amt: ONE_LINE.cgst },
            ],
            legs: [{ ac: second.account, cr: ONE_LINE.tax }],
          });

          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await loadVoucher(page, byName);
          const reopened = await shownTax(page, second.code);
          assert.deepEqual(reopened, { code: second.code, name: second.name, pct: '3' });
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          );
          assert.equal(overflow, false, 'no horizontal overflow at 1366x768');
          await ctx.shot(page, 'tax-by-code');
          outcome = {
            observation: `with a second 3% master (${second.code}) the default bill ${byDefault} saved code ${first.header.code}; the bill that picked "${second.name}" (${byName}) saved code ${picked.header.code}, its register rows and its account ${picked.legs[0]?.ac}, and reopened showing it`,
            expected: {
              opening: { code: '10', name: 'GST 3%', pct: '3' },
              byDefault: { code: '10', account: 'GST' },
              byName: { code: second.code, account: second.account },
            },
            database: { byDefault: first, byName: picked },
            downstream: { taxRegister: [first.register, picked.register], reopened },
          };
        } finally {
          for (const vchNo of saved) {
            try {
              const read = await page.request.get(`/api/sales/${vchNo}?coBook=${BOOK}`);
              const version = (await read.json()).version;
              const removed = await page.request.delete(
                `/api/sales/${vchNo}?coBook=${BOOK}&expectedVersion=${encodeURIComponent(version)}`,
              );
              if (removed.status() !== 200)
                cleanupFailures.push(`sale ${vchNo}: ${removed.status()} ${await removed.text()}`);
            } catch (error) {
              cleanupFailures.push(`sale ${vchNo}: ${error?.message ?? error}`);
            }
          }
          try {
            await clean();
          } catch (error) {
            cleanupFailures.push(`tax ${second.code}: ${error?.message ?? error}`);
          }
        }
        assert.deepEqual(cleanupFailures, [], 'the sales and the second master are removed');
        return outcome;
      },
    ),

    C(
      'tax.list-failure-clears-new-bill',
      'T15',
      'read-only',
      "B100 review: the tax list is read for the selected book, through the sale writer's book check (resolveBookPolicyTx 'SALES'). A new bill holds no tax until its book's list answers. A book the sale refuses (here a SALES book whose BOOK_INOUT is I, not O) answers 400: the screen shows why and the untouched bill holds no tax instead of the previous book's default; back on SL the bill opens with code 10 again (TR_SALE.cs:14168-14184) and the message goes. At 1366x768.",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const BAD = 'SLI';
        const exec = (sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
        const drop = () =>
          exec(
            `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2`,
            BAD,
          );
        await drop();
        // A copy of SL with the other direction: the sale writer refuses it (bookPolicy.ts workflowPolicy SALES 'O').
        const added = await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
                                   "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TBL_DETL","DATA_TYPE","BOOK_TYPE","ITM_TYPE")
           SELECT tenant_id,"CO_CODE","LC_CODE",$2,'Sales Inward',$2,"MAIN_BOOK",'I',"CUR_USE","BOOK_TBL_NAME",
                  "BOOK_TBL_DETL","DATA_TYPE","BOOK_TYPE","ITM_TYPE"
             FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
          BAD,
        );
        assert.equal(added, 1, 'the SL book is copied once');
        const message = page
          .locator('.msg.err')
          .filter({ hasText: 'Tax list could not be loaded' });
        // The shared tax field reads another list only when a screen names one (the Sales Return's, WP-T2G B211).
        const otherLists = [];
        page.on('request', (r) => {
          const path = new URL(r.url()).pathname;
          if (path.endsWith('/taxes') && path !== '/api/sales/taxes') otherLists.push(path);
        });
        try {
          await page.goto('/txn/sales');
          await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
          const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
          await book.locator(`option[value="${BAD}"]`).waitFor({ state: 'attached' });
          // Two SALES books and no SAL: BookSelect picks none, so no list has answered yet.
          assert.equal(await book.inputValue(), '');
          const before = await shownTax(page, '');
          const choose = async (value) => {
            const [answer] = await Promise.all([
              page.waitForResponse(
                (r) =>
                  new URL(r.url()).pathname === '/api/sales/taxes' &&
                  new URL(r.url()).searchParams.get('coBook') === value,
              ),
              book.selectOption(value),
            ]);
            return answer.status();
          };
          assert.equal(await choose(BOOK), 200);
          const onSl = await shownTax(page, '10');
          assert.equal(await choose(BAD), 400);
          await message.waitFor();
          await ctx.shot(page, 'tax-list-refused');
          const failed = {
            message: (await message.innerText()).trim(),
            ...(await shownTax(page, '')),
          };
          assert.equal(await choose(BOOK), 200);
          const back = await shownTax(page, '10');
          await message.waitFor({ state: 'detached' });
          await ctx.shot(page, 'tax-list-back-on-sl');
          assert.deepEqual(
            { before, onSl, failed, back },
            {
              before: { code: '', name: '', pct: '0' },
              onSl: { code: '10', name: 'GST 3%', pct: '3' },
              failed: {
                message: `Tax list could not be loaded: book ${BAD} direction is I, expected O`,
                code: '',
                name: '',
                pct: '0',
              },
              back: { code: '10', name: 'GST 3%', pct: '3' },
            },
          );
          assert.deepEqual(otherLists, [], 'the Sales screen reads only GET /sales/taxes');
          return {
            observation: `no book: ${JSON.stringify(before)}; SL: ${JSON.stringify(onSl)}; ${BAD}: "${failed.message}", tax ${JSON.stringify({ code: failed.code, pct: failed.pct })}; SL again: ${JSON.stringify(back)}, message gone`,
            expected:
              'no tax until a list answers; the refusal shown and no stale default on a refused book',
          };
        } finally {
          await drop();
        }
      },
    ),

    C(
      'tax.t-book-keeps-a-tax',
      'T01',
      'read-only',
      'TR_SALE.cs:18704-18716: an empty tax name sets TAX FREE / 0.00 / 00 on a non-T book and changes nothing on a T book. So the T book SL offers no blank entry once the bill has a tax, also after another tax is picked; an estimate book (BOOK_TYPE M, ESTMATE_TAX blank = N) opens with no tax (TR_SALE.cs:14168) and keeps the blank entry. At 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const offered = () =>
          taxBox(page)
            .locator('option')
            .evaluateAll((options) => options.map((option) => option.value));
        const setType = (type) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
            ctx.tenantId,
            type,
          );
        await openSales(page);
        const tOpening = await shownTax(page, '10');
        const tOffered = await offered();
        await taxBox(page).selectOption({ label: 'GST 5%' });
        const tPicked = await offered();
        await setType('M');
        let mOpening;
        let mOffered;
        let mPicked;
        try {
          await openSales(page);
          mOpening = await shownTax(page, '');
          mOffered = await offered();
          await taxBox(page).selectOption({ label: 'GST 3%' });
          mPicked = await offered();
        } finally {
          await setType('T');
        }
        const blank = (values) => values.includes('');
        assert.deepEqual(
          {
            tOpening,
            t: [blank(tOffered), blank(tPicked)],
            mOpening,
            m: [blank(mOffered), blank(mPicked)],
          },
          {
            tOpening: { code: '10', name: 'GST 3%', pct: '3' },
            t: [false, false],
            mOpening: { code: '', name: '', pct: '0' },
            m: [true, true],
          },
        );
        return {
          observation: `T book: opens ${JSON.stringify(tOpening)}, blank entry ${blank(tOffered)}, after GST 5% ${blank(tPicked)}; M book: opens ${JSON.stringify(mOpening)}, blank entry ${blank(mOffered)}, after GST 3% ${blank(mPicked)}`,
          expected:
            'T book: no blank entry while the bill has a tax; M book: opens with none and keeps the blank entry',
        };
      },
    ),

    C(
      'settlement.scheme-legs-and-outstanding',
      'T03',
      'mutation',
      "TR_SALE.cs:19390 subtracts the Scheme row from Os; Sales_Ledr posts legs 19 (party Cr) / 20 (scheme account Dr) when SCHM_AMT <> 0 AND SCHM_AC <> '' (Ac_Ledr.cs:124-128)",
      async (ctx) => {
        const SCHEME = 'E2ESCH';
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
           SELECT $1::text,'01','01',$2::text,'E2E GOLD SCHEME','04'
            WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "AC_CODE"=$2::text)`,
          ctx.tenantId,
          SCHEME,
        );
        const { page } = await ctx.session();
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        await openSettlement(page);
        await field(page, 'Scheme A/c').fill(SCHEME);
        await field(page, 'Scheme Amount').fill('5000');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [row] = await ctx.rows(
          `SELECT "TOT_AMT"::float tot,"SCHM_AMT"::float schm,"BILL_OS"::float os FROM "SL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const legs = await ctx.rows(
          `SELECT right("LEDR_KEY",2) k,"AC_CODE" ac,"LD_CODE" ld,"CR_AMT"::float cr,"DR_AMT"::float dr
             FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
              AND (("AC_CODE"=$3 AND "LD_CODE"=$4) OR "AC_CODE"=$4) ORDER BY "LEDR_KEY"`,
          vchNo,
          PARTIES.local.code,
          SCHEME,
        );
        // 65,517.27 − scheme 5,000 = 60,517.27 (no cash, so the party's cash limit is untouched)
        assert.deepEqual(row, { tot: ONE_LINE.total, schm: 5000, os: 60517.27 });
        assert.deepEqual(legs, [
          { k: '19', ac: PARTIES.local.code, ld: SCHEME, cr: 5000, dr: 0 },
          { k: '20', ac: SCHEME, ld: PARTIES.local.code, cr: 0, dr: 5000 },
        ]);
        return {
          observation: `SL_DATA ${JSON.stringify(row)}; legs ${JSON.stringify(legs)}`,
          expected: 'Os 60,517.27; legs 19 Cr / 20 Dr of 5,000',
          database: { header: row, legs },
          downstream: { outstanding: row.os },
        };
      },
    ),
    C(
      'keyboard.party-jump-leaves-another-box-alone',
      'T17',
      'read-only',
      'TR_SALE.cs:17835-17843 moves the cursor to the grid within the Enter on the party; on the web the move comes a moment later, and may not take the cursor out of a box the operator has gone to meanwhile',
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.fill(PARTIES.local.code);
        // A slow computer: what the page puts off for a moment comes half a second later.
        await page.evaluate(() => {
          const soon = window.setTimeout.bind(window);
          window.setTimeout = (run, ms, ...rest) => soon(run, ms || 500, ...rest);
        });
        await party.press('Enter');
        const name = field(page, 'Customer Name');
        await page.waitForFunction(
          ([box, value]) => box.value === value,
          [await name.elementHandle(), PARTIES.local.name],
        );
        const description = field(page, 'Vch Desc');
        await description.click();
        await page.keyboard.type('AB');
        await page.waitForTimeout(900);
        await page.keyboard.type('CD');
        const typed = await description.inputValue();
        assert.equal(typed, 'ABCD', 'the cursor stayed in the box');
        return {
          observation: `Enter on the party, then Description typed across the late jump: ${typed}`,
          expected: { typed: 'ABCD' },
        };
      },
    ),
    C(
      'lookup.code-enter-at-once',
      'T17',
      'read-only',
      'TR_SALE.cs:17340 tAcCode_KeyDown: Enter looks the typed code up exactly; a list fetched for older text is never picked (G185)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.click();
        await party.fill('');
        // Let the list for the empty box arrive first: that stale list is what Enter used to pick from.
        await page.waitForTimeout(400);
        await party.pressSequentially(PARTIES.local.code);
        await party.press('Enter');
        const name = field(page, 'Customer Name');
        for (let i = 0; i < 40 && (await name.inputValue()) === ''; i++)
          await page.waitForTimeout(100);
        const picked = await party.inputValue();
        const shownName = await name.inputValue();
        assert.equal(
          picked,
          PARTIES.local.code,
          `Enter at once picked ${picked}, not the typed code`,
        );
        assert.equal(shownName, PARTIES.local.name, 'the typed party is filled in');
        return {
          observation: `typed ${PARTIES.local.code} + Enter at once: party ${picked}, name ${shownName}`,
          expected: { party: PARTIES.local.code, name: PARTIES.local.name },
        };
      },
    ),

    C(
      'lookup.blank-party-opens-help',
      'T04',
      'read-only',
      'B127: tAcCode_KeyDown (TR_SALE.cs:17695-17732) looks the code up and opens the party help for a code not found, blank included; a pick fills the code and the name and leaves the cursor in the code box (:17746-17768)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openSales(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        // The box starts with the default party (WALKIN, G124); the operator clears it.
        await party.fill('');
        await party.press('Enter');
        const help = page.getByRole('dialog', { name: 'Party help' });
        await help.waitFor();
        assert.equal(await party.inputValue(), '', 'a blank code picks nothing');
        await page.keyboard.type(PARTIES.local.name.toLowerCase());
        await page.waitForFunction((code) => {
          const rows = [...document.querySelectorAll('[data-testid="lookup-help"] tr[data-row]')];
          return rows.length === 1 && rows[0].dataset.code === code;
        }, PARTIES.local.code);
        await page.keyboard.press('Enter');
        await help.waitFor({ state: 'detached' });
        assert.equal(await party.inputValue(), PARTIES.local.code);
        assert.equal(await field(page, 'Customer Name').inputValue(), PARTIES.local.name);
        await page.waitForFunction(
          (el) => document.activeElement === el,
          await party.elementHandle(),
        );
        return {
          observation: `blank Enter opened the party help; '${PARTIES.local.name}' picked ${PARTIES.local.code} with the cursor in the code box`,
          expected: { party: PARTIES.local.code, name: PARTIES.local.name },
        };
      },
    ),
    C(
      'lookup.unknown-party-opens-help',
      'T04',
      'read-only',
      'B203: Enter on a party code AC_MAST does not have opens the party help (tAcCode_KeyDown, TR_SALE.cs:17699-17732) over the whole query, with an empty search box (MS_HELP fills tSearchText only from MsMobileLen, MS_HELP.cs:979); Esc (HelpClose, TR_SALE.cs:17733-17736) leaves the typed code and the cursor in the box',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openSales(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.fill('ZZZ');
        await party.press('Enter');
        const help = page.getByRole('dialog', { name: 'Party help' });
        await help.waitFor();
        assert.equal(await page.getByLabel('Help search', { exact: true }).inputValue(), '');
        const rows = Number(await page.getByTestId('lookup-help').getAttribute('data-rows'));
        assert.ok(rows > 1, `the whole help query: ${rows} rows`);
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'detached' });
        assert.equal(await party.inputValue(), 'ZZZ');
        await page.waitForFunction(
          (el) => document.activeElement === el,
          await party.elementHandle(),
        );
        return {
          observation: `ZZZ + Enter opened the party help over ${rows} rows with an empty search; Esc kept ZZZ with the cursor in the box`,
          expected: { help: 'Party help', search: '', kept: 'ZZZ' },
        };
      },
    ),
    C(
      'formula.single-line',
      'T03',
      'read-only',
      'TR_SALE.cs CommPassTotal 10716-10936 (net basis when SL_AMT_TYPE=N)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        // SAL-023: the row ends at NetAmt as on the desktop; its fine is the Fine column a company's setup shows.
        await valueIs(page.getByLabel('Net Amt line 1', { exact: true }), '63609');
        const fine = page.getByLabel('Fine line 1', { exact: true });
        assert.equal(await fine.getAttribute('placeholder'), '9.160');
        const totals = await screenTotals(page);
        await ctx.shot(page, 'single-line-preview');
        assert.equal(totals.net, ONE_LINE.net);
        assert.equal(totals.tax, ONE_LINE.tax);
        return {
          observation: `preview line net 63,609 fine 9.16; totals ${JSON.stringify(totals)}`,
          expected: { line: EXPECT_A, totals: ONE_LINE },
        };
      },
    ),

    C(
      'create.typed-round-off',
      'T07',
      'mutation',
      'Owner decision 1B: ROF_AMT is the typed row 4 (TR_SALE.cs:15051), added before TOT_AMT_ROF (:19047); leg 35 on slot 5 (Ac_Ledr.cs:159), day-book row 22 (Ac_Rojmel.cs:102)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        await openSettlement(page);
        // 65,517.27 - 0.27 = 65,517.00.
        // On account, not cash: cash here would add to the shared party's cash-received total (cash limit).
        await field(page, 'Round Off').fill('-0.27');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "TOT_AMT"::float tot,"ROF_AMT"::float rof FROM "SL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(h, { tot: 65517, rof: -0.27 });
        const leg35 = await ctx.rows(
          `SELECT btrim("AC_CODE"::text) ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND right(rtrim("LEDR_KEY"),2)='35'`,
          vchNo,
        );
        assert.deepEqual(leg35, [{ ac: 'DISCOUNT', dr: 0.27, cr: 0 }]);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g), `a typed round-off balances the voucher: ${JSON.stringify(g)}`);
        const day = await ctx.rows(
          `SELECT "DR_AMT"::float dr FROM "ROJ_MEL_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND substr("LEDR_KEY",22,2)='22'`,
          vchNo,
        );
        assert.deepEqual(day, [{ dr: -0.27 }]);
        await ctx.shot(page, 'saved');
        return {
          observation: `voucher ${vchNo}: TOT_AMT ${h.tot}, ROF_AMT ${h.rof}; leg 35 Dr 0.27 on slot 5; day-book row 22`,
          expected: { tot: 65517, rof: -0.27, leg35: { ac: 'DISCOUNT', dr: 0.27 } },
          database: { header: h, leg35, ledger: g },
          downstream: { dayBookRoundOffRow: day },
        };
      },
    ),

    C(
      'create.single-line-cash',
      'T07',
      'mutation',
      'TR_SALE save: SL_DATA + SL_DETL + MAIN_STOCK(-) + AC_DATA balanced',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await sentinelSnapshot(ctx.owner);
        const vchNo = await createOneLine(ctx, page, { cash: '65517.27' });
        await ctx.shot(page, 'saved');
        const [h] = await header(ctx, vchNo);
        const l = await lines(ctx, vchNo);
        const g = await ledger(ctx, vchNo);
        const s = await stock(ctx, vchNo);
        assert.equal(h.net, ONE_LINE.net);
        assert.equal(h.tax, ONE_LINE.tax);
        assert.equal(h.cgst, ONE_LINE.cgst);
        assert.equal(h.sgst, ONE_LINE.sgst);
        assert.equal(h.cash, 65517.27);
        assert.deepEqual(
          l.map((x) => [x.it, x.nwt, x.fine, x.amt, x.lbr, x.net]),
          [[ITEMS.gold.code, 10, EXPECT_A.fine, EXPECT_A.metal, EXPECT_A.labour, EXPECT_A.net]],
        );
        assert(balanced(g), `ledger must balance: ${JSON.stringify(g)}`);
        assert.deepEqual(s, [{ it: ITEMS.gold.code, sign: '-', nwt: 10 }]);
        assert.deepEqual(await sentinelSnapshot(ctx.owner), before, 'other tenant untouched');
        const reg = await registerRow(page, vchNo);
        assert.match(reg, /63609|63,609/);
        return {
          observation: `voucher ${vchNo}: SL_DATA net ${h.net} tax ${h.tax} (CGST ${h.cgst}/SGST ${h.sgst}) total ${h.tot}; 1 SL_DETL; stock -10; ${g.length} balanced ledger legs; register row present`,
          expected: { line: EXPECT_A, totals: ONE_LINE, stock: -10 },
          database: { header: h, lines: l, ledger: g, stock: s },
          downstream: { salesRegisterRow: reg },
        };
      },
    ),

    C(
      'create.two-lines-dissimilar',
      'T05',
      'mutation',
      'TR_SALE grid: dissimilar gold/silver lines keep their own values; Σ lines = header',
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        await newRow(page);
        await fillLine(page, 1, LINE_B);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        const l = await lines(ctx, vchNo);
        assert.deepEqual(
          l.map((x) => [x.sr, x.it, x.amt, x.fine]),
          [
            [1, ITEMS.gold.code, EXPECT_A.metal, EXPECT_A.fine],
            [2, ITEMS.silver.code, EXPECT_B.metal, EXPECT_B.fine],
          ],
        );
        assert.equal(h.net, TWO_LINES.net);
        assert.equal(h.tax, TWO_LINES.tax);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        // G169: each group's income account is credited with its own line (Ac_Ledr.cs:90 line path).
        assert.deepEqual(
          g
            .filter((x) => x.ac === 'SALES' || x.ac === 'SLVSALE')
            .map((x) => [x.ac, x.cr])
            .sort(),
          [
            ['SALES', EXPECT_A.net],
            ['SLVSALE', EXPECT_B.net],
          ],
        );
        const s = await stock(ctx, vchNo);
        assert.deepEqual(
          s.map((x) => [x.it, x.nwt]),
          [
            [ITEMS.gold.code, 10],
            [ITEMS.silver.code, 50],
          ],
        );
        return {
          observation: `voucher ${vchNo}: lines ${JSON.stringify(l.map((x) => [x.it, x.amt]))}, header net ${h.net} tax ${h.tax}`,
          expected: { a: EXPECT_A, b: EXPECT_B, totals: TWO_LINES },
          database: { header: h, lines: l, ledger: g, stock: s },
          downstream: { stockRows: s.length },
        };
      },
      {
        expected: {
          a: EXPECT_A,
          b: EXPECT_B,
          totals: TWO_LINES,
          ledger:
            'one revenue leg per detail line on its group SALE_AC, keyed VCH_NO+STR(SR_NO)+07 (Ac_Ledr.cs:90 line path; book SL is ITM_TYPE A)',
        },
        observe: async (ctx) => ({
          countsAfterFailedSave: await counts(ctx),
          salesBookLedgerKeys: await ctx.rows(
            `SELECT "LEDR_KEY","AC_CODE","CR_AMT"::float cr FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "LEDR_KEY"`,
          ),
        }),
      },
    ),

    C(
      'formula.percentage-labour',
      'T03',
      'mutation',
      'TR_SALE.cs:10996-11021 LBR_RATE = Math.Round(ITM_RATE x LBR_PRC / 100, MsLbrRof); :11084-11127 LBR_AMT = Math.Round(basis x LBR_RATE, digits2), the blank LBR_TYPE basis (net + ghat); :10343-10362 digits2 = 0 (N235/G247)',
      async (ctx) => {
        // Silver, 1000 g net, rate 85.55, Lbr% 12.5, no making; CO_SET.LBR_TYPE and LBR_ROF blank (seedCompany):
        //   LBR_RATE = Math.Round(85.55 x 12.5 / 100 = 10.69375, 2)  = 10.69
        //   LBR_AMT  = Math.Round((1000 + 0 ghat) x 10.69, 0)         = 10,690
        //     (12.5 % of the item amount, the old web rule, gave 85,550 x 12.5 % = 10,693.75 -> 10,694)
        //   ITM_AMT  = Math.Round(1000 x 85.55, 0) = 85,550; NET_AMT = 96,240; tax 3 % = 2,887.20
        const { page } = await ctx.session();
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, { ...LINE_B, gross: '1000.4', net: '1000', rate: '85.55' });
        await cell(page, 0, 11).fill('12.5');
        await valueIs(page.getByLabel('Net Amt line 1', { exact: true }), '96240');
        const preview = await screenTotals(page);
        assert.equal(preview.net, 96240);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        const [l] = await ctx.rows(
          `SELECT "ITM_RATE"::float rate,"LBR_PRC"::float pct,"LBR_RATE"::float lrate,"LBR_TYPE" ltype,
                  "LBR_AMT"::float lbr,"ITM_AMT"::float amt,"NET_AMT"::float net
             FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(l, {
          rate: 85.55,
          pct: 12.5,
          lrate: 10.69,
          ltype: l.ltype,
          lbr: 10690,
          amt: 85550,
          net: 96240,
        });
        assert.ok(!l.ltype, `a blank company LBR_TYPE stays blank on the line: ${l.ltype}`);
        assert.equal(h.net, 96240);
        assert.equal(h.tax, 2887.2);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        return {
          observation: `preview net ${preview.net}; voucher ${vchNo}: LBR_RATE ${l.lrate}, LBR_AMT ${l.lbr}, ITM_AMT ${l.amt}, NET_AMT ${l.net}; header net ${h.net} tax ${h.tax}`,
          expected: { labourRate: 10.69, labour: 10690, metal: 85550, net: 96240, tax: 2887.2 },
          database: { header: h, line: l, ledger: g },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'create.interstate-igst',
      'T02',
      'mutation',
      'Ac_Tax.cs: AC_GST_TYPE=I posts IGST (SR_NO 3) instead of CGST/SGST',
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        await pickParty(page, PARTIES.interState.code);
        // The split is the party's own type (TR_SALE.cs:15109-15122), shown and not chosen.
        assert.equal(await field(page, 'Inter-state').inputValue(), 'Yes (IGST)');
        await fillLine(page, 0, LINE_A);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.equal(h.igst, ONE_LINE.tax);
        assert.equal(h.cgst + h.sgst, 0);
        const tax = await ctx.rows(
          `SELECT count(*)::int n FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        return {
          observation: `voucher ${vchNo}: IGST ${h.igst}, CGST+SGST 0; TAX_DATA rows ${tax[0].n}`,
          expected: { igst: ONE_LINE.tax },
          database: { header: h, taxRows: tax[0].n },
          downstream: { taxRows: tax[0].n },
        };
      },
    ),

    C(
      'create.discount',
      'T02',
      'mutation',
      'TR_SALE totals: GST on (net − discount)',
      async (ctx) => {
        // 63,609 − 1,000 = 62,609 taxable; tax 3% = 1,878.27
        const { page } = await ctx.session();
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        await field(page, 'Discount ₹').fill('1000');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.equal(h.disc, 1000);
        assert.equal(h.tax, 1878.27);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        // U25: TR_SALE spreads the header discount over the lines by NET_AMT (TR_SALE.cs:16166-16187); one line takes
        // Math.Round(63,609 x 1,000 / 63,609, 2) = 1,000. The Hallmark Sale does not (hallmark-sale.save.no-discount-spread).
        const spread = await ctx.rows(
          `SELECT "IT_DISC_AMT"::float d FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(
          spread.map((r) => r.d),
          [1000],
        );
        return {
          observation: `voucher ${vchNo}: discount ${h.disc}, tax ${h.tax}, IT_DISC_AMT ${JSON.stringify(spread)}`,
          expected: { taxable: 62609, tax: 1878.27, itDiscAmt: [1000] },
          database: { header: h, ledger: g, spread },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'reopen.round-trip',
      'T08',
      'read-only',
      'TR_SALE reopen: every saved field returns to the screen',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);
        assert.equal(await cell(page, 0, 0).inputValue(), ITEMS.gold.code);
        assert.equal(await cell(page, 0, 4).inputValue(), '10');
        assert.equal(await cell(page, 0, 5).inputValue(), '91.6');
        assert.equal(await cell(page, 0, 6).inputValue(), '6123.45');
        assert.equal(await cell(page, 0, 7).inputValue(), '237.5');
        assert.equal(
          await page.getByPlaceholder('search accounts… (F1)').first().inputValue(),
          PARTIES.local.code,
        );
        await ctx.shot(page, 'reopened');
        return {
          observation: `voucher ${vchNo} reopened with item, net, touch, rate, making and party intact`,
          expected: LINE_A,
        };
      },
    ),

    C(
      'edit.unchanged-save-no-op',
      'T08',
      'mutation',
      'Unchanged reopen → save must not change any business value',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page);
        const before = {
          h: await header(ctx, vchNo),
          l: await lines(ctx, vchNo),
          g: await ledger(ctx, vchNo),
        };
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);
        const response = await save(page, 'Save');
        assert.equal(response.status(), 200, await response.text());
        const after = {
          h: await header(ctx, vchNo),
          l: await lines(ctx, vchNo),
          g: await ledger(ctx, vchNo),
        };
        const strip = (h) => h.map(({ VCH_TIME, ...rest }) => rest);
        assert.deepEqual(strip(after.h), strip(before.h));
        assert.deepEqual(after.l, before.l);
        assert.deepEqual(after.g, before.g);
        return {
          observation: `voucher ${vchNo}: header/lines/ledger identical after unchanged save`,
          expected: 'no change',
          database: { before, after },
          downstream: { identical: true },
        };
      },
    ),

    C(
      'edit.change-rate',
      'T09',
      'mutation',
      'TR_SALE edit: changed rate re-prices the line; ledger rebuilt and balanced',
      async (ctx) => {
        // new rate 6500: metal = 65,000; net = 67,375; tax = 2,021.25
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);
        await cell(page, 0, 6).fill('6500');
        const response = await save(page, 'Save');
        assert.equal(response.status(), 200, await response.text());
        const [h] = await header(ctx, vchNo);
        const [l] = await lines(ctx, vchNo);
        assert.equal(l.amt, 65000);
        assert.equal(h.net, 67375);
        assert.equal(h.tax, 2021.25);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        const reg = await registerRow(page, vchNo);
        assert.match(reg, /67375|67,375/);
        return {
          observation: `voucher ${vchNo}: rate 6500 → line 65,000, header net 67,375, tax 2,021.25; register updated`,
          expected: { metal: 65000, net: 67375, tax: 2021.25 },
          database: { header: h, line: l, ledger: g },
          downstream: { salesRegisterRow: reg },
        };
      },
    ),

    C(
      'delete.reverses',
      'T10',
      'mutation',
      'TR_SALE.cs:16316-16322: delete writes DELETE_DATA; stock and ledger removed',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/sales\//.test(r.url()),
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual(await header(ctx, vchNo), []);
        assert.deepEqual(await lines(ctx, vchNo), []);
        assert.deepEqual(await ledger(ctx, vchNo), []);
        assert.deepEqual(await stock(ctx, vchNo), []);
        const audit = await ctx.rows(
          `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert(audit[0].n >= 1, 'DELETE_DATA audit row');
        return {
          observation: `voucher ${vchNo} deleted; header/lines/ledger/stock empty; DELETE_DATA rows ${audit[0].n}`,
          expected: 'all rows removed + DELETE_DATA',
          database: { deleteData: audit[0].n },
          downstream: { remaining: 0 },
        };
      },
    ),

    C(
      'delete.stock-tag-stays-off-approval',
      'T10',
      'mutation',
      "WEB-CHANGE (owner decision, 2 Jan 2027): TR_SALE.cs:16326-16330 marks every tag of a deleted bill out on approval (APR_ISU Y) and leaves the rest to Data Refresh's Approval Adj (MS_UPDATE.cs:8818-8820); the web writes what Approval Adj would, so a tag sold straight from stock is back in stock and not out on approval, and can be sold again",
      async (ctx) => {
        const { page } = await ctx.session();
        const stockTag = await seedApprovalTag(ctx, 'SDS');
        await openSales(page);
        const saved = await page.evaluate(
          async (payload) => {
            const response = await fetch('/api/sales', {
              method: 'POST',
              credentials: 'include',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(payload),
            });
            return { status: response.status, body: await response.json() };
          },
          {
            coBook: BOOK,
            acCode: PARTIES.local.code,
            vchDate: APPROVAL_DAY,
            taxRatePct: 0,
            interState: false,
            lines: [
              {
                itCode: ITEMS.gold.code,
                tagNo: stockTag.tag,
                vchSrno: stockTag.serial,
                pcs: 1,
                grossWt: 10.5,
                netWt: 10,
                touch: 91.6,
                rate: 6123.45,
              },
            ],
          },
        );
        assert.equal(saved.status, 201, JSON.stringify(saved.body));
        const vchNo = String(saved.body.vchNo).padStart(5, '0');
        const sold = await tagState(ctx, stockTag.tag);
        await deleteSaleInScreen(page, vchNo);
        const after = await tagState(ctx, stockTag.tag);
        assert.deepEqual(after, { apr: 'N', transfer: 'N', balance: 1 });
        return {
          observation: `tag ${stockTag.tag} sold on ${vchNo} (balance ${sold.balance}), bill deleted: back in stock, APR_ISU ${after.apr}`,
          expected: { apr: 'N', balance: 1 },
          database: { sold, after },
          downstream: { sellableAgain: after.balance === 1 && after.apr === 'N' },
        };
      },
    ),

    C(
      'print.pdf',
      'T16',
      'output',
      'TR_SALE print (SaleBillA4Gst.rpt): printable tax invoice for the saved voucher',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page);
        // The button opens the document in a new tab. Headless Chromium hands a PDF to its viewer, so the tab's
        // URL is not reliable; the request the tab made is. Listen on the browser context, which sees requests
        // from every page it owns, then fetch exactly that URL in the same authenticated context.
        const documentRequest = page
          .context()
          .waitForEvent('request', (r) => /\/api\/sales\/invoice\?/.test(r.url()), {
            timeout: 15_000,
          });
        const [popup] = await Promise.all([
          page.waitForEvent('popup'),
          page.getByRole('button', { name: 'View Invoice PDF', exact: true }).click(),
        ]);
        const documentUrl = (await documentRequest).url();
        const response = await page.request.get(documentUrl);
        assert.equal(response.status(), 200, await response.text());
        const bytes = await response.body();
        const type = response.headers()['content-type'] ?? '';
        assert(type.includes('pdf') || type.includes('html'), `document type ${type}`);
        if (type.includes('pdf')) assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
        await popup.close();
        return {
          observation: `voucher ${vchNo}: ${type} document, ${bytes.length} bytes`,
          expected: 'a printable invoice',
          output: bytes,
        };
      },
    ),

    C(
      'print.hsn-agrees-with-summary',
      'T16',
      'output',
      'SalesBillA4Gst.rpt prints SL_DATA.CGST_TAX/SGST_TAX (line halves unused); G181: the HSN table must show the same heads as the summary and total the bill tax',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page); // 1,908.27 tax: two halves of 954.135
        await loadVoucher(page, vchNo);
        const documentRequest = page
          .context()
          .waitForEvent('request', (r) => /\/api\/sales\/\d+\/print\?.*format=html/.test(r.url()), {
            timeout: 15_000,
          });
        const popup = await printFromMenu(page);
        const response = await page.request.get((await documentRequest).url());
        assert.equal(response.status(), 200, await response.text());
        const html = await response.text();
        await popup.close();
        const amount = (text) => Number(String(text).replace(/,/g, ''));
        const table = html.slice(html.indexOf('class="hsn"'), html.indexOf('class="tot"'));
        const rows = [
          ...table.matchAll(
            /<tr><td>[^<]*<\/td><td>[^<]*<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g,
          ),
        ];
        const paise = (values) => Math.round(values.reduce((sum, v) => sum + v, 0) * 100);
        const printed = {
          hsnCgst: paise(rows.map((r) => amount(r[1]))) / 100,
          hsnSgst: paise(rows.map((r) => amount(r[2]))) / 100,
          hsnTax: paise(rows.map((r) => amount(r[3]))) / 100,
          summaryCgst: amount(
            /<td>CGST : 1\.50% :<\/td><td class="r">([^<]*)<\/td>/.exec(html)?.[1],
          ),
          summarySgst: amount(
            /<td>SGST : 1\.50% :<\/td><td class="r">([^<]*)<\/td>/.exec(html)?.[1],
          ),
        };
        const [bill] = await ctx.rows(
          `SELECT "TAX_AMT"::float tax,"CGST_TAX"::float cgst,"SGST_TAX"::float sgst FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(printed.hsnCgst, printed.summaryCgst, 'HSN CGST column = summary CGST');
        assert.equal(printed.hsnSgst, printed.summarySgst, 'HSN SGST column = summary SGST');
        assert.equal(printed.hsnTax, bill.tax, 'HSN Tax column = bill tax');
        return {
          observation: `HSN CGST ${printed.hsnCgst} / SGST ${printed.hsnSgst} / Tax ${printed.hsnTax}; summary CGST ${printed.summaryCgst} / SGST ${printed.summarySgst}; bill tax ${bill.tax}`,
          expected:
            'the HSN columns equal the summary heads and the Tax column equals the bill tax',
          output: Buffer.from(html),
        };
      },
    ),

    C(
      'print.after-access-expiry',
      'T16',
      'output',
      'G180: Print still opens the invoice after the 15-minute access cookie has expired (the session refreshes first)',
      async (ctx) => {
        // Its own login slot: the refresh rotates this slot's refresh token, which no other case may reuse.
        const { page } = await ctx.session(as(USERS.admin.user, 'access-expiry-sales'));
        const vchNo = await createOneLine(ctx, page);
        await loadVoucher(page, vchNo);
        // As if the access cookie had expired: the browser drops it and keeps the refresh cookie.
        await page.context().clearCookies({ name: 'access' });
        const refreshed = page.waitForRequest(
          (r) => r.url().endsWith('/api/auth/refresh') && r.method() === 'POST',
          { timeout: 15_000 },
        );
        const popup = await printFromMenu(page);
        await refreshed;
        const document = await popup.waitForResponse(
          (r) => /\/api\/sales\/\d+\/print\?/.test(r.url()),
          {
            timeout: 15_000,
          },
        );
        const html = await document.text();
        await popup.close();
        assert.equal(document.status(), 200, html.slice(0, 200));
        assert.ok(
          !html.includes('unauthenticated'),
          'the window shows the invoice, not unauthenticated',
        );
        assert.ok(
          html.includes(String(Number(vchNo))) || html.includes(vchNo),
          'the invoice of the voucher',
        );
        return {
          observation: `after the access cookie was dropped, Print refreshed the session and the window got ${document.status()} (${html.length} bytes)`,
          expected: 'the invoice opens (200), not {"error":"unauthenticated"}',
          output: Buffer.from(html),
        };
      },
    ),

    C(
      'print.date-with-year',
      'T16',
      'output',
      'G36 (D19): the printed invoice and the recent list show the voucher date as dd/MM/yyyy, with its year; U334, U335: the invoice is headed with its book and numbered with the book series',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page);
        await loadVoucher(page, vchNo);
        const [bill] = await ctx.rows(
          `SELECT to_char("VCH_DATE",'DD/MM/YYYY') shown FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const [book] = await ctx.rows(
          `SELECT btrim("BOOK_NAME") name, btrim(coalesce("BOOK_SR_NAME",'')) series FROM "BOOK_DATA"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}' LIMIT 1`,
        );
        const documentRequest = page
          .context()
          .waitForEvent('request', (r) => /\/api\/sales\/\d+\/print\?.*format=html/.test(r.url()), {
            timeout: 15_000,
          });
        const popup = await printFromMenu(page);
        const response = await page.request.get((await documentRequest).url());
        const html = await response.text();
        await popup.close();
        assert.ok(html.includes(bill.shown), `the invoice shows ${bill.shown}`);
        assert.ok(
          html.includes(`${book.series}-${vchNo}`),
          "U334: the book's series and the number",
        );
        assert.ok(
          html.toLowerCase().includes(`>${book.name.toLowerCase()}<`),
          'U335: headed with the book',
        );
        assert.ok(
          !/(Mon|Tue|Wed|Thu|Fri|Sat|Sun) [A-Z][a-z]{2} \d{2}/.test(html),
          'no "Thu Oct 01" date',
        );
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = page.locator('table.grid tr', { hasText: vchNo }).last();
        await row.waitFor();
        const listed = (await row.locator('td').nth(1).innerText()).trim();
        assert.equal(listed, bill.shown, 'the recent list shows dd/MM/yyyy');
        return {
          observation: `invoice and recent list show ${listed}`,
          expected: bill.shown,
          output: Buffer.from(html),
        };
      },
    ),

    C(
      'refusal.approval-tag-mismatch',
      'T18',
      'refusal',
      'TR_SALE.cs:20130-20169 imports TAG_NO, VCH_SRNO, item and quantities from one APR_DETL source; :20399-20411 keeps OLD_SRNO as ISU_SRNO.',
      async (ctx) => {
        const sourceTag = await seedApprovalTag(ctx, 'SAI');
        const otherTag = await seedApprovalTag(ctx, 'SAO');
        const issue = await createApprovalIssue(ctx, sourceTag.tag, 'sales source');
        const before = {
          sales: await counts(ctx),
          source: await approvalRows(ctx, APPROVAL_BOOK, issue.voucherNo),
          sourceTag: await tagState(ctx, sourceTag.tag),
          otherTag: await tagState(ctx, otherTag.tag),
        };
        const answer = await issue.page.evaluate(
          async (payload) => {
            const response = await fetch('/api/sales', {
              method: 'POST',
              credentials: 'include',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(payload),
            });
            return { status: response.status, body: await response.json() };
          },
          {
            coBook: BOOK,
            acCode: PARTIES.local.code,
            vchDate: APPROVAL_DAY,
            taxRatePct: 0,
            interState: false,
            lines: [
              {
                itCode: ITEMS.gold.code,
                tagNo: otherTag.tag,
                vchSrno: otherTag.serial,
                pcs: 1,
                grossWt: 10.5,
                netWt: 10,
                touch: 91.6,
                rate: 6123.45,
                isuNo: issue.voucherNo,
                isuYrcd: APPROVAL_YEAR,
                isuDbcd: APPROVAL_BOOK,
                isuSrno: 1,
              },
            ],
          },
        );
        const after = {
          sales: await counts(ctx),
          source: await approvalRows(ctx, APPROVAL_BOOK, issue.voucherNo),
          sourceTag: await tagState(ctx, sourceTag.tag),
          otherTag: await tagState(ctx, otherTag.tag),
        };
        assert.equal(answer.status, 400);
        assert.match(answer.body.message, /approval reference tag does not match/i);
        assert.deepEqual(after, before);
        return {
          observation: `different tag answered ${answer.status}: ${answer.body.message}`,
          expected: '400 and no sale/source/BAR change',
          database: { before, after },
        };
      },
    ),

    C(
      'refusal.cheque-without-bank',
      'T06',
      'refusal',
      'desktopMessages CHEQUE_WITHOUT_BANK: "Please Select Bank Account … Chq Rec Amt <> 0"',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        await field(page, 'Cheque ₹').fill('5000');
        const response = await save(page);
        assert.equal(response.status(), 400);
        await page.locator('.msg.err').filter({ hasText: 'Please Select Bank Account' }).waitFor();
        assert.deepEqual(await counts(ctx), before, 'nothing written');
        return {
          observation: 'refused with the desktop cheque-without-bank message; no rows written',
          expected: '400 + message + no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'refusal.no-lines',
      'T06',
      'refusal',
      'TR_SALE.cs:15090-15094: after MSG_TOT_FILL a bill with no item value is refused with "Please Insert Item Value Nat Amount  = 0 and try" (U100), and nothing is written',
      async (ctx) => {
        const NO_ITEM_VALUE = 'Please Insert Item Value Nat Amount  = 0 and try';
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        const response = await save(page);
        assert.equal(response.status(), 400);
        assert.equal((await response.json()).message, NO_ITEM_VALUE);
        await page.locator('.msg.err').waitFor();
        // textContent keeps the desktop's two spaces before "="; innerText would fold them.
        const shown = (await page.locator('.msg.err').textContent()).trim();
        assert.equal(shown, NO_ITEM_VALUE);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `refused 400: ${shown}`,
          expected: `refused 400: ${NO_ITEM_VALUE}`,
          database: { before, after: before },
        };
      },
    ),

    C(
      'refusal.blank-item-code',
      'T06',
      'refusal',
      'TR_SALE.cs:14848-14852 (NextDm): a grid row with a weight and no item code is refused with "Please Select Item Code In Row N and Try......" and nothing is written (U100)',
      async (ctx) => {
        const ITEM_ROW = 'Please Select Item Code In Row 1 and Try......';
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await cell(page, 0, 3).fill('10');
        const response = await save(page);
        assert.equal(response.status(), 400);
        assert.equal((await response.json()).message, ITEM_ROW);
        await page.locator('.msg.err').waitFor();
        assert.equal((await page.locator('.msg.err').textContent()).trim(), ITEM_ROW);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `refused 400: ${ITEM_ROW}`,
          expected: `refused 400: ${ITEM_ROW}`,
          database: { before, after: before },
        };
      },
    ),

    C(
      'lookup.lower-case-code',
      'T04',
      'read-only',
      "Lookup: a party code typed in lower case ('e2eloc') and Enter picks that party with its name (tAcCode_KeyDown looks the code up as typed; the lookups compare case-insensitively, lookupEnter.ts)",
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        // The box starts with the default party (WALKIN, G124); the operator clears it and types.
        await party.fill('');
        await page.keyboard.type(PARTIES.local.code.toLowerCase());
        await party
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: true })
          .first()
          .waitFor();
        await party.press('Enter');
        await page.waitForTimeout(600);
        const chosen = await party.inputValue();
        const name = await field(page, 'Customer Name').inputValue();
        assert.equal(chosen, PARTIES.local.code);
        assert.equal(name, PARTIES.local.name);
        return {
          observation: `typed ${PARTIES.local.code.toLowerCase()}, Enter took ${chosen} (${name})`,
          expected: { party: PARTIES.local.code, name: PARTIES.local.name },
        };
      },
    ),
    C(
      'lookup.pick-over-typed-code',
      'T04',
      'read-only',
      "Lookup: typing a code that exists ('BANK') and choosing another row from the list (E2EBANK) keeps the chosen party; the leave that follows the pick must not resolve the typed text again (LookupPicker, found in the 2026-11-01 Tax master run)",
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.fill('BANK');
        const list = party.locator('xpath=..').locator('b');
        await party
          .locator('xpath=..')
          .getByText(PARTIES.bank.code, { exact: true })
          .first()
          .waitFor();
        const codes = (await list.allInnerTexts()).map((t) => t.trim());
        const index = codes.indexOf(PARTIES.bank.code);
        assert.ok(
          codes.includes('BANK') && index > 0,
          `BANK and ${PARTIES.bank.code} listed: ${codes}`,
        );
        for (let i = 0; i < index; i++) await party.press('ArrowDown');
        await party.press('Enter');
        await page.waitForTimeout(600);
        const chosen = await party.inputValue();
        const name = await field(page, 'Customer Name').inputValue();
        assert.equal(chosen, PARTIES.bank.code, 'the chosen row stands');
        assert.equal(name, PARTIES.bank.name);
        return {
          observation: `typed BANK, chose ${chosen} (${name}) from ${codes.join(', ')}`,
          expected: { party: PARTIES.bank.code, name: PARTIES.bank.name },
        };
      },
    ),

    C(
      'refusal.unknown-item',
      'T04',
      'refusal',
      'Lookup: a typed code that is not in ITEM_MAST must not post',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, { ...LINE_A, item: 'ZZZZZ' });
        const response = await save(page);
        assert.notEqual(response.status(), 201);
        assert(response.status() < 500, `must be a client error, got ${response.status()}`);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `unknown item answered ${response.status()}; no rows written`,
          expected: 'refusal + no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'rights.clerk-cannot-delete',
      'T11',
      'refusal',
      'B377, TR_SALE.cs:16124-16130: without USER_SET FRM_DELETE Delete answers "You Have No Rights....." before "Are You Sure To Delete This Voucher now?" is asked, read at 1366x768 without scrolling; no request, the server refuses on its own',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOneLine(ctx, admin.page);
        const clerk = await ctx.session(as(USERS.clerk.user));
        await clerk.page.setViewportSize({ width: 1366, height: 768 });
        const asked = collectQuestions(clerk.page);
        await openSales(clerk.page);
        await loadVoucher(clerk.page, vchNo);
        const sent = clerk.requests.length;
        await clerk.page.locator('.voucher-actions [data-mnemonic="delete"]').click();
        const seen = await readablePinnedRefusal(clerk.page, 'You Have No Rights.....');
        assert.deepEqual(asked, [], 'no question before the right is checked');
        const deletes = clerk.requests.slice(sent).filter((r) => r.method === 'DELETE');
        assert.deepEqual(deletes, [], 'no delete request');
        // The route still refuses the clerk on its own.
        const status = (
          await clerk.page.request.delete(`/api/sales/${vchNo}?coBook=${BOOK}`)
        ).status();
        assert.equal(status, 403);
        const [h] = await header(ctx, vchNo);
        assert(h, 'voucher still exists');
        return {
          observation: `refusal "${seen.text}" at y ${seen.top}-${seen.bottom}, no question, no request; route ${status}; voucher ${vchNo} intact`,
          expected:
            'You Have No Rights..... inside 1366x768, no question, no request, 403; voucher intact',
          database: { header: h },
        };
      },
    ),

    C(
      'rights.granted-bill-deletes-without-right',
      'T11',
      'mutation',
      'B393, TR_SALE.cs:16124-16130 (`UsDelete != Y and UserDelete != Y`): a bill whose own USER_DELETE is \'Y\' is granted to a user without FRM_DELETE. The read returns it, so the screen asks "Are You Sure To Delete This Voucher now?" and the delete goes through, as the route allows it (G22)',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOneLine(ctx, admin.page);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "SL_DATA" SET "USER_DELETE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          vchNo,
        );
        const clerk = await ctx.session(as(USERS.clerk.user));
        await clerk.page.setViewportSize({ width: 1366, height: 768 });
        const asked = [];
        clerk.page.removeAllListeners('dialog');
        clerk.page.on('dialog', (dialog) => {
          asked.push(dialog.message());
          void dialog.accept();
        });
        await openSales(clerk.page);
        await loadVoucher(clerk.page, vchNo);
        const [answer] = await Promise.all([
          clerk.page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && r.url().includes(`/api/sales/${vchNo}`),
          ),
          clerk.page.locator('.voucher-actions [data-mnemonic="delete"]').click(),
        ]);
        const status = answer.status();
        // 'Delete Success.' comes after the route's answer.
        for (let i = 0; i < 50 && asked.length < 2; i++) await clerk.page.waitForTimeout(100);
        const after = await header(ctx, vchNo);
        const observation = `asked ${JSON.stringify(asked)}; delete ${status}; header rows left ${after.length}`;
        const expected =
          // The question, then the desktop's 'Delete Success.' (TR_SALE.cs:16201).
          'asked ["Are You Sure To Delete This Voucher now?","Delete Success."]; delete 200; header rows left 0';
        assert.equal(observation, expected);
        return {
          observation,
          expected,
          database: { header: after },
          downstream: { deleteStatus: status },
        };
      },
    ),
    C(
      'rights.unknown-rights-ask',
      'T11',
      'refusal',
      'B393: when the read of the session rights (/me) fails, the screen does not say "You Have No Rights....."; Delete asks its question and leaves the decision to the route. Said No, nothing is deleted',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOneLine(ctx, admin.page);
        const asked = collectQuestions(admin.page);
        // One lost answer in a session that runs: the layout has read /me already (loadPageSession); the screen is opened
        // from the menu (a client navigation), so only its own rights read fails.
        await admin.page.goto('/dashboard');
        await admin.page.locator('nav a[href="/txn/sales"]').waitFor();
        await withoutRights(admin.page, async () => {
          await openSales(admin.page, { viaMenu: true });
          await loadVoucher(admin.page, vchNo);
          await admin.page.locator('.voucher-actions [data-mnemonic="delete"]').click();
          for (let i = 0; i < 20 && !asked.length; i++) await admin.page.waitForTimeout(100);
        });
        const refusal = await admin.page
          .locator('.msg.err', { hasText: 'You Have No Rights.....' })
          .count();
        const after = await header(ctx, vchNo);
        const observation = `asked ${JSON.stringify(asked)}; no-rights shown ${refusal}; header rows ${after.length}`;
        const expected =
          'asked ["Are You Sure To Delete This Voucher now?"]; no-rights shown 0; header rows 1';
        assert.equal(observation, expected);
        return { observation, expected, database: { header: after } };
      },
    ),
    C(
      'rights.print-needs-frm-print',
      'T11',
      'refusal',
      'TR_SALE.cs:16248-16254: BtnPrint answers "You Have No Print Rights....." when USER_SET.FRM_PRINT is not Y.',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOneLine(ctx, admin.page);
        const before = await header(ctx, vchNo);
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await openSales(viewer.page);
        let popups = 0;
        viewer.page.context().on('page', () => popups++);
        await viewer.page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = viewer.page.locator('table.grid tr', { hasText: vchNo }).last();
        await row.getByRole('link', { name: 'Print', exact: true }).click();
        await viewer.page.getByText('You Have No Print Rights.....').waitFor();
        assert.equal(popups, 0, 'no document window opens');
        // The server refuses both bill documents on its own, whatever the screen does.
        const answers = {};
        for (const url of [
          `/api/sales/${vchNo}/print?coBook=${BOOK}&format=html&copy=O`,
          `/api/sales/invoice?coBook=${BOOK}&vchNo=${vchNo}&format=html&copy=O`,
        ]) {
          answers[url] = (await viewer.page.request.get(url)).status();
          assert.equal(answers[url], 403, url);
        }
        const after = await header(ctx, vchNo);
        assert.deepEqual(after, before);
        return {
          observation: `print-less user saw the message and got ${JSON.stringify(answers)}`,
          expected: 'message, no window, 403 from both print routes; voucher unchanged',
          database: { before, after },
        };
      },
    ),

    C(
      'concurrency.stale-second-save',
      'T12',
      'refusal',
      'Two operators on one voucher: the stale second save must not silently overwrite the first',
      async (ctx) => {
        // Two independent server sessions (separate logins), as two operators at two counters.
        const first = await ctx.session(as(USERS.admin.user, 'operator-1'));
        const vchNo = await createOneLine(ctx, first.page);
        const second = await ctx.session(as(USERS.admin.user, 'operator-2'));
        await first.page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(first.page, vchNo);
        await openSales(second.page);
        await loadVoucher(second.page, vchNo);
        await cell(first.page, 0, 6).fill('6500');
        const one = await save(first.page, 'Save');
        assert.equal(one.status(), 200, await one.text());
        await cell(second.page, 0, 6).fill('7000');
        const two = await save(second.page, 'Save');
        const [l] = await lines(ctx, vchNo);
        assert.equal(
          two.status(),
          409,
          `stale save answered ${two.status()}; line amount now ${l.amt}`,
        );
        assert.equal(l.amt, 65000, 'first save survives');
        return {
          observation: `second save ${two.status()}; line amount ${l.amt}`,
          expected: '409 conflict; first save (65,000) survives',
          database: { line: l },
        };
      },
      {
        expected: { secondSave: 409, survivingLineAmount: 65000 },
        observe: async (ctx) => ({
          salesLines: await ctx.rows(
            `SELECT "VCH_NO","SR_NO"::int sr,"ITM_RATE"::float rate,"ITM_AMT"::float amt FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO","SR_NO"`,
          ),
        }),
      },
    ),

    C(
      'retry.double-click-single-voucher',
      'T13',
      'mutation',
      'Duplicate submission must not create two vouchers',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        const button = page.getByRole('button', { name: 'Save', exact: true });
        await button.dblclick();
        await page.getByText('Saved — Voucher #', { exact: false }).waitFor();
        await page.waitForTimeout(1500);
        const after = await counts(ctx);
        assert.equal(after.sl - before.sl, 1, 'exactly one voucher');
        return {
          observation: `double-click created ${after.sl - before.sl} voucher(s)`,
          expected: 1,
          database: { before, after },
          downstream: { created: after.sl - before.sl },
        };
      },
    ),

    C(
      'keyboard.voucher-number-keys',
      'T17',
      'read-only',
      'TR_SALE.cs:17068-17096 tVchNo_KeyDown: Down and Up step to the previous and next saved voucher (BtnFirst/BtnLast :17164-17222), Up past the last is a new voucher and then Last Record..., Enter opens the typed number and moves to the date, F1 opens the voucher list',
      async (ctx) => {
        const { page } = await ctx.session();
        const first = await createOneLine(ctx, page);
        const second = await createOneLine(ctx, page);
        const box = page.getByLabel('Voucher No', { exact: true });
        // B38 / B122: the save's CLEAR_DATA writes the next number with the clear (TR_SALE.cs:14197-14208,
        // :16263-16264), read as soon as the saved banner shows: never a blank box while the book is read again.
        assert.equal(
          await box.inputValue(),
          String(Number(second) + 1).padStart(5, '0'),
          'the next number right after the save',
        );
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        const loaded = page.getByTestId('sales-loaded');
        const note = page.getByTestId('voucher-number-note');
        const seen = [];
        const expectLoaded = async (vchNo, step) => {
          await loaded.filter({ hasText: `Loaded #${vchNo}` }).waitFor();
          seen.push(`${step}: #${vchNo}`);
        };
        await box.focus();
        // Down from the new voucher opens the last saved one, then the one before it.
        await page.keyboard.press('ArrowDown');
        await expectLoaded(second, 'Down');
        await page.keyboard.press('ArrowDown');
        await expectLoaded(first, 'Down');
        assert.equal(
          await box.evaluate((el) => el === document.activeElement),
          true,
          'Up/Down keep the focus in the box',
        );
        // Up steps forward; past the last saved voucher it is a new voucher, then "Last Record...".
        await page.keyboard.press('ArrowUp');
        await expectLoaded(second, 'Up');
        await page.keyboard.press('ArrowUp');
        await loaded.waitFor({ state: 'detached' });
        // B38: a new voucher's box holds the book's next number (CLEAR_DATA, TR_SALE.cs:14197-14208).
        // The number is read from the book after the clear, so the box fills a moment later.
        const nextNo = String(Number(second) + 1).padStart(5, '0');
        await page
          .waitForFunction(
            (want) => document.querySelector('[aria-label="Voucher No"]')?.value === want,
            nextNo,
            { timeout: 5000 },
          )
          .catch(() => {});
        assert.equal(await box.inputValue(), nextNo, 'a new voucher showing the next number');
        seen.push('Up: new voucher');
        await page.keyboard.press('ArrowUp');
        await note.filter({ hasText: 'Last Record...' }).waitFor();
        seen.push('Up: Last Record...');
        // Enter opens the typed number and moves to the voucher date.
        await fillVoucherNo(page, first);
        await page.keyboard.press('Enter');
        await expectLoaded(first, 'Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Date',
        );
        seen.push('Enter: focus on the date');
        // F1 opens the book's bills in number order (SAL-409, TR_SALE.cs:16525-16559, ORDER BY VCH_NO); a typed number
        // finds its row and Enter opens it.
        await box.focus();
        await page.keyboard.press('F1');
        const bills = page.getByRole('dialog', { name: 'Sales bills' });
        await bills.waitFor();
        await bills.locator('input').first().fill(second);
        await bills.getByText(second, { exact: true }).first().waitFor();
        await page.keyboard.press('Enter');
        await expectLoaded(second, 'F1 list');
        return {
          observation: seen.join('; '),
          expected: [
            `Down: #${second}`,
            `Down: #${first}`,
            `Up: #${second}`,
            'Up: new voucher',
            'Up: Last Record...',
            `Enter: #${first}`,
            'Enter: focus on the date',
            `F1 list: #${second}`,
          ].join('; '),
        };
      },
    ),
    C(
      'entry.no-request-storm',
      'T01',
      'read-only',
      'G182: opening the screen draws no route prefetches, and typing a party code asks for its balance once',
      async (ctx) => {
        const { page } = await ctx.session();
        const seen = [];
        page.on('request', (r) => seen.push(r.url()));
        await openSales(page);
        await page.waitForTimeout(1500);
        const prefetches = seen.filter((u) => u.includes('_rsc=')).length;
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.fill('');
        await page.waitForTimeout(500);
        const typingFrom = seen.length;
        await party.pressSequentially(PARTIES.local.code, { delay: 60 });
        await page.waitForTimeout(1200);
        const balances = seen
          .slice(typingFrom)
          // SAL-433: the party's balance before the bill's own time (GET /sales/opening-balance).
          .filter((u) => /\/api\/sales\/opening-balance/.test(u));
        assert.ok(prefetches <= 2, `${prefetches} route prefetches on opening the screen`);
        assert.equal(balances.length, 1, `balance requests while typing: ${balances.join(', ')}`);
        assert.ok(balances[0].includes(`acCode=${PARTIES.local.code}&`), balances[0]);
        return {
          observation: `${prefetches} route prefetches on opening; ${balances.length} balance request while typing ${PARTIES.local.code}`,
          expected: 'at most 2 prefetches; 1 balance request, for the typed code',
        };
      },
    ),

    C(
      'b444.balances-beside-the-title',
      'T17',
      'read-only',
      'B444: the live rate and both balances of the party stand between the shortcuts and the header boxes, so they cover neither, however wide they are; at 1366x768',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        await page.locator('.desk-strip [data-testid]').nth(1).waitFor();
        const refNo = await field(page, 'Ref No').boundingBox();
        const gaps = await page.evaluate((refNoTop) => {
          const strips = [...document.querySelectorAll('.desk-strip > div')].map((element) =>
            element.getBoundingClientRect(),
          );
          return {
            strips: strips.length,
            belowShortcuts:
              Math.min(...strips.map((at) => at.top)) >=
              document.querySelector('.form-key-hints').getBoundingClientRect().bottom,
            aboveRefNo: Math.max(...strips.map((at) => at.bottom)) <= refNoTop,
          };
        }, refNo.y);
        await ctx.shot(page, 'b444-balances');
        const expected = { strips: 2, belowShortcuts: true, aboveRefNo: true };
        assert.deepEqual(gaps, expected);
        return { observation: JSON.stringify(gaps), expected };
      },
    ),

    C(
      'b443.saved-note-leaves-for-the-next-bill',
      'T17',
      'mutation',
      'B443, TR_SALE.cs:16263-16264: after the save and its print the form is free for the next bill; the "Saved" note goes with the first thing typed in the form, and nothing covers the item row',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const before = await counts(ctx);
        const vchNo = await createOneLine(ctx, page);
        await closePrintMenu(page);
        const panel = page.getByTestId('sales-saved');
        await panel.waitFor();
        await ctx.shot(page, 'b443-saved-note');
        await field(page, 'Ref No').pressSequentially('7');
        await panel.waitFor({ state: 'detached' });
        await ctx.shot(page, 'b443-next-bill');
        const after = await counts(ctx);
        return {
          observation: `note shown after the save of ${vchNo}, gone after one key in Ref No`,
          expected: 'the note goes with the first key of the next bill',
          database: { before, after },
          downstream: { vchNo, oneSaleMore: after.sl === before.sl + 1 },
        };
      },
    ),

    C(
      'u02.saved-panel-over-the-form',
      'T17',
      'mutation',
      'U02 (Win(2) round 4), TR_SALE.cs:16263-16264: after the save BtnPrint_Click opens the Print Menu over the form; the web\'s "Saved" note opens in one panel over the form (fixed, above the action bar; components/SavedOverForm.tsx, shared with Wh Sales since U281) and Close takes it away',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const before = await counts(ctx);
        const vchNo = await createOneLine(ctx, page);
        const panel = page.getByTestId('sales-saved');
        await panel.waitFor();
        const facts = await panel.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const bar = document.querySelector('.voucher-actions')?.getBoundingClientRect();
          return {
            position: getComputedStyle(el).position,
            aboveBar: Boolean(bar && box.bottom <= bar.top + 1 && box.top >= 0),
          };
        });
        await ctx.shot(page, 'u02-saved-panel');
        const close = panel.getByRole('button', { name: 'Close', exact: true });
        assert.equal(await close.getAttribute('data-testid'), 'sales-saved-close');
        await close.click();
        await panel.waitFor({ state: 'detached' });
        const after = await counts(ctx);
        const observation = `panel ${facts.position}, above the bar ${facts.aboveBar}; after Close ${await page.getByTestId('sales-saved').count()}`;
        const expected = 'panel fixed, above the bar true; after Close 0';
        assert.equal(observation, expected);
        return {
          observation,
          expected,
          database: { before, after },
          downstream: { vchNo, oneSaleMore: after.sl === before.sl + 1 },
        };
      },
    ),
    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'TR_SALE.cs:4896 BtnSave.Text = "&Save": the desktop saves with the Alt+S mnemonic (no Ctrl+S binding exists)',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        await cell(page, 0, 6).press('Alt+s');
        await page.getByText('Saved — Voucher #', { exact: false }).waitFor({ timeout: 5000 });
        const after = await counts(ctx);
        assert.equal(after.sl - before.sl, 1);
        return {
          observation: 'Alt+S saved the voucher',
          expected: 'save via the &Save mnemonic',
          database: { before, after },
          downstream: { created: 1 },
        };
      },
      {
        expected: { keyboard: 'Alt+S', vouchersCreated: 1 },
        observe: async (ctx) => ({ countsAfterAltS: await counts(ctx) }),
      },
    ),

    C(
      'output.register-csv',
      'T16',
      'output',
      'Report export (desktop BtnExel / CSV): the sales register exports the rows on screen, including the saved voucher',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page);
        await page.goto('/reports/sales-register');
        await page.getByRole('button', { name: 'Run', exact: true }).click();
        await page.locator('table.grid tbody tr').filter({ hasText: vchNo }).first().waitFor();
        const [download] = await Promise.all([
          page.waitForEvent('download', { timeout: 10_000 }),
          page.getByRole('button', { name: 'CSV', exact: true }).first().click(),
        ]);
        const { readFileSync } = await import('node:fs');
        const text = readFileSync(await download.path(), 'utf8');
        assert.match(text, new RegExp(vchNo));
        return {
          observation: `${download.suggestedFilename()}: ${text.split('\n').length} lines, contains ${vchNo}`,
          expected: 'CSV with the saved voucher',
          output: Buffer.from(text),
        };
      },
      { expected: { download: 'csv containing the voucher' } },
    ),

    C(
      'journey.sale-to-register-and-ledger',
      'T18',
      'mutation',
      'J04: retail sale continues into the sales register, party ledger and day book',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOneLine(ctx, page);
        const reg = await registerRow(page, vchNo);
        await page.goto('/reports/day-book');
        await page.getByRole('button', { name: 'Run', exact: true }).click();
        const day = await page.locator('table.grid').first().innerText();
        assert.match(day, new RegExp(vchNo));
        return {
          observation: `voucher ${vchNo} visible in sales register and day book`,
          expected: 'downstream visibility',
          database: { header: await header(ctx, vchNo) },
          downstream: { register: reg, dayBookContains: true },
        };
      },
    ),

    C(
      'rollback.mid-write',
      'T14',
      'mutation',
      'A cash sale writes eight tables (SL_DATA, SL_DETL, MAIN_STOCK, AC_DATA, TAX_DATA, ROJ_MEL_DATA, BILL_OS_DATA, TEMP_BOOK_DATA). The desktop is not atomic (it writes table by table and a fault leaves earlier tables behind); the web must be: a fault on any one of those writes leaves the whole tenant byte-for-byte as it was, takes no voucher number, and the same screen then saves normally. The faulted tables must be exactly the tables a real save writes, and the last write must find every other table already pending, so no fault passes vacuously',
      async (ctx) => {
        const { page } = await ctx.session();
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        await field(page, 'Cash ₹').fill('65517.27');
        // Measured on the first run: one save of this bill changes exactly these eight tables.
        const r = await rollbackMatrix(ctx, {
          tables: [
            'AC_DATA',
            'BILL_OS_DATA',
            'MAIN_STOCK',
            'ROJ_MEL_DATA',
            'SL_DATA',
            'SL_DETL',
            'TAX_DATA',
            'TEMP_BOOK_DATA',
          ],
          book: BOOK,
          headerTable: 'SL_DATA',
          submit: () => save(page),
        });
        const [h] = await header(ctx, r.vchNo);
        assert.equal(h.cash, 65517.27);
        return {
          observation: `${r.attempts.map((a) => `${a.table} fault -> ${a.status}`).join(', ')}; every table of the tenant unchanged after each; then voucher ${r.vchNo} saved (201) with the expected number`,
          expected: { unchangedAfterEachFault: true, nextVoucherNo: r.expectedNo },
          database: { attempts: r.attempts, voucherNo: r.vchNo, header: h },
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
      'create.karigar-net-weight-gross-less-stones',
      'T01',
      'mutation',
      'B253: a line saved without its own KrNwt stores SL_DETL.KR_NET_WT = Gr Wt - KrOthWt (TR_SALE.cs:10444, saved :15440); KrOthWt is the stone grid total, 0 here',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const vchNo = await createOneLine(ctx, page);
        await ctx.shot(page, 'karigar-net');
        const [d] = await ctx.rows(
          `SELECT "ITM_GWT"::float gross,"ITM_NWT"::float net,"KR_NET_WT"::float kr FROM "SL_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        // LINE_A: gross 10.25, net 10, no stones -> KrNwt 10.25 (the line's net 10 was the web's old default).
        assert.deepEqual(d, { gross: 10.25, net: 10, kr: 10.25 });
        const [stk] = await ctx.rows(
          `SELECT "KR_NWT"::float kr FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        return {
          observation: `voucher ${vchNo}: gross ${d.gross}, net ${d.net}, KR_NET_WT ${d.kr}, stock KR_NWT ${stk?.kr}`,
          expected: { karigarNetWt: 10.25 },
          database: { detail: d },
          downstream: { stockKrNwt: stk?.kr ?? null },
        };
      },
    ),

    // WP-26 (N243, G255): residual cases, including the two formerly blocked ones (decisions D3, D4).
    ...salesInvoiceResidualCases({
      C,
      BOOK,
      LINE_A,
      openSales,
      pickParty,
      fillLine,
      save,
      loadVoucher,
      field,
      cell,
    }),
    // Owner decision 3B: another customer's / over-open order advance only after a Yes with the facts.
    ...salesInvoiceOrderAdvanceCases({
      C,
      BOOK,
      LINE_A,
      openSales,
      pickParty,
      fillLine,
      save,
      loadVoucher,
    }),
    // WP-A2: the shared transaction shell at 1366x768 (U02-U05, U08, U09).
    ...voucherShellCases({ C, openSales }),
    // Owner decision 2B (PR3): the T book's Old Gold / Silver rows open the linked URD purchase. B394: another amount on a
    // reopened bill edits that purchase (linked-old.typed-again-edits-the-purchase), Purchase Edit needed
    // (linked-old.change-without-purchase-edit).
    ...salesInvoiceLinkedOldCases({
      C,
      BOOK,
      as,
      openSales,
      pickParty,
      fillLine,
      save,
      loadVoucher,
    }),
    // WP-P1 (D8): the bill's HSN summary after the discount (B116) and its settlement and balance lines (G106);
    // WP-P2 (X03): the recent-voucher list's WhatsApp share link (print.whatsapp-share).
    ...salesInvoicePrintCases({
      C,
      BOOK,
      LINE_A,
      openSales,
      pickParty,
      fillLine,
      field,
      save,
      loadVoucher,
      printFromMenu,
    }),
    // WP-T3: tag scan price and labour, next voucher number, Ord No help, Lbr% minimum (B35, B36, B38, G105, B14).
    ...salesInvoiceWpT3Cases({
      C,
      BOOK,
      LINE_A,
      openSales,
      pickParty,
      fillLine,
      save,
      cell,
      field,
      loadVoucher,
    }),
    // G506: Enter on a settlement amount keeps the account it holds (TR_SALE.cs:18384-18423, :18737-18755).
    ...salesSettlementEnterCases({
      C,
      BOOK,
      LINE_A,
      openSales,
      pickParty,
      fillLine,
      save,
      field,
      loadVoucher,
    }),
    // WP-T3F: tag not in stock, Print Name / HuId / stone grid, walk-in address, estimate settings (U238, U209, U240, G205).
    ...salesInvoiceWpT3fCases({
      loadVoucher,
      C,
      BOOK,
      LINE_A,
      openSales,
      pickParty,
      fillLine,
      save,
      field,
    }),
    // WP-T3G: Tot Amt / Tax% / Net Amt cells and the empty line GST columns (U209, U25).
    ...salesInvoiceWpT3gCases({ C, BOOK, openSales, pickParty, fillLine, save, loadVoucher }),
    C(
      'b264.edit-after-order-deleted',
      'T03',
      'mutation',
      "B264: a sale that used an order's advance saves again after that order is deleted (the Sales Order delete does not refuse it, TR_SALE_ORD.cs:9663-9692): TR_SALE.cs:14568-14590 loads the sale's own SL_ORD_ADJ '-' row and :15506-15560 writes it back without looking the order up",
      async (ctx) => {
        const ORDER = '09264';
        const removeOrder = () =>
          ctx.owner.$executeRawUnsafe(
            `DELETE FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SOR' AND "VCH_NO"=$2`,
            ctx.tenantId,
            ORDER,
          );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","HD_VCH_NO","VCH_DATE","AC_CODE","ADV_AMT")
           VALUES ($1,'01','01','2024-2025','SOR',$2,$2,$3::date,$4,5000)`,
          ctx.tenantId,
          ORDER,
          businessToday(),
          PARTIES.local.code,
        );
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openSales(page);
          await pickParty(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_A);
          await page.getByRole('button', { name: '+ Order', exact: true }).click();
          await page.getByLabel('Order No line 1', { exact: true }).fill(ORDER);
          await page.getByLabel('Order Amt line 1', { exact: true }).fill('5000');
          const created = await save(page);
          assert.equal(created.status(), 201, await created.text());
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const used = () =>
            ctx.rows(
              `SELECT btrim("ORD_NO") ord,btrim("ORD_DBCD") book,"ORD_SIGN" sign,"ORD_AMT"::float amt FROM "SL_ORD_ADJ"
                WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            );
          const row = [{ ord: ORDER, book: 'SOR', sign: '-', amt: 5000 }];
          assert.deepEqual(await used(), row);
          const legsBefore = await ledger(ctx, vchNo);
          await removeOrder();
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await loadVoucher(page, vchNo);
          const edited = await save(page, 'Save');
          assert.equal(edited.status(), 200, await edited.text());
          assert.deepEqual(await used(), row, "the sale's row is written back");
          assert.deepEqual(await ledger(ctx, vchNo), legsBefore, 'the ledger is written the same');
          return {
            observation: `sale ${vchNo} saved again after order ${ORDER} was deleted; SL_ORD_ADJ ${JSON.stringify(row)}`,
            expected: { edit: 200, row },
            database: { row: await used(), ledger: legsBefore },
            downstream: { legs: legsBefore.length },
          };
        } finally {
          await removeOrder();
        }
      },
    ),
    hiddenColumnCase(C, {
      ...{ grid: 'SALES', table: 'SL_DETL', book: BOOK, source: 'TR_SALE.cs:8963-8979' },
      enter: async (page) => {
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
      },
      open: loadVoucher,
      save,
      texts: { DESIGN_NO: 'C10D', ITM_SIZE: '12', ITM_STYLE: 'C10S' },
      leave: async (page, vchNo) => {
        await loadVoucher(page, vchNo);
        await page.getByRole('button', { name: 'Delete', exact: true }).click();
        await page.getByTestId('sales-loaded').waitFor({ state: 'detached' });
      },
    }),
    // B157: a Lite MRP tag prices into the labour, the hidden Mrp cell blank (TR_SALE.cs NextDm).
    ...salesInvoiceLiteMrpCases({ C, BOOK, openSales, pickParty, save, cell }),
    ...salesInvoiceFx4Cases({
      ...{ C, BOOK, LINE_A, openSales, pickParty, fillLine },
      ...{ save, field, cell, loadVoucher },
    }),
    ...salesInvoiceFx12Cases({
      ...{ C, BOOK, LINE_A, openSales, pickParty, fillLine },
      ...{ save, field, cell, loadVoucher },
    }),
    ...salesInvoiceNwtLockCases({ C, LINE_A, openSales, pickParty, fillLine }),
    ...salesInvoiceRoughCases({
      ...{ C, BOOK, LINE_A, openSales, pickParty, fillLine },
      ...{ save, field, cell, loadVoucher },
    }),
    ...salesInvoiceC8Cases({
      ...{ C, BOOK, LINE_A, openSales, pickParty, fillLine },
      ...{ save, field, cell, loadVoucher },
    }),
    ...salesInvoiceFx15Cases({
      ...{ C, BOOK, LINE_A, openSales, pickParty, fillLine },
      ...{ save, field, cell, loadVoucher },
    }),
    ...salesInvoiceFx14Cases({
      ...{ C, BOOK, LINE_A, openSales, pickParty, fillLine },
      ...{ save, field, cell, loadVoucher },
    }),
    neighbourTaxRaceCase(C, {
      id: 'b397.estimate-book-neighbour-held',
      source:
        "B397: Up in Voucher No at the book's next number clears the bill (TR_SALE.cs:17193-17222), and CLEAR_DATA opens a T book with code 10 and an estimate book (BOOK_TYPE M, ESTMATE_TAX blank) with none (:14168-14184). With /vouchers/neighbour held an estimate copy of SL is chosen and its list answers; the late clear must not bring SL's code 10 back. At 1366x768.",
      ...{ book: BOOK, nonTax: 'SLM', type: 'M', taxed: '10' },
      open: async (page) => {
        await page.goto('/txn/sales');
        await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
        const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
        await book.locator('option[value="SLM"]').waitFor({ state: 'attached' });
        // Two SALES books and no SAL: BookSelect picks none, so the case picks SL.
        if ((await book.inputValue()) !== BOOK) await chooseSaleBook(page, book, BOOK);
        return book;
      },
      choose: (page, book, code) => chooseSaleBook(page, book, code),
      taxCode: (page) => taxBox(page).inputValue(),
    }),
    ...salesProofCases({
      ...{ C, BOOK, LINE_A, openSales, pickParty, fillLine },
      ...{ save, field, cell, loadVoucher, counts },
    }),
    // G505: a row with no rate for its group asks once at Save (lib/noRateQuestion.ts).
    ...salesNoRateCases({ C, BOOK, openSales, pickParty, fillLine }),
  ],
};

/** The Sales Invoice screen helpers, for modules that observe a sale (settings effects, journeys). */
export const salesScreen = {
  openSales,
  loadVoucher,
  pickParty,
  fillLine,
  save,
  field,
  cell,
  header,
  lines,
  ledger,
  counts,
  LINE_A,
};
