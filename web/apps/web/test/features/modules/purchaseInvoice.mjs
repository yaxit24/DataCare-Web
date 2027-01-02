import { neighbourTaxRaceCase } from './bookTaxRace.mjs';
import { newRow, purchaseCell } from './gridRows.mjs';
import { hiddenColumnCase } from './hiddenColumns.mjs';
import { tagPurchaseLine, withTagProduct } from './purchaseLineTag.mjs';
import { checkVoucherHelp, pickVoucher } from './voucherHelpShared.mjs';
import { salesScreen } from './salesInvoice.mjs';
import assert from 'node:assert/strict';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import {
  FIXTURE_MANIFEST,
  ITEMS,
  PARTIES,
  USERS,
  sentinelSnapshot,
} from '../fixtures/catalogue.mjs';
import { fillVoucherNo } from './voucherBox.mjs';
import { OWN_COMPANY_RIGHTS, ownCompanyRights } from './companyRights.mjs';
import { purchaseLeftoverCases } from './purchaseUiLeftovers.mjs';
import { purchaseDesktopEntryCases } from './purchaseDesktopEntry.mjs';
import { purchaseTagOrderCases } from './purchaseTagOrder.mjs';
import { purchaseProofCases } from './purchaseProofs.mjs';
import { purchaseGridWalkCases } from './purchaseGridWalk.mjs';
import { closePrintMenu, printedFromMenu } from './printMenu.mjs';
import { settingsClerkReadCase } from './settingsClerkRead.mjs';
import { acceptQuestions, readablePinnedRefusal } from './pinnedRefusal.mjs';

/**
 * Feature: Purchase → Purchase Invoice (desktop TR_PURC, CurBookHelp("PURCHASE")).
 *
 * Expected values are hand-computed from the desktop rules:
 * - TR_PURC.cs:7396 prices a line on the base CO_SET.PR_AMT_TYPE selects; seedCompany provisions 'F', so
 *   ITM_AMT = fine × rate with fine = round(net × touch / 100, 3); per-gram making LBR_AMT = net × making.
 * - Components and totals at 2 decimals (blank TOT_AMT_ROF / TAX_ROF on a web-provisioned company).
 * - GST on (Σ line net − discount); intra-state SGST = CGST = tax / 2; an inter-state supplier
 *   (AC_MAST.AC_GST_TYPE = 'I') is IGST — Ac_Tax derives geography from the party, the operator does not choose it.
 * - Purchase brings metal IN: MAIN_STOCK ITM_SIGN '+'. Delete removes it and writes DELETE_DATA.
 */

const BOOK = 'PR';
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

// Line G: GLD22 gross 20.5, net 20.000, touch 91.6, rate 6050, L Type N (net + ghat), LRate 150 /g
//   fine   = 20 × 91.6 / 100 = 18.320;  metal = 18.32 × 6050 = 110,836.00;  labour = 20 × 150 = 3,000.00
//   net    = 113,836.00
// Line S: SLV92 gross 100.4, net 100.000, touch 92.5, rate 80, no making
//   fine   = 92.500;  metal = 92.5 × 80 = 7,400.00
const LINE_G = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '20.5',
  net: '20',
  touch: '91.6',
  rate: '6050',
  lType: 'N',
  making: '150',
};
const LINE_S = {
  item: ITEMS.silver.code,
  pcs: '3',
  gross: '100.4',
  net: '100',
  touch: '92.5',
  rate: '80',
};
const EXPECT_G = { fine: 18.32, metal: 110836, labour: 3000, net: 113836 };
const EXPECT_S = { fine: 92.5, metal: 7400, labour: 0, net: 7400 };
/** Line G alone, 3% GST: tax = 113,836 × 3% = 3,415.08; halves 1,707.54; total 117,251.08. */
const ONE = { net: 113836, tax: 3415.08, cgst: 1707.54, sgst: 1707.54, total: 117251.08 };

// G198/N188 ordinary Purchase vector. The raw item value 56,090.802 is rounded directly to 56,091;
// making is 2,375, and company TOT_AMT_ROF=0 rounds 60,219.98 to 60,220.
const LINE_ROUND = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '10',
  net: '10',
  touch: '91.6',
  rate: '6123.45',
  making: '237.5',
};
const EXPECT_ROUND = {
  fine: 9.16,
  metal: 56091,
  labour: 2375,
  net: 58466,
  tax: 1753.98,
  cgst: 876.99,
  sgst: 876.99,
  // Owner decision 1B (2026-11-27): ROF_AMT is only the typed round-off (TR_PURC.cs:12600) and the bill total's own
  // rounding (60,219.98 -> 60,220) is posted nowhere, so the supplier's credit exceeds the debits by it.
  roundOff: 0,
  unposted: 0.02,
  total: 60220,
};

// Explicit fine 9.1605 normalizes to 9.161 before the whole-rupee item stage. At rate 1,000,
// normalized fine produces 9,161; using the raw value would midpoint-to-even round 9,160.5 to 9,160.
const LINE_FINE_BOUNDARY = {
  item: ITEMS.gold.code,
  pcs: '1',
  gross: '10',
  net: '10',
  touch: '91.6',
  rate: '1000',
};
const EXPECT_FINE_BOUNDARY = { fine: 9.161, metal: 9161, labour: 0, net: 9161 };

const WHOLE_RUPEE_SETTINGS = { amountType: 'F', totalRounding: 0, taxRounding: 2 };
const NON_F_SETTINGS = { amountType: 'G', totalRounding: 2, taxRounding: 2 };

const LINE_GROSS_RATE_TYPE = {
  item: ITEMS.gold.code,
  pcs: '3',
  gross: '12',
  net: '10',
  touch: '90',
  rate: '1000',
};

const field = (page, label) =>
  page
    .locator('.field')
    .filter({
      has: page.locator('label', { hasText: new RegExp(`^${label.replace(/[()]/g, '\\$&')}$`) }),
    })
    .locator('input,select')
    .first();
const grid = (page) => page.getByTestId('purchase-line-grid').first();
/** The purchase row's cells by the field they hold; the grid's order is TR_PURC's (TR_PURC.cs:6065-6230). */
const cell = purchaseCell;
const COL = Object.freeze({
  item: 'itCode',
  withStock: 'withStock',
  pcs: 'pcs',
  gross: 'grossWt',
  othWt: 'lessWt',
  net: 'netWt',
  touch: 'touch',
  west: 'westPct',
  rate: 'rate',
  lType: 'lType',
  lRate: 'making',
  lAmt: 'labourAmount',
  othAmt: 'otherAmount',
});

/** Tax Amt is a cell the operator may type over (TR_PURC.cs:14636-14652), so its figure is an input value. */
async function taxShown(page, text) {
  const box = page.getByTestId('purchase-total-tax');
  for (let i = 0; i < 100 && (await box.inputValue()) !== text; i++) await page.waitForTimeout(100);
  assert.equal(await box.inputValue(), text, 'Tax Amt');
}
/**
 * Purchase when the company has more than one purchase book: the screen asks for the book first (CurBookHelp,
 * DC_Main.cs:1541-1562, BookSelect). The list is answered with Esc and the book is chosen in the Book box.
 */
async function openPurchaseAmongBooks(page) {
  await page.goto('/txn/purchase');
  await page.getByRole('heading', { name: 'Purchase', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  const list = page.getByTestId('book-list');
  for (let i = 0; i < 50; i++) {
    if (await list.isVisible()) {
      await page.keyboard.press('Escape');
      await list.waitFor({ state: 'hidden' });
      break;
    }
    if ((await book.inputValue()) === BOOK) break;
    await page.waitForTimeout(100);
  }
  if ((await book.inputValue()) !== BOOK) await book.selectOption(BOOK);
  assert.equal(await book.inputValue(), BOOK, 'the PURCHASE book is chosen');
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  for (let i = 0; i < 50 && (await saveButton.isDisabled()); i++) await page.waitForTimeout(100);
  assert.equal(await saveButton.isDisabled(), false, 'purchase settings loaded before save');
  return book;
}
/** The Fine cell of a row, an input the operator may type into. */
async function fineShown(page, row, text) {
  const box = page.getByLabel(`Fine Wt row ${row}`, { exact: true });
  for (let i = 0; i < 100 && (await box.inputValue()) !== text; i++) await page.waitForTimeout(100);
  assert.equal(await box.inputValue(), text, 'Fine');
}
async function openPurchase(page) {
  await page.goto('/txn/purchase');
  await page.getByRole('heading', { name: 'Purchase', exact: true }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++) await page.waitForTimeout(100);
  assert.equal(await book.inputValue(), BOOK, 'the provisioned PURCHASE book is selected');
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  for (let i = 0; i < 50 && (await saveButton.isDisabled()); i++) await page.waitForTimeout(100);
  assert.equal(await saveButton.isDisabled(), false, 'purchase settings loaded before save');
  return book;
}
async function pickSupplier(page, code) {
  const input = page.getByPlaceholder('search accounts… (F1)').first();
  await input.fill(code);
  await input.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  await input.press('Enter');
}
async function fillLine(page, row, line) {
  await cell(page, row, COL.item).fill(line.item);
  await cell(page, row, COL.item).press('Escape');
  // Gross first: Oth Wt and Gross derive Net (TR_PURC.cs:7245), a typed Net then stands.
  for (const [n, value] of [
    [COL.pcs, line.pcs],
    [COL.gross, line.gross],
    [COL.othWt, line.othWt],
    [COL.net, line.net],
    [COL.touch, line.touch],
    [COL.west, line.west],
    [COL.rate, line.rate],
    [COL.lType, line.lType],
    [COL.lRate, line.making],
    // B260: a new row starts WthStk N (NextDm TR_PURC.cs:6325-6334); a loose lot that should stock is typed Y.
    [COL.withStock, line.withStock],
  ])
    if (value !== undefined) await cell(page, row, n).fill(value);
}
/** A loose line the operator stocks: WthStk typed Y (B260; Purc_Stk moves only 'Y', Ac_Stock.cs:140). */
const stocked = (line) => ({ ...line, withStock: 'Y' });
async function save(page, label = 'Save', { keepMenu = false } = {}) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        /\/api\/purchases(\/|$)/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
    ),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  if (response.ok() && !keepMenu) await closePrintMenu(page, response);
  return response;
}
async function loadVoucher(page, vchNo) {
  await fillVoucherNo(page, vchNo);
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page
    .getByTestId('purchase-loaded')
    .filter({ hasText: `Loaded #${vchNo}` })
    .waitFor();
}
async function createOne(
  ctx,
  page,
  { supplier = PARTIES.local.code, line = LINE_G, keepMenu } = {},
) {
  await openPurchase(page);
  await pickSupplier(page, supplier);
  await fillLine(page, 0, line);
  const response = await save(page, 'Save', { keepMenu });
  assert.equal(response.status(), 201, await response.text());
  const vchNo = String((await response.json()).vchNo).padStart(5, '0');
  await page.getByText(`Saved — Voucher #${Number(vchNo)}`, { exact: false }).waitFor();
  return vchNo;
}

const header = (ctx, v) =>
  ctx.rows(
    `SELECT "VCH_NO","AC_CODE","NET_AMT"::float net,"DISC_AMT"::float disc,"TAX_AMT"::float tax,"CGST_TAX"::float cgst,
            "SGST_TAX"::float sgst,"IGST_TAX"::float igst,"ROF_AMT"::float rof,"TOT_AMT"::float tot
       FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    v,
  );
const lines = (ctx, v) =>
  ctx.rows(
    `SELECT "SR_NO"::int sr,"IT_CODE" it,"ITM_NWT"::float nwt,"ITM_FINE"::float fine,"ITM_AMT"::float amt,"LBR_AMT"::float lbr,"NET_AMT"::float net
       FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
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
const purchaseWriteSet = async (ctx, v) => ({
  header: await header(ctx, v),
  detail: await ctx.rows(
    `SELECT "SR_NO"::int sr,"ITM_PCS"::float pcs,"ITM_GWT"::float gross,
            "ITM_NWT"::float net,"ITM_TOUCH"::float touch,"ITM_GHT_WT"::float ghat,
            "ITM_WEST_PRC"::float wastage,"ITM_RATE"::float item_rate,
            btrim(coalesce("RATE_TYPE"::text,'')) rate_type,
            btrim(coalesce("URD_RATE_TYPE"::text,'')) urd_rate_type,
            "ITM_FINE"::float fine,"ITM_AMT"::float item,
            "LBR_PRC"::float labour_pct,btrim(coalesce("LBR_TYPE"::text,'')) labour_type,
            "LBR_RATE"::float labour_rate,"LBR_AMT"::float labour,
            "OTH_AMT"::float other,"TOT_AMT"::float detail_total,"NET_AMT"::float detail_net
       FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    v,
  ),
  stock: await ctx.rows(
    `SELECT "SR_NO"::int sr,btrim("IT_CODE"::text) item,"ITM_SIGN" sign,
            "ITM_FINE"::float fine,"ITM_AMT"::float item_amount,"LBR_AMT"::float labour,
            "OTH_AMT"::float other,"NET_AMT"::float net
       FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    v,
  ),
  tax: await ctx.rows(
    `SELECT "SR_NO"::int sr,"NET_AMT"::float net,"TAX_AMT"::float tax
       FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
    v,
  ),
  ledger: await ledger(ctx, v),
  rojmel: await ctx.rows(
    `SELECT btrim("AC_CODE"::text) ac,btrim(coalesce("IT_CODE"::text,'')) item,
            "SIGN" sign,"ITM_FINE"::float fine,"ITM_AMT"::float item_amount,
            "LBR_AMT"::float labour,"OTH_AMT"::float other,"NET_AMT"::float net,
            "DR_AMT"::float dr,"CR_AMT"::float cr
       FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
    v,
  ),
});
const counts = async (ctx) =>
  (
    await ctx.rows(
      `SELECT (SELECT count(*) FROM "PR_DATA" WHERE tenant_id=$1)::int pr,(SELECT count(*) FROM "PR_DETL" WHERE tenant_id=$1)::int detl,
              (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int ac,
              (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}')::int stk`,
    )
  )[0];
/** Σ CR − Σ DR is `off`: 0, or the bill total's unposted rounding (decision 1B). */
const balanced = (rows, off = 0) => {
  const dr = rows.reduce((s, r) => s + r.dr, 0);
  const cr = rows.reduce((s, r) => s + r.cr, 0);
  return dr > 0 && Math.abs(cr - dr - off) < 0.005;
};
const supplierCredit = (rows, ac) =>
  rows.filter((r) => r.ac === ac).reduce((s, r) => s + r.cr - r.dr, 0);
async function registerRow(page, vchNo) {
  await page.goto('/reports/purchase-register');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  const row = page.locator('table.grid tbody tr').filter({ hasText: vchNo }).first();
  await row.waitFor();
  return row.innerText();
}

/** The bill on the Lite Purchase Rpt, Purc Reg (RP_ALL.cs:5021-5130), over the year the form opens with. */
async function reportRow(page, vchNo) {
  await page.goto('/reports/purchase-report');
  await page.waitForFunction(() =>
    /\d{2}\/\d{2}\/\d{4}/.test(document.querySelector('#purchase-report-from')?.value ?? ''),
  );
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Purc Reg', exact: true }).click();
  const row = page.locator('table.grid tbody tr').filter({ hasText: vchNo }).first();
  await row.waitFor();
  return row.innerText();
}

async function withPurchaseSettings(ctx, { amountType, totalRounding, taxRounding }, run) {
  const [beforeCoSet] = await ctx.rows(
    `SELECT "PR_AMT_TYPE" amount_type,"TAX_ROF" tax_rounding
       FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  assert(beforeCoSet, 'purchase settings require a CO_SET row for company 01');
  const beforeCoSetNewRows = await ctx.rows(
    `SELECT "TOT_AMT_ROF" total_rounding
       FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  assert(beforeCoSetNewRows.length <= 1, 'company 01 must have at most one CO_SET_NEW row');
  const beforeCoSetNew = beforeCoSetNewRows[0];
  let insertedCoSetNew = null;

  try {
    const coSetRows = await ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_SET" SET "PR_AMT_TYPE"=$2,"TAX_ROF"=$3
        WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      ctx.tenantId,
      amountType,
      taxRounding,
    );
    assert.equal(coSetRows, 1, 'updated the company 01 purchase settings');

    if (beforeCoSetNew) {
      const coSetNewRows = await ctx.owner.$executeRawUnsafe(
        `UPDATE "CO_SET_NEW" SET "TOT_AMT_ROF"=$2
          WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ctx.tenantId,
        totalRounding,
      );
      assert.equal(coSetNewRows, 1, 'updated the company 01 total rounding setting');
    } else {
      const inserted = await ctx.rows(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","TOT_AMT_ROF")
           VALUES ($1,'01',$2)
         RETURNING tenant_id,"CO_CODE" company`,
        totalRounding,
      );
      assert.equal(inserted.length, 1, 'inserted the missing company 01 settings row');
      insertedCoSetNew = inserted[0];
    }

    const [configured] = await ctx.rows(
      `SELECT btrim(s."PR_AMT_TYPE") amount_type,s."TAX_ROF"::float tax_rounding,
              n."TOT_AMT_ROF"::int total_rounding
         FROM "CO_SET" s
         JOIN "CO_SET_NEW" n ON n.tenant_id=s.tenant_id AND n."CO_CODE"=s."CO_CODE"
        WHERE s.tenant_id=$1 AND s."CO_CODE"='01'`,
    );
    assert.deepEqual(configured, {
      amount_type: amountType,
      tax_rounding: taxRounding,
      total_rounding: totalRounding,
    });

    return await run();
  } finally {
    const cleanup = [
      ctx.owner.$executeRawUnsafe(
        `UPDATE "CO_SET" SET "PR_AMT_TYPE"=$2,"TAX_ROF"=$3
          WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ctx.tenantId,
        beforeCoSet.amount_type,
        beforeCoSet.tax_rounding,
      ),
    ];
    if (beforeCoSetNew) {
      cleanup.push(
        ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET_NEW" SET "TOT_AMT_ROF"=$2
            WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          ctx.tenantId,
          beforeCoSetNew.total_rounding,
        ),
      );
    } else if (insertedCoSetNew) {
      cleanup.push(
        ctx.owner.$executeRawUnsafe(
          `DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
          insertedCoSetNew.tenant_id,
          insertedCoSetNew.company,
        ),
      );
    }

    const cleanupResults = await Promise.allSettled(cleanup);
    const cleanupErrors = cleanupResults.flatMap((result, index) => {
      if (result.status === 'rejected') return [result.reason];
      try {
        assert.equal(result.value, 1, `settings cleanup operation ${index + 1} changed one row`);
        return [];
      } catch (error) {
        return [error];
      }
    });
    try {
      const restoredCoSet = await ctx.rows(
        `SELECT "PR_AMT_TYPE" amount_type,"TAX_ROF" tax_rounding
           FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      assert.deepEqual(restoredCoSet, [beforeCoSet]);
      const restoredCoSetNew = await ctx.rows(
        `SELECT "TOT_AMT_ROF" total_rounding
           FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      assert.deepEqual(restoredCoSetNew, beforeCoSetNew ? [beforeCoSetNew] : []);
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length === 1) throw cleanupErrors[0];
    if (cleanupErrors.length > 1)
      throw new AggregateError(cleanupErrors, 'failed to restore purchase settings fixture');
  }
}

/** Narrow browser/DB setup reused by report feature matrices; the voucher still goes through the real screen. */
/** WP-28: run with CO_SET_NEW.PURC_WITH_HMTAX = 'Y' (the hallmark layout, D1), then restore the previous value. */
async function withHallmarkTax(ctx, run) {
  const [before] = await ctx.rows(
    `SELECT "PURC_WITH_HMTAX" v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  // A company provisioned without CO_SET_NEW reads every flag as blank (settingsBehavior.ts); the row is added
  // for the case and removed afterwards.
  if (before)
    await ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      ctx.tenantId,
    );
  else
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PURC_WITH_HMTAX") VALUES ($1,'01','Y')`,
      ctx.tenantId,
    );
  try {
    return await run();
  } finally {
    if (before)
      await ctx.owner.$executeRawUnsafe(
        `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ctx.tenantId,
        before.v,
      );
    else
      await ctx.owner.$executeRawUnsafe(
        `DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ctx.tenantId,
      );
  }
}

/** G04: View Purchase Bill opens the Print Menu (MS_PRINT, TR_PURC.cs:13962); View opens the original copy. */
async function openPurchaseBill(page) {
  await page.getByRole('button', { name: 'View Purchase Bill', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Print Menu' })
    .getByRole('button', { name: 'View', exact: true })
    .click();
}

export const purchaseInvoiceSetup = Object.freeze({
  BOOK,
  LINE_G,
  LINE_S,
  EXPECT_G,
  EXPECT_S,
  ONE,
  openPurchase,
  pickSupplier,
  fillLine,
  cell,
  COL,
  save,
  loadVoucher,
  createOne,
  header,
  lines,
  ledger,
  stock,
  counts,
});

const C = (id, group, kind, source, run, extra = {}) => ({
  id: `purchase-invoice.${id}`,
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

export const purchaseInvoice = {
  feature: 'purchase-invoice',
  title: 'Purchase → Purchase Invoice (TR_PURC)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/purchase/page.tsx',
    'web/apps/web/app/(app)/txn/purchase-hm/page.tsx',
    'web/apps/web/app/(app)/txn/tag-wise-purc/page.tsx',
    'web/apps/web/lib/purchaseCarry.ts',
    'web/apps/web/components/PurchaseSaleLink.tsx',
    'web/apps/api/src/modules/purchase/strayLink.ts',
    'web/apps/api/src/modules/purchase/linkedSale.ts',
    'web/apps/api/src/modules/purchase/purchase.ts',
    'web/apps/api/src/modules/purchase/purchaseHallmark.ts',
    'web/apps/api/src/modules/purchase/purchaseReopen.ts',
    'web/apps/api/src/modules/purchase/purchaseTagGrid.ts',
    'web/apps/api/src/routes/purchaseVoucher.ts',
    'web/apps/web/components/PurchaseTagGrid.tsx',
    'web/apps/web/components/PurchaseEntryForm.tsx',
    'web/apps/web/test/features/modules/purchaseInvoice.mjs',
    'web/apps/web/test/features/modules/purchaseProofs.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    PR_AMT_TYPE: 'F (seedCompany)',
    TOT_AMT_ROF: 'blank → 2dp',
    TAX_ROF: 'blank → 2dp',
  },
  cases: [
    // openPurchase also proves Save is enabled, which 'settings could not be loaded' held before B407.
    settingsClerkReadCase({
      ...{ C, id: 'b407.clerk-reads-settings', group: 'T11', screen: 'Purchase' },
      open: openPurchase,
      // The fixture clerk has Sales only (catalogue.mjs); the case gives the screen's own right, never Utilities/Settings.
      grant: ['Purchase', 'Purchase Invoice'],
    }),
    blankEnterHelpCase(C, {
      source: 'TR_PURC.cs:14801 tEmpCode_KeyDown',
      boxes: [['/txn/purchase', 'Employee', 'label']],
    }),
    C('rights.own-company-rows', 'T11', 'refusal', OWN_COMPANY_RIGHTS, async (ctx) =>
      ownCompanyRights(ctx, {
        login: as(USERS.clerk.user),
        main: 'Purchase',
        sub: 'Purchase Invoice',
        href: '/txn/purchase',
        probe: '/api/vouchers/recent?table=PR_DATA&book=PR',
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
        const own = await status(`/api/vouchers/recent?table=PR_DATA&book=${BOOK}`);
        const contra = await status('/api/vouchers/recent?table=CONTRA_DATA&book=CON');
        assert.equal(own, 403);
        assert.equal(contra, 403);
        return {
          observation: `clerk: PR_DATA ${BOOK} ${own}, CONTRA_DATA CON ${contra}`,
          expected: 'the clerk lists only books whose menu it may open',
          database: { unchanged: true },
        };
      },
    ),
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'CurBookHelp("PURCHASE"): only PURCHASE books; tax default 3',
      async (ctx) => {
        const { page } = await ctx.session();
        const book = await openPurchase(page);
        const offered = (await book.locator('option').allTextContents()).filter((t) =>
          t.includes('—'),
        );
        assert.deepEqual(offered, ['PR — Purchase']);
        // U220: the rate shows on the Tax Amt row of the totals panel.
        await page.getByTestId('purchase-total-tax-pct').filter({ hasText: '3%' }).waitFor();
        await ctx.shot(page, 'defaults');
        return {
          observation: `books ${JSON.stringify(offered)}, tax 3`,
          expected: { offered: ['PR — Purchase'], tax: '3' },
        };
      },
    ),

    C(
      'entry.book-list-on-opening',
      'T04',
      'read-only',
      'CurBookHelp and MS_BOOKLIST (DC_Main.cs:1541-1562): with several PURCHASE books the screen opens on the list of them, by name; Enter takes one and gives the cursor back, Esc leaves the Book box to the operator',
      async (ctx) => {
        const { page } = await ctx.session();
        // The fixture company has one purchase book; the answer carries a second one here.
        await page.route('**/api/context/books?family=purchase', async (route) => {
          const answer = await route.fetch();
          const books = await answer.json();
          await route.fulfill({
            response: answer,
            json: [...books, { ...books[0], CO_BOOK: '037', BOOK_NAME: 'Old Gold Purchase' }],
          });
        });
        const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
        const list = page.getByTestId('book-list');
        await page.goto('/txn/purchase');
        await list.waitFor();
        const offered = await list
          .locator('tr')
          .evaluateAll((rows) => rows.map((r) => r.dataset.code));
        assert.deepEqual(offered, ['037', 'PR'], 'Old Gold Purchase stands before Purchase');
        await ctx.shot(page, 'book-list');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await list.waitFor({ state: 'detached' });
        assert.equal(await book.inputValue(), 'PR');
        const inScreen = () => page.evaluate(() => document.activeElement !== document.body);
        for (let i = 0; i < 20 && !(await inScreen()); i++) await page.waitForTimeout(50);
        assert.equal(await inScreen(), true, 'the cursor is on the screen');
        await page.goto('/txn/purchase');
        await list.waitFor();
        await page.keyboard.press('Escape');
        await list.waitFor({ state: 'detached' });
        assert.equal(await book.inputValue(), '');
        return {
          observation: `list ${offered.join(', ')}; Enter on the second took PR; Esc left the box blank`,
          expected: { offered: ['037', 'PR'], book: 'PR', afterEsc: '' },
        };
      },
    ),

    C(
      'lookup.code-enter-at-once',
      'T17',
      'read-only',
      'TR_PURC.cs:14619-14628 tAcCode_KeyDown: Enter looks the typed code up exactly; a list fetched for older text is never picked (G185)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.click();
        await party.fill('');
        // Let the list for the empty box arrive first: that stale list is what Enter used to pick from.
        await page.waitForTimeout(400);
        await party.pressSequentially(PARTIES.local.code);
        await party.press('Enter');
        const name = page.getByLabel('Supplier Name', { exact: true });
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
      'lookup.blank-codes',
      'T04',
      'read-only',
      "B127: tAcCode_KeyDown (TR_PURC.cs:14619-14657) looks the code up and opens the party help for a code not found, blank included; the grid's ItCode (TEXT_ENTRY_KeyDown col 2, :10457-10473) opens the item help the same way; TagNo has no Enter case and moves to the next column (:10925-10930). Nothing is picked from a list the operator did not ask for (B32); Esc leaves the help with the cursor back in the box",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPurchase(page);
        const party = page.getByPlaceholder('search accounts… (F1)').first();
        await party.fill('');
        await party.press('Enter');
        const partyHelp = page.getByRole('dialog', { name: 'Party help' });
        await partyHelp.waitFor();
        assert.equal(await partyHelp.getAttribute('aria-modal'), 'true');
        assert.equal(await party.inputValue(), '', 'a blank supplier picks nothing');
        await page.keyboard.press('Escape');
        await partyHelp.waitFor({ state: 'detached' });
        await page.waitForFunction(
          (el) => document.activeElement === el,
          await party.elementHandle(),
        );
        const item = cell(page, 0, COL.item);
        await item.fill('');
        await item.press('Enter');
        const itemHelp = page.getByRole('dialog', { name: 'Item help' });
        await itemHelp.waitFor();
        assert.equal(await item.inputValue(), '', 'a blank ItCode picks nothing');
        await page.keyboard.press('Escape');
        await itemHelp.waitFor({ state: 'detached' });
        // PUR-082: the item row has no tag cell; tags are given in the tag grid (TR_PURC.cs:8895-8898).
        assert.equal(await grid(page).locator('th', { hasText: /^Tag$/ }).count(), 0);
        assert.equal(await item.inputValue(), '', "and leaves the line's item alone");
        assert.equal(await page.locator('[data-testid="lookup-help"]').count(), 0, 'no help');
        return {
          observation:
            'blank supplier and ItCode opened their helps and picked nothing; the row has no tag cell',
          expected: { supplier: 'Party help', item: 'Item help', tag: 'no cell' },
        };
      },
    ),
    C(
      'formula.preview',
      'T03',
      'read-only',
      'TR_PURC.cs:7396: fine basis when PR_AMT_TYPE=F',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        const row = grid(page).locator('tbody tr').first();
        await fineShown(page, 1, '18.32');
        await row.filter({ hasText: /1,13,836|113,836/ }).waitFor(); // en-IN groups lakhs: 1,13,836
        await ctx.shot(page, 'preview');
        return { observation: 'preview fine 18.32, line 113,836', expected: EXPECT_G };
      },
    ),

    C(
      'entry.supplier-enter-to-item',
      'T01',
      'read-only',
      'U219, tAcCode_KeyDown (TR_PURC.cs:14790-14798): Enter on the supplier goes straight to ItCode of line 1; the header has one bill box (Ref No, tBillNo :15664) and no Name/Bill No/Tax/Discount/Inter-state stops',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        const item = cell(page, 0, COL.item);
        await page.waitForFunction(
          (el) => document.activeElement === el,
          await item.elementHandle(),
        );
        // The supplier's header panel: Supplier, its name, Employee and Narration; no second bill box.
        const headerLabels = await page
          .locator('.panel', { has: page.getByPlaceholder('search accounts… (F1)') })
          .first()
          .locator('.field > label')
          .allInnerTexts();
        const billBoxes = headerLabels.filter((t) =>
          /^(bill no|discount ₹|tax %|inter-state|urd \(no gst\))$/i.test(t.trim()),
        ).length;
        assert.equal(billBoxes, 0, `extra header boxes: ${headerLabels.join(' | ')}`);
        return {
          observation: `supplier ${PARTIES.local.code} Enter: focus on Item, line 1; ${billBoxes} extra header boxes`,
          expected: { focus: 'Item, line 1', extraHeaderBoxes: 0 },
        };
      },
    ),
    C(
      'formula.ltype-gross-default',
      'T03',
      'mutation',
      'B205 + U220: the line L Type is CO_SET.LBR_TYPE, blank -> G (TR_PURC.cs:6506; MS_OPNCOMP.cs:733-735), G charges on gross (TR_PURC.cs:7449-7463); Oth Wt derives Net (:7245); the totals panel shows Net/Tax/Total live (BILL_TOTAL :15060-15090)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        // The Win(2) C2-01 line: Gr 12.345, Oth 0.345 -> Net 12, touch 91.6 (fine 10.992), rate 6,012.5, LRate 123.45.
        await fillLine(page, 0, {
          item: ITEMS.gold.code,
          pcs: '1',
          gross: '12.345',
          othWt: '0.345',
          touch: '91.6',
          rate: '6012.5',
          making: '123.45',
        });
        assert.equal(await cell(page, 0, COL.net).inputValue(), '12', 'Net = Gross - Oth Wt');
        assert.equal(
          await cell(page, 0, COL.lType).inputValue(),
          'G',
          'the blank company LBR_TYPE is G',
        );
        assert.equal(
          await cell(page, 0, COL.lAmt).inputValue(),
          '1524',
          '12.345 x 123.45 = 1,523.99 -> 1,524',
        );
        const total = page.getByTestId('purchase-total-amt');
        await page.getByTestId('purchase-total-net').filter({ hasText: '67,613.00' }).waitFor();
        await taxShown(page, '2,028.39');
        await total.filter({ hasText: '69,641.39' }).waitFor();
        const box = await total.boundingBox();
        assert(
          box && box.y + box.height <= 768,
          `Total Amt is on screen without scrolling (y ${box?.y})`,
        );
        await ctx.shot(page, 'ltype-totals');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [d] = await ctx.rows(
          `SELECT btrim("LBR_TYPE"::text) lt,"LBR_AMT"::float lbr,"TOT_AMT"::float tot,"ITM_OTH_WT"::float oth,"ITM_NWT"::float nwt
             FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(d, { lt: 'G', lbr: 1524, tot: 67613, oth: 0.345, nwt: 12 });
        const [h] = await header(ctx, vchNo);
        assert.deepEqual([h.net, h.tax, h.tot], [67613, 2028.39, 69641.39]);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        return {
          observation: `voucher ${vchNo}: L Type ${d.lt}, LAmt ${d.lbr}, line ${d.tot}, Oth Wt ${d.oth}; bill tax ${h.tax}, total ${h.tot}`,
          expected: {
            lType: 'G',
            labour: 1524,
            line: 67613,
            othWt: 0.345,
            tax: 2028.39,
            total: 69641.39,
          },
          database: { detail: d, header: h },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'settlement.cash-kasar-source-legs',
      'T03',
      'mutation',
      'B252 / B255: Purc_Ledr keys the cash pair 22 party Dr / 23 slot 2 Cr and the kasar pair 24 party Dr / 25 slot 3 Cr (Ac_Ledr.cs:452-458); the party bill leg 01 (:377); the day book credits kasar on row 16 (Ac_Rojmel.cs:162) and the outstanding on 13 (:156)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        const tender = (label) =>
          page.locator('.field').filter({ hasText: label }).locator('input').first();
        // Line G alone: total 117,251.08 (ONE); cash 100,000 and kasar 1.08 leave 17,250 outstanding.
        await tender('Cash Amt').fill('100000');
        await tender('Kasar Amt').fill('1.08');
        await ctx.shot(page, 'cash-kasar');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const legs = await ctx.rows(
          `SELECT right(btrim("LEDR_KEY"),2) t,"AC_CODE" ac,"DR_AMT"::float dr,"CR_AMT"::float cr
             FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 AND length(btrim("LEDR_KEY")) < 30
            ORDER BY "LEDR_KEY"`,
          vchNo,
        );
        const supplier = PARTIES.local.code;
        const pick = (t) =>
          legs.filter((l) => l.t === t).map((l) => [l.ac === supplier, l.dr, l.cr]);
        assert.deepEqual(pick('01'), [[true, 0, ONE.total]]);
        assert.deepEqual(pick('22'), [[true, 100000, 0]]);
        assert.deepEqual(pick('23'), [[false, 0, 100000]]);
        assert.deepEqual(pick('24'), [[true, 1.08, 0]]);
        assert.deepEqual(pick('25'), [[false, 0, 1.08]]);
        assert(!legs.some((l) => Number(l.t) >= 50), 'no leg in the reserved band');
        const day = (
          await ctx.rows(
            `SELECT "LEDR_KEY" k,"DR_AMT"::float dr,"CR_AMT"::float cr
               FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
            vchNo,
          )
        ).map((r) => {
          const at = String(r.k).indexOf(`${BOOK}${vchNo}`) + BOOK.length + vchNo.length;
          return { t: String(r.k).slice(at, at + 2), dr: r.dr, cr: r.cr };
        });
        assert.deepEqual(
          day.filter((r) => ['13', '16'].includes(r.t)).map((r) => [r.t, r.cr]),
          [
            ['13', 17250],
            ['16', 1.08],
          ],
        );
        assert(balanced(await ledger(ctx, vchNo)));
        return {
          observation: `voucher ${vchNo}: legs ${legs.map((l) => l.t).join(',')}; day book ${day.map((r) => r.t).join(',')}`,
          expected: { party: '01', cash: ['22', '23'], kasar: ['24', '25'], dayBook: ['13', '16'] },
          database: { legs, day },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'wp-t1f.tax-by-code',
      'T02',
      'mutation',
      'B113: the purchase sends its tax row by code (TR_PURC.cs:15211), so a second tax master at the same 3% does not refuse the save',
      async (ctx) => {
        await ctx.rows(
          `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_NAME","TAX_PRC","TAX_AC")
           VALUES ($1,'01','T3',0,'SECOND 3 PCT',3,'GSTINPUT') RETURNING 1`,
        );
        try {
          const { page } = await ctx.session();
          const vchNo = await createOne(ctx, page);
          const [h] = await ctx.rows(
            `SELECT btrim("TAX_CODE"::text) code,"TAX_AMT"::float tax FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(h, { code: '10', tax: ONE.tax });
          return {
            observation: `voucher ${vchNo} saved with two 3% tax masters: TAX_CODE ${h.code}, tax ${h.tax}`,
            expected: { code: '10', tax: ONE.tax },
            database: { header: h },
            downstream: { saved: true },
          };
        } finally {
          await ctx.rows(
            `DELETE FROM "TAX_MAST" WHERE tenant_id=$1 AND "TAX_CODE"='T3' RETURNING 1`,
          );
        }
      },
    ),
    C(
      'wp-t1f.clear-and-print-after-save',
      'T16',
      'output',
      'B122, U350, TR_PURC.cs:13368-13369, :13550: after the save CLEAR_DATA, then BtnPrint_Click: the form is a new voucher and the Print Menu opens for the saved bill',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOne(ctx, page, { keepMenu: true });
        const { url, html: doc } = await printedFromMenu(page);
        assert.equal(
          new URL(url).searchParams.get('vchNo'),
          vchNo,
          'the print is the saved voucher',
        );
        assert.match(doc, new RegExp(String(Number(vchNo))));
        // CLEAR_DATA then writes MAX(VCH_NO)+1 into tVchNo as its value (TR_PURC.cs:12089-12099).
        assert.equal(
          await page.getByLabel('Voucher No', { exact: true }).inputValue(),
          String(Number(vchNo) + 1).padStart(5, '0'),
          'Voucher No holds the book next number after the save',
        );
        assert.equal(await cell(page, 0, COL.item).inputValue(), '', 'the grid is cleared');
        assert.equal(
          await page.getByRole('button', { name: 'Save', exact: true }).count(),
          1,
          'the next save is a new voucher',
        );
        return {
          observation: `voucher ${vchNo} saved: form cleared, Print Menu open, its Print opened the bill (${doc.length} chars)`,
          expected: { cleared: true, printed: true },
          output: { printLength: doc.length },
        };
      },
    ),
    C(
      'formula.whole-rupees',
      'T03',
      'mutation',
      'N188/G198: TR_PURC.cs:7395-7554,12981-13010,13127-13144,15477-15508; whole item/labour, company header and tax precision',
      async (ctx) => {
        return withPurchaseSettings(ctx, WHOLE_RUPEE_SETTINGS, async () => {
          const { page } = await ctx.session();
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, stocked(LINE_ROUND));
          const row = grid(page).locator('tbody tr').first();
          await fineShown(page, 1, '9.16');
          await row.filter({ hasText: /58,466/ }).waitFor();
          // U220: the live totals panel beside the grid (TR_PURC BILL_TOTAL).
          await taxShown(page, '1,753.98');
          await page.getByTestId('purchase-total-amt').filter({ hasText: '60,220.00' }).waitFor();
          await ctx.shot(page, 'whole-rupee-preview');

          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [h] = await header(ctx, vchNo);
          const [line] = await lines(ctx, vchNo);
          assert.deepEqual(
            [line.fine, line.amt, line.lbr, line.net],
            [EXPECT_ROUND.fine, EXPECT_ROUND.metal, EXPECT_ROUND.labour, EXPECT_ROUND.net],
          );
          assert.deepEqual(
            [h.net, h.tax, h.cgst, h.sgst, h.igst, h.rof, h.tot],
            [
              EXPECT_ROUND.net,
              EXPECT_ROUND.tax,
              EXPECT_ROUND.cgst,
              EXPECT_ROUND.sgst,
              0,
              EXPECT_ROUND.roundOff,
              EXPECT_ROUND.total,
            ],
          );

          const [stockAmounts] = await ctx.rows(
            `SELECT "ITM_SIGN" sign,"ITM_AMT"::float item,"LBR_AMT"::float labour,
                    "OTH_AMT"::float other,"NET_AMT"::float net
               FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(stockAmounts, {
            sign: '+',
            item: EXPECT_ROUND.metal,
            labour: EXPECT_ROUND.labour,
            other: 0,
            net: EXPECT_ROUND.net,
          });
          const [taxRows] = await ctx.rows(
            `SELECT count(*)::int n,coalesce(sum("TAX_AMT"),0)::float tax,
                    min("NET_AMT")::float min_net,max("NET_AMT")::float max_net
               FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(taxRows, {
            n: 2,
            tax: EXPECT_ROUND.tax,
            min_net: EXPECT_ROUND.net,
            max_net: EXPECT_ROUND.net,
          });
          const g = await ledger(ctx, vchNo);
          assert(
            balanced(g, EXPECT_ROUND.unposted),
            `ledger off by the unposted rounding only: ${JSON.stringify(g)}`,
          );
          assert.equal(supplierCredit(g, PARTIES.local.code), EXPECT_ROUND.total);
          const rojmel = await ctx.rows(
            `SELECT btrim("AC_CODE"::text) ac,btrim(coalesce("IT_CODE"::text,'')) item,
                    "SIGN" sign,"ITM_AMT"::float item_amount,"LBR_AMT"::float labour,
                    "NET_AMT"::float net,"DR_AMT"::float dr,"CR_AMT"::float cr
               FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2
               ORDER BY "LEDR_KEY"`,
            vchNo,
          );
          assert(
            rojmel.some(
              (r) =>
                r.item === ITEMS.gold.code &&
                r.sign === '+' &&
                r.item_amount === EXPECT_ROUND.metal &&
                r.labour === EXPECT_ROUND.labour &&
                r.net === EXPECT_ROUND.net &&
                r.dr === EXPECT_ROUND.net,
            ),
            JSON.stringify(rojmel),
          );
          const reg = await reportRow(page, vchNo);
          return {
            observation: `preview and voucher ${vchNo}: item ${line.amt}, labour ${line.lbr}, net ${h.net}, tax ${h.tax}, round ${h.rof}, total ${h.tot}`,
            expected: EXPECT_ROUND,
            database: { header: h, line, stock: stockAmounts, tax: taxRows, ledger: g, rojmel },
            downstream: { register: reg, balanced: true },
          };
        });
      },
    ),

    C(
      'formula.non-f-rate-types-round-trip',
      'T03',
      'mutation',
      'N188/G198: loaded PR_AMT_TYPE=G drives real UI preview; the item RATE_TYPE P/1/K goes with the row, which has no cell for it (TR_PURC.cs:10208, :13010), and persists across an edit',
      async (ctx) => {
        return withPurchaseSettings(ctx, NON_F_SETTINGS, async () => {
          const { page } = await ctx.session();
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          const itemRateType = (value) =>
            ctx.owner.$executeRawUnsafe(
              `UPDATE "ITEM_MAST" SET "RATE_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$3`,
              ctx.tenantId,
              value,
              LINE_GROSS_RATE_TYPE.item,
            );
          const [own] = await ctx.rows(
            `SELECT "RATE_TYPE" rt FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
            LINE_GROSS_RATE_TYPE.item,
          );
          try {
            for (const [row, rateType] of ['P', '1', 'K'].entries()) {
              await itemRateType(rateType);
              if (row) await newRow(page);
              // The item is read before its master changes for the next row.
              await Promise.all([
                page.waitForResponse((r) => /item-info\?.*itCode=/.test(r.url())),
                fillLine(page, row, LINE_GROSS_RATE_TYPE),
              ]);
            }
          } finally {
            await itemRateType(own.rt);
          }
          assert.equal(await page.getByLabel(/^Rate Type row/).count(), 0, 'no cell for the unit');

          const rows = grid(page).locator('tbody tr');
          await rows.nth(0).filter({ hasText: /3,000/ }).waitFor();
          await rows.nth(1).filter({ hasText: /1,200/ }).waitFor();
          await rows.nth(2).filter({ hasText: /12/ }).waitFor();
          await page.getByTestId('purchase-total-net').filter({ hasText: '4,212.00' }).waitFor();
          await taxShown(page, '126.36');
          await page.getByTestId('purchase-total-amt').filter({ hasText: '4,338.36' }).waitFor();

          const createResponse = await save(page);
          assert.equal(createResponse.status(), 201, await createResponse.text());
          const vchNo = String((await createResponse.json()).vchNo).padStart(5, '0');
          const before = await purchaseWriteSet(ctx, vchNo);
          assert.deepEqual(
            before.detail.map((line) => [line.rate_type, line.item, line.detail_net]),
            [
              ['P', 3000, 3000],
              ['1', 1200, 1200],
              ['K', 12, 12],
            ],
          );
          assert.deepEqual(
            [before.header[0].net, before.header[0].tax, before.header[0].tot],
            [4212, 126.36, 4338.36],
          );

          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          await loadVoucher(page, vchNo);
          const updateResponse = await save(page, 'Update Purchase');
          assert.equal(updateResponse.status(), 200, await updateResponse.text());
          const after = await purchaseWriteSet(ctx, vchNo);
          assert.deepEqual(after, before);
          return {
            observation: `PR_AMT_TYPE=G voucher ${vchNo}: P/1/K preview and persisted items 3000/1200/12 survived reload`,
            expected: { amountType: 'G', rateTypes: { P: 3000, 1: 1200, K: 12 } },
            database: { before, after },
            downstream: { identical: true },
          };
        });
      },
    ),

    C(
      'create.single-line',
      'T07',
      'mutation',
      'TR_PURC save: PR_DATA + PR_DETL + MAIN_STOCK(+) + AC_DATA balanced; supplier credited',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await sentinelSnapshot(ctx.owner);
        const vchNo = await createOne(ctx, page, { line: stocked(LINE_G) });
        const [h] = await header(ctx, vchNo);
        const l = await lines(ctx, vchNo);
        const g = await ledger(ctx, vchNo);
        const s = await stock(ctx, vchNo);
        assert.deepEqual(
          [h.net, h.tax, h.cgst, h.sgst, h.tot],
          [ONE.net, ONE.tax, ONE.cgst, ONE.sgst, ONE.total],
        );
        assert.deepEqual(
          l.map((x) => [x.it, x.nwt, x.fine, x.amt, x.lbr, x.net]),
          [[ITEMS.gold.code, 20, EXPECT_G.fine, EXPECT_G.metal, EXPECT_G.labour, EXPECT_G.net]],
        );
        assert(balanced(g), `ledger must balance: ${JSON.stringify(g)}`);
        assert.equal(
          Math.round(supplierCredit(g, PARTIES.local.code) * 100) / 100,
          ONE.total,
          'supplier credited with the bill total',
        );
        assert.deepEqual(s, [{ it: ITEMS.gold.code, sign: '+', nwt: 20 }]);
        assert.deepEqual(await sentinelSnapshot(ctx.owner), before);
        const reg = await reportRow(page, vchNo);
        return {
          observation: `voucher ${vchNo}: net ${h.net} tax ${h.tax} total ${h.tot}; stock +20; ${g.length} balanced legs; register row present`,
          expected: { line: EXPECT_G, totals: ONE },
          database: { header: h, lines: l, ledger: g, stock: s },
          downstream: { register: reg },
        };
      },
    ),

    C(
      'create.two-groups',
      'T05',
      'mutation',
      'Gold (PURC_AC PURCHASE) + silver (SLVPURC) lines on one bill keep their own values; Σ = header',
      async (ctx) => {
        // net = 113,836 + 7,400 = 121,236; tax = 3,637.08
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await newRow(page);
        await fillLine(page, 1, LINE_S);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        const l = await lines(ctx, vchNo);
        assert.deepEqual(
          l.map((x) => [x.it, x.amt, x.fine]),
          [
            [ITEMS.gold.code, EXPECT_G.metal, EXPECT_G.fine],
            [ITEMS.silver.code, EXPECT_S.metal, EXPECT_S.fine],
          ],
        );
        assert.deepEqual([h.net, h.tax], [121236, 3637.08]);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        // G176: each group's expense account is debited with its own line (Ac_Ledr.cs:410 line path).
        assert.deepEqual(
          g
            .filter((x) => x.ac === 'PURCHASE' || x.ac === 'SLVPURC')
            .map((x) => [x.ac, x.dr])
            .sort(),
          [
            ['PURCHASE', EXPECT_G.net],
            ['SLVPURC', EXPECT_S.net],
          ],
        );
        return {
          observation: `voucher ${vchNo}: gold + silver lines, net ${h.net}, tax ${h.tax}`,
          expected: { net: 121236, tax: 3637.08 },
          database: { header: h, lines: l, ledger: g },
          downstream: { balanced: true },
        };
      },
      {
        expected: { net: 121236, tax: 3637.08 },
        observe: async (ctx) => ({ counts: await counts(ctx) }),
      },
    ),

    C(
      'create.interstate-supplier',
      'T02',
      'mutation',
      'Ac_Tax: AC_GST_TYPE=I is IGST; the desktop derives it from the supplier, the operator does not pick it',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.interState.code);
        await fillLine(page, 0, LINE_G);
        const response = await save(page);
        assert.equal(
          response.status(),
          201,
          `inter-state supplier without a manual toggle: ${response.status()} ${await response.text()}`,
        );
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.equal(h.igst, ONE.tax);
        assert.equal(h.cgst + h.sgst, 0);
        return {
          observation: `voucher ${vchNo}: IGST ${h.igst}`,
          expected: { igst: ONE.tax },
          database: { header: h },
          downstream: { igst: h.igst },
        };
      },
      {
        expected: { igst: ONE.tax, operatorToggle: 'not needed' },
        observe: async (ctx) => ({ counts: await counts(ctx) }),
      },
    ),

    C(
      'create.urd-no-gst',
      'T02',
      'mutation',
      'URD purchase (unregistered dealer): no GST',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await page.getByText('More header fields', { exact: true }).click();
        await field(page, 'URD (no GST)').selectOption({ index: 1 });
        await fillLine(page, 0, LINE_G);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.equal(h.tax, 0);
        assert.equal(h.tot, EXPECT_G.net);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        return {
          observation: `voucher ${vchNo}: URD tax ${h.tax}, total ${h.tot}`,
          expected: { tax: 0, total: EXPECT_G.net },
          database: { header: h, ledger: g },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'create.other-amount-gst-total',
      'T02',
      'mutation',
      'B280: every GST register row of a purchase holds the bill total with Oth Amt in it (Ac_Tax.cs:124, :126); GSTR 2 groups by it (RP_GST.cs:2642), so one bill is one line',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await cell(page, 0, COL.othAmt).fill('500');
        await cell(page, 0, COL.othAmt).press('Tab');
        // 113,836 + 500 = 114,336; x 3% = 3,430.08; total 117,766.08.
        await taxShown(page, '3,430.08');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.deepEqual([h.net, h.tax, h.tot], [114336, 3430.08, 117766.08]);
        const register = await ctx.rows(
          `SELECT "SR_NO"::int sr,"NET_AMT"::float net,"TAX_AMT"::float tax,"TOT_AMT"::float total
             FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
        const expected = [
          { sr: 1, net: 114336, tax: 1715.04, total: 117766.08 },
          { sr: 2, net: 114336, tax: 1715.04, total: 117766.08 },
        ];
        assert.deepEqual(register, expected);
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        return {
          observation: `voucher ${vchNo}: Oth Amt 500, bill total ${h.tot} on both GST register rows`,
          expected: { register: expected },
          database: { header: h, register },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'create.discount',
      'T02',
      'mutation',
      'B217, TR_PURC BILL_TOTAL (:15477-15490): a discount typed after the items keeps Tax Amt from the last net change (3% of 113,836 = 3,415.08; total 113,000 + 3,415.08); picking the tax row again computes it on net - discount (3,390, :15226-15299)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await taxShown(page, '3,415.08');
        await page.getByLabel('Disc Amt', { exact: true }).fill('836');
        await page.getByTestId('purchase-total-amt').filter({ hasText: '1,16,415.08' }).waitFor();
        await taxShown(page, '3,415.08');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await header(ctx, vchNo);
        assert.deepEqual([h.disc, h.tax, h.tot], [836, 3415.08, 116415.08]);

        // The same bill with the tax row picked after the discount: the tax follows net - discount.
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await page.getByLabel('Disc Amt', { exact: true }).fill('836');
        const taxRow = page.getByLabel('Tax code', { exact: true });
        const code = await taxRow.inputValue();
        await taxRow.selectOption('');
        await taxRow.selectOption(code);
        await taxShown(page, '3,390.00');
        const second = await save(page);
        assert.equal(second.status(), 201, await second.text());
        const vchNo2 = String((await second.json()).vchNo).padStart(5, '0');
        const [h2] = await header(ctx, vchNo2);
        assert.deepEqual([h2.disc, h2.tax, h2.tot], [836, 3390, 116390]);
        return {
          observation: `voucher ${vchNo}: discount after items keeps tax ${h.tax}, total ${h.tot}; voucher ${vchNo2}: tax row picked again, tax ${h2.tax}, total ${h2.tot}`,
          expected: {
            kept: { tax: 3415.08, total: 116415.08 },
            repicked: { tax: 3390, total: 116390 },
          },
          database: { kept: h, repicked: h2 },
          downstream: { totals: [h.tot, h2.tot] },
        };
      },
    ),

    C(
      'reopen.round-trip',
      'T08',
      'read-only',
      'Reopen returns every saved field to the screen',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOne(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);
        const values = await Promise.all(
          [COL.item, COL.gross, COL.net, COL.touch, COL.rate, COL.lType, COL.lRate].map((n) =>
            cell(page, 0, n).inputValue(),
          ),
        );
        assert.deepEqual(values, [ITEMS.gold.code, '20.5', '20', '91.6', '6050', 'N', '150']);
        return {
          observation: `voucher ${vchNo} reopened: ${values.join(' / ')}`,
          expected: LINE_G,
        };
      },
    ),

    C(
      'edit.unchanged-no-op',
      'T08',
      'mutation',
      'Explicit component overrides and normalized fine survive reopen → unchanged save across the complete write set',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_ROUND);
        await newRow(page);
        // The amount follows a typed fine only when the rate comes after it (TR_PURC.cs:7172-7192).
        await fillLine(page, 1, { ...LINE_FINE_BOUNDARY, rate: undefined });
        await page.getByLabel('Ghat Wt row 1', { exact: true }).fill('0.5');
        await page.getByLabel('West % row 1', { exact: true }).fill('0.4');
        await page.getByLabel('Labour % row 1', { exact: true }).fill('2.5');
        await page.getByLabel('Metal Amt row 1', { exact: true }).fill('56090.8');
        await page.getByLabel('L Amt row 1', { exact: true }).fill('2375.25');
        await page.getByLabel('Oth Amt row 1', { exact: true }).fill('0.4');
        await page.getByLabel('Fine Wt row 2', { exact: true }).fill('9.1605');
        await cell(page, 1, COL.rate).fill(LINE_FINE_BOUNDARY.rate);
        await grid(page)
          .locator('tbody tr')
          .nth(0)
          .filter({ hasText: /58,466\.45/ })
          .waitFor();
        await grid(page).locator('tbody tr').nth(1).filter({ hasText: /9,161/ }).waitFor();

        const createResponse = await save(page);
        assert.equal(createResponse.status(), 201, await createResponse.text());
        const vchNo = String((await createResponse.json()).vchNo).padStart(5, '0');
        const before = await purchaseWriteSet(ctx, vchNo);
        assert.deepEqual(
          before.detail.map((line) => [
            line.fine,
            line.item,
            line.labour,
            line.other,
            line.detail_net,
          ]),
          [
            [9.66, 56090.8, 2375.25, 0.4, 58466.45],
            [
              EXPECT_FINE_BOUNDARY.fine,
              EXPECT_FINE_BOUNDARY.metal,
              EXPECT_FINE_BOUNDARY.labour,
              0,
              EXPECT_FINE_BOUNDARY.net,
            ],
          ],
        );
        assert.deepEqual(
          [
            before.detail[0].ghat,
            before.detail[0].wastage,
            before.detail[0].labour_pct,
            before.detail[0].labour_type,
            before.detail[0].labour_rate,
          ],
          // B205: the blank L Type cell is the company LBR_TYPE, blank -> G (TR_PURC.cs:6506).
          [0.5, 0.4, 2.5, 'G', 237.5],
          'calculation sources are persisted alongside their derived/overridden components',
        );

        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);
        assert.equal(await page.getByLabel('Ghat Wt row 1', { exact: true }).inputValue(), '0.5');
        assert.equal(await page.getByLabel('West % row 1', { exact: true }).inputValue(), '0.4');
        assert.equal(await page.getByLabel('Labour % row 1', { exact: true }).inputValue(), '2.5');
        assert.equal(await cell(page, 0, COL.lRate).inputValue(), '237.5');
        assert.equal(
          await page.getByLabel('Metal Amt row 1', { exact: true }).inputValue(),
          '56090.8',
        );
        assert.equal(await page.getByLabel('L Amt row 1', { exact: true }).inputValue(), '2375.25');
        assert.equal(await page.getByLabel('Fine Wt row 2', { exact: true }).inputValue(), '9.161');
        assert.equal(
          await page.getByLabel('Metal Amt row 2', { exact: true }).inputValue(),
          '9161',
        );
        assert.equal(
          await page.getByLabel('L Amt row 2', { exact: true }).inputValue(),
          '0',
          'persisted explicit zero is hydrated as a value, not blank',
        );

        const response = await save(page, 'Update Purchase');
        assert.equal(response.status(), 200, await response.text());
        const after = await purchaseWriteSet(ctx, vchNo);
        assert.deepEqual(after, before);
        return {
          observation: `voucher ${vchNo}: explicit 56090.8 / 2375.25 and normalized fine 9.161 remained identical after reload and unchanged save`,
          expected: { explicit: [56090.8, 2375.25], fineBoundary: EXPECT_FINE_BOUNDARY },
          database: { before, after },
          downstream: { identical: true },
        };
      },
    ),

    C(
      'edit.change-rate',
      'T09',
      'mutation',
      'Loaded per-gram labour survives a rate edit and a net weight edit, and is charged again when L Rate changes (TR_PURC.cs:7220-7238)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOne(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);

        // Item rate is not an input to per-gram labour: the loaded 3,000 amount must stay authoritative.
        await cell(page, 0, COL.rate).fill('6200');
        const rateResponse = await save(page, 'Update Purchase');
        assert.equal(rateResponse.status(), 200, await rateResponse.text());
        const [rateHeader] = await header(ctx, vchNo);
        const [rateLine] = await lines(ctx, vchNo);
        assert.deepEqual(
          [rateLine.amt, rateLine.lbr, rateHeader.net, rateHeader.tax],
          [113584, 3000, 116584, 3497.52],
        );

        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);
        await cell(page, 0, COL.net).fill('21');
        assert.equal(
          await page.getByLabel('L Amt row 1', { exact: true }).inputValue(),
          '3000',
          'L Amt is charged only when L Rate differs from the last one charged (TR_PURC.cs:7220)',
        );
        await cell(page, 0, COL.lRate).fill('151');
        assert.equal(
          await page.getByLabel('L Amt row 1', { exact: true }).inputValue(),
          '3171',
          'a new L Rate charges the new weight on the line L Type N: 21 x 151 (:7228-7229)',
        );
        const netResponse = await save(page, 'Update Purchase');
        assert.equal(netResponse.status(), 200, await netResponse.text());
        const [netHeader] = await header(ctx, vchNo);
        const [netLine] = await lines(ctx, vchNo);
        assert.deepEqual(
          [netLine.fine, netLine.amt, netLine.lbr, netLine.net, netHeader.tax],
          [19.236, 119263, 3171, 122434, 3673.02],
        );
        const g = await ledger(ctx, vchNo);
        assert(balanced(g));
        return {
          observation: `voucher ${vchNo}: rate-only edit kept labour 3000; net 21 kept it too; L Rate 151 charged 3171`,
          expected: {
            rateOnly: { metal: 113584, labour: 3000, net: 116584, tax: 3497.52 },
            netDependency: {
              fine: 19.236,
              metal: 119263,
              labour: 3171,
              net: 122434,
              tax: 3673.02,
            },
          },
          database: { header: netHeader, line: netLine, ledger: g },
          downstream: { balanced: true },
        };
      },
    ),

    C(
      'delete.reverses',
      'T10',
      'mutation',
      'Delete removes stock (+) and ledger and writes DELETE_DATA',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOne(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(page, vchNo);
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/purchases\//.test(r.url()),
          ),
          // The loaded-voucher Delete beside Load; the Recent vouchers list has its own per-row Delete.
          page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual(
          [
            await header(ctx, vchNo),
            await lines(ctx, vchNo),
            await ledger(ctx, vchNo),
            await stock(ctx, vchNo),
          ],
          [[], [], [], []],
        );
        const audit = await ctx.rows(
          `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert(audit[0].n >= 1);
        return {
          observation: `voucher ${vchNo} deleted; DELETE_DATA ${audit[0].n}`,
          expected: 'all removed + DELETE_DATA',
          database: { deleteData: audit[0].n },
          downstream: { remaining: 0 },
        };
      },
    ),

    C(
      'refusal.card-without-account',
      'T06',
      'refusal',
      'PUR-177, TR_PURC.cs:12414-12419: a card amount needs the card account, whatever bank the cheque has; with it the purchase is saved and posted there',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        const before = await counts(ctx);
        await page
          .locator('.field')
          .filter({ has: page.getByText('Card Amt', { exact: true }) })
          .locator('input')
          .first()
          .fill('100');
        const refused = await save(page);
        assert.equal(refused.status(), 400, await refused.text());
        const text = 'Please Select Card Bank Account And Try Because Card Amt <> 0......';
        assert.equal((await refused.json()).message, text);
        assert.deepEqual(await counts(ctx), before);
        await page.getByLabel('Card A/c', { exact: true }).fill(PARTIES.bank.code);
        await page.getByLabel('Card A/c', { exact: true }).press('Escape');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const posted = (await ledger(ctx, vchNo)).filter((row) => row.ac === PARTIES.bank.code);
        assert.deepEqual(posted, [{ ac: PARTIES.bank.code, dr: 0, cr: 100 }]);
        return {
          observation: `${text}; saved ${vchNo} with the card account`,
          expected: 'refused without the account, posted to it with one',
          database: { posted },
        };
      },
    ),

    C(
      'refusal.linked-sale-delete',
      'T10',
      'refusal',
      'TR_PURC.cs:13443-13447; owner 2B: linked purchases are read-only and open their sale.',
      async (ctx) => {
        const { page } = await ctx.session();
        await salesScreen.openSales(page);
        await salesScreen.pickParty(page, PARTIES.local.code);
        await salesScreen.fillLine(page, 0, salesScreen.LINE_A);
        const saleResponse = await salesScreen.save(page);
        assert.equal(saleResponse.status(), 201, await saleResponse.text());
        const saleNo = String((await saleResponse.json()).vchNo).padStart(5, '0');
        const vchNo = await createOne(ctx, page);
        // Synthetic imported desktop link: vouchers themselves were created through the real screens.
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "PR_DATA" SET "SL_BILL_NO"=$3,"SL_BILL_LC"="LC_CODE","SL_BILL_YRCD"="CO_YEAR","SL_BILL_DBCD"='SL'
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          vchNo,
          saleNo,
        );
        const before = await purchaseWriteSet(ctx, vchNo);
        await page.goto(`/txn/purchase?coBook=${BOOK}&vchNo=${vchNo}`);
        const banner = page.getByTestId('purchase-sale-link');
        await banner
          .getByText(`Old gold taken on sale SL/${saleNo} — edit it from that sale`, {
            exact: true,
          })
          .waitFor();
        assert.equal(
          await page.getByRole('button', { name: 'Update Purchase', exact: true }).isDisabled(),
          true,
        );
        assert.equal(await page.getByLabel('Supplier Name', { exact: true }).isDisabled(), true);
        assert.equal(await cell(page, 0, COL.gross).isDisabled(), true);
        // U250: the desktop's Delete stays live and answers with the refusal box (TR_PURC.cs:13852-13856).
        assert.equal(
          await page.getByRole('button', { name: 'Delete', exact: true }).first().isDisabled(),
          false,
        );
        assert.equal(await page.getByLabel('Voucher No', { exact: true }).isEnabled(), true);
        assert.equal(
          await page.getByRole('button', { name: 'Load', exact: true }).isEnabled(),
          true,
        );
        assert.equal(
          await page.getByRole('button', { name: 'Exit', exact: true }).isEnabled(),
          true,
        );
        await ctx.shot(page, 'linked-purchase-read-only');
        // Delete is refused with the desktop's box (TR_PURC.cs:13852-13856); LinkBook is the sale book's BOOK_NAME.
        // The screen shows it at once, with no "Are You Sure" question first.
        await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
        await page
          .getByText(/^You Cant Delete This Voucher Becouse Voucher Is Linkd With .* And Vch No = /)
          .first()
          .waitFor();
        const me = await (await page.request.get('/api/me')).json();
        const headers = {
          'x-session-context-id': me.context.sessionId,
          'x-session-context-epoch': String(me.context.contextEpoch),
        };
        const view = await (
          await page.request.get(`/api/purchases/${vchNo}?coBook=${BOOK}`, { headers })
        ).json();
        const refused = await page.request.delete(
          `/api/purchases/${vchNo}?coBook=${BOOK}&expectedVersion=${encodeURIComponent(String(view.version))}`,
          { headers },
        );
        assert.equal(refused.status(), 400, await refused.text());
        const [{ BOOK_NAME: saleBookName }] = await ctx.rows(
          `SELECT "BOOK_NAME" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' LIMIT 1`,
        );
        assert.equal(
          (await refused.json()).message,
          `You Cant Delete This Voucher Becouse Voucher Is Linkd With ${saleBookName} And Vch No = ${saleNo}  Please Delete Then First ....`,
        );
        await banner.getByRole('button', { name: 'Open sale', exact: true }).click();
        await page
          .getByTestId('sales-loaded')
          .filter({ hasText: `Loaded #${saleNo}` })
          .waitFor();
        assert.deepEqual(await purchaseWriteSet(ctx, vchNo), before);
        return {
          observation: `purchase ${vchNo} read-only; Open sale loaded SL/${saleNo}`,
          expected: 'read-only link and exact sale zoom',
          database: { unchanged: true },
        };
      },
    ),
    C(
      'delete.stray-sale-link',
      'T10',
      'mutation',
      'TR_PURC.cs:16024 F1 LInkVchDelete, owner adaptation: only a missing sale, with confirmation.',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOne(ctx, page);
        const missing = '9999999999';
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          missing,
        );
        assert.equal(n, 0, 'synthetic stray target must be absent');
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "PR_DATA" SET "SL_BILL_NO"=$3,"SL_BILL_LC"="LC_CODE","SL_BILL_YRCD"="CO_YEAR","SL_BILL_DBCD"='SL'
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          vchNo,
          missing,
        );
        const before = await purchaseWriteSet(ctx, vchNo);
        const sentinel = await sentinelSnapshot(ctx.owner);
        const [{ hidden }] = await ctx.rows(
          `SELECT "HD_VCH_NO" hidden FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        await page.goto(`/txn/purchase?coBook=${BOOK}&vchNo=${vchNo}`);
        const banner = page.getByTestId('purchase-sale-link');
        await banner
          .getByText(`Linked to sale SL/${missing}, which does not exist`, { exact: true })
          .waitFor();
        assert.equal(
          await page.getByRole('button', { name: 'Update Purchase', exact: true }).isDisabled(),
          true,
        );
        const open = () =>
          banner.getByRole('button', { name: 'Delete this stray purchase…', exact: true }).click();
        await open();
        const dialog = page.getByRole('dialog', { name: 'Delete stray purchase', exact: true });
        await dialog.waitFor();
        assert((await dialog.innerText()).includes(`${BOOK}/${vchNo}`));
        assert(
          (await dialog.innerText()).includes(
            Number(before.header[0].tot).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            }),
          ),
        );
        await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
        assert.deepEqual(await purchaseWriteSet(ctx, vchNo), before);
        await open();
        await ctx.shot(page, 'stray-purchase-confirmation');
        const [deleted] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'POST' && r.url().includes('/delete-stray-link'),
          ),
          dialog.getByRole('button', { name: 'Confirm delete', exact: true }).click(),
        ]);
        assert.equal(deleted.status(), 200, await deleted.text());
        await banner.waitFor({ state: 'detached' });
        for (const table of [
          'PR_DATA',
          'PR_DETL',
          'PR_IDTL',
          'BAR_DATA',
          'BAR_DETL',
          'BAR_IDTL',
          'SL_PR_DETL',
          'ITM_LOT_DETL',
          'MAIN_STOCK',
          'AC_DATA',
          'TAX_DATA',
          'BILL_OS_DATA',
          'ROJ_MEL_DATA',
          'DM_DATA',
          'LOT_DETL',
          'REMARK_DATA',
        ]) {
          const [{ n }] = await ctx.rows(
            `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.equal(n, 0, table);
        }
        const [{ n: temp }] = await ctx.rows(
          `SELECT count(*)::int n FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          hidden,
        );
        assert.equal(temp, 0);
        const [{ n: audit }] = await ctx.rows(
          `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(audit, 2);
        assert.deepEqual(await sentinelSnapshot(ctx.owner), sentinel);
        return {
          observation: `stray purchase ${vchNo} cancelled unchanged, then fully deleted`,
          expected: 'confirmation then complete reversal',
          database: { audit, temp },
          downstream: { remaining: 0 },
        };
      },
    ),

    C('print.bill', 'T16', 'output', 'TR_PURC print: the saved purchase bill', async (ctx) => {
      const { page } = await ctx.session();
      const vchNo = await createOne(ctx, page);
      const documentRequest = page
        .context()
        .waitForEvent('request', (r) => /\/api\/purchases\/invoice\?/.test(r.url()), {
          timeout: 15_000,
        });
      await openPurchaseBill(page);
      const url = (await documentRequest).url();
      const response = await page.request.get(url);
      assert.equal(response.status(), 200, await response.text());
      const bytes = await response.body();
      const text = bytes.toString('utf8');
      assert.match(text, />113836\.00</, 'the bill shows the line or bill total');
      return {
        observation: `voucher ${vchNo}: ${response.headers()['content-type']} ${bytes.length} bytes`,
        expected: 'bill with totals',
        output: bytes,
      };
    }),

    C(
      'print.dup-print-leaves-duplicate',
      'T16',
      'mutation',
      'G355 (Mac, 31 Dec): the Lite desktop Purchase opens MS_PRINT without MsDupPrintStatus (TR_PURC.cs:13541-13551 of the NextDm copy), so CO_SET.DUP_PRINT = Y does not tick Duplicate there, after a save or on a reopened bill',
      async (ctx) => {
        const [{ v: was }] = await ctx.rows(
          `SELECT "DUP_PRINT" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const setDup = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "DUP_PRINT"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
            value,
          );
        await setDup('Y');
        try {
          const { page } = await ctx.session();
          const vchNo = await createOne(ctx, page);
          const menu = page.getByRole('dialog', { name: 'Print Menu' });
          await page.getByRole('button', { name: 'View Purchase Bill', exact: true }).click();
          await menu.waitFor();
          assert.equal(await menu.getByLabel('Duplicate').isChecked(), false, 'after the save');
          await menu.getByRole('button', { name: 'Exit', exact: true }).click();
          await openPurchase(page);
          await loadVoucher(page, vchNo);
          await page.getByRole('button', { name: 'Print', exact: true }).first().click();
          await menu.waitFor();
          assert.equal(await menu.getByLabel('Original').isChecked(), true);
          assert.equal(
            await menu.getByLabel('Duplicate').isChecked(),
            false,
            'on the reopened bill',
          );
          // What the operator gets from Print as the menu stands: the Original only.
          const [printed] = await Promise.all([
            page
              .context()
              .waitForEvent('request', (r) => /\/api\/purchases\/invoice\?/.test(r.url())),
            menu.getByRole('button', { name: 'Print', exact: true }).click(),
          ]);
          const copies = new URL(printed.url()).searchParams.get('copies');
          assert.equal(copies, 'O');
          const [{ v: dup }] = await ctx.rows(
            `SELECT "DUP_PRINT" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          );
          assert.equal(dup, 'Y');
          return {
            observation: `voucher ${vchNo}: DUP_PRINT Y, Duplicate not ticked after the save or on the reopened bill; Print asks for copies=${copies}`,
            expected: 'Original only, as the Lite desktop Purchase',
            database: { voucher: vchNo, dupPrint: dup },
            downstream: { copies },
          };
        } finally {
          await setDup(was);
        }
      },
    ),

    C(
      'print.copies',
      'T16',
      'output',
      'TR_PURC print: the Print Menu prints one document per ticked copy (MS_PRINT, TR_PURC.cs:13962-14104)',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOne(ctx, page);
        await page.getByRole('button', { name: 'View Purchase Bill', exact: true }).click();
        const menu = page.getByRole('dialog', { name: 'Print Menu' });
        await menu.getByLabel('Duplicate').check();
        const documentRequest = page
          .context()
          .waitForEvent('request', (r) => /\/api\/purchases\/invoice\?/.test(r.url()), {
            timeout: 15_000,
          });
        await menu.getByRole('button', { name: 'Print', exact: true }).click();
        const url = new URL((await documentRequest).url());
        assert.equal(url.searchParams.get('copies'), 'OD');
        url.searchParams.set('format', 'html');
        const response = await page.request.get(url.toString());
        assert.equal(response.status(), 200, await response.text());
        const bytes = await response.body();
        const text = bytes.toString('utf8');
        assert.equal((text.match(/class="page"/g) ?? []).length, 2, 'one page per ticked copy');
        // PUR-278: Print on a reopened bill asks for the copies as well (TR_PURC.cs:13550-13554).
        await openPurchase(page);
        await loadVoucher(page, vchNo);
        await page.getByRole('button', { name: 'Print', exact: true }).first().click();
        await menu.getByLabel('Original').uncheck();
        await menu.getByLabel('Duplicate').check();
        const [again] = await Promise.all([
          page
            .context()
            .waitForEvent('request', (r) => /\/api\/purchases\/invoice\?/.test(r.url())),
          menu.getByRole('button', { name: 'Print', exact: true }).click(),
        ]);
        const reopened = new URL(again.url()).searchParams;
        assert.deepEqual([reopened.get('vchNo'), reopened.get('copies')], [vchNo, 'D']);
        return {
          observation: `voucher ${vchNo}: copies=${url.searchParams.get('copies')}, ${bytes.length} bytes`,
          expected: 'Original and Duplicate in one document',
          output: bytes,
        };
      },
    ),

    C(
      'refusal.no-lines',
      'T06',
      'refusal',
      'TR_PURC.cs:12897-12904: after MSG_TOT_FILL a voucher with no item value is refused with "Please Insert Party Entry And Try....." (U100); nothing written',
      async (ctx) => {
        const NO_ITEM_VALUE = 'Please Insert Party Entry And Try.....';
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        const response = await save(page);
        assert.equal(response.status(), 400);
        assert.equal((await response.json()).message, NO_ITEM_VALUE);
        await page.locator('.msg.err').waitFor();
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
      'lookup.lower-case-code',
      'T04',
      'read-only',
      "Lookup: a supplier code typed in lower case ('e2ebank') and Enter picks that supplier with its name (tAcCode_KeyDown, TR_PURC.cs:14619-14628; the lookups compare case-insensitively, lookupEnter.ts)",
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        const input = page.getByPlaceholder('search accounts… (F1)').first();
        await input.focus();
        await page.keyboard.type(PARTIES.bank.code.toLowerCase());
        await input
          .locator('xpath=..')
          .getByText(PARTIES.bank.code, { exact: true })
          .first()
          .waitFor();
        await input.press('Enter');
        await page.waitForTimeout(600);
        const chosen = await input.inputValue();
        const name = await page.getByLabel('Supplier Name', { exact: true }).inputValue();
        assert.equal(chosen, PARTIES.bank.code);
        assert.equal(name, PARTIES.bank.name);
        return {
          observation: `typed ${PARTIES.bank.code.toLowerCase()}, Enter took ${chosen} (${name})`,
          expected: { supplier: PARTIES.bank.code, name: PARTIES.bank.name },
        };
      },
    ),
    C(
      'lookup.pick-over-typed-code',
      'T04',
      'read-only',
      "Lookup: typing a code that exists ('BANK') and choosing another supplier from the list (E2EBANK) keeps the chosen supplier; the leave after the pick must not resolve the typed text again (LookupPicker, found in the 2026-11-01 Tax master run)",
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        const input = page.getByPlaceholder('search accounts… (F1)').first();
        await input.fill('BANK');
        await input
          .locator('xpath=..')
          .getByText(PARTIES.bank.code, { exact: true })
          .first()
          .waitFor();
        const codes = (await input.locator('xpath=..').locator('b').allInnerTexts()).map((t) =>
          t.trim(),
        );
        const index = codes.indexOf(PARTIES.bank.code);
        assert.ok(
          codes.includes('BANK') && index > 0,
          `BANK and ${PARTIES.bank.code} listed: ${codes}`,
        );
        for (let i = 0; i < index; i++) await input.press('ArrowDown');
        await input.press('Enter');
        await page.waitForTimeout(600);
        const chosen = await input.inputValue();
        const name = await page.getByLabel('Supplier Name', { exact: true }).inputValue();
        assert.equal(chosen, PARTIES.bank.code, 'the chosen supplier stands');
        assert.equal(name, PARTIES.bank.name);
        return {
          observation: `typed BANK, chose ${chosen} (${name}) from ${codes.join(', ')}`,
          expected: { supplier: PARTIES.bank.code, name: PARTIES.bank.name },
        };
      },
    ),

    C(
      'refusal.unknown-item',
      'T04',
      'refusal',
      'A typed item code not in ITEM_MAST must not post',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, { ...LINE_G, item: 'ZZZZZ' });
        const response = await save(page);
        assert(response.status() >= 400 && response.status() < 500, `status ${response.status()}`);
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `refused ${response.status()}`,
          expected: '4xx + no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'rights.clerk-no-purchase',
      'T11',
      'refusal',
      'USER_SET grants the clerk Sales Invoice only: the server refuses a purchase, its read and its print; B389: the Old Gold window reads (item info, entry helps) answer the Sales right',
      async (ctx) => {
        const clerk = await ctx.session(as(USERS.clerk.user));
        const before = await counts(ctx);
        await clerk.page.goto('/txn/purchase');
        await clerk.page.waitForTimeout(1500);
        const canSave = await clerk.page
          .getByRole('button', { name: 'Save', exact: true })
          .isVisible()
          .catch(() => false);
        let status = null;
        if (canSave) {
          await pickSupplier(clerk.page, PARTIES.local.code).catch(() => {});
          await fillLine(clerk.page, 0, LINE_G).catch(() => {});
          const response = await save(clerk.page).catch(() => null);
          status = response?.status() ?? null;
          assert.notEqual(
            status,
            201,
            'a clerk without the purchase right must not create a purchase',
          );
        }
        // B389: the clerk's Sales right opens the reads of the sale's Old Gold window (oldGoldWindowReads.ts), never
        // the Purchase vouchers, their print or their save.
        // With the session context headers (as removeVoucher in purchaseProofs.mjs): without them a voucher call
        // answers 409 before its rights are looked at.
        const me = await (await clerk.page.request.get('/api/me')).json();
        const headers = {
          'x-session-context-id': me.context.sessionId,
          'x-session-context-epoch': String(me.context.contextEpoch),
        };
        const answer = async (url, post) =>
          (post
            ? await clerk.page.request.post(url, { headers, data: post })
            : await clerk.page.request.get(url, { headers })
          ).status();
        const reads = {
          itemInfo: await answer('/api/purchases/item-info?date=2026-06-15'),
          entryHelps: await answer('/api/purchases/entry-helps'),
          voucher: await answer(`/api/purchases/00001?coBook=${BOOK}`),
          print: await answer(`/api/purchases/00001/print?coBook=${BOOK}`),
          save: await answer('/api/purchases', { coBook: BOOK, lines: [] }),
        };
        assert.deepEqual(reads, {
          itemInfo: 200,
          entryHelps: 200,
          voucher: 403,
          print: 403,
          save: 403,
        });
        assert.deepEqual(await counts(ctx), before);
        return {
          observation: `clerk: form ${canSave ? 'shown' : 'not shown'}, save ${status ?? 'not attempted'}; Old Gold window reads ${JSON.stringify(reads)}; nothing written`,
          expected: 'refused, no write',
          database: { before, after: before },
        };
      },
    ),

    C(
      'rights.print-needs-frm-print',
      'T11',
      'refusal',
      'TR_PURC.cs:13541-13548: BtnPrint answers "You Have No Print Rights....." when USER_SET.FRM_PRINT is not Y.',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOne(ctx, admin.page);
        const before = await header(ctx, vchNo);
        const viewer = await ctx.session(as(USERS.printViewer.user));
        // Not openPurchase: the print-less user's Save stays disabled, which this case does not need.
        await viewer.page.goto('/txn/purchase');
        await viewer.page.getByRole('heading', { name: 'Purchase', exact: true }).waitFor();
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
          `/api/purchases/${vchNo}/print?coBook=${BOOK}&format=html`,
          `/api/purchases/invoice?coBook=${BOOK}&vchNo=${vchNo}&format=html`,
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
      'rights.print-refusal-in-view-1366',
      'T11',
      'refusal',
      'B377, TR_PURC.cs:13541-13548: the bar\'s Print of an opened bill without USER_SET.FRM_PRINT answers "You Have No Print Rights....." where the operator reads it at 1366x768 without scrolling (Z1 saw it at y 728, under the fixed bar)',
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOne(ctx, admin.page);
        const before = await header(ctx, vchNo);
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await viewer.page.setViewportSize({ width: 1366, height: 768 });
        // Not openPurchase: the print-less user's Save stays disabled, which this case does not need.
        await viewer.page.goto('/txn/purchase');
        await viewer.page.getByRole('heading', { name: 'Purchase', exact: true }).waitFor();
        await loadVoucher(viewer.page, vchNo);
        let popups = 0;
        viewer.page.context().on('page', () => popups++);
        await viewer.page.locator('.voucher-actions [data-mnemonic="print"]').click();
        const seen = await readablePinnedRefusal(viewer.page, 'You Have No Print Rights.....');
        assert.equal(popups, 0, 'no document window opens');
        assert.equal(await viewer.page.getByRole('dialog').count(), 0, 'no Print Menu');
        const after = await header(ctx, vchNo);
        assert.deepEqual(after, before);
        return {
          observation: `"${seen.text}" at y ${seen.top}-${seen.bottom} (bar at ${seen.floor}), not covered; no window`,
          expected:
            'You Have No Print Rights..... in view above the bar at 1366x768; no window; voucher unchanged',
          database: { before, after },
        };
      },
    ),

    C(
      'rights.granted-bill-deletes-without-right',
      'T11',
      'mutation',
      "B393, TR_PURC.cs:13429 (`UsDelete != Y and UserDelete != Y`, UsDelete read from the bill at :11850): a bill whose own USER_DELETE is 'Y' is granted to a user without FRM_DELETE. The read returns it, so the bar's Delete asks \"Are You Sure To Delete This Voucher now?\" and the delete goes through, as the route allows it (G22)",
      async (ctx) => {
        const admin = await ctx.session();
        const vchNo = await createOne(ctx, admin.page);
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "PR_DATA" SET "USER_DELETE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          ctx.tenantId,
          vchNo,
        );
        // e2eprint may open Purchase Invoice and edit, never delete (catalogue.mjs).
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await viewer.page.setViewportSize({ width: 1366, height: 768 });
        await viewer.page.goto('/txn/purchase');
        await viewer.page.getByRole('heading', { name: 'Purchase', exact: true }).waitFor();
        await loadVoucher(viewer.page, vchNo);
        const asked = acceptQuestions(viewer.page);
        const [answer] = await Promise.all([
          viewer.page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && r.url().includes(`/api/purchases/${vchNo}`),
          ),
          viewer.page.locator('.voucher-actions [data-mnemonic="delete"]').click(),
        ]);
        const after = await header(ctx, vchNo);
        const observation = `asked ${JSON.stringify(asked.slice(0, 1))}; delete ${answer.status()}; header rows left ${after.length}`;
        const expected =
          'asked ["Are You Sure To Delete This Voucher now?"]; delete 200; header rows left 0';
        assert.equal(observation, expected);
        return {
          observation,
          expected,
          database: { header: after },
          downstream: { deleteStatus: answer.status() },
        };
      },
    ),

    C(
      'concurrency.stale-second-save',
      'T12',
      'refusal',
      'Two operators on one purchase: the stale second save must not overwrite the first',
      async (ctx) => {
        const first = await ctx.session(as(USERS.admin.user, 'operator-1'));
        const vchNo = await createOne(ctx, first.page);
        const second = await ctx.session(as(USERS.admin.user, 'operator-2'));
        await first.page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await loadVoucher(first.page, vchNo);
        await openPurchase(second.page);
        await loadVoucher(second.page, vchNo);
        await cell(first.page, 0, COL.rate).fill('6200');
        assert.equal((await save(first.page, 'Update Purchase')).status(), 200);
        await cell(second.page, 0, COL.rate).fill('6400');
        const two = await save(second.page, 'Update Purchase');
        const [l] = await lines(ctx, vchNo);
        assert.equal(two.status(), 409, `stale save answered ${two.status()}; line now ${l.amt}`);
        return {
          observation: `second save ${two.status()}; line ${l.amt}`,
          expected: '409; first save (113,584) survives',
          database: { line: l },
        };
      },
      {
        expected: { secondSave: 409, surviving: 113584 },
        observe: async (ctx) => ({
          lines: await ctx.rows(
            `SELECT "VCH_NO","ITM_AMT"::float amt FROM "PR_DETL" WHERE tenant_id=$1 ORDER BY "VCH_NO"`,
          ),
        }),
      },
    ),

    C(
      'retry.double-click',
      'T13',
      'mutation',
      'Duplicate submission creates one purchase',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await page.getByRole('button', { name: 'Save', exact: true }).dblclick();
        await page.getByText('Saved — Voucher #', { exact: false }).waitFor();
        await page.waitForTimeout(1500);
        const after = await counts(ctx);
        assert.equal(after.pr - before.pr, 1);
        return {
          observation: `created ${after.pr - before.pr}`,
          expected: 1,
          database: { before, after },
          downstream: { created: after.pr - before.pr },
        };
      },
    ),

    C(
      'keyboard.voucher-number-keys',
      'T17',
      'read-only',
      'TR_PURC.cs:14407-14432 tVchNo_KeyDown: Down and Up step to the previous and next saved voucher (BtnFirst/BtnLast :14476-14534), Up past the last is a new voucher and then Last Record..., Enter opens the typed number and moves to the date, F1 opens the voucher list',
      async (ctx) => {
        const { page } = await ctx.session();
        const first = await createOne(ctx, page);
        const second = await createOne(ctx, page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        const box = page.getByLabel('Voucher No', { exact: true });
        const loaded = page.getByTestId('purchase-loaded');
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
        // B38: a new voucher's box holds the book's next number (TR_PURC.cs:12089-12099).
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
        // The shell's typed date box (WP-A2, U08).
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Date',
        );
        seen.push('Enter: focus on the date');
        // F1 opens MS_HELP over the book's bills, the newest current (BtnF1_Click, TR_PURC.cs:13786-13814).
        await box.focus();
        await page.keyboard.press('F1');
        await checkVoucherHelp(page, {
          heads: [
            'VchNo',
            'VchDate',
            'PartyName',
            'RefNo',
            'VchDesc',
            'User',
            'NetWt',
            'Fine',
            'TotAmt',
          ],
          newest: second,
          pick: first,
        });
        await expectLoaded(first, 'F1 list');
        // The "<", ">" and "F1" buttons do the same (BtnFirst, BtnLast, BtnF1; TR_PURC.cs:14059-14117).
        await page.getByRole('button', { name: 'Next voucher', exact: true }).click();
        await expectLoaded(second, '>');
        await page.getByRole('button', { name: 'Previous voucher', exact: true }).click();
        await expectLoaded(first, '<');
        await page.getByRole('button', { name: 'F1', exact: true }).click();
        await pickVoucher(page, second);
        await expectLoaded(second, 'F1 button');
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
            `F1 list: #${first}`,
            `>: #${second}`,
            `<: #${first}`,
            `F1 button: #${second}`,
          ].join('; '),
        };
      },
    ),
    C(
      'print.after-access-expiry',
      'T16',
      'output',
      'G180: View Purchase Bill still opens after the 15-minute access cookie has expired (the session refreshes first)',
      async (ctx) => {
        // Its own login slot: the refresh rotates this slot's refresh token, which no other case may reuse.
        const { page } = await ctx.session(as(USERS.admin.user, 'access-expiry-purchase'));
        const vchNo = await createOne(ctx, page);
        // As if the access cookie had expired: the browser drops it and keeps the refresh cookie.
        await page.context().clearCookies({ name: 'access' });
        const refreshed = page.waitForRequest(
          (r) => r.url().endsWith('/api/auth/refresh') && r.method() === 'POST',
          { timeout: 15_000 },
        );
        const [popup] = await Promise.all([page.waitForEvent('popup'), openPurchaseBill(page)]);
        await refreshed;
        const document = await popup.waitForResponse(
          (r) => /\/api\/purchases\/invoice\?/.test(r.url()),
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
          observation: `voucher ${vchNo}: after the access cookie was dropped, View Purchase Bill refreshed the session and the window got ${document.status()} (${body.length} bytes)`,
          expected: 'the document opens (200), not {"error":"unauthenticated"}',
          output: body,
        };
      },
    ),

    C(
      'settings.labour-to-slot-4',
      'T15',
      'mutation',
      "Ac_Ledr.cs:419-421: with PURC_WITH_LBR = N a gold or silver book (ITM_TYPE not A) posts a line's labour to its slot 4; a provisioned book has it (G184)",
      async (ctx) => {
        const { page } = await ctx.session();
        const setLabourSetting = async (value) => {
          await page.goto('/settings');
          await page.getByRole('heading', { name: 'Company Settings', exact: true }).waitFor();
          const control = page.locator('[id="CO_SET.PURC_WITH_LBR"]');
          const tabs = page.getByRole('tab');
          for (let i = 0; i < (await tabs.count()) && !(await control.count()); i++)
            await tabs.nth(i).click();
          await control.selectOption(value);
          const [saved] = await Promise.all([
            page.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === '/api/settings' && r.request().method() === 'POST',
            ),
            page.getByRole('button', { name: /^Save \d+ change\(s\)$/ }).click(),
          ]);
          assert.equal(saved.status(), 200, await saved.text());
        };
        const [{ before }] = await ctx.rows(
          `SELECT coalesce("PURC_WITH_LBR",'') before FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const [{ itemType }] = await ctx.rows(
          `SELECT coalesce("ITM_TYPE",'') "itemType" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
        );
        try {
          // An all-metal 'A' book keeps labour in each line's group leg whatever the setting (Ac_Ledr.cs:410).
          await ctx.rows(
            `UPDATE "BOOK_DATA" SET "ITM_TYPE"='G' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
          );
          await setLabourSetting('N');
          const vchNo = await createOne(ctx, page); // 20 g x 150 making = 3,000 labour
          const legs = await ctx.rows(
            `SELECT "AC_CODE" ac,"DR_AMT"::float dr FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
            vchNo,
          );
          const labour = legs.filter((leg) => leg.ac === 'LBREXP');
          assert.deepEqual(
            labour.map((leg) => leg.dr),
            [3000],
            JSON.stringify(legs),
          );
          return {
            observation: `purchase ${vchNo} saved with labour 3,000 on LBREXP`,
            expected: { labourLeg: { ac: 'LBREXP', dr: 3000 } },
            database: { legs },
            downstream: { labour },
          };
        } finally {
          await ctx.rows(
            `UPDATE "BOOK_DATA" SET "ITM_TYPE"=nullif($2,'') WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
            itemType,
          );
          await setLabourSetting(before === 'N' ? 'N' : 'Y');
        }
      },
    ),

    C(
      'print.date-with-year',
      'T16',
      'output',
      'G36 (D19): the printed purchase bill and the recent list show the voucher date as dd/MM/yyyy, with its year',
      async (ctx) => {
        const { page } = await ctx.session();
        const vchNo = await createOne(ctx, page);
        const [bill] = await ctx.rows(
          `SELECT to_char("VCH_DATE",'DD/MM/YYYY') shown FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const documentRequest = page
          .context()
          .waitForEvent('request', (r) => /\/api\/purchases\/invoice\?/.test(r.url()), {
            timeout: 15_000,
          });
        const [popup] = await Promise.all([page.waitForEvent('popup'), openPurchaseBill(page)]);
        const url = new URL((await documentRequest).url());
        url.searchParams.set('format', 'html');
        const html = await (await page.request.get(url.toString())).text();
        await popup.close();
        assert.ok(html.includes(bill.shown), `the purchase bill shows ${bill.shown}`);
        await page.getByRole('button', { name: '▸ Recent vouchers', exact: true }).click();
        const row = page.locator('table.grid tr', { hasText: vchNo }).last();
        await row.waitFor();
        const listed = (await row.locator('td').nth(1).innerText()).trim();
        assert.equal(listed, bill.shown, 'the recent list shows dd/MM/yyyy');
        return {
          observation: `purchase bill and recent list show ${listed}`,
          expected: bill.shown,
          output: Buffer.from(html),
        };
      },
    ),

    C(
      'keyboard.alt-s-saves',
      'T17',
      'mutation',
      'TR_PURC &Save mnemonic: Alt+S saves',
      async (ctx) => {
        const { page } = await ctx.session();
        const before = await counts(ctx);
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await cell(page, 0, COL.rate).press('Alt+s');
        await page.getByText('Saved — Voucher #', { exact: false }).waitFor({ timeout: 5000 });
        const after = await counts(ctx);
        assert.equal(after.pr - before.pr, 1);
        return {
          observation: 'Alt+S saved',
          expected: 'save',
          database: { before, after },
          downstream: { created: 1 },
        };
      },
      {
        expected: { keyboard: 'Alt+S', created: 1 },
        observe: async (ctx) => ({ counts: await counts(ctx) }),
      },
    ),

    C(
      'journey.stock-and-register',
      'T18',
      'mutation',
      'J02: the purchase raises item stock and appears in the purchase register and day book',
      async (ctx) => {
        const { page } = await ctx.session();
        const stockOf = async () =>
          (
            await ctx.rows(
              `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"='-' THEN -"ITM_NWT" ELSE "ITM_NWT" END),0)::float n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "IT_CODE"=$2`,
              ITEMS.gold.code,
            )
          )[0].n;
        const before = await stockOf();
        const vchNo = await createOne(ctx, page, { line: stocked(LINE_G) });
        const after = await stockOf();
        assert.equal(Math.round((after - before) * 1000) / 1000, 20);
        const reg = await registerRow(page, vchNo);
        await page.goto('/reports/day-book');
        await page.getByRole('button', { name: 'Run', exact: true }).click();
        const day = await page.locator('table.grid').first().innerText();
        assert.match(day, new RegExp(vchNo));
        return {
          observation: `stock ${before} → ${after}; register and day book show ${vchNo}`,
          expected: { stockDelta: 20 },
          database: { before, after },
          downstream: { register: reg, dayBook: true },
        };
      },
    ),

    C(
      'rollback.stock-write-fault',
      'T14',
      'refusal',
      'A fault on the stock write, after the header, lines and ledger are written, rolls the whole purchase back: no PR_DATA, PR_DETL, AC_DATA or MAIN_STOCK rows',
      async (ctx) => {
        const { page } = await ctx.session();
        await ctx.owner.$executeRawUnsafe(
          `CREATE OR REPLACE FUNCTION e2e_purchase_fault() RETURNS trigger LANGUAGE plpgsql AS $f$
           BEGIN
             IF NEW."CO_BOOK" = '${BOOK}' AND NEW."ITM_NWT" = 7.777 THEN RAISE EXCEPTION 'e2e purchase fault'; END IF;
             RETURN NEW;
           END $f$`,
        );
        await ctx.owner.$executeRawUnsafe(
          `CREATE TRIGGER e2e_purchase_fault BEFORE INSERT ON "MAIN_STOCK" FOR EACH ROW EXECUTE FUNCTION e2e_purchase_fault()`,
        );
        try {
          const before = await counts(ctx);
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, stocked({ ...LINE_G, gross: '8', net: '7.777' }));
          const response = await save(page);
          assert.ok(response.status() >= 400, `the save failed: ${response.status()}`);
          assert.deepEqual(await counts(ctx), before);
          return {
            observation: `the save answered ${response.status()}; the counts are unchanged`,
            expected: 'no purchase rows',
            database: { before, after: await counts(ctx) },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DROP TRIGGER IF EXISTS e2e_purchase_fault ON "MAIN_STOCK"`,
          );
          await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS e2e_purchase_fault()`);
        }
      },
    ),
    C(
      'config.amount-type-gross',
      'T15',
      'mutation',
      'PR_AMT_TYPE=G (MS_OPNCOMP.cs:881-888): the purchase metal amount is priced on the gross weight, not the fine weight; the setting is switched for this case and restored',
      async (ctx) => {
        const { page } = await ctx.session();
        const [{ n: hadRow }] = await ctx.rows(
          `SELECT count(*)::int n FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const [{ v: previous } = { v: null }] = await ctx.rows(
          `SELECT "PR_AMT_TYPE" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
        );
        if (hadRow)
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "PR_AMT_TYPE"='G' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            'feature-e2e',
          );
        else
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","PR_AMT_TYPE") VALUES ($1,'01','G')`,
            'feature-e2e',
          );
        try {
          const vchNo = await createOne(ctx, page);
          const [row] = await lines(ctx, vchNo);
          // gross 20.5 x rate 6050 = 124,025.00 (fine-priced: 18.32 x 6050 = 110,836.00); labour 20 x 150 = 3,000.00
          assert.equal(row.amt, 124025, `metal amount on gross: ${row.amt}`);
          assert.equal(row.lbr, 3000);
          assert.equal(row.net, 127025);
          const led = await ledger(ctx, vchNo);
          assert.ok(balanced(led), 'the ledger legs balance');
          return {
            observation: `PR_AMT_TYPE=G priced ${row.amt} (fine-priced would be ${EXPECT_G.metal})`,
            expected: { metal: 124025, net: 127025 },
            database: { line: row, ledger: led },
            downstream: { ledgerBalanced: true },
          };
        } finally {
          if (hadRow)
            await ctx.owner.$executeRawUnsafe(
              `UPDATE "CO_SET" SET "PR_AMT_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              'feature-e2e',
              previous,
            );
          else
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              'feature-e2e',
            );
        }
      },
    ),
    // ---- WP-28 (N244 / G256): hallmark receive branch, lossless reopen, family-filtered books ----
    C(
      'entry.setting-y-opens-hallmark-grid',
      'T01',
      'read-only',
      'D1: Purchase opens TR_PURC_HM when PURC_WITH_HMTAX is Y (MDI_FORM.cs:7866-7871); HmAmt col 39, Color col 7',
      async (ctx) =>
        withHallmarkTax(ctx, async () => {
          const { page } = await ctx.session();
          await page.goto('/txn/purchase');
          await page.getByRole('heading', { name: /^Hallmark Purchase/ }).waitFor();
          const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
          for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++)
            await page.waitForTimeout(100);
          const offered = (await book.locator('option').allTextContents()).filter((t) =>
            t.includes('—'),
          );
          assert.deepEqual(offered, ['PR — Purchase'], 'Purchase lists PURCHASE books only (D8)');
          await page.getByTestId('purchase-hm-grid-mode').click();
          const heads = await page.locator('table.grid thead th').allTextContents();
          assert.ok(heads.includes('HmAmt') && heads.includes('Color'), heads.join('|'));
          assert.ok(!heads.includes('TagRate'), 'no tag band on a PURCHASE book (D5)');
          // TR_PURC_HM.cs:4789: TagNo (column 3) has width 0 on a PURCHASE book; it shows only on TAG PURCHASE (:4699-4703).
          assert.ok(!heads.includes('Tag'), `no Tag column on a PURCHASE book: ${heads.join('|')}`);
          assert.equal(await page.getByLabel('Tag 1', { exact: true }).count(), 0);
          await ctx.shot(page, 'hallmark-layout');
          return {
            observation: `books ${JSON.stringify(offered)}; columns include HmAmt, Color; no tag band, no Tag column`,
            expected: { layout: 'TR_PURC_HM', books: ['PR — Purchase'] },
          };
        }),
    ),
    C(
      'b243.no-hallmark-boxes-without-hm-tax',
      'T02',
      'mutation',
      'B243: with PURC_WITH_HMTAX N Purchase is TR_PURC (MDI_FORM.cs:7866-7890), which has no Hallmark Amt / Hallmark GST % / Hallmark A/c (HM_* written only by TR_PURC_HM.cs:7853-7856): the boxes are absent, a request carrying a hallmark amount is refused, the saved voucher has HM_AMT 0 and no HMEXP leg (Ac_Ledr.cs:440, :442)',
      async (ctx) => {
        const [setting] = await ctx.rows(
          `SELECT coalesce(nullif(btrim("PURC_WITH_HMTAX"::text),''),'N') v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        assert.notEqual(setting?.v, 'Y', 'the feature company buys without hallmark tax');
        const { page } = await ctx.session();
        await openPurchase(page);
        await page.getByText('More header fields', { exact: true }).click();
        const labels = await page.locator('.field label').allTextContents();
        const hallmark = labels.filter((l) => /hallmark/i.test(l));
        assert.deepEqual(hallmark, [], `no hallmark box on TR_PURC: ${hallmark.join('|')}`);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        // The server refuses a hallmark amount on this layout too (an older screen or another client).
        await page.route('**/api/purchases', (route) => {
          const req = route.request();
          if (req.method() !== 'POST') return route.continue();
          return route.continue({
            postData: JSON.stringify({ ...req.postDataJSON(), hmAmount: 100 }),
          });
        });
        const refused = await save(page);
        await page.unroute('**/api/purchases');
        assert.equal(refused.status(), 400, await refused.text());
        assert.match(await refused.text(), /without hallmark tax/);
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "HM_AMT"::float hm,"HM_TAX_AMT"::float hmtax,coalesce(btrim("HM_TAX_CODE"::text),'') code
             FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(h, { hm: 0, hmtax: 0, code: '' });
        const g = await ledger(ctx, vchNo);
        assert.equal(
          g.filter((r) => ['HMEXP', 'HMCHRG'].includes(r.ac)).length,
          0,
          JSON.stringify(g),
        );
        assert(balanced(g));
        await ctx.shot(page, 'b243-no-hallmark-boxes');
        return {
          observation: `no hallmark box; hallmark request ${refused.status()}; voucher ${vchNo} HM_AMT ${h.hm}, no HMEXP leg`,
          expected: { boxes: [], refused: 400, hmAmt: 0, hmExpLegs: 0 },
          database: { header: h, ledger: g },
          downstream: { balanced: true },
        };
      },
    ),
    C(
      'entry.tag-wise-purc-opens-tag-books',
      'T01',
      'read-only',
      'D1/D8: Tag Wise Purc opens TR_PURC_HM on TAG PURCHASE books with the tag band (MDI_FORM.cs:8540-8544)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.goto('/txn/tag-wise-purc');
        await page.getByRole('heading', { name: /^Hallmark Purchase/ }).waitFor();
        const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
        for (let i = 0; i < 50 && !(await book.inputValue()); i++) await page.waitForTimeout(100);
        const offered = (await book.locator('option').allTextContents()).filter((t) =>
          t.includes('—'),
        );
        assert.deepEqual(offered, ['TPR — Hallmark Purchase']);
        const heads = await page.locator('table.grid thead th').allTextContents();
        for (const caption of ['Tag', 'HmId2', 'HmWt2', 'TgNwt', 'TagRate', 'TagItAmt', 'Margin%'])
          assert.ok(heads.includes(caption), `${caption} in ${heads.join('|')}`);
        return {
          observation: `books ${JSON.stringify(offered)}; tag band shown`,
          expected: { books: ['TPR — Hallmark Purchase'] },
        };
      },
    ),
    C(
      'lookup.books-family-list-server-side',
      'T04',
      'read-only',
      'D7: /context/books?family= filters MAIN_BOOK on the server (DC_Main.cs:1503)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.goto('/txn/purchase');
        const list = (family) =>
          page.evaluate(async (f) => {
            const r = await fetch(`/api/context/books?family=${f}`, { credentials: 'include' });
            return (await r.json()).map((b) => b.CO_BOOK);
          }, family);
        const purchase = await list('purchase');
        const tag = await list('tag-purchase');
        assert.deepEqual(purchase, ['PR']);
        assert.deepEqual(tag, ['TPR']);
        return {
          observation: `purchase ${JSON.stringify(purchase)}, tag-purchase ${JSON.stringify(tag)}`,
          expected: { purchase: ['PR'], tag: ['TPR'] },
        };
      },
    ),
    C(
      'reopen.hm-lossless-unchanged-save',
      'T08',
      'mutation',
      'D6: an earlier-month hallmark voucher with typed amount and HmAmt survives Load + Update byte for byte',
      async (ctx) =>
        withHallmarkTax(ctx, async () => {
          const { page } = await ctx.session();
          await page.goto('/txn/purchase');
          await page.getByRole('heading', { name: /^Hallmark Purchase/ }).waitFor();
          const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
          for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++)
            await page.waitForTimeout(100);
          const year = fiscalYearStart();
          const earlier = `${year}-04-15`;
          await page.getByLabel('Vch Date', { exact: true }).fill(earlier);
          await pickSupplier(page, PARTIES.local.code);
          const hmCell = (row, n) =>
            page
              .locator('table.grid tbody tr')
              .nth(row)
              .locator(`td:nth-child(${n}) input`)
              .first();
          await hmCell(0, 1).fill(LINE_G.item);
          await hmCell(0, 1).press('Escape');
          for (const [n, v] of [
            [3, LINE_G.pcs],
            [4, LINE_G.gross],
            [5, LINE_G.net],
            [6, LINE_G.touch],
            [7, LINE_G.rate],
            [8, LINE_G.making],
          ])
            await hmCell(0, n).fill(v);
          await page.getByTestId('purchase-hm-grid-mode').click();
          // The stone sub-grid below also labels its cells "ItAmt row 1"; the item grid is the first grid table.
          const itemGrid = page.locator('table.grid').first();
          await itemGrid.getByLabel('ItAmt row 1', { exact: true }).fill('110800');
          await itemGrid.getByLabel('HmAmt row 1', { exact: true }).fill('36.5');
          await itemGrid.getByLabel('Color row 1', { exact: true }).fill('RED');
          await page.getByLabel('HM Tax Code', { exact: true }).fill('18');
          await page.getByLabel('HM Tax %', { exact: true }).fill('18');
          const created = await save(page, 'Save Hallmark Purchase');
          assert.equal(created.status(), 201, await created.text());
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const dump = async () => {
            const out = {};
            for (const table of [
              'PR_DATA',
              'PR_DETL',
              'AC_DATA',
              'TAX_DATA',
              'MAIN_STOCK',
              'ROJ_MEL_DATA',
            ])
              out[table] = (
                await ctx.rows(
                  `SELECT (to_jsonb(t) - 'row_id')::text r FROM "${table}" t
                    WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 1`,
                  BOOK,
                  vchNo,
                )
              ).map((x) => x.r);
            return out;
          };
          const before = await dump();
          const [h] = await ctx.rows(
            `SELECT "VCH_DATE"::text d,"HM_AMT"::float hm,"HM_TAX_CODE" c FROM "PR_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            BOOK,
            vchNo,
          );
          // Math.Round(36.50, 0) = 36 (half to even), TR_PURC_HM.cs:9995.
          assert.deepEqual([h.d.slice(0, 10), h.hm, h.c], [earlier, 36, '18']);
          // G48: the hallmark charge is debited to HMEXP, the desktop's 00096 HALLMARK EXP A/C (Ac_Ledr.cs:440
          // `'00096',A.AC_CODE,0,HM_AMT`), never to HMCHRG, the sale's hallmark income (Ac_Ledr.cs:107).
          const hmLegs = await ctx.rows(
            `SELECT "AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr FROM "AC_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "AC_CODE" IN ('HMEXP','HMCHRG')`,
            BOOK,
            vchNo,
          );
          assert.deepEqual(hmLegs, [{ ac: 'HMEXP', ld: PARTIES.local.code, dr: 36 }]);
          await page.getByRole('button', { name: 'New', exact: true }).click();
          await fillVoucherNo(page, vchNo);
          await page.getByRole('button', { name: 'Load', exact: true }).click();
          await page
            .getByTestId('purchase-hm-loaded')
            .filter({ hasText: `Loaded #${vchNo}` })
            .waitFor();
          const updated = await save(page, 'Update Hallmark Purchase');
          assert.equal(updated.status(), 200, await updated.text());
          const after = await dump();
          assert.deepEqual(after, before, 'every stored row is identical after an unchanged save');
          return {
            observation: `voucher ${vchNo} dated ${earlier}: ${Object.values(before).flat().length} rows identical after Load + Update`,
            expected: { date: earlier, hmAmt: 36, differences: 0 },
            database: { before, after },
            downstream: { ledgerRows: before.AC_DATA.length, stockRows: before.MAIN_STOCK.length },
          };
        }),
    ),
    C(
      'hm.rate-unfix-no-hallmark-charge-leg',
      'T08',
      'mutation',
      "G116: a Hallmark Purchase carrying RATE_UNFIX Y (desktop data; the Lite screen hides the box), reopened and saved, posts no Dr HMEXP leg (Ac_Ledr.cs:440 `AND A.RATE_UNFIX <> 'Y'`); the hallmark GST stays (:406); the reopened voucher keeps the flag (TR_PURC_HM.cs:7352-7359)",
      async (ctx) =>
        withHallmarkTax(ctx, async () => {
          const { page } = await ctx.session();
          await page.goto('/txn/purchase');
          await page.getByRole('heading', { name: /^Hallmark Purchase/ }).waitFor();
          const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
          for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++)
            await page.waitForTimeout(100);
          await pickSupplier(page, PARTIES.local.code);
          const hmCell = (row, n) =>
            page
              .locator('table.grid tbody tr')
              .nth(row)
              .locator(`td:nth-child(${n}) input`)
              .first();
          await hmCell(0, 1).fill(LINE_G.item);
          await hmCell(0, 1).press('Escape');
          for (const [n, v] of [
            [3, LINE_G.pcs],
            [4, LINE_G.gross],
            [5, LINE_G.net],
            [6, LINE_G.touch],
            [7, LINE_G.rate],
            [8, LINE_G.making],
          ])
            await hmCell(0, n).fill(v);
          await page.getByTestId('purchase-hm-grid-mode').click();
          const itemGrid = page.locator('table.grid').first();
          await itemGrid.getByLabel('HmAmt row 1', { exact: true }).fill('50');
          await page.getByLabel('HM Tax Code', { exact: true }).fill('18');
          await page.getByLabel('HM Tax %', { exact: true }).fill('18');
          const created = await save(page, 'Save Hallmark Purchase');
          assert.equal(created.status(), 201, await created.text());
          const vchNo = String((await created.json()).vchNo).padStart(5, '0');
          const party = PARTIES.local.code;
          const ledger = () =>
            ctx.rows(
              `SELECT "AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
                WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY row_id`,
              BOOK,
              vchNo,
            );
          const chargeLegs = (rows) =>
            rows.filter(
              (r) => ['HMEXP', 'HMCHRG'].includes(r.ac) || ['HMEXP', 'HMCHRG'].includes(r.ld),
            );
          // Rate fixed: leg 16 Dr HMEXP 50 (Ac_Ledr.cs:440); the supplier's 50 + 9 is inside leg 01's TOT_AMT (:377, B255).
          assert.deepEqual(chargeLegs(await ledger()), [{ ac: 'HMEXP', ld: party, dr: 50, cr: 0 }]);
          // The Lite hallmark screen hides Rate UnFix (shown only for UAE, TR_PURC_HM.cs:3703, :6941-6944); a voucher
          // carries RATE_UNFIX 'Y' from desktop data. Reopen and save it through the screen.
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "PR_DATA" SET "RATE_UNFIX"='Y' WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            ctx.tenantId,
            BOOK,
            vchNo,
          );
          await page.getByRole('button', { name: 'New', exact: true }).click();
          await fillVoucherNo(page, vchNo);
          await page.getByRole('button', { name: 'Load', exact: true }).click();
          await page
            .getByTestId('purchase-hm-loaded')
            .filter({ hasText: `Loaded #${vchNo}` })
            .waitFor();
          const updated = await save(page, 'Update Hallmark Purchase');
          assert.equal(updated.status(), 200, await updated.text());
          const [h] = await ctx.rows(
            `SELECT "RATE_UNFIX" u,"HM_AMT"::float hm,"HM_TAX_AMT"::float t FROM "PR_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            BOOK,
            vchNo,
          );
          // HM_AMT 50, HM_TAX_AMT 50 x 18% = 9; the reopened voucher kept the flag (TR_PURC_HM.cs:7352-7359).
          assert.deepEqual(h, { u: 'Y', hm: 50, t: 9 });
          const legs = await ledger();
          assert.deepEqual(
            chargeLegs(legs),
            [],
            'no hallmark-charge leg on a rate-unfixed purchase',
          );
          // The hallmark GST stays (leg 07, :406): Dr tax 9 against the supplier, the supplier credited 9.
          assert.ok(legs.some((r) => r.ld === party && r.dr === 9 && r.cr === 0));
          assert.ok(legs.some((r) => r.ac === party && r.dr === 0 && r.cr === 9));
          return {
            observation: `voucher ${vchNo}: RATE_UNFIX Y after Load + Update, HM 50, GST 9, ${legs.length} ledger rows, none on HMEXP/HMCHRG`,
            expected: { rateUnfix: 'Y', hallmarkChargeLegs: 0, hmGst: 9 },
            database: { header: h, ledger: legs },
            downstream: { ledgerRows: legs.length },
          };
        }),
    ),
    // ── WP-T1 ───────────────────────────────────────────────────────────────────────────────────────────────────
    C(
      'wp-t1.tag-cell-and-bar-data',
      'T04',
      'mutation',
      "B39 + B06 + PUR-093: the tag grid numbers the tag, the number is not typed and no list of existing tags opens (TR_PURC.cs:8885-8898, :9302-9304); the save writes the tag and its BAR_DATA header (:13297-13329), the tag with its item's rate type (:10208, :13010)",
      async (ctx) => {
        const { page } = await ctx.session();
        // Ten gram: the tag must not say P, per piece, to the form that sells it.
        const itemRateType = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "ITEM_MAST" SET "RATE_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$3`,
            ctx.tenantId,
            value,
            LINE_G.item,
          );
        const [own] = await ctx.rows(
          `SELECT "RATE_TYPE" rt FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          LINE_G.item,
        );
        await itemRateType('1');
        let tagNo;
        let offered;
        let response;
        try {
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          tagNo = await withTagProduct(ctx, LINE_G.item, () => tagPurchaseLine(page, 0, LINE_G));
          const box = page.getByLabel('Tag TagNo row 1', { exact: true });
          assert.equal(await box.evaluate((el) => el.readOnly), true, 'the number is not typed');
          await box.press('Enter');
          await page.waitForTimeout(600);
          offered = await page.locator('[data-lookup-open]').count();
          assert.equal(offered, 0, 'the tag cell lists no existing tags');
          assert.equal(
            await cell(page, 0, COL.item).inputValue(),
            LINE_G.item,
            'the line item is kept',
          );
          response = await save(page);
        } finally {
          await itemRateType(own.rt);
        }
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const bar = await ctx.rows(
          `SELECT "STK_IT_CODE"::text stk,"DATA_TRFR"::text trfr,btrim("MAIN_USER"::text) mu FROM "BAR_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const tags = await ctx.rows(
          `SELECT btrim("TAG_NO"::text) tag,btrim("RATE_TYPE"::text) rt FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(bar, [{ stk: '', trfr: 'N', mu: USERS.admin.user }]);
        assert.deepEqual(tags, [{ tag: tagNo, rt: '1' }]);
        return {
          observation: `tag cell offered ${offered} rows; voucher ${vchNo} tag ${tagNo}, BAR_DATA ${JSON.stringify(bar)}`,
          expected: { offered: 0, barData: 1, tag: tagNo },
          database: { bar, tags },
          downstream: { tagCreated: tagNo },
        };
      },
    ),

    C(
      'wp-t1.employee-narration-request-delete',
      'T03',
      'mutation',
      'G01 + U14 + U13: the Employee and Narration boxes save to PR_DATA (TR_PURC.cs:12083-12087, :14845-14870); F1 on the date of an opened voucher opens the User Request (:14448-14455); Delete asks "Are You Sure To Delete This Voucher now?" and reports "Delete Success." (:13859, :13897)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await page.getByLabel('Narration', { exact: true }).fill('WPT1 PURCHASE NOTE');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const [h] = await ctx.rows(
          `SELECT "VCH_DESC"::text descr FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(h, { descr: 'WPT1 PURCHASE NOTE' });
        await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
        await loadVoucher(page, vchNo);
        assert.equal(
          await page.getByLabel('Narration', { exact: true }).inputValue(),
          'WPT1 PURCHASE NOTE',
        );
        const date = page.getByLabel('Date', { exact: true }).first();
        await date.focus();
        await date.press('F1');
        const request = page.getByRole('dialog', { name: 'User Request', exact: true });
        // D33: User Request is an Enterprise form (MDI_FORM.cs:11249-11254), so a Lite tenant gets no dialog.
        const lite = process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() === 'L';
        let shown = [];
        if (lite) {
          await page.waitForTimeout(500);
          assert.equal(await request.count(), 0, 'no user request in the Lite edition');
        } else {
          await request.waitFor();
          shown = await request
            .locator('input[readonly]')
            .evaluateAll((els) => els.map((e) => e.value));
          assert.deepEqual(shown, [BOOK, vchNo, PARTIES.local.code]);
          await request.getByRole('button', { name: 'Close', exact: true }).click();
        }
        const questions = [];
        page.on('dialog', (dialog) => questions.push(dialog.message()));
        const [removed] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/purchases\//.test(r.url()),
          ),
          page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
        ]);
        assert.equal(removed.status(), 200, await removed.text());
        await page.getByTestId('purchase-delete-done').getByText('Delete Success.').waitFor();
        assert.deepEqual(questions, ['Are You Sure To Delete This Voucher now?']);
        return {
          observation: `voucher ${vchNo} narration stored; user request showed ${JSON.stringify(shown)}; delete asked ${JSON.stringify(questions)}`,
          expected: {
            narration: 'WPT1 PURCHASE NOTE',
            request:
              process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() === 'L'
                ? []
                : [BOOK, vchNo, PARTIES.local.code],
            question: 'Are You Sure To Delete This Voucher now?',
          },
          database: { header: h },
          downstream: { deleted: true },
        };
      },
    ),
    C(
      'wp-t1.hallmark-layout-employee-tag-delete',
      'T03',
      'mutation',
      'G01 + B39 + U13 on the TR_PURC_HM layout (PURC_WITH_HMTAX Y): EMP_CODE_MANDATORY Y refuses a blank Employee with the desktop text and saves EMP_CODE once typed (TR_PURC_HM.cs:7897); a PURCHASE book has no Tag cell at all (TagNo width 0, TR_PURC_HM.cs:4789; no TAG_NO written, :8023-8028); Delete asks "Are You Sure To Delete This Voucher now?" and reports "Delete Success."',
      async (ctx) =>
        withHallmarkTax(ctx, async () => {
          const setMandatory = (v) =>
            ctx.owner.$executeRawUnsafe(
              `UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              ctx.tenantId,
              v,
            );
          const [prior] = await ctx.rows(
            `SELECT "EMP_CODE_MANDATORY" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          );
          const [emp] = await ctx.rows(
            `SELECT btrim("EMP_CODE"::text) c FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "EMP_CODE" LIMIT 1`,
          );
          assert(emp, 'the company has an employee');
          await setMandatory('Y');
          try {
            const { page } = await ctx.session();
            await page.goto('/txn/purchase');
            await page.getByRole('heading', { name: /^Hallmark Purchase/ }).waitFor();
            const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
            for (let i = 0; i < 50 && (await book.inputValue()) !== BOOK; i++)
              await page.waitForTimeout(100);
            await pickSupplier(page, PARTIES.local.code);
            const hmCell = (row, n) =>
              page
                .locator('table.grid tbody tr')
                .nth(row)
                .locator(`td:nth-child(${n}) input`)
                .first();
            await hmCell(0, 1).fill(LINE_G.item);
            await hmCell(0, 1).press('Escape');
            // B243 note: on a PURCHASE book TR_PURC_HM hides TagNo (width 0, TR_PURC_HM.cs:4789) and writes no TAG_NO
            // (:8023-8028), so the hallmark layout has no Tag cell to offer a list from.
            const offered = await page.getByLabel('Tag 1', { exact: true }).count();
            assert.equal(offered, 0, 'no Tag cell on a PURCHASE book');
            for (const [n, v] of [
              [3, LINE_G.pcs],
              [4, LINE_G.gross],
              [5, LINE_G.net],
              [6, LINE_G.touch],
              [7, LINE_G.rate],
            ])
              await hmCell(0, n).fill(v);
            const refused = await save(page, 'Save Hallmark Purchase');
            assert.equal(refused.status(), 400);
            assert.match(await refused.text(), /Please Select Employee Code and Try\.\.\.\.\.\./);
            const employee = page.getByLabel('Employee', { exact: true });
            await employee.fill(emp.c);
            await employee.press('Escape');
            const created = await save(page, 'Save Hallmark Purchase');
            assert.equal(created.status(), 201, await created.text());
            const vchNo = String((await created.json()).vchNo).padStart(5, '0');
            const [h] = await ctx.rows(
              `SELECT btrim("EMP_CODE"::text) e FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            );
            assert.equal(h.e, emp.c);
            const questions = [];
            page.on('dialog', (dialog) => questions.push(dialog.message()));
            await page.getByTestId('purchase-hm-loaded').waitFor();
            const [removed] = await Promise.all([
              page.waitForResponse(
                (r) => r.request().method() === 'DELETE' && /\/api\/purchases\//.test(r.url()),
              ),
              page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
            ]);
            assert.equal(removed.status(), 200, await removed.text());
            await page.getByText('Delete Success.', { exact: true }).waitFor();
            assert.deepEqual(questions, ['Are You Sure To Delete This Voucher now?']);
            return {
              observation: `tag list ${offered}; blank employee refused; voucher ${vchNo} saved with ${h.e}; delete asked ${JSON.stringify(questions)}`,
              expected: {
                offered: 0,
                empCode: emp.c,
                question: 'Are You Sure To Delete This Voucher now?',
              },
              database: { header: h },
              downstream: { deleted: true },
            };
          } finally {
            await setMandatory(prior?.v ?? null);
          }
        }),
    ),
    C(
      'wp-t1.line-tax-cell',
      'T04',
      'mutation',
      'U25: the line TaxPrc cell (TR_PURC.cs:6415 "TaxPrc", saved at :13143) is blank (0) unless typed; a typed 5 is stored and survives Load + Update',
      async (ctx) => {
        const { page } = await ctx.session();
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        await grid(page).getByLabel('Line Tax % row 1', { exact: true }).fill('5');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const stored = async () =>
          (
            await ctx.rows(
              `SELECT "TAX_PRC"::float p FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            )
          ).map((r) => r.p);
        assert.deepEqual(await stored(), [5]);
        // The typed % takes the tax out of the line (TR_PURC.cs:7326-7371): 113,836 / 105 x 100 = 108,415 net.
        const [h] = await header(ctx, vchNo);
        assert.equal(h.net, 108415);
        await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
        await loadVoucher(page, vchNo);
        const updated = await save(page, 'Update Purchase');
        assert.equal(updated.status(), 200, await updated.text());
        assert.deepEqual(await stored(), [5]);
        assert.equal(
          (await header(ctx, vchNo))[0].net,
          108415,
          'an unchanged update keeps the net',
        );
        return {
          observation: `voucher ${vchNo}: line TAX_PRC 5 after save and unchanged update`,
          expected: { lineTaxPct: 5 },
          database: { lineTaxPct: await stored() },
          downstream: { reopened: true },
        };
      },
    ),
    C(
      'wp-t1g.tag-grid-several-tags',
      'T04',
      'mutation',
      'G200: Esc from the item row opens the tag grid (TR_PURC MSG); leaving ItCode fills the TagNo NewTagNo gives (TR_PURC.cs:9302, :11177-11302), Enter past KrCod opens the next row with ItCode and Counter copied (CommPassAdd :9022-9090); the save writes one PR_DETL row WITH_STOCK N, a BAR_DETL and a MAIN_STOCK row (SR_NO 2, ISR_NO = the tag row) per tag (:13149-13401, Ac_Stock.cs:140-142); Load + Update keeps them',
      async (ctx) => {
        const item = ITEMS.gold.code;
        const [before] = await ctx.rows(
          `SELECT "PR_CODE" pr,"TAG_TYPE" tt FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          item,
        );
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "ITEM_MAST" SET "PR_CODE"='GL',"TAG_TYPE"='T' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ctx.tenantId,
          item,
        );
        try {
          const [{ s: last }] = await ctx.rows(
            // By the numbers in use: wp-t1.tag-cell-and-bar-data leaves a GLT1 tag whose item has no product any more, and its
            // number must not be given a second time (B364).
            `SELECT coalesce(max(substr(btrim("TAG_NO"),5)::int),0)::int s FROM "BAR_DETL" WHERE tenant_id=$1
               AND "CO_CODE"='01' AND "LC_CODE"='01' AND btrim("TAG_NO") ~ '^GLT1[0-9]{5}$'`,
          );
          // PR_CODE + TAG_TYPE + Val(location 01) + 5-digit serial (TR_PURC.cs:11296-11300).
          const tagNo = (serial) => `GLT1${String(serial).padStart(5, '0')}`;
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          await cell(page, 0, COL.othAmt).focus();
          await cell(page, 0, COL.othAmt).press('Escape');
          const tags = page.getByTestId('purchase-tag-grid');
          const tagCell = (label, row) =>
            tags.getByLabel(`Tag ${label} row ${row}`, { exact: true });
          await tagCell('ItCode', 1).waitFor();
          assert.equal(
            await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
            'Tag ItCode row 1',
            'Esc from the item row puts the cursor on the tag grid ItCode',
          );
          await tagCell('ItCode', 1).fill(item);
          await tagCell('ItCode', 1).press('Escape');
          await tagCell('TagNo', 1).focus();
          for (let i = 0; i < 50 && (await tagCell('TagNo', 1).inputValue()) === ''; i++)
            await page.waitForTimeout(100);
          assert.equal(await tagCell('TagNo', 1).inputValue(), tagNo(last + 1));
          await tagCell('Counter', 1).fill('001');
          await tagCell('Counter', 1).press('Escape');
          await tagCell('GrWt', 1).fill('10');
          await tagCell('LType', 1).fill('G');
          await tagCell('LbrRate', 1).fill('100');
          assert.equal(await tagCell('NetWt', 1).inputValue(), '10');
          assert.equal(await tagCell('LbrAmt', 1).inputValue(), '1000');
          await tagCell('KrCod', 1).focus();
          await tagCell('KrCod', 1).press('Enter');
          await tagCell('ItCode', 2).waitFor();
          // U302: the cursor goes with the new row (Row + 1, Col 2, TR_PURC.cs:10531-10549).
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Tag ItCode row 2',
          );
          assert.equal(
            await tagCell('ItCode', 2).inputValue(),
            item,
            'ItCode copied from the row above',
          );
          assert.equal(
            await tagCell('Counter', 2).inputValue(),
            '001',
            'Counter copied (COL_RPT Y)',
          );
          await tagCell('GrWt', 2).fill('5.5');
          await tagCell('TagNo', 2).focus();
          await tagCell('ItCode', 2).focus();
          await tagCell('TagNo', 2).focus();
          for (let i = 0; i < 50 && (await tagCell('TagNo', 2).inputValue()) === ''; i++)
            await page.waitForTimeout(100);
          assert.equal(await tagCell('TagNo', 2).inputValue(), tagNo(last + 2));
          // U490: 20 g bought, 10 and 5.5 g tagged, WthStk N.
          assert.equal(
            await page.getByTestId('purchase-not-in-stock').innerText(),
            '4.500 g of this purchase is not in stock',
          );
          await page.getByTestId('purchase-not-in-stock').scrollIntoViewIfNeeded();
          await ctx.shot(page, 'not-in-stock');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const written = async () => ({
            detail: await ctx.rows(
              `SELECT "TAG_NO" tag,"WITH_STOCK" ws FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            ),
            tags: await ctx.rows(
              `SELECT "SR_NO"::int sr,"TAG_NO" tag,"TBL_CODE" ctr,"ITM_GWT"::float gwt,"ITM_FINE"::float fine,
                      "LBR_AMT"::float lbr,"VCH_SRNO"::float id
                 FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
              vchNo,
            ),
            stock: await ctx.rows(
              `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"TAG_NO" tag,"ITM_GWT"::float gwt
                 FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "ISR_NO"`,
              vchNo,
            ),
          });
          const first = await written();
          assert.deepEqual(first.detail, [{ tag: '', ws: 'N' }]);
          assert.deepEqual(
            first.tags.map(({ id, ...t }) => t),
            [
              { sr: 1, tag: tagNo(last + 1), ctr: '001', gwt: 10, fine: 10, lbr: 1000 },
              { sr: 2, tag: tagNo(last + 2), ctr: '001', gwt: 5.5, fine: 5.5, lbr: 550 },
            ],
          );
          assert.deepEqual(first.stock, [
            { sr: 2, isr: 1, tag: tagNo(last + 1), gwt: 10 },
            { sr: 2, isr: 2, tag: tagNo(last + 2), gwt: 5.5 },
          ]);
          await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
          await loadVoucher(page, vchNo);
          assert.equal(await tagCell('TagNo', 2).inputValue(), tagNo(last + 2));
          // G212: the photo panel follows the tag row the cursor is on, keyed by TagNo + VCH_SRNO (TR_PURC.cs:13890-13975).
          for (const row of [2, 1]) {
            const [state] = await Promise.all([
              page.waitForResponse(
                (r) =>
                  r.url().includes('/stock/tag-image/state?') &&
                  new URL(r.url()).searchParams.get('entityKey') === tagNo(last + row),
              ),
              tagCell('GrWt', row).focus(),
            ]);
            assert.equal(state.status(), 200, await state.text());
            assert.equal(
              Number(new URL(state.url()).searchParams.get('instance')),
              first.tags[row - 1].id,
              'the photograph is read under the VCH_SRNO of the tag',
            );
          }
          const updated = await save(page, 'Update Purchase');
          assert.equal(updated.status(), 200, await updated.text());
          const again = await written();
          assert.deepEqual(again, first, 'an unchanged update keeps every tag row and id');
          return {
            observation: `voucher ${vchNo}: tags ${tagNo(last + 1)}, ${tagNo(last + 2)}; PR_DETL WITH_STOCK N; 2 stock rows SR_NO 2`,
            expected: { tags: 2, stockRows: 2, withStock: 'N' },
            database: first,
            downstream: { reopenedAndUpdated: again.tags.length === 2 },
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
      'wp-w1.with-stock-new-row-n',
      'T04',
      'mutation',
      "B260: a new purchase row shows WthStk N after ItName (NextDm TR_PURC.cs:6104, :6325-6334); an untagged line saved N writes PR_DETL WITH_STOCK N and no MAIN_STOCK row (Purc_Stk moves only 'Y', Ac_Stock.cs:140); typing Y stocks the loose line",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const saved = async (typed) => {
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          const wthStk = page.getByLabel('WthStk row 1', { exact: true });
          assert.equal(await wthStk.inputValue(), 'N', 'a new row starts N');
          // U490 (decided by the Mac, 1 Jan 2027): the weight that enters no stock is said, and no longer once Y is typed.
          const said = page.getByTestId('purchase-not-in-stock');
          assert.equal(await said.innerText(), '20.000 g of this purchase is not in stock');
          if (typed) {
            await wthStk.fill(typed);
            await said.waitFor({ state: 'detached' });
          }
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [detail] = await ctx.rows(
            `SELECT btrim("WITH_STOCK") ws FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          return { vchNo, withStock: detail?.ws, stock: await stock(ctx, vchNo) };
        };
        const untouched = await saved();
        assert.equal(untouched.withStock, 'N');
        assert.deepEqual(untouched.stock, [], 'an N line writes no MAIN_STOCK row');
        const typedY = await saved('y');
        assert.equal(typedY.withStock, 'Y');
        assert.deepEqual(typedY.stock, [{ it: LINE_G.item, sign: '+', nwt: 20 }]);
        await loadVoucher(page, untouched.vchNo);
        assert.equal(await page.getByLabel('WthStk row 1', { exact: true }).inputValue(), 'N');
        return {
          observation: `voucher ${untouched.vchNo}: WthStk N, ${untouched.stock.length} stock rows; voucher ${typedY.vchNo}: Y, ${typedY.stock.length} row`,
          expected: {
            untouched: { withStock: 'N', stockRows: 0 },
            typedY: { withStock: 'Y', stockRows: 1 },
          },
          database: { untouched, typedY },
          downstream: { reopenedShowsN: true },
        };
      },
    ),
    C(
      'wp-w1.delete-sold-tag-refused-at-once',
      'T13',
      'refusal',
      "U286: Delete of a purchase whose tag is in a sale refuses at once with 'You Cant Delete This Voucher Because  Tag Use in Sales Transection....' and no Yes/No (NextDm TR_PURC.cs:13434-13442 runs before the confirm at :13450); nothing is deleted",
      async (ctx) => {
        const item = ITEMS.gold.code;
        const [before] = await ctx.rows(
          `SELECT "PR_CODE" pr,"TAG_TYPE" tt FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          item,
        );
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "ITEM_MAST" SET "PR_CODE"='GL',"TAG_TYPE"='T' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE"=$2`,
          ctx.tenantId,
          item,
        );
        let soldTag = null;
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openPurchase(page);
          await pickSupplier(page, PARTIES.local.code);
          await fillLine(page, 0, LINE_G);
          await cell(page, 0, COL.othAmt).focus();
          await cell(page, 0, COL.othAmt).press('Escape');
          const tags = page.getByTestId('purchase-tag-grid');
          const tagCell = (label, row) =>
            tags.getByLabel(`Tag ${label} row ${row}`, { exact: true });
          await tagCell('ItCode', 1).waitFor();
          await tagCell('ItCode', 1).fill(item);
          await tagCell('ItCode', 1).press('Escape');
          await tagCell('TagNo', 1).focus();
          for (let i = 0; i < 50 && (await tagCell('TagNo', 1).inputValue()) === ''; i++)
            await page.waitForTimeout(100);
          await tagCell('Counter', 1).fill('001');
          await tagCell('Counter', 1).press('Escape');
          await tagCell('GrWt', 1).fill('10');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [tag] = await ctx.rows(
            `SELECT btrim("TAG_NO") tag,"VCH_SRNO" srno,btrim("LC_CODE") lc,btrim("CO_YEAR") yr FROM "BAR_DETL"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.ok(tag?.tag, 'the purchase wrote its tag');
          // The tag's sale: a MAIN_STOCK '-' row of another voucher (TR_PURC.cs:13434 reads ITM_SIGN '-').
          soldTag = tag.tag;
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
                "IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
             SELECT $1::text,'01',$2::text,$3::text,'U86',$4::text,1,1,"VCH_DATE",$5::text,$6::text,$7::numeric,'-',1,10,10
               FROM "PR_DATA" WHERE tenant_id=$1::text AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$4::text`,
            ctx.tenantId,
            tag.lc,
            tag.yr,
            vchNo,
            item,
            tag.tag,
            tag.srno,
          );
          await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
          await loadVoucher(page, vchNo);
          const questions = [];
          page.removeAllListeners('dialog');
          page.on('dialog', (dialog) => {
            questions.push(dialog.message());
            void dialog.dismiss();
          });
          const deletes = [];
          page.on('request', (r) => {
            if (r.method() === 'DELETE' && /\/api\/purchases\//.test(r.url()))
              deletes.push(r.url());
          });
          await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
          await page
            .locator('.msg.err')
            .filter({
              hasText:
                /^You Cant Delete This Voucher Because\s+Tag Use in Sales Transection\.\.\.\.$/,
            })
            .waitFor();
          const text = await page
            .locator('.msg.err')
            .first()
            .evaluate((el) => el.textContent);
          assert.equal(
            text,
            'You Cant Delete This Voucher Because  Tag Use in Sales Transection....',
          );
          assert.deepEqual(questions, [], 'no Yes/No before the refusal');
          assert.deepEqual(deletes, [], 'nothing is sent');
          assert.equal((await header(ctx, vchNo)).length, 1, 'the voucher stays');
          return {
            observation: `voucher ${vchNo} (tag ${tag.tag} sold): refused at once, no dialog, no DELETE`,
            expected: { dialogs: [], refusal: text },
            database: { kept: true },
          };
        } finally {
          if (soldTag)
            await ctx.owner.$executeRawUnsafe(
              `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='U86' AND "TAG_NO"=$2`,
              ctx.tenantId,
              soldTag,
            );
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
      'wp-t1.one-save-operator-captions',
      'T16',
      'read-only',
      'U102 + U31: the Purchase screen has one Save, in the bottom bar (Alt+S, TR_PURC.cs BtnSave), and shows no developer wording (form names, column counts, "desktop fields")',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPurchase(page);
        const saves = await page
          .getByRole('button', { name: /^(Save|Update)( Purchase)?$/ })
          .count();
        assert.equal(saves, 1, 'one Save button');
        const text = await page.locator('main').innerText();
        for (const dev of [
          'TR_PURC',
          'MSG_IDTL',
          'MSG_PR_IDTL',
          'more columns',
          'desktop fields',
          'Desktop header',
        ])
          assert.ok(!text.includes(dev), `no "${dev}" on the screen`);
        return {
          observation: `save buttons ${saves}; no developer wording`,
          expected: { saves: 1 },
        };
      },
    ),
    C(
      'desk.total-cell-click-and-type',
      'T17',
      'read-only',
      'TR_PURC.cs:14636-14652: Tax Amt is typed over in the totals; a mouse click on it selects the old figure, so the keys that follow replace it, and a second click only places the cursor',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
        const tax = page.getByTestId('purchase-total-tax');
        const shows = (want) =>
          page.waitForFunction(
            (text) => document.querySelector('[data-testid="purchase-total-tax"]')?.value === text,
            want,
          );
        const selected = () => tax.evaluate((el) => el.selectionEnd - el.selectionStart);
        await shows('3,415.08');
        await tax.click();
        const plain = await tax.inputValue();
        assert.equal(await selected(), plain.length, 'the click selects the whole figure');
        await page.keyboard.type('3415');
        assert.equal(await tax.inputValue(), '3415', 'the keys replace the old figure');
        await tax.click();
        assert.equal(await selected(), 0, 'a second click places the cursor');
        await page.getByLabel('Disc Amt', { exact: true }).focus();
        await shows('3,415.00');
        return {
          observation: `Tax Amt ${plain} selected by the click, typed over with 3415, shown as 3,415.00`,
          expected: { typed: '3415', shown: '3,415.00' },
        };
      },
    ),
    ...purchaseLeftoverCases(C, purchaseInvoiceSetup),
    ...purchaseDesktopEntryCases(C, purchaseInvoiceSetup),
    ...purchaseTagOrderCases(C, purchaseInvoiceSetup),
    ...purchaseProofCases(C, purchaseInvoiceSetup),
    ...purchaseGridWalkCases(C, purchaseInvoiceSetup),
    neighbourTaxRaceCase(C, {
      id: 'b397.non-tax-book-neighbour-held',
      source:
        "B397: Up in Vch No at the book's next number clears the bill (TR_PURC.cs:14407-14432), and CLEAR_DATA proposes code 10 only on the form's own 'T' book (:12017-12058). With /vouchers/neighbour held a non-tax copy of PR is chosen; the late clear keeps its tax row blank, and PR proposes code 10 again. At 1366x768.",
      // The non-tax copy PRX makes a second purchase book, so the screen opens on the book list.
      ...{ book: BOOK, nonTax: 'PRX', type: null, taxed: '10', open: openPurchaseAmongBooks },
      taxCode: (page) => page.getByLabel('Tax code', { exact: true }).inputValue(),
    }),
    hiddenColumnCase(C, {
      ...{ grid: 'PURC_AC', table: 'PR_DETL', book: BOOK, source: 'TR_PURC.cs:6266-6290' },
      enter: async (page) => {
        await openPurchase(page);
        await pickSupplier(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_G);
      },
      open: loadVoucher,
      save,
      again: () => 'Update Purchase',
      texts: { DESIGN_NO: 'C10D' },
    }),
  ],
};
