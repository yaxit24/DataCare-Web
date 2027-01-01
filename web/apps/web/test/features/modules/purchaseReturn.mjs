import { settingsClerkReadCase } from './settingsClerkRead.mjs';
import { newRow } from './gridRows.mjs';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import assert from 'node:assert/strict';
import { tagPurchaseLine, withTagProduct } from './purchaseLineTag.mjs';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { rollbackMatrix } from '../faults.mjs';
import { purchaseInvoiceSetup } from './purchaseInvoice.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { blankGstTypeCase, cancelNumberCase } from './returnFormProofs.mjs';
import { SECOND_TENANT } from '../harness.mjs';
import { purchaseReturnFormCases } from './purchaseReturnForm.mjs';
import { purchaseReturnTaxBookCases } from './purchaseReturnTaxBook.mjs';
import { purchaseReturnProofCases } from './purchaseReturnProofs.mjs';
import { purchaseReturnNewYearCases } from './purchaseReturnNewYear.mjs';
import { fillReturnLine, returnCell, returnGrid } from './returnGrid.mjs';
import { assertInSight, closePrintMenu, printFromMenu } from './printMenu.mjs';

/**
 * Feature: Purchase → Purchase Return (desktop TR_KR_ISU in PURC RETURN mode, MDI_FORM.cs:7893-7917). WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 *
 * Expected values follow the desktop form, not the web code:
 * - The returned line's metal amount is fine × rate and its per-gram labour is (net + ghat) × rate, each rounded
 *   to whole rupees with Math.Round(x, 0), which is banker's rounding (TR_KR_ISU.cs:4015, :4028).
 * - The bill sums the lines to whole rupees (:6522), takes tax on (net − discount) rounded with TAX_ROF (:6527;
 *   a blank TAX_ROF keeps the web's 2 decimals) and rounds the bill total to whole rupees (:6528).
 * - Metal goes OUT of stock (MAIN_STOCK ITM_SIGN '-'), the supplier is debited with the total, and the tender is
 *   cheque, card, cash and kasar only (:5066-5072): there is no UPI on a purchase return.
 * - Delete removes the voucher rows and writes DELETE_DATA with the deleting user.
 */
const BOOK = 'PRT';
/** Measured on the first run: one saved free-standing return changes exactly these tables. */
const RETURN_WRITE_SET = [
  'AC_DATA',
  'MAIN_STOCK',
  'PR_DATA',
  'PR_DETL',
  'ROJ_MEL_DATA',
  'TAX_DATA',
  'TEMP_BOOK_DATA',
];
const PURCHASE_BOOK = 'PR';
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

// Line P: GLD22 gross 10.25, net 10, touch 91.6, rate 6123.45, making 237.5 /g
//   fine   = 10 × 91.6 / 100 = 9.160
//   metal  = round(9.16 × 6,123.45 = 56,090.802) = 56,091   (TR_KR_ISU.cs:4015)
//   labour = round(10 × 237.5)                    =  2,375   (:4028)
//   net 58,466; tax = round(58,466 × 3%, TAX_ROF) = 1,753.98; total = round(60,219.98, 0) = 60,220 (:6522-6528)
const LINE_P = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '10.25',
  net: '10',
  touch: '91.6',
  rate: '6123.45',
  making: '237.5',
};
const EXPECT_P = { fine: 9.16, metal: 56091, labour: 2375, net: 58466, tax: 1753.98, total: 60220 };
// Line W: GLD22 net 5, touch 80, rate 1500, making 40 — whole-rupee amounts, so lifecycle cases do not depend
// on rounding: fine 4, metal 6,000, labour 200, net 6,200, tax 186, total 6,386.
const LINE_W = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '5',
  net: '5',
  touch: '80',
  rate: '1500',
  making: '40',
};
const EXPECT_W = { fine: 4, metal: 6000, labour: 200, net: 6200, tax: 186, total: 6386 };
const LINE_SV = {
  item: ITEMS.silver.code,
  pcs: '2',
  gross: '50',
  net: '50',
  touch: '90',
  rate: '80',
};

const field = (page, label) =>
  page
    .locator('.field')
    .filter({
      has: page.locator('label', { hasText: new RegExp(`^${label.replace(/[()]/g, '\\$&')}$`) }),
    })
    .locator('input,select')
    .first();
const cell = returnCell;
const grid = returnGrid;
const billTotal = (page) => page.getByTestId('purchase-return-total');

async function openReturn(page, { original = false } = {}) {
  await page.goto('/txn/purchase-return');
  await page.getByRole('heading', { name: 'Purchase Rtn', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'the provisioned PURC RETURN book is selected');
  // The company has two purchase books, so Orig Purchase Book starts blank; a free-standing return saves without it
  // (N189, G199). A case that returns against a purchase picks the book itself.
  if (original) await chooseOriginalBook(page);
  return book;
}
/** BookSelect resets its value when its book list (re)loads, so select PR and wait until the choice sticks. */
async function chooseOriginalBook(page) {
  const orig = field(page, 'Orig Purchase Book');
  await orig.locator(`option[value="${PURCHASE_BOOK}"]`).waitFor({ state: 'attached' });
  for (let i = 0; i < 20; i++) {
    if ((await orig.inputValue()) !== PURCHASE_BOOK) await orig.selectOption(PURCHASE_BOOK);
    await page.waitForTimeout(150);
    if ((await orig.inputValue()) === PURCHASE_BOOK && i >= 2) return;
  }
  assert.equal(await orig.inputValue(), PURCHASE_BOOK, 'Orig Purchase Book could not be chosen');
}
/** Clicks a save button and reports either the response or the browser's own form-validation block. */
async function submit(page, label = 'Save') {
  const response = page
    .waitForResponse(
      (r) =>
        /^\/api\/purchase-returns(\/\d+)?$/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
      { timeout: 4000 },
    )
    .catch(() => null);
  await page.getByRole('button', { name: label, exact: true }).click();
  const got = await response;
  if (got) return { response: got };
  const blocked = await page.evaluate(() => {
    const el = document.querySelector('form :invalid');
    const label = el?.closest('.field')?.querySelector('label')?.textContent?.trim();
    return el ? `${label || el.tagName}: ${el.validationMessage}` : null;
  });
  return { blocked: blocked ?? 'no request and no invalid field' };
}
async function pickSupplier(page, code) {
  const input = page.getByLabel('Supplier account', { exact: true });
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}
const fillLine = fillReturnLine;
async function save(page, label = 'Save', { keepMenu = false } = {}) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        /^\/api\/purchase-returns(\/\d+)?$/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
    ),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}
async function createReturn(
  ctx,
  page,
  { supplier = PARTIES.local.code, lines = [LINE_W], keepMenu } = {},
) {
  await openReturn(page);
  await pickSupplier(page, supplier);
  for (const [i, line] of lines.entries()) {
    if (i) await newRow(page);
    await fillLine(page, i, line);
  }
  const response = await save(page, 'Save', { keepMenu });
  assert.equal(response.status(), 201, await response.text());
  const vchNo = String((await response.json()).vchNo).padStart(5, '0');
  await page.getByText(`Return saved — Voucher #${Number(vchNo)}`, { exact: false }).waitFor();
  return vchNo;
}
/** Open the print popup of a saved return from the recent list and return the HSN summary table's HTML. */
async function printedHsnTable(page, vchNo) {
  await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
  // The row whose Vch cell is exactly this number: a text match can resolve to another voucher's row once the
  // list holds a dozen returns (seen after the Purchase Report module: 00013 printed voucher 00001).
  const row = page
    .locator('table.grid tr')
    .filter({ has: page.getByRole('cell', { name: vchNo, exact: true }) });
  const [printed] = await Promise.all([
    page.waitForEvent('popup'),
    row.getByRole('link', { name: 'Print', exact: true }).click(),
  ]);
  await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
  await printed.waitForLoadState();
  const html = await printed.content();
  await printed.close();
  return html.slice(html.indexOf('class="hsn"'), html.indexOf('class="tot"'));
}
/**
 * The shared fixture's gold item and its group carry no HSN code, so a print case sets one on the item for its own
 * run and puts the previous value back afterwards. A return saves no HSN (the print joins ITEM_MAST/GROUP_MAST when
 * it renders, purchaseBill.ts), so nothing this leaves behind carries the code into a later module.
 */
const GOLD_HSN = '711320';
async function withGoldHsn(ctx, fn) {
  const [prior] = await ctx.rows(
    `SELECT "HSN_CODE" h FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
    ITEMS.gold.code,
  );
  assert(prior, 'the fixture gold item exists');
  const setHsn = (value) =>
    ctx.rows(
      `UPDATE "ITEM_MAST" SET "HSN_CODE"=$3 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2 RETURNING 1`,
      ITEMS.gold.code,
      value,
    );
  await setHsn(GOLD_HSN);
  // B133: the GST print with its HSN summary is PrRtnBillGst, the layout of a T book (TR_KR_ISU.cs:5466-5474,
  // :5517-5533); any other book prints PrRtnBill. The HSN cases print on the return book as a T book.
  const [book] = await ctx.rows(
    `SELECT "BOOK_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
  );
  const setType = (value) =>
    ctx.rows(
      `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}' RETURNING 1`,
      value,
    );
  await setType('T');
  try {
    return await fn(GOLD_HSN);
  } finally {
    await setType(book?.t ?? null);
    await setHsn(prior.h ?? null);
  }
}

async function loadReturn(page, vchNo) {
  await fillVoucherNo(page, vchNo);
  await page.getByRole('button', { name: 'Load', exact: true }).first().click();
  await page.getByTestId('purchase-return-loaded').getByText(`Loaded #${vchNo}`).waitFor();
}
/** A purchase through the Purchase screen, to return against. */
async function purchaseOne(page, line = LINE_W) {
  await page.goto('/txn/purchase');
  await page.getByRole('heading', { name: 'Purchase', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== PURCHASE_BOOK; i++)
    await page.waitForTimeout(100);
  const supplier = page.getByPlaceholder('search accounts… (F1)').first();
  await supplier.fill(PARTIES.local.code);
  await supplier
    .locator('xpath=..')
    .getByText(PARTIES.local.code, { exact: true })
    .first()
    .waitFor();
  await supplier.press('Enter');
  // The Purchase screen's own row (U220: Oth Wt, West %, L Type ... between the weights and the rate).
  // B260: a new row starts WthStk N; the loose lot is stocked, so Y is typed (Ac_Stock.cs:140 moves only 'Y').
  await purchaseInvoiceSetup.fillLine(page, 0, { withStock: 'Y', ...line });
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/purchases' && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  assert.equal(response.status(), 201, await response.text());
  return String((await response.json()).vchNo).padStart(5, '0');
}

const header = (ctx, v) =>
  ctx.rows(
    `SELECT "VCH_NO","HD_VCH_NO","AC_CODE","MAIN_USER"::text mu,"NET_AMT"::float net,"TAX_AMT"::float tax,
            "CGST_TAX"::float cgst,"IGST_TAX"::float igst,"TOT_AMT"::float tot
       FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    v,
  );
const lines = (ctx, v) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"IT_CODE" it,"TAG_NO"::text tag,"ITM_NWT"::float nwt,"ITM_FINE"::float fine,
            "ITM_AMT"::float amt,"LBR_AMT"::float lbr,"NET_AMT"::float net
       FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    v,
  );
const ledger = (ctx, v) =>
  ctx.rows(
    `SELECT "AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
      WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    v,
  );
const stock = (ctx, v) =>
  ctx.rows(
    `SELECT "IT_CODE" it,"ITM_SIGN" sign,"ITM_NWT"::float nwt FROM "MAIN_STOCK"
      WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "IT_CODE"`,
    v,
  );
const counts = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(*) FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int pr,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ac,
              (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int stk`,
    )
  )[0];
const goldStock = async (ctx) =>
  (
    await ctx.rows(
      `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='-' THEN -"ITM_NWT" ELSE "ITM_NWT" END),0)::float n
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
      ITEMS.gold.code,
    )
  )[0].n;
const balanced = (rows) => {
  const dr = rows.reduce((s, r) => s + r.dr, 0);
  const cr = rows.reduce((s, r) => s + r.cr, 0);
  return dr > 0 && Math.abs(dr - cr) < 0.005;
};
const debit = (rows, ac) =>
  Math.round(rows.filter((r) => r.ac === ac).reduce((s, r) => s + r.dr - r.cr, 0) * 100) / 100;
const latest = (ctx) =>
  ctx.rows(
    `SELECT "VCH_NO","TOT_AMT"::float tot FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" DESC LIMIT 1`,
  );

/** Narrow browser/DB setup reused by report feature matrices; the return still goes through the real screen. */
export const purchaseReturnSetup = Object.freeze({
  BOOK,
  LINE_W,
  EXPECT_W,
  LINE_SV,
  PURCHASE_BOOK,
  field,
  cell,
  billTotal,
  openReturn,
  purchaseOne,
  pickSupplier,
  fillLine,
  save,
  createReturn,
  loadReturn,
  header,
  lines,
  ledger,
  stock,
  counts,
});

const C = (id, group, kind, source, run, extra = {}) => ({
  id: `purchase-return.${id}`,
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

export const purchaseReturn = {
  feature: 'purchase-return',
  title: 'Purchase → Purchase Return (TR_KR_ISU, PURC RETURN mode)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/purchase-return/page.tsx',
    'web/apps/web/lib/purchaseReturnForm.ts',
    'web/apps/web/components/PurchaseReturnGrid.tsx',
    'web/apps/web/components/PurchaseReturnTotals.tsx',
    'web/apps/web/components/PurchaseReturnHeader.tsx',
    'web/packages/core/src/purchaseReturnRow.ts',
    'web/apps/api/src/modules/purchase/purchaseReturnHelps.ts',
    'web/apps/web/test/features/modules/returnGrid.mjs',
    'web/apps/web/test/features/modules/purchaseReturnForm.mjs',
    'web/apps/web/test/features/modules/purchaseReturnProofs.mjs',
    'web/apps/web/test/features/modules/proofShared.mjs',
    'web/apps/web/test/features/modules/purchaseReturnNewYear.mjs',
    'web/apps/api/src/modules/purchase/purchaseBookRules.ts',
    'web/apps/api/src/modules/shared/carriedStock.ts',
    'web/apps/api/src/modules/purchase/purchaseReturn.ts',
    'web/apps/api/src/modules/purchase/purchaseReturnPosting.ts',
    'web/apps/api/src/modules/purchase/purchaseReturnLifecycle.ts',
    'web/packages/core/src/purchaseReturnAmount.ts',
    'web/apps/web/test/features/modules/purchaseReturn.mjs',
    'web/apps/web/test/features/modules/returnFormProofs.mjs',
    'web/apps/web/test/features/faults.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    TAX_ROF: 'blank → 2dp web fallback',
    PURCHASE_RETURN_AMOUNTS: 'whole-rupee half-even regardless of TOT_AMT_ROF/LBR_ROF',
  },
  cases: [
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Purchase Rtn' },
      ...{ open: (page) => openReturn(page), grant: ['Purchase', 'Purchase Return'] },
    }),
    cancelNumberCase(C, {
      ...{ source: 'TR_KR_ISU.cs:5551-5560, :4525-4535', open: openReturn },
      ...{ table: 'PR_DATA', book: BOOK },
    }),
    blankGstTypeCase(C, {
      ...{ source: 'TR_KR_ISU.cs', create: createReturn, reopen: loadReturn },
      ...{ table: 'PR_DATA', book: BOOK },
    }),
    blankEnterHelpCase(C, {
      source: 'TR_KR_ISU.cs:5992 tEmpCode_KeyDown, :5863 tAcCode_KeyDown',
      boxes: [
        ['/txn/purchase-return', 'Employee', 'label'],
        ['/txn/purchase-return', 'Supplier account', 'label'],
      ],
    }),
    C(
      'enter.header-flow',
      'T04',
      'read-only',
      'U260: TR_KR_ISU.cs:5709-5733, :5743-5762, :6633-6641, :5984-5990: Vch No, Vch Date, Ref No, Party Code, then the grid TagNo.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openReturn(page);
        const active = () =>
          page.evaluate(
            () =>
              document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName,
          );
        const number = page.getByLabel('Voucher No', { exact: true });
        await number.focus();
        await number.press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher date',
        );
        await page.getByLabel('Voucher date', { exact: true }).press('Enter');
        await page.waitForFunction(() => document.activeElement?.tagName === 'INPUT');
        await page.getByText('Ref No', { exact: true }).waitFor();
        const bill = await page.evaluate(
          () => document.activeElement?.closest('.field')?.querySelector('label')?.textContent,
        );
        assert.equal(bill, 'Ref No', `the date goes to Ref No, landed on ${bill}`);
        await page.keyboard.press('Enter');
        const afterRef = await active();
        assert.equal(
          afterRef,
          'Supplier account',
          `Ref No goes to the party, landed on ${afterRef}`,
        );
        const supplier = page.getByLabel('Supplier account', { exact: true });
        await supplier.fill(PARTIES.local.code);
        await supplier
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: true })
          .first()
          .waitFor();
        await supplier.press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'TagNo line 1',
        );
        await ctx.shot(page, 'purchase-return-header-enter');
        return {
          observation: 'Voucher No, Voucher date, Bill No, Supplier account, TagNo line 1',
          expected: 'Voucher No, Voucher date, Bill No, Supplier account, TagNo line 1',
        };
      },
    ),
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'CurBookHelp("PURC RETURN"): the provisioned return book is selected; tax defaults to 3; a new line is empty',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        // The tax default arrives with the screen's entry helps (GET /purchase-returns/entry-helps), a moment after the
        // form shows; the first module case on a cold CI stack read it before it landed. Wait for the default to settle.
        for (let i = 0; i < 50 && (await field(page, 'Tax %').inputValue()) !== '3'; i++)
          await page.waitForTimeout(100);
        const tax = await field(page, 'Tax %').inputValue();
        const item = await cell(page, 0, 'ItCode').inputValue();
        assert.deepEqual([tax, item], ['3', '']);
        return {
          observation: `book ${BOOK}, tax ${tax}, first line empty`,
          expected: { book: BOOK, tax: '3', item: '' },
        };
      },
    ),

    C(
      'formula.whole-rupees',
      'T03',
      'read-only',
      'TR_KR_ISU.cs:4015, 4028, 6522-6528: 9.16 g fine at 6,123.45 previews 56,091 + 2,375 = 58,466 and a total of 60,220',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_P);
        await page.waitForTimeout(400);
        const amount = await cell(page, 0, 'NetAmt').inputValue();
        const total = await billTotal(page).innerText();
        assert.equal(amount, '58466.00', `line amount shows ${amount}`);
        assert.equal(total, '60220.00', `bill shows ${total}`);
        return { observation: `line ${amount}; ${total}`, expected: EXPECT_P };
      },
      { expected: EXPECT_P },
    ),

    C(
      'create.amounts',
      'T07',
      'mutation',
      'TR_KR_ISU.cs:4015, 4028, 6522-6528: the saved return stores 56,091 + 2,375 = 58,466, tax 1,753.98 and total 60,220',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page, { lines: [LINE_P] });
        const [h] = await header(ctx, vchNo);
        const [l] = await lines(ctx, vchNo);
        assert.deepEqual(
          [l.fine, l.amt, l.lbr, l.net, h.net, h.tax, h.tot],
          [
            EXPECT_P.fine,
            EXPECT_P.metal,
            EXPECT_P.labour,
            EXPECT_P.net,
            EXPECT_P.net,
            EXPECT_P.tax,
            EXPECT_P.total,
          ],
        );
        return {
          observation: `voucher ${vchNo}: ITM_AMT ${l.amt}, NET ${h.net}, TOT ${h.tot}`,
          expected: EXPECT_P,
          database: { header: h, line: l },
          downstream: { total: h.tot },
        };
      },
      {
        expected: EXPECT_P,
        observe: async (ctx) => ({
          returns: await latest(ctx),
          lines: await ctx.rows(
            `SELECT "VCH_NO","ITM_AMT"::float amt,"LBR_AMT"::float lbr,"NET_AMT"::float net FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' ORDER BY "VCH_NO" DESC LIMIT 1`,
          ),
        }),
      },
    ),

    C(
      'create.effects',
      'T07',
      'mutation',
      'A return sends the metal out of stock (−), debits the supplier with the total, balances, and keeps the creator',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        const [h] = await header(ctx, vchNo);
        const g = await ledger(ctx, vchNo);
        const s = await stock(ctx, vchNo);
        assert(balanced(g), `ledger must balance: ${JSON.stringify(g)}`);
        assert.equal(
          debit(g, PARTIES.local.code),
          h.tot,
          'the supplier is debited with the bill total',
        );
        assert.deepEqual(s, [{ it: ITEMS.gold.code, sign: '-', nwt: 5 }]);
        assert.deepEqual([h.tot, h.mu.trim()], [EXPECT_W.total, USERS.admin.user]);
        return {
          observation: `voucher ${vchNo}: stock −5, supplier debited ${h.tot}, ${g.length} balanced legs, creator ${h.mu}`,
          expected: { stock: '-5', supplierDebit: EXPECT_W.total, mainUser: USERS.admin.user },
          database: { header: h, ledger: g, stock: s },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'b42.desktop-ledger-legs',
      'T07',
      'mutation',
      "B42, Purc_Rtn_Ledr (Ac_Ledr.cs:481-564): the saved return's ledger is party 01 Dr TOT_AMT, the item side by the book's ITM_TYPE ('A': STR(SR_NO)+10 per line; else slot 1 as 11, or 12/13 with PURC_WITH_LBR N) and tax 14 Cr, each leg carrying the header's HD_VCH_NO and MAIN_USER",
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        const [h] = await header(ctx, vchNo);
        const [cfg] = await ctx.rows(
          `SELECT upper(btrim(coalesce(b."ITM_TYPE",''))) itm,
                  (SELECT upper(btrim(coalesce(s."PURC_WITH_LBR",''))) FROM "CO_SET" s
                    WHERE s.tenant_id=b.tenant_id AND s."CO_CODE"=b."CO_CODE" LIMIT 1) lbr,
                  (SELECT d."AC_CODE" FROM "BOOK_DETL" d WHERE d.tenant_id=b.tenant_id AND d."CO_CODE"=b."CO_CODE"
                     AND d."LC_CODE"=b."LC_CODE" AND d."CO_BOOK"=b."CO_BOOK" AND d."SR_NO"=1 LIMIT 1) slot1
             FROM "BOOK_DATA" b WHERE b.tenant_id=$1 AND b."CO_CODE"='01' AND b."LC_CODE"='01' AND b."CO_BOOK"='${BOOK}'`,
        );
        const legs = await ctx.rows(
          `SELECT substr("LEDR_KEY", length("CO_CODE"||"LC_CODE"||"CO_YEAR"||"CO_BOOK"||"VCH_NO")+1) k,
                  "AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr,"HD_VCH_NO" hd,"MAIN_USER" mu
             FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const byKey = Object.fromEntries(legs.map((l) => [l.k.trim(), l]));
        const item =
          cfg.itm === 'A'
            ? [['110', 'group', EXPECT_W.net]]
            : cfg.lbr === 'N'
              ? [
                  ['12', cfg.slot1, EXPECT_W.metal],
                  ['13', 'slot4', EXPECT_W.labour],
                ]
              : [['11', cfg.slot1, EXPECT_W.net]];
        assert.deepEqual(
          [byKey['01']?.ac, byKey['01']?.dr, byKey['14']?.cr],
          [PARTIES.local.code, EXPECT_W.total, EXPECT_W.tax],
        );
        for (const [k, ac, cr] of item) {
          // '         110' is STR(1) + '10': the key trims to '110'.
          assert.equal(byKey[k]?.cr, cr, `leg ${k}: ${JSON.stringify(legs)}`);
          if (ac !== 'group' && ac !== 'slot4') assert.equal(byKey[k]?.ac, ac);
        }
        for (const l of legs)
          assert.deepEqual([l.hd, l.mu.trim()], [h.HD_VCH_NO, USERS.admin.user]);
        assert.notEqual(h.HD_VCH_NO, '00000');
        return {
          observation: `voucher ${vchNo} on ITM_TYPE '${cfg.itm}': legs ${legs.map((l) => l.k.trim()).join(', ')}, HD_VCH_NO ${h.HD_VCH_NO}`,
          expected: { party: EXPECT_W.total, tax: EXPECT_W.tax, item },
          database: { legs, book: cfg },
          downstream: { supplierDebit: byKey['01']?.dr },
        };
      },
    ),

    C(
      'b38.next-voucher-number',
      'T01',
      'mutation',
      'B38: CLEAR_DATA writes the book next number into tVchNo (TR_KR_ISU.cs): Voucher No holds it as its value on open and right after a save, at 1366x768.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const nextNo = async () => {
          const [row] = await ctx.rows(
            `SELECT coalesce(max("VCH_NO"::int),0)+1 n FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
          );
          return String(row.n).padStart(5, '0');
        };
        await openReturn(page);
        const box = field(page, 'Vch No');
        const before = await nextNo();
        for (let i = 0; i < 60 && (await box.inputValue()) !== before; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), before, 'Voucher No holds the next number on open');
        assert.equal(await box.getAttribute('placeholder'), null, 'a value, not a grey hint');
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const saved = String((await response.json()).vchNo).padStart(5, '0');
        assert.equal(saved, before, 'the save took the number the box showed');
        const after = await nextNo();
        assert.notEqual(after, before);
        for (let i = 0; i < 60 && (await box.inputValue()) !== after; i++)
          await page.waitForTimeout(100);
        assert.equal(
          await box.inputValue(),
          after,
          'Voucher No holds the next number after the save',
        );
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
      'create.without-original',
      'T04',
      'mutation',
      'TR_KR_ISU.cs:4956-4999: the save checks need a party and a voucher number, not an original purchase, so a free-standing return saves',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page, { original: false });
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
        const { response, blocked } = await submit(page);
        assert(response, `Save sent no request; the browser blocked it (${blocked})`);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        return {
          observation: `voucher ${vchNo} saved without an original purchase, total ${h.tot}`,
          expected: { saved: 201, original: 'none' },
          database: { header: h },
          downstream: { created: 1 },
        };
      },
      {
        expected: { saved: 201, original: 'none' },
        observe: async (ctx) => ({ returns: await counts(ctx), latest: await latest(ctx) }),
      },
    ),

    C(
      'wp-t1f.tag-without-original',
      'T04',
      'mutation',
      "B218, TR_KR_ISU.cs:3318-3431, :5174, :5212; Ac_Stock.cs:331: a tag from stock returns with no original purchase; the pick fills the row from the tag's karigar columns (KR_NET_WT, KR_TOUCH, KR_FINE, KR_OTH_WT, KR_OTH_AMT, LBR_TYPE, KR_LBR_RATE, KR_LBR_AMT) and the counter; the stock-out row keeps the counter",
      async (ctx) => {
        const { page } = await ctx.session();
        const p = purchaseInvoiceSetup;
        await p.openPurchase(page);
        await p.pickSupplier(page, PARTIES.local.code);
        await p.fillLine(page, 0, LINE_W);
        const made = await withTagProduct(ctx, LINE_W.item, () => tagPurchaseLine(page, 0, LINE_W));
        const bought = await p.save(page);
        assert.equal(bought.status(), 201, await bought.text());
        // The tag's karigar columns differ from its item columns, as on an opening or karigar tag.
        await ctx.rows(
          `UPDATE "BAR_DETL" SET "TBL_CODE"='002',"KR_NET_WT"=4.5,"KR_TOUCH"=90,"KR_FINE"=4.05,"KR_WEST_PRC"=0,
                  "KR_OTH_WT"=0.5,"KR_OTH_AMT"=25,"LBR_TYPE"='N',"KR_LBR_RATE"=40,"KR_LBR_AMT"=180
            WHERE tenant_id=$1 AND "TAG_NO"=$2 RETURNING 1`,
          made,
        );
        await openReturn(page, { original: false });
        await pickSupplier(page, PARTIES.local.code);
        const tag = cell(page, 0, 'TagNo');
        await tag.fill(made);
        await tag.locator('xpath=..').getByText(made, { exact: true }).first().click();
        await page.waitForFunction(
          (el) => el && el.value === '40.00',
          await cell(page, 0, 'LRate').elementHandle(),
        );
        assert.deepEqual(
          [await cell(page, 0, 'NetWt').inputValue(), await cell(page, 0, 'Touch').inputValue()],
          ['4.500', '90.00'],
          'Net and Touch are the tag KR_NET_WT and KR_TOUCH',
        );
        await cell(page, 0, 'Rate').fill('1500');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [d] = await ctx.rows(
          `SELECT "TAG_NO"::text tag,btrim(coalesce("TBL_CODE"::text,'')) tbl,"WITH_STOCK"::text ws,
                  "ITM_NWT"::float nwt,"ITM_TOUCH"::float touch,"ITM_FINE"::float fine,"ITM_OTH_WT"::float oth,
                  "OTH_AMT"::float othamt,btrim(coalesce("LBR_TYPE"::text,'')) lt,"LBR_RATE"::float lr,
                  "LBR_AMT"::float lbr,"ITM_AMT"::float amt
             FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const expected = {
          tag: made,
          tbl: '002',
          ws: 'Y',
          nwt: 4.5,
          touch: 90,
          fine: 4.05,
          oth: 0.5,
          othamt: 25,
          lt: 'N',
          lr: 40,
          lbr: 180,
          amt: 6075,
        };
        assert.deepEqual(d, expected);
        const [out] = await ctx.rows(
          `SELECT "ITM_SIGN" sign,btrim(coalesce("TBL_CODE"::text,'')) tbl FROM "MAIN_STOCK"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(
          out,
          { sign: '-', tbl: '002' },
          'the tag leaves counter 002 (Purc_Rtn_Stk TBL_CODE)',
        );
        return {
          observation: `return ${vchNo} of tag ${made} without an original: net ${d.nwt}, fine ${d.fine}, L Type ${d.lt}, LAmt ${d.lbr}, counter ${d.tbl}; stock-out counter ${out.tbl}`,
          expected: { ...expected, stockCounter: '002' },
          database: { line: d, stock: out },
          downstream: { stockOut: 1 },
        };
      },
    ),

    C(
      'wp-p3.tag-grid-tag-labour',
      'T04',
      'mutation',
      'B232, TR_KR_ISU.cs:3398-3459 (NextDm :3430-3431, :3457-3458); TR_PURC.cs:12994-12998: a tag made by the Purchase tag grid keeps its labour in LBR_TYPE / LBR_RATE / LBR_AMT (KR_LBR_RATE 0); picked on a return the row shows L Type G, LRate 100 and L Amt 550 without typing, as the Lite desktop showed for ORG00004 (r2-pr-row-desk.png), and PR_DETL saves LBR_RATE 100, LBR_AMT 550',
      async (ctx) => {
        // An ORG-style item: the grid numbers its tags PR_CODE + TAG_TYPE + location + serial (TR_PURC.cs:11296-11300).
        const item = ITEMS.gold.code;
        const [before] = await ctx.rows(
          `SELECT "PR_CODE" pr,"TAG_TYPE" tt FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          item,
        );
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "ITEM_MAST" SET "PR_CODE"='OR',"TAG_TYPE"='G' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ctx.tenantId,
          item,
        );
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          const p = purchaseInvoiceSetup;
          await p.openPurchase(page);
          await p.pickSupplier(page, PARTIES.local.code);
          // One item line of 5.5 g into the tag grid (Esc from the item row), one tag: GrWt 5.5, LType G, LbrRate 100.
          await p.fillLine(page, 0, {
            ...p.LINE_G,
            gross: '5.5',
            net: '5.5',
            rate: '6000',
            lType: 'G',
            making: '100',
          });
          await p.cell(page, 0, p.COL.othAmt).focus();
          await p.cell(page, 0, p.COL.othAmt).press('Escape');
          const tags = page.getByTestId('purchase-tag-grid');
          const tagCell = (label) => tags.getByLabel(`Tag ${label} row 1`, { exact: true });
          await tagCell('ItCode').waitFor();
          await tagCell('ItCode').fill(item);
          await tagCell('ItCode').press('Escape');
          await tagCell('TagNo').focus();
          for (let i = 0; i < 50 && (await tagCell('TagNo').inputValue()) === ''; i++)
            await page.waitForTimeout(100);
          const tagNo = await tagCell('TagNo').inputValue();
          assert.match(tagNo, /^ORG1\d{5}$/, 'the tag grid numbers the tag');
          await tagCell('Counter').fill('001');
          await tagCell('Counter').press('Escape');
          await tagCell('GrWt').fill('5.5');
          await tagCell('LType').fill('G');
          await tagCell('LbrRate').fill('100');
          assert.equal(await tagCell('LbrAmt').inputValue(), '550');
          const bought = await p.save(page);
          assert.equal(bought.status(), 201, await bought.text());
          const [made] = await ctx.rows(
            `SELECT btrim(coalesce("LBR_TYPE"::text,'')) lt,"LBR_RATE"::float lr,"LBR_AMT"::float la,
                    coalesce("KR_LBR_RATE",0)::float klr
               FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
            tagNo,
          );
          assert.deepEqual(
            made,
            { lt: 'G', lr: 100, la: 550, klr: 0 },
            'the tag as the grid wrote it',
          );

          await openReturn(page, { original: false });
          await pickSupplier(page, PARTIES.local.code);
          const tag = cell(page, 0, 'TagNo');
          await tag.fill(tagNo);
          await tag.locator('xpath=..').getByText(tagNo, { exact: true }).first().click();
          await page.waitForFunction(
            (el) => el && el.value === '100.00',
            await cell(page, 0, 'LRate').elementHandle(),
          );
          const making = await cell(page, 0, 'LRate').inputValue();
          await cell(page, 0, 'Rate').fill('6000');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [d] = await ctx.rows(
            `SELECT "TAG_NO"::text tag,btrim(coalesce("LBR_TYPE"::text,'')) lt,"LBR_RATE"::float lr,
                    "LBR_AMT"::float lbr,"ITM_FINE"::float fine,"ITM_AMT"::float amt,"TOT_AMT"::float tot
               FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          // Fine 5.5 (the grid saves fine = net), metal 5.5 x 6000 = 33,000, labour 5.5 x 100 = 550, line 33,550.
          const expected = {
            tag: tagNo,
            lt: 'G',
            lr: 100,
            lbr: 550,
            fine: 5.5,
            amt: 33000,
            tot: 33550,
          };
          assert.deepEqual(d, expected);
          const [out] = await ctx.rows(
            `SELECT "ITM_SIGN" sign,"ITM_GWT"::float gwt FROM "MAIN_STOCK"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(out, { sign: '-', gwt: 5.5 }, 'the tag leaves stock');
          return {
            observation: `purchase tag ${tagNo} (LBR_RATE 100, KR_LBR_RATE 0) picked on return ${vchNo}: LRate ${making} without typing; PR_DETL LBR_RATE ${d.lr}, LBR_AMT ${d.lbr}, TOT ${d.tot}; stock out ${out.gwt}`,
            expected: { making: '100.00', ...expected },
            database: { tag: made, line: d, stock: out },
            downstream: { stockOut: 1 },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "ITEM_MAST" SET "PR_CODE"=$3,"TAG_TYPE"=$4 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
            ctx.tenantId,
            item,
            before?.pr ?? null,
            before?.tt ?? null,
          );
        }
      },
    ),

    C(
      'create.against-purchase',
      'T04',
      'mutation',
      'Return against a purchase: Orig Purchase Book + Orig Voucher + Import fill the supplier and the purchased line, and the return saves',
      async (ctx) => {
        const { page } = await ctx.session();
        const purchase = await purchaseOne(page);
        await openReturn(page);
        await field(page, 'Orig Purchase Book').selectOption(PURCHASE_BOOK);
        await page.getByLabel('Original purchase voucher', { exact: true }).fill(purchase);
        // U105: Import is its own control beside the field (WP-T1); the import asks first (G100), and the
        // harness answers the question Yes.
        await page.getByRole('button', { name: 'Import', exact: true }).click();
        await page.waitForTimeout(1500);
        const supplier = await page.getByLabel('Supplier account', { exact: true }).inputValue();
        const item = await cell(page, 0, 'ItCode').inputValue();
        const net = await cell(page, 0, 'NetWt').inputValue();
        assert.deepEqual([supplier, item, net], [PARTIES.local.code, ITEMS.gold.code, '5.000']);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [l] = await lines(ctx, vchNo);
        return {
          observation: `purchase ${purchase} imported (supplier ${supplier}, item ${item}, net ${net}); return ${vchNo} saved, tag ${l.tag}`,
          expected: { supplier: PARTIES.local.code, item: ITEMS.gold.code, net: '5', saved: 201 },
          database: { line: l },
          downstream: { imported: true },
        };
      },
      {
        expected: { supplier: PARTIES.local.code, item: ITEMS.gold.code, net: '5', saved: 201 },
        observe: async (ctx) => ({
          purchases: await ctx.rows(
            `SELECT "VCH_NO","IT_CODE","TAG_NO"::text tag FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${PURCHASE_BOOK}' ORDER BY "VCH_NO" DESC LIMIT 1`,
          ),
          returns: await counts(ctx),
        }),
      },
    ),

    C(
      'create.two-groups',
      'T05',
      'mutation',
      'Gold and silver lines on one return keep their own values and the ledger balances (the return twin of G176)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page, { lines: [LINE_W, LINE_SV] });
        const l = await lines(ctx, vchNo);
        const g = await ledger(ctx, vchNo);
        assert.equal(l.length, 2);
        assert(balanced(g), `ledger must balance: ${JSON.stringify(g)}`);
        return {
          observation: `voucher ${vchNo}: ${l.length} lines, ${g.length} balanced legs`,
          expected: { lines: 2, balanced: true },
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
      'An inter-state supplier (AC_GST_TYPE I) takes IGST for the whole tax, with no CGST/SGST',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page, { supplier: PARTIES.interState.code });
        const [h] = await header(ctx, vchNo);
        assert.deepEqual([h.igst, h.cgst], [h.tax, 0]);
        return {
          observation: `voucher ${vchNo}: IGST ${h.igst}, CGST ${h.cgst}`,
          expected: { igst: 'tax', cgst: 0 },
          database: { header: h },
          downstream: { tax: h.tax },
        };
      },
      {
        expected: { igst: 'tax', cgst: 0 },
        observe: async (ctx) => ({ returns: await latest(ctx) }),
      },
    ),

    C(
      'refusal.card-without-account',
      'T06',
      'refusal',
      'PRT-146: a card amount without the card account is refused; TR_KR_ISU would post it to no account (Ac_Ledr.cs:540-543)',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
        await page
          .locator('.field')
          .filter({ has: page.getByText('Card Amt', { exact: true }) })
          .locator('input')
          .first()
          .fill('100');
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        assert.equal((await response.json()).message, 'the card amount needs its account');
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `answered ${response.status()}`,
          expected: 'refused, no write',
          database: { before },
        };
      },
    ),
    C(
      'refusal.no-lines',
      'T06',
      'refusal',
      'A return without lines is refused and writes nothing',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `answered ${response.status()}`,
          expected: 'refused, no write',
          database: { before },
        };
      },
    ),

    C(
      'refusal.no-upi',
      'T06',
      'refusal',
      'TR_KR_ISU.cs:5066-5072: the return tender has no UPI, so a UPI amount is refused with its reason and writes nothing',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        // The totals panel has no UPI box (:5991-6102), and a request that carries one is refused.
        assert.equal(await page.locator('form').getByText('UPI').count(), 0);
        const response = await page.request.post('/api/purchase-returns', {
          data: {
            coBook: BOOK,
            acCode: PARTIES.local.code,
            taxRatePct: 0,
            upiAmt: 100,
            lines: [{ itCode: ITEMS.gold.code, grossWt: 5, netWt: 5, touch: 80, rate: 1500 }],
          },
        });
        assert.equal(response.status(), 400, await response.text());
        assert.match(await response.text(), /a purchase return has no UPI tender/);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: 'UPI refused with its reason',
          expected: 'refused, no write',
          database: { before },
        };
      },
    ),

    C(
      'reopen.load',
      'T08',
      'read-only',
      'Load by voucher number hydrates the supplier and the line',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadReturn(page, vchNo);
        const supplier = await page.getByLabel('Supplier account', { exact: true }).inputValue();
        const net = await cell(page, 0, 'NetWt').inputValue();
        const making = await cell(page, 0, 'LRate').inputValue();
        assert.deepEqual([supplier, net, making], [PARTIES.local.code, '5.000', '40.00']);
        return {
          observation: `voucher ${vchNo} reloaded: ${supplier}, net ${net}, making ${making}`,
          expected: 'hydrated',
        };
      },
    ),

    C(
      'edit.unchanged-and-reprice',
      'T09',
      'mutation',
      'An unchanged save changes nothing; a new weight re-derives the line and keeps the number, hidden number and creator',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        const [before] = await header(ctx, vchNo);
        await loadReturn(page, vchNo);
        // A free-standing return reopens with Orig Purchase Book blank; the desktop needs only the party and the
        // voucher number (TR_KR_ISU.cs:4986-4999), so the reopened return saves as it is (N189, G199).
        await page.waitForLoadState('networkidle');
        const { response: unchanged, blocked } = await submit(page, `Update #${vchNo}`);
        assert(unchanged, `reopened return not saved: ${blocked}`);
        assert.equal(unchanged.status(), 200, await unchanged.text());
        await closePrintMenu(page);
        assert.deepEqual(
          (await header(ctx, vchNo))[0],
          before,
          'an unchanged save changes no header value',
        );
        await page
          .getByText(`Return saved — Voucher #${Number(vchNo)}`, { exact: false })
          .waitFor();
        await page.waitForLoadState('networkidle');
        // B122, TR_KR_ISU.cs:5308-5309: the save clears the form (and prints); reopen the voucher to edit it.
        // B38: the cleared form's Voucher No holds the book's next number (CLEAR_DATA).
        const nextNo = String(Number(vchNo) + 1).padStart(5, '0');
        const box = page.getByLabel('Voucher No', { exact: true });
        for (let i = 0; i < 50 && (await box.inputValue()) !== nextNo; i++)
          await page.waitForTimeout(100);
        assert.equal(await box.inputValue(), nextNo);
        await loadReturn(page, vchNo);
        await page.waitForLoadState('networkidle');
        const afterSave = await field(page, 'Orig Purchase Book').inputValue();
        // Gross 10 makes net 10 (:3864), fine 8 and labour 400; the item amount waits for the rate (:3943-3960).
        await cell(page, 0, 'GrWt').fill('10');
        const held = await cell(page, 0, 'ItAmt').inputValue();
        assert.deepEqual([await cell(page, 0, 'NetWt').inputValue(), held], ['10.000', '6000.00']);
        await cell(page, 0, 'Rate').fill('1600');
        const edited = await save(page, `Update #${vchNo}`);
        assert.equal(edited.status(), 200, await edited.text());
        const [after] = await header(ctx, vchNo);
        const [l] = await lines(ctx, vchNo);
        // fine 8 x 1,600 = 12,800, labour 400 -> 13,200; 3% 396 -> 13,596.
        const edit = [l.fine, l.amt, l.lbr, after.tot];
        assert.deepEqual(edit, [8, 12800, 400, 13596], JSON.stringify(edit));
        assert.deepEqual(
          [after.VCH_NO, after.HD_VCH_NO, after.mu],
          [before.VCH_NO, before.HD_VCH_NO, before.mu],
        );
        assert(balanced(await ledger(ctx, vchNo)));
        return {
          observation: `voucher ${vchNo}: unchanged save 200 with Orig Purchase Book '${afterSave}'; edit → total ${after.tot}`,
          expected: { total: 13596, identityKept: true },
          database: { before, after, line: l },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'delete.reverses',
      'T10',
      'mutation',
      'Delete of the loaded return removes every voucher row and writes one DELETE_DATA row naming the user',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadReturn(page, vchNo);
        const [removed] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === `/api/purchase-returns/${vchNo}` &&
              r.request().method() === 'DELETE',
          ),
          page
            .locator('.voucher-actions')
            .getByRole('button', { name: 'Delete', exact: true })
            .click(),
        ]);
        assert.equal(removed.status(), 200, await removed.text());
        assert.deepEqual(
          [await header(ctx, vchNo), await ledger(ctx, vchNo), await stock(ctx, vchNo)],
          [[], [], []],
        );
        const audit = await ctx.rows(
          `SELECT "DELETE_USER"::text du FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY row_id DESC LIMIT 1`,
          vchNo,
        );
        assert.deepEqual(
          audit.map((a) => a.du.trim()),
          [USERS.admin.user],
        );
        return {
          observation: `voucher ${vchNo} deleted; DELETE_USER ${audit[0].du}`,
          expected: { remaining: 0, deleteUser: USERS.admin.user },
          database: { audit },
          downstream: { remaining: 0 },
        };
      },
    ),

    C(
      'print.view-in-sight',
      'T16',
      'output',
      "B446, TR_KR_ISU.cs:5385: the Print Menu's print opens over the form, as the desktop's report window does, whole at 1366x768; Close takes it away",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const vchNo = await createReturn(ctx, page, { keepMenu: true });
        await printFromMenu(page);
        const frame = page.getByTestId('purchase-return-saved-print');
        await frame.waitFor();
        await assertInSight(frame);
        const text = await frame.contentFrame().locator('body').innerText();
        assert.ok(text.includes(PARTIES.local.name), text.slice(0, 200));
        await ctx.shot(page, 'purchase-return-print-in-sight');
        await page.getByTestId('purchase-return-print-close').click();
        await frame.waitFor({ state: 'detached' });
        return {
          observation: `the print of ${vchNo} lay whole over the form and went with Close`,
          expected: 'the whole print in sight',
          output: Buffer.from(text),
        };
      },
    ),
    C(
      'print.debit-note',
      'T16',
      'output',
      'The saved return prints from the recent list with its total',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = page
          .locator('table.grid tr')
          .filter({ has: page.getByRole('cell', { name: vchNo, exact: true }) });
        const printRow = async () => {
          const [printed] = await Promise.all([
            page.waitForEvent('popup'),
            row.getByRole('link', { name: 'Print', exact: true }).click(),
          ]);
          // N173: the print window refreshes the session first, then opens the document.
          await printed.waitForURL(new RegExp(`coBook=${BOOK}`));
          await printed.waitForLoadState();
          const text = await printed.content();
          await ctx.shot(printed, 'debit-note-print');
          await printed.close();
          return text;
        };
        // B133: the layout follows the book type (TR_KR_ISU.cs:5466-5474, :5517-5533). The seeded return book PRT is a
        // T (tax invoice) book, so it prints the GST bill, PrRtnBillGst, with its HSN summary and the total.
        // G388: the installer's return book 048 has no series (BOOK_SR_NAME NULL); `@RefNo` prints the number alone.
        const series = (value) =>
          ctx.rows(
            `UPDATE "BOOK_DATA" b SET "BOOK_SR_NAME"=$2 FROM "BOOK_DATA" o
              WHERE b.row_id=o.row_id AND b.tenant_id=$1 AND b."CO_CODE"='01' AND b."CO_BOOK"='${BOOK}'
              RETURNING o."BOOK_SR_NAME" was`,
            value,
          );
        const [kept] = await series(null);
        let html;
        try {
          html = await printRow();
        } finally {
          await series(kept?.was ?? null);
        }
        const invoiceNo = /Invoice No :<\/td><td>([^<]*)</.exec(html)?.[1];
        assert.ok(
          invoiceNo === vchNo || invoiceNo?.startsWith(`${vchNo} / Ref No : `),
          `G388: Invoice No ${invoiceNo} is the number alone`,
        );
        assert.match(html, /Purchase Return/);
        assert.match(html, /6386\.00/);
        assert.ok(html.includes('class="hsn"'), 'a T book prints the HSN summary (PrRtnBillGst)');
        assert.ok(!html.includes('Item Name'), 'a T book does not print the PrRtnBill columns');
        // B357: the head and foot of PrRtnBillGst.
        for (const text of ['Invoice No :', 'ORIGINAL FOR RECIPIENT', 'Party signatory'])
          assert.ok(html.includes(text), text);
        assert.ok(!html.includes('goods and value returned'), 'no line the file does not have');
        // Any other book type prints PrRtnBill.
        const [book] = await ctx.rows(
          `SELECT "BOOK_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
        );
        const setType = (value) =>
          ctx.rows(
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}' RETURNING 1`,
            value,
          );
        await setType('M');
        let plain;
        try {
          plain = await printRow();
        } finally {
          await setType(book?.t ?? null);
        }
        assert.match(plain, /Purchase Return/);
        assert.match(plain, /6386\.00/);
        for (const text of [
          'Item Name',
          'Touch%',
          'West%',
          'Fine Wt',
          'Receive Amt :',
          'Oustanding Amt :',
          'Opning Bal :',
          'Closing Gold :',
        ])
          assert.ok(plain.includes(text), text);
        assert.ok(!plain.includes('class="hsn"'), 'no HSN summary on PrRtnBill');
        return {
          observation: `print of ${vchNo} shows the total`,
          expected: 'Purchase Return with 6,386',
          output: { bytes: html.length },
        };
      },
    ),

    C(
      'print.hsn-tax-intra',
      'T16',
      'output',
      'G95: PrRtnBillGst.RPT prints the PR_DATA header tax (TR_KR_ISU.cs:5519, :5102): LINE_W taxable 6,200.00, CGST 93.00, SGST 93.00, tax 186.00',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        const { hsn, table } = await withGoldHsn(ctx, async (hsn) => ({
          hsn,
          table: await printedHsnTable(page, vchNo),
        }));
        assert(
          table.includes(
            `<td>${hsn}</td><td>6200.00</td><td>93.00</td><td>93.00</td><td>186.00</td>`,
          ),
          `HSN row for ${hsn}: ${table}`,
        );
        assert(!table.includes('<td>0.00</td>'), 'no HSN tax cell is 0.00');
        return {
          observation: `HSN ${hsn}: 6,200.00 / 93.00 / 93.00 / 186.00`,
          expected: { taxable: 6200, cgst: 93, sgst: 93, tax: 186 },
          output: { bytes: table.length },
        };
      },
    ),

    C(
      'print.hsn-tax-inter',
      'T16',
      'output',
      'G95: an inter-state return prints the whole header tax as IGST (TR_KR_ISU.cs:5095)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page, { supplier: PARTIES.interState.code });
        const { hsn, table } = await withGoldHsn(ctx, async (hsn) => ({
          hsn,
          table: await printedHsnTable(page, vchNo),
        }));
        assert(
          table.includes(`<td>${hsn}</td><td>6200.00</td><td>186.00</td><td>186.00</td>`),
          `HSN row for ${hsn}: ${table}`,
        );
        assert(!table.includes('CGST'), 'an inter-state return has no CGST column');
        return {
          observation: `HSN ${hsn}: 6,200.00 / IGST 186.00`,
          expected: { taxable: 6200, igst: 186 },
          output: { bytes: table.length },
        };
      },
    ),

    C(
      'rights.clerk-no-return',
      'T11',
      'refusal',
      'USER_SET grants the clerk Sales Invoice only: no purchase return can be created',
      async (ctx) => {
        const clerk = await ctx.session(as(USERS.clerk.user));
        const before = await counts(ctx);
        await clerk.page.goto('/txn/purchase-return');
        await clerk.page.waitForTimeout(1500);
        const visible = await clerk.page
          .getByRole('button', { name: 'Save', exact: true })
          .isVisible()
          .catch(() => false);
        let status = null;
        if (visible) {
          await pickSupplier(clerk.page, PARTIES.local.code).catch(() => {});
          await fillLine(clerk.page, 0, LINE_W).catch(() => {});
          status = (await save(clerk.page).catch(() => null))?.status() ?? null;
          assert.notEqual(status, 201);
        }
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: visible ? `save answered ${status}` : 'no Save Return button for the clerk',
          expected: 'no write',
          database: { before },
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
        const before = await goldStock(ctx);
        const del = async (s) => {
          await openReturn(s.page);
          await loadReturn(s.page, vchNo);
          const [r] = await Promise.all([
            s.page.waitForResponse(
              (x) =>
                new URL(x.url()).pathname === `/api/purchase-returns/${vchNo}` &&
                x.request().method() === 'DELETE',
            ),
            s.page
              .locator('.voucher-actions')
              .getByRole('button', { name: 'Delete', exact: true })
              .click(),
          ]);
          return r.status();
        };
        // Both operators have the voucher open before either deletes it.
        await openReturn(second.page);
        await loadReturn(second.page, vchNo);
        const one = await del(first);
        const [r2] = await Promise.all([
          second.page.waitForResponse(
            (x) =>
              new URL(x.url()).pathname === `/api/purchase-returns/${vchNo}` &&
              x.request().method() === 'DELETE',
          ),
          second.page
            .locator('.voucher-actions')
            .getByRole('button', { name: 'Delete', exact: true })
            .click(),
        ]);
        const two = r2.status();
        const after = await goldStock(ctx);
        assert.equal(one, 200);
        assert.equal(
          Math.round((after - before) * 1000) / 1000,
          5,
          `stock moved by ${after - before}, expected exactly +5`,
        );
        assert(two >= 400 && two < 500, `second delete answered ${two}`);
        return {
          observation: `first delete ${one}, second ${two}; stock ${before} → ${after}`,
          expected: 'second refused; stock restored once',
          database: { before, after },
        };
      },
      {
        expected: { first: 200, second: '4xx (the voucher is gone)', stockRestored: 5 },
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
      'A double-click on Save creates one return',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
        await page.getByRole('button', { name: 'Save', exact: true }).dblclick();
        await page.waitForTimeout(2500);
        const after = await counts(ctx);
        assert.equal(after.pr - before.pr, 1);
        return {
          observation: `${after.pr - before.pr} return created`,
          expected: 1,
          database: { before, after },
          downstream: { created: after.pr - before.pr },
        };
      },
    ),

    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'The desktop &Save mnemonic: Alt+S saves the return',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/purchase-returns' &&
              r.request().method() === 'POST',
          ),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const after = await counts(ctx);
        assert.equal(after.pr - before.pr, 1);
        return {
          observation: 'Alt+S saved the return',
          expected: 'save',
          database: { before, after },
          downstream: { created: 1 },
        };
      },
    ),

    C(
      'keyboard.enter-walk',
      'T17',
      'mutation',
      'G96: Enter goes through the desktop columns in their order (TR_KR_ISU.cs:3699, :2952-3120), stays on a gross weight of 0 (:3603-3609) and, on the last row, adds a row at column 1 (:3680-3683)',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        const active = () =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
        // An appended row mounts only after React commits, and GridKeyboard focuses it on a later animation frame, so
        // the checks wait (bounded) for focus to arrive.
        const reaches = async (label) => {
          for (let i = 0; i < 40; i++) {
            if ((await active()) === label) return true;
            await page.waitForTimeout(50);
          }
          return false;
        };
        const values = {
          ItCode: LINE_W.item,
          Pcs: LINE_W.pcs,
          GrWt: LINE_W.gross,
          Touch: LINE_W.touch,
          Rate: LINE_W.rate,
          Ltype: 'N',
          LRate: LINE_W.making,
        };
        // The company's shown columns in the desktop's order (:2952-3120); each Enter goes to the next one.
        const shown = await grid(page)
          .locator('tbody tr')
          .first()
          .locator('input')
          .evaluateAll((inputs) =>
            inputs.map((i) => i.getAttribute('aria-label').split(' line')[0]),
          );
        assert.deepEqual(shown.slice(0, 3), ['TagNo', 'ItCode', 'ItName']);
        await cell(page, 0, 'TagNo').focus();
        for (const column of shown) {
          assert(await reaches(`${column} line 1`), `Enter reached ${column}: ${await active()}`);
          if (values[column] !== undefined) await page.keyboard.type(values[column]);
          if (column === 'GrWt') {
            // :3603-3609: a gross weight of 0 keeps the cursor in the cell.
            await cell(page, 0, 'GrWt').fill('0');
            await page.keyboard.press('Enter');
            assert.equal(await active(), 'GrWt line 1', 'gross 0 stays');
            await cell(page, 0, 'GrWt').fill(LINE_W.gross);
          }
          await page.keyboard.press('Enter');
        }
        assert(await reaches('TagNo line 2'), 'the last cell appends row 2 at TagNo');
        assert.equal(await grid(page).locator('tbody tr').count(), 2, 'a second row was added');
        // A middle row: Enter from its last cell goes to row 2 and adds no row.
        await cell(page, 0, shown.at(-1)).focus();
        await page.keyboard.press('Enter');
        assert(await reaches('TagNo line 2'), 'Enter on a middle row goes to the next row');
        assert.equal(await grid(page).locator('tbody tr').count(), 2, 'no third row');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/purchase-returns' &&
              r.request().method() === 'POST',
          ),
          page.keyboard.press('Alt+s'),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const after = await counts(ctx);
        assert.equal(after.pr - before.pr, 1);
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const saved = await lines(ctx, vchNo);
        assert.deepEqual(
          saved.map((l) => [l.it, l.nwt, l.net]),
          [[ITEMS.gold.code, 5, 6200]],
          'only the typed line is persisted; the empty appended row is not',
        );
        return {
          observation:
            'Enter walked TagNo to the last cell, appended row 2, and Alt+S saved one line',
          expected: 'editable stops only; append after the last row',
          database: { saved },
          downstream: { created: 1 },
        };
      },
    ),

    C(
      'journey.purchase-then-return',
      'T18',
      'mutation',
      'A purchase and its full return put the stock back and move the supplier by the return total less the purchase total',
      async (ctx) => {
        const { page } = await ctx.session();
        const balance = async () =>
          (
            await ctx.rows(
              `SELECT coalesce(sum("DR_AMT"-"CR_AMT"),0)::float n FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
              PARTIES.local.code,
            )
          )[0].n;
        const [stock0, bal0] = [await goldStock(ctx), await balance()];
        const purchase = await purchaseOne(page);
        const ret = await createReturn(ctx, page);
        const [stock1, bal1] = [await goldStock(ctx), await balance()];
        const total = async (book, vch) =>
          (
            await ctx.rows(
              `SELECT "TOT_AMT"::float n FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
              book,
              vch,
            )
          )[0]?.n;
        const [purchaseTot, returnTot] = [
          await total(PURCHASE_BOOK, purchase),
          await total(BOOK, ret),
        ];
        assert.equal(Math.round((stock1 - stock0) * 1000) / 1000, 0, 'stock back where it was');
        assert.equal(
          Math.round((bal1 - bal0) * 100) / 100,
          Math.round((returnTot - purchaseTot) * 100) / 100,
          `supplier moved by ${bal1 - bal0}; return ${returnTot} − purchase ${purchaseTot}`,
        );
        return {
          observation: `purchase ${purchase} + return ${ret}: stock Δ ${stock1 - stock0}, supplier Δ ${bal1 - bal0}`,
          expected: { stockDelta: 0, supplierDelta: 'return total − purchase total' },
          database: { stock0, stock1, bal0, bal1, purchaseTot, returnTot },
          downstream: { supplierDelta: bal1 - bal0 },
        };
      },
    ),

    C(
      'report.register-lists-return',
      'T16',
      'read-only',
      'The Purchase Return Register lists a saved return (desktop books of MAIN_BOOK PURC RETURN carry BOOK_TBL_NAME PR_DATA, MS_UPDATE.cs:7849)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createReturn(ctx, page);
        await page.goto('/reports/purchase-return-register');
        await page.getByRole('button', { name: 'Run', exact: true }).click();
        const row = page.locator('table.grid tr', { hasText: `${BOOK}/${vchNo}` }).first();
        const found = await row
          .waitFor({ timeout: 8000 })
          .then(() => true)
          .catch(() => false);
        const text = found ? await row.innerText() : await page.locator('main').innerText();
        assert(
          found,
          `the register does not list ${BOOK}/${vchNo}: ${text.replace(/\s+/g, ' ').slice(0, 160)}`,
        );
        assert.match(text, /6,?386/);
        return {
          observation: `register row: ${text.replace(/\s+/g, ' ')}`,
          expected: `${BOOK}/${vchNo} with 6,386`,
          output: { row: text },
        };
      },
      { expected: 'the saved return is listed with its total' },
    ),

    C(
      'rollback.mid-write',
      'T14',
      'mutation',
      'TR_KR_ISU writes the return header, lines, stock out and ledger legs table by table with no transaction around them, so a fault leaves the earlier tables behind; the web must leave the whole tenant byte-for-byte as it was after a fault on any one write, take no voucher number, and then save normally from the same screen. The faulted tables must be exactly the tables a real save writes',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
        const r = await rollbackMatrix(ctx, {
          tables: RETURN_WRITE_SET,
          book: BOOK,
          headerTable: 'PR_DATA',
          submit: async () => (await submit(page)).response,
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
      'config.setting-variant',
      'T15',
      'mutation',
      'TR_KR_ISU.cs:6522-6528 rounds the tax with DC_Main.MsTaxRof (CO_SET.TAX_ROF) while :4028 rounds labour with a fixed Math.Round(x, 0), ignoring LBR_ROF. With TAX_ROF 0 and LBR_ROF 2 (flipped in the case, as salesInvoiceResiduals config.setting-change does): net 10 at 6,123.45 and 237.55 /g saves metal 56,091, labour round(2,375.5, 0) = 2,376 (not 2,375.50), net 58,467, tax round(1,754.01, 0) = 1,754 (not 1,754.01) and total 60,221',
      async (ctx) => {
        const [saved] = await ctx.rows(
          `SELECT "TAX_ROF" tax,"LBR_ROF" lbr FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const set = (tax, lbr) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "TAX_ROF"=$2,"LBR_ROF"=$3 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
            tax,
            lbr,
          );
        const expected = {
          fine: 9.16,
          metal: 56091,
          labour: 2376,
          net: 58467,
          tax: 1754,
          total: 60221,
        };
        await set('0', '2');
        try {
          const { page } = await ctx.session();
          const vchNo = await createReturn(ctx, page, { lines: [{ ...LINE_P, making: '237.55' }] });
          const [h] = await header(ctx, vchNo);
          const [l] = await lines(ctx, vchNo);
          const stored = {
            fine: l.fine,
            metal: l.amt,
            labour: l.lbr,
            net: h.net,
            tax: h.tax,
            total: h.tot,
          };
          assert.deepEqual(stored, expected);
          return {
            observation: `TAX_ROF 0 / LBR_ROF 2: voucher ${vchNo} stored ${JSON.stringify(stored)}`,
            expected,
            database: { header: h, line: l },
            downstream: { total: h.tot },
          };
        } finally {
          await set(saved?.tax ?? null, saved?.lbr ?? null);
        }
      },
    ),
    // ── WP-T1 ───────────────────────────────────────────────────────────────────────────────────────────────────
    C(
      'wp-t1.import-confirm-1366',
      'T16',
      'output',
      'U105 + G100: at 1366x768 the Import button takes the click (TR_KR_ISU.cs:4479-4484 keeps tConsiNo and btnConsiNo apart); the import takes the supplier and asks "All Item In This Voucher Import?" before it fills the grid (:6903-6910); the tax row stays the book\'s own',
      async (ctx) => {
        const { page } = await ctx.session();
        const purchase = await purchaseOne(page);
        await page.setViewportSize({ width: 1366, height: 768 });
        await openReturn(page, { original: true });
        await page.getByLabel('Original purchase voucher', { exact: true }).fill(purchase);
        const button = page.getByRole('button', { name: 'Import', exact: true });
        await button.scrollIntoViewIfNeeded();
        const box = await button.boundingBox();
        assert(box, 'the Import button is laid out');
        const hit = await page.evaluate(
          ({ x, y }) => document.elementFromPoint(x, y)?.textContent?.trim() ?? '',
          { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        );
        assert.equal(hit, 'Import', 'nothing is painted over the Import button');
        const questions = [];
        page.on('dialog', (dialog) => questions.push(dialog.message()));
        await button.click();
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="NetWt line 1"]')?.value === '5.000',
          null,
          { timeout: 5000 },
        );
        const supplier = await page.getByLabel('Supplier account', { exact: true }).inputValue();
        const tax = await field(page, 'Tax %').inputValue();
        assert.deepEqual(questions, ['All Item In This Voucher Import?']);
        assert.deepEqual([supplier, tax], [PARTIES.local.code, '3']);
        await ctx.shot(page, 'import-1366');
        return {
          observation: `Import hit-test "${hit}", question ${JSON.stringify(questions)}, supplier ${supplier}, tax ${tax}`,
          expected: { hit: 'Import', question: 'All Item In This Voucher Import?', tax: '3' },
          output: { hit, questions, supplier, tax },
        };
      },
    ),

    C(
      'wp-t1.non-tax-book',
      'T05',
      'mutation',
      'B101: on a PURC RETURN book that is not a tax invoice the screen proposes no tax (TR_KR_ISU.cs:4563-4577) and the save writes no GST-register row (Purc_Rtn_GST, Ac_Tax.cs:229-246): line W 6,200, tax 0, total 6,200',
      async (ctx) => {
        const NT = 'PRN';
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
             "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE")
           SELECT tenant_id,"CO_CODE","LC_CODE",'${NT}','Estimate Return','PRN',"MAIN_BOOK","BOOK_INOUT",'Y',
                  "BOOK_TBL_NAME",NULL
             FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'
              AND NOT EXISTS (SELECT 1 FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}')`,
          ctx.tenantId,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
           SELECT tenant_id,"CO_CODE","LC_CODE",'${NT}',"SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT"
             FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'
              AND NOT EXISTS (SELECT 1 FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}')`,
          ctx.tenantId,
        );
        try {
          const { page } = await ctx.session();
          const book = await openReturn(page);
          await book.selectOption(NT);
          for (let i = 0; i < 20 && (await field(page, 'Tax %').inputValue()) !== '0'; i++)
            await page.waitForTimeout(100);
          const proposed = await field(page, 'Tax %').inputValue();
          // B397: the message names the value found (an assert message hides `actual`).
          assert.equal(
            proposed,
            '0',
            `no tax is proposed on a non-tax book: Tax % on ${NT} is ${proposed}, expected 0`,
          );
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_W);
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await ctx.rows(
            `SELECT "TAX_AMT"::float tax,"TOT_AMT"::float tot FROM "PR_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${NT}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const tax = await ctx.rows(
            `SELECT count(*)::int n FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual([h, tax[0].n], [{ tax: 0, tot: EXPECT_W.net }, 0]);
          // The save prints the return at once (B122); let that preview land before the cleanup removes the
          // temporary book, or the print GET races the delete and the browser logs its failure.
          return {
            observation: `book ${NT}: proposed tax ${proposed}, voucher ${vchNo} total ${h.tot}, TAX_DATA rows ${tax[0].n}`,
            expected: { proposedTax: '0', tax: 0, total: EXPECT_W.net, taxRows: 0 },
            database: { header: h, taxRows: tax[0].n },
            downstream: { gstRegister: 0 },
          };
        } finally {
          for (const table of [
            'AC_DATA',
            'ROJ_MEL_DATA',
            'MAIN_STOCK',
            'PR_DETL',
            'PR_DATA',
            'TEMP_BOOK_DATA',
          ])
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}'`,
              ctx.tenantId,
            );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}'`,
            ctx.tenantId,
          );
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${NT}'`,
            ctx.tenantId,
          );
        }
      },
    ),

    C(
      'b247.provisioned-book-no-tax',
      'T05',
      'mutation',
      "B247 (Win(2) Q2-01): the provisioned return book PRT has the desktop 048's BOOK_TYPE 'F' (installer BOOK_DATA), so at 1366x768 the screen proposes no tax (TR_KR_ISU.cs:4505-4521) and line W saves NET 6,200 / TAX 0 / TOT 6,200 with the party leg 01 Dr 6,200, no tax leg 14 and no TAX_DATA (Purc_Rtn_Ledr Ac_Ledr.cs:481-564, Purc_Rtn_GST Ac_Tax.cs:229-246)",
      async (ctx) => {
        // A company seedCompany provisions and the catalogue leaves alone (the sentinel tenant): its PRT is 'F'.
        const [provisioned] = await ctx.owner.$queryRawUnsafe(
          `SELECT "BOOK_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
          SECOND_TENANT,
        );
        assert.equal(provisioned?.t, 'F', 'seedCompany provisions PRT as an F book');
        const [prior] = await ctx.rows(
          `SELECT "BOOK_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
        );
        const setType = (value) =>
          ctx.rows(
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}' RETURNING 1`,
            value,
          );
        await setType(provisioned.t);
        let saved;
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openReturn(page);
          // Give the entry helps time to land: a 'T' book would switch the box to 3 once they arrive.
          await page.waitForTimeout(1500);
          const proposed = await field(page, 'Tax %').inputValue();
          assert.equal(proposed, '0', 'no tax is proposed on the provisioned F book');
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_W);
          await ctx.shot(page, 'purchase-return-b247-no-tax');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          saved = { page, vchNo };
          const [h] = await ctx.rows(
            `SELECT "NET_AMT"::float net,"TAX_AMT"::float tax,"TOT_AMT"::float tot FROM "PR_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const legs = await ctx.rows(
            `SELECT right(trim("LEDR_KEY"),2) k,"AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
            vchNo,
          );
          const [taxRows] = await ctx.rows(
            `SELECT count(*)::int n FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(h, { net: EXPECT_W.net, tax: 0, tot: EXPECT_W.net });
          const party = legs.find((l) => l.k === '01');
          assert.deepEqual(
            [party?.ac, party?.dr],
            [PARTIES.local.code, EXPECT_W.net],
            'the supplier is debited the taxable amount',
          );
          assert.equal(legs.filter((l) => l.k === '14').length, 0, 'no tax leg');
          assert.equal(taxRows.n, 0, 'no GST-register row');
          return {
            observation: `provisioned PRT ${provisioned.t}: proposed tax ${proposed}; voucher ${vchNo} NET ${h.net} TAX ${h.tax} TOT ${h.tot}; legs ${legs.map((l) => l.k).join(',')}; TAX_DATA ${taxRows.n}`,
            expected: {
              bookType: 'F',
              proposedTax: '0',
              tax: 0,
              total: EXPECT_W.net,
              taxLeg: 0,
              taxRows: 0,
            },
            database: { header: h, legs, taxRows: taxRows.n },
            downstream: { supplierDebit: party?.dr, gstRegister: taxRows.n },
          };
        } finally {
          // The voucher was posted under the F book; once PRT is the catalogue's type again, Data Refresh's Account
          // check (later in the same company) rebuilds it as a taxed return and lists it. Delete it while the book is
          // still F, through the screen's own route, so the company keeps no voucher its book no longer describes.
          try {
            if (saved) {
              const view = await saved.page.request.get(
                `/api/purchase-returns/${saved.vchNo}?coBook=${BOOK}`,
              );
              assert.equal(view.status(), 200, await view.text());
              const { version } = await view.json();
              const removed = await saved.page.request.delete(
                `/api/purchase-returns/${saved.vchNo}?coBook=${BOOK}&expectedVersion=${encodeURIComponent(version)}`,
              );
              assert.equal(removed.status(), 200, await removed.text());
            }
          } finally {
            await setType(prior?.t ?? null);
          }
        }
      },
    ),

    C(
      'wp-t1.employee-narration-delete-text',
      'T03',
      'mutation',
      'G05 + U14 + U13: with EMP_AS_USER Y the Employee box proposes the user\'s employee (TR_KR_ISU.cs:4580-4584); F1 on Narration lists earlier narrations (:6029-6060); the save stores EMP_CODE / VCH_DESC (:5112-5113); Delete asks "Are You Sure To Delete This Voucher now?" and reports "Delete Success." (:5371, :5388)',
      async (ctx) => {
        const set = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
            value,
          );
        const [prior] = await ctx.rows(
          `SELECT "EMP_AS_USER" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME")
           SELECT $1::text,'01','T1E','WPT1 RETURN CLERK',$2::text
            WHERE NOT EXISTS (SELECT 1 FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "EMP_CODE"='T1E')`,
          ctx.tenantId,
          USERS.admin.user,
        );
        await set('Y');
        try {
          const first = await createReturn(ctx, (await ctx.session()).page);
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "PR_DATA" SET "VCH_DESC"='RETURN SHORT WT' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            ctx.tenantId,
            first,
          );
          const { page } = await ctx.session();
          await openReturn(page);
          const employee = page.getByLabel('Employee', { exact: true });
          for (let i = 0; i < 30 && (await employee.inputValue()) !== 'T1E'; i++)
            await page.waitForTimeout(100);
          assert.equal(await employee.inputValue(), 'T1E', 'the user employee is proposed');
          const narration = page.getByLabel('Narration', { exact: true });
          await narration.focus();
          await narration.press('F1');
          const help = page.getByRole('dialog', { name: 'Narration help', exact: true });
          await help.getByRole('button', { name: 'RETURN SHORT WT', exact: true }).click();
          assert.equal(await narration.inputValue(), 'RETURN SHORT WT');
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_W);
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await ctx.rows(
            `SELECT btrim("EMP_CODE"::text) emp,"VCH_DESC"::text descr FROM "PR_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(h, { emp: 'T1E', descr: 'RETURN SHORT WT' });
          // B122: the save clears the form; reopen the voucher to delete it.
          await loadReturn(page, vchNo);
          const questions = [];
          page.on('dialog', (dialog) => questions.push(dialog.message()));
          await page
            .locator('.voucher-actions')
            .getByRole('button', { name: 'Delete', exact: true })
            .click();
          await page
            .getByTestId('purchase-return-delete-done')
            .getByText('Delete Success.')
            .waitFor();
          assert.deepEqual(questions, ['Are You Sure To Delete This Voucher now?']);
          assert.deepEqual(await header(ctx, vchNo), []);
          return {
            observation: `employee proposed T1E, narration picked by F1, saved ${JSON.stringify(h)}; delete asked ${JSON.stringify(questions)}`,
            expected: {
              employee: 'T1E',
              narration: 'RETURN SHORT WT',
              question: 'Are You Sure To Delete This Voucher now?',
              done: 'Delete Success.',
            },
            database: { header: h },
            downstream: { deleted: true },
          };
        } finally {
          await set(prior?.v ?? null);
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "EMP_CODE"='T1E'`,
            ctx.tenantId,
          );
        }
      },
    ),
    ...purchaseReturnFormCases(C, () => purchaseReturnSetup),
    ...purchaseReturnTaxBookCases(C, () => purchaseReturnSetup),
    ...purchaseReturnProofCases(C, () => purchaseReturnSetup),
    hiddenColumnCase(C, {
      ...{ grid: 'PURC RETURN', table: 'PR_DETL', book: BOOK, source: 'TR_KR_ISU.cs:3154-3181' },
      enter: async (page) => {
        await openReturn(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_W);
      },
      open: loadReturn,
      save,
      again: (vchNo) => `Update #${vchNo}`,
    }),
    ...purchaseReturnNewYearCases(C, { openReturn, pickSupplier, fillLine, save }),
  ],
};
