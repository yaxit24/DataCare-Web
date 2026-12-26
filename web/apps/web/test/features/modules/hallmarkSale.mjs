import { answerOldPurchasePrint } from './oldPurchasePrint.mjs';
import { runWithoutCashLimit, withCashLimit } from './inventoryFlows.mjs';
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import {
  ISSUE_BOOK as APPROVAL_BOOK,
  approvalRows,
  createIssue as createApprovalIssue,
  isApi,
  seedApprovalTag,
} from './approvalHelpers.mjs';

/**
 * Feature: Sales → Hallmark Sale (desktop TR_SALE_HM, D14), at the desktop reference size 1366x768. WP-S5: shared bar, item-grid box and Vch Date cases run in voucher-shell.
 *
 * A hallmark sale is an SL_DATA sale on the seeded SL book (BOOK_TYPE 'T', SL_AMT_TYPE 'N', TAX_CODE blank → '10').
 * Expected values are hand calculations from the desktop source:
 * - Line GLD22 net 10.000 × 6,000 on the net basis = 60,000 (Math.Round(…, 0)); GST 3% (code 10) = 1,800.00;
 *   total 61,800.00.
 * - Os Amt (MSG2_TOTAL[16, 3], TR_SALE_HM.cs:13966): Total − UPI − Cheque − Card − Order − Old Gold − Old Silver −
 *   Scheme − Cash + Cash Paid − Kasar.
 * Synthetic fixtures only.
 */
const BOOK = 'SL';
const URD = '043';
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `hallmark-sale.${id}`,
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

const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);

/**
 * The module's own customer. The feature shards run several modules against one company, and the shared sale writer
 * applies the party's cumulative cash limit (CO_SET.CASH_LIMIT; TR_SALE.cs:14978-14988): the earlier
 * modules' cash on the catalogue party would refuse these bills. Same group and GST type as the catalogue party.
 */
const HM_PARTY = { code: 'E2EHMS', name: 'E2E HALLMARK CUSTOMER' };
async function ensureParty(ctx, party = HM_PARTY) {
  await exec(
    ctx,
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE","AC_PANNO")
     SELECT $1::text,'01','01',$2::text,$3::text,'10','L','HMSPA1234Q'
      WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "AC_CODE"=$2::text)`,
    party.code,
    party.name,
  );
  return party;
}
const label = (page, name) => page.getByLabel(name, { exact: true });

async function openHallmark(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/txn/hallmark-sale');
  await page.getByRole('heading', { name: /^Hallmark Sale/ }).waitFor();
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true });
  for (let i = 0; i < 50 && (await book.locator('option').count()) < 2; i++)
    await page.waitForTimeout(100);
  await book.selectOption(BOOK);
  // The book's opening tax (GET /sales/taxes): code 10, GST 3%.
  const tax = label(page, 'Tax');
  for (let i = 0; i < 50 && (await tax.inputValue()) !== '10'; i++) await page.waitForTimeout(100);
  assert.equal(await tax.inputValue(), '10', 'a new bill opens with the book tax code 10');
  return page;
}

async function pickCode(box, code) {
  await box.fill(code);
  await box.press('Enter');
}

/** The grid row's inputs: 0 item, 1 tag, 2 HUID, 3 pcs, 4 gross, 5 net, 6 touch, 7 rate, 8 making/g. */
const itemCell = (page, column, row = 0) =>
  page.getByTestId('hallmark-items').locator('tbody tr').nth(row).locator('input').nth(column);

async function fillLine(page, line) {
  await itemCell(page, 0).fill(line.item);
  await itemCell(page, 0).press('Escape');
  for (const [column, value] of [
    [2, line.huid],
    [3, line.pcs],
    [4, line.gross],
    [5, line.net],
    [6, line.touch],
    [7, line.rate],
  ])
    if (value !== undefined) await itemCell(page, column).fill(value);
}

const LINE = {
  item: ITEMS.gold.code,
  huid: 'HMT001',
  pcs: '1',
  gross: '10.25',
  net: '10',
  touch: '91.6',
  rate: '6000',
};

async function newBill(ctx, user, party = HM_PARTY.code) {
  if (party === HM_PARTY.code) await ensureParty(ctx);
  const { page } = await ctx.session(user);
  await openHallmark(page);
  await pickCode(page.getByPlaceholder('search accounts… (F1)').first(), party);
  await fillLine(page, LINE);
  return page;
}

async function save(page, name = 'Save Hallmark Sale') {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        /\/api\/sales(\/[0-9]+)?$/.test(new URL(r.url()).pathname) &&
        ['POST', 'PUT'].includes(r.request().method()),
    ),
    page.getByRole('button', { name, exact: true }).click(),
  ]);
  return response;
}

const money = async (page, testId) =>
  Number((await page.getByTestId(testId).innerText()).replace(/,/g, ''));

const header = async (ctx, vchNo) =>
  (
    await ctx.rows(
      `SELECT "TAX_CODE" tax_code,"TOT_AMT"::float tot,"CHQ_AMT"::float chq,"BANK_AC" bank,"CHQ_NO" chq_no,
              "BANK_NAME" bank_name,"CARD_AMT"::float card,"CARD_AC" card_ac,"UPI_AMT"::float upi,
              "CASH_AMT"::float cash,"SCHM_AC" schm_ac,"SCHM_AMT"::float schm,"KASAR_AMT"::float kasar,"BILL_OS"::float os,"OLD_GL_AMT"::float old_amt,
              "OLD_GL"::float old_wt,"ISU_NO" isu_no,"ISU_DBCD" isu_book
         FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
      vchNo,
    )
  )[0];
const saleCount = async (ctx) =>
  (
    await ctx.rows(
      `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
    )
  )[0].n;
const ledgerBalanced = async (ctx, vchNo) => {
  const [r] = await ctx.rows(
    `SELECT coalesce(sum("DR_AMT"),0)::float dr,coalesce(sum("CR_AMT"),0)::float cr FROM "AC_DATA"
      WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
    vchNo,
  );
  return Math.abs(r.dr - r.cr) < 0.005 && r.dr > 0;
};
const deleteSale = async (page, vchNo) => {
  const r = await page.request.get(`/api/sales/${vchNo}?coBook=${BOOK}`);
  const version = (await r.json()).version;
  const d = await page.request.delete(
    `/api/sales/${vchNo}?coBook=${BOOK}&expectedVersion=${encodeURIComponent(version)}`,
  );
  assert.equal(d.status(), 200, await d.text());
};

/** A copy of the seeded PR book as the Gold (043) or Silver (044) URD Purchase book (as salesInvoiceLinkedOld.mjs). */
async function withUrdBook(ctx, fn, metal = 'G') {
  const URD = metal === 'S' ? '044' : '043';
  for (const table of ['BOOK_DATA', 'BOOK_DETL']) {
    const cols = (
      await ctx.owner.$queryRawUnsafe(
        `SELECT column_name c FROM information_schema.columns
          WHERE table_schema='public' AND table_name=$1 AND column_name<>'row_id' ORDER BY ordinal_position`,
        table,
      )
    ).map((r) => r.c);
    const set =
      metal === 'S'
        ? { BOOK_NAME: 'Silver URD Purchase', BOOK_SNAME: 'SLURD', BOOK_TYPE: 'T', CUR_USE: 'Y' }
        : { BOOK_NAME: 'Gold URD Purchase', BOOK_SNAME: 'GLURD', BOOK_TYPE: 'T', CUR_USE: 'Y' };
    const select = cols
      .map((c) =>
        c === 'CO_BOOK' ? '$3::text' : table === 'BOOK_DATA' && c in set ? `'${set[c]}'` : `"${c}"`,
      )
      .join(',');
    await exec(
      ctx,
      `INSERT INTO "${table}"(${cols.map((c) => `"${c}"`).join(',')})
       SELECT ${select} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2::text
          AND NOT EXISTS (SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$3::text)`,
      'PR',
      URD,
    );
  }
  await exec(ctx, `UPDATE "BOOK_DATA" SET "CUR_USE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"=$2`, URD);
  try {
    return await fn();
  } finally {
    await exec(
      ctx,
      `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
      URD,
    );
  }
}

export const hallmarkSale = {
  feature: 'hallmark-sale',
  title: 'Sales → Hallmark Sale (TR_SALE_HM)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/hallmark-sale/page.tsx',
    'web/apps/web/app/(app)/txn/hallmark-sale/HallmarkSettlement.tsx',
    'web/apps/web/app/(app)/txn/hallmark-sale/HallmarkTenderGrids.tsx',
    'web/apps/web/app/(app)/txn/hallmark-sale/HallmarkItemsGrid.tsx',
    'web/apps/web/app/(app)/txn/hallmark-sale/approvalLine.ts',
    'web/apps/web/app/(app)/txn/hallmark-sale/hallmarkCharge.tsx',
    'web/apps/api/src/modules/sales/saleHallmark.ts',
    'web/apps/web/components/OrderAdvanceConfirm.tsx',
    'web/packages/core/src/hallmarkSaleForm.ts',
    'web/apps/api/src/modules/sales/hallmarkSettlementAccounts.ts',
    'web/apps/web/test/features/modules/hallmarkSale.mjs',
    'web/apps/web/test/features/modules/oldPurchasePrint.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    SL_AMT_TYPE: 'N (seedCompany)',
    TAX_CODE: 'blank → 10 (MS_OPNCOMP.cs:869-872)',
    BOOK_TYPE: 'SL = T',
  },
  cases: [
    C(
      'layout.settlement-rows-1366',
      'T01',
      'read-only',
      'TR_SALE_HM.cs:13095-13105 totals rows in order: Total, Cheque, Card, Order, Old Gold, Old Silver, Scheme, Cash, Cash Paid, Kasar, Os; nothing past the right edge at 1366x768',
      async (ctx) => {
        const { page } = await ctx.session();
        await openHallmark(page);
        const captions = await page
          .getByTestId('hallmark-settlement')
          .locator('.field > label')
          .allTextContents();
        const rows = captions.filter((c) => / Amt$/.test(c.trim()));
        const past = await page.evaluate(() => {
          const width = document.documentElement.clientWidth;
          const panel = document.querySelector('[data-testid="hallmark-settlement"]');
          return Array.from(panel?.querySelectorAll('*') ?? []).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.right > width + 1;
          }).length;
        });
        // Load and New stay clickable: no other field is painted over them.
        const covered = await page.evaluate(
          () =>
            ['Load', 'New']
              .map((name) =>
                Array.from(document.querySelectorAll('form button')).find(
                  (b) => b.textContent?.trim() === name,
                ),
              )
              .filter((b) => {
                const r = b?.getBoundingClientRect();
                if (!b || !r) return true;
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return hit !== b && !b.contains(hit);
              }).length,
        );
        assert.equal(covered, 0, 'Load and New are not covered');
        await ctx.shot(page, 'hallmark-settlement-1366');
        // A T book's old metal is the linked URD purchase: one combined row.
        const expected = [
          'Total Amt',
          'Cheque Amt',
          'Card Amt',
          'Order Amt',
          'Old Gold / Silver Amt',
          'Scheme Amt',
          'Cash Amt',
          'UPI Amt',
          'Cash Paid Amt',
          'Kasar Amt',
          'Os Amt',
        ];
        assert.deepEqual(rows, expected);
        assert.equal(past, 0);
        return {
          observation: `rows ${JSON.stringify(rows)}; past the right edge: ${past}`,
          expected: `rows ${JSON.stringify(expected)}; past the right edge: 0`,
        };
      },
    ),

    C(
      'save.no-discount-spread',
      'T02',
      'mutation',
      'U25: TR_SALE_HM.cs:11660-11683 spreads the header tax into SL_DETL.IT_TAX_AMT only; the form never writes IT_DISC_AMT (default 0, MS_UPDATE.cs:19797); Sale_Stk ITM_DISC = IT_DISC_AMT + DISC_AMT (Ac_Stock.cs:114)',
      async (ctx) => {
        // 60,000 − Discount 600 = 59,400 taxable; GST 3% = 1,782.00. One line: IT_TAX_AMT = Math.Round(60,000 x 1,782 /
        // 60,000, 2) = 1,782; IT_DISC_AMT stays 0 (the Sales Invoice would store 600); ITM_DISC = 0 + line DISC_AMT 0.
        const page = await newBill(ctx);
        await page
          .locator('.field')
          .filter({ has: page.locator('label', { hasText: /^Discount ₹$/ }) })
          .locator('input')
          .fill('600');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const lineRows = async () =>
          ctx.rows(
            `SELECT d."IT_DISC_AMT"::float disc,d."IT_TAX_AMT"::float tax,h."DISC_AMT"::float bill_disc,
                    h."TAX_AMT"::float bill_tax,m."ITM_DISC" itm_disc
               FROM "SL_DETL" d
               JOIN "SL_DATA" h ON h.tenant_id=d.tenant_id AND h."CO_BOOK"=d."CO_BOOK" AND h."VCH_NO"=d."VCH_NO"
               LEFT JOIN "MAIN_STOCK" m ON m.tenant_id=d.tenant_id AND m."CO_BOOK"=d."CO_BOOK"
                    AND m."VCH_NO"=d."VCH_NO" AND m."SR_NO"=3 AND m."ISR_NO"=d."SR_NO"
              WHERE d.tenant_id=$1 AND d."CO_BOOK"='${BOOK}' AND d."VCH_NO"=$2 ORDER BY d."SR_NO"`,
            vchNo,
          );
        const created = await lineRows();
        const expected = [{ disc: 0, tax: 1782, bill_disc: 600, bill_tax: 1782, itm_disc: '0' }];
        assert.deepEqual(created, expected);
        // Downstream: reopened and saved again on this screen, the line still has no discount share.
        await page.getByRole('button', { name: 'New', exact: true }).click();
        await label(page, 'Hallmark sale voucher').fill(vchNo);
        await page.getByRole('button', { name: 'Load', exact: true }).click();
        await page.getByText(`Editing #${vchNo}`).waitFor();
        const updated = await save(page, 'Update Hallmark Sale');
        assert.equal(updated.status(), 200, await updated.text());
        const afterEdit = await lineRows();
        assert.deepEqual(afterEdit, expected);
        await deleteSale(page, vchNo);
        return {
          observation: `voucher ${vchNo}: ${JSON.stringify(created)}; after an edit ${JSON.stringify(afterEdit)}`,
          expected,
          database: { created },
          downstream: { afterEdit },
        };
      },
    ),

    C(
      'refusal.cheque-without-bank',
      'T06',
      'refusal',
      'TR_SALE.cs:15034-15037 (TR_SALE_HM row 7): "Please Select Bank Account And Try Because Chq Rec Amt <> 0......"',
      async (ctx) => {
        const page = await newBill(ctx);
        await label(page, 'Cheque Amt').fill('5000');
        const before = await saleCount(ctx);
        const response = await save(page);
        assert.equal(response.status(), 400, await response.text());
        const text = 'Please Select Bank Account And Try Because Chq Rec Amt <> 0......';
        await page.locator('.msg.err').filter({ hasText: text }).waitFor();
        const after = await saleCount(ctx);
        assert.equal(after, before);
        return {
          observation: `400 "${text}"; SL_DATA ${before} -> ${after}`,
          expected: `400 "${text}"; nothing written`,
          database: { before, after },
        };
      },
    ),

    C(
      'refusal.cash-limit',
      'T06',
      'refusal',
      'TR_SALE.cs:14978-14988 (shared writer): cash on a party above CO_SET.CASH_LIMIT (200,000 here) refuses the save with the desktop text; the cash party 00045 is exempt',
      async (ctx) =>
        withCashLimit(ctx, 200000, async () => {
          const party = await ensureParty(ctx, { code: 'E2EHML', name: 'E2E HALLMARK CASH LIMIT' });
          const page = await newBill(ctx, undefined, party.code);
          await label(page, 'Cash Amt').fill('200001');
          const before = await saleCount(ctx);
          const response = await save(page);
          assert.equal(response.status(), 400, await response.text());
          // No earlier cash on this party: 0 + 200,001 > 200,000.
          const text =
            'Cash Recieved Limit Amount = 200000 \r\nOld Ledr Value Is 0 \r\nAnd Total Cash Amount Is 200001 You Can Not Receive More Then Cash Limit ...';
          assert.equal((await response.json()).message, text);
          await page
            .locator('.msg.err')
            .filter({ hasText: 'Cash Recieved Limit Amount = 200000' })
            .waitFor();
          const after = await saleCount(ctx);
          assert.equal(after, before);
          return {
            observation: `400 "${text.replace(/\r\n/g, ' ')}"; SL_DATA ${before} -> ${after}`,
            expected: 'the desktop cash-limit text and nothing written',
            database: { before, after },
          };
        }),
    ),
    C(
      'settlement.cheque-card-upi-kasar-saved',
      'T03',
      'mutation',
      'B17/G16: TR_SALE_HM.cs:13306-13338 account help per row, :11086-11124 SL_DATA columns, :11544-11575 UPI_DATA, :13966 Os',
      async (ctx) => {
        const page = await newBill(ctx);
        await label(page, 'Cheque Amt').fill('20000');
        await label(page, 'Chq No').fill('004512');
        await pickCode(label(page, 'Cheque Bank A/c'), PARTIES.bank.code);
        await page
          .getByTestId('hallmark-bank-name')
          .filter({ hasText: PARTIES.bank.name })
          .waitFor();
        await label(page, 'Bank Name').fill('E2E MAIN BRANCH');
        await label(page, 'Card Amt').fill('10000');
        await pickCode(label(page, 'Card A/c'), 'BANK'); // BANK A/C, group 22, is in the card help
        await page.getByTestId('hallmark-card-name').filter({ hasText: 'BANK A/C' }).waitFor();
        await page.getByRole('button', { name: '+ UPI row', exact: true }).click();
        await pickCode(label(page, 'UPI AcCode line 1'), PARTIES.bank.code);
        await label(page, 'UPI Id line 1').fill('e2e@upi');
        await label(page, 'UPI Amt line 1').fill('1000');
        await label(page, 'Scheme Amt').fill('500');
        await pickCode(label(page, 'Scheme A/c'), 'ORDADV'); // ORDER ADVANCE, group 04
        await page
          .getByTestId('hallmark-scheme-name')
          .filter({ hasText: 'ORDER ADVANCE' })
          .waitFor();
        await label(page, 'Cash Amt').fill('29500');
        await label(page, 'Kasar Amt').fill('800');
        // 61,800 − 1,000 − 20,000 − 10,000 − 500 scheme − 29,500 − 800 = 0.00
        assert.equal(await money(page, 'hallmark-total'), 61800);
        assert.equal(await money(page, 'hallmark-upi'), 1000);
        assert.equal(await money(page, 'hallmark-os'), 0);
        await ctx.shot(page, 'hallmark-settlement-filled');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const row = await header(ctx, vchNo);
        const upiRows = await ctx.rows(
          `SELECT "UPI_AC_CODE" ac,"UPI_ID" id,"UPI_AMT"::float amt FROM "UPI_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const expected = {
          tax_code: '10',
          tot: 61800,
          chq: 20000,
          bank: PARTIES.bank.code,
          chq_no: '004512',
          bank_name: 'E2E MAIN BRANCH',
          card: 10000,
          card_ac: 'BANK',
          schm_ac: 'ORDADV',
          schm: 500,
          upi: 1000,
          kasar: 800,
          os: 0,
        };
        assert.deepEqual(
          Object.fromEntries(Object.keys(expected).map((k) => [k, row[k]])),
          expected,
        );
        assert.deepEqual(upiRows, [{ ac: PARTIES.bank.code, id: 'e2e@upi', amt: 1000 }]);
        assert.ok(await ledgerBalanced(ctx, vchNo), 'the ledger balances');
        // Downstream: the reopened bill shows the same accounts and Os.
        await page.getByRole('button', { name: 'New', exact: true }).click();
        await label(page, 'Hallmark sale voucher').fill(vchNo);
        await page.getByRole('button', { name: 'Load', exact: true }).click();
        await page.getByText(`Editing #${vchNo}`).waitFor();
        const reopened = {
          bank: await label(page, 'Cheque Bank A/c').inputValue(),
          card: await label(page, 'Card A/c').inputValue(),
          upiId: await label(page, 'UPI Id line 1').inputValue(),
          os: await money(page, 'hallmark-os'),
          // TR_SALE_HM.cs:10475-10495: the stored accounts' names come back with the bill.
          names: await Promise.all(
            ['bank', 'card', 'scheme'].map(async (kind) => {
              const box = page.getByTestId(`hallmark-${kind}-name`);
              for (let i = 0; i < 50 && !(await box.innerText()).trim(); i++)
                await page.waitForTimeout(100);
              return (await box.innerText()).trim();
            }),
          ),
        };
        assert.deepEqual(reopened, {
          bank: PARTIES.bank.code,
          card: 'BANK',
          upiId: 'e2e@upi',
          os: 0,
          names: [PARTIES.bank.name, 'BANK A/C', 'ORDER ADVANCE'],
        });
        // G16: removing the last UPI row clears UPI_DATA and UPI_AMT on save (TR_SALE_HM.cs:11544-11575); the
        // 1,000 it carried is outstanding again.
        await label(page, 'UPI Id line 1').press('Control+d');
        await page.getByText('Please Save This Voucher Then Effect....').waitFor();
        for (let i = 0; i < 50 && (await money(page, 'hallmark-os')) !== 1000; i++)
          await page.waitForTimeout(100);
        assert.equal(await money(page, 'hallmark-os'), 1000);
        const cleared = await save(page, 'Update Hallmark Sale');
        assert.equal(cleared.status(), 200, await cleared.text());
        const afterClear = await header(ctx, vchNo);
        const upiLeft = await ctx.rows(
          `SELECT count(*)::int n FROM "UPI_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual([afterClear.upi, afterClear.os, upiLeft[0].n], [0, 1000, 0]);
        await deleteSale(page, vchNo);
        return {
          observation: `SL_DATA ${JSON.stringify(row)}; UPI_DATA ${JSON.stringify(upiRows)}; reopened ${JSON.stringify(reopened)}`,
          expected,
          database: { header: row, upiRows },
          downstream: { reopened, afterClear },
        };
      },
    ),

    C(
      'tax.second-master-same-rate',
      'T15',
      'mutation',
      'B113 (B100): the bill tax goes by its code (TR_SALE_HM.cs:10316-10328, :10497); a second 3% master does not make the bill ambiguous',
      async (ctx) => {
        const cols = (
          await ctx.owner.$queryRawUnsafe(
            `SELECT column_name c FROM information_schema.columns
              WHERE table_schema='public' AND table_name='TAX_MAST' AND column_name<>'row_id'
              ORDER BY ordinal_position`,
          )
        ).map((r) => r.c);
        const select = cols
          .map((c) =>
            c === 'TAX_CODE' ? `'22'` : c === 'TAX_NAME' ? `'GST 3% HALLMARK'` : `"${c}"`,
          )
          .join(',');
        await exec(
          ctx,
          `INSERT INTO "TAX_MAST"(${cols.map((c) => `"${c}"`).join(',')})
           SELECT ${select} FROM "TAX_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "TAX_CODE"='10'`,
        );
        const saved = [];
        try {
          for (const [name, code] of [
            ['GST 3% HALLMARK', '22'],
            ['GST 3%', '10'],
          ]) {
            const page = await newBill(ctx);
            if (code !== '10') await label(page, 'Tax').selectOption({ label: name });
            await label(page, 'Cash Amt').fill('61800');
            const response = await save(page);
            assert.equal(response.status(), 201, await response.text());
            assert.equal(response.request().postDataJSON().taxCode, code);
            const vchNo = String((await response.json()).vchNo).padStart(5, '0');
            const taxRows = await ctx.rows(
              `SELECT "TAX_CODE" code,"TAX_TYPE" type,"TAX_AMT"::float amt FROM "TAX_DATA"
                WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "TAX_TYPE"`,
              vchNo,
            );
            saved.push({ vchNo, code: (await header(ctx, vchNo)).tax_code, taxRows });
            await deleteSale(page, vchNo);
          }
        } finally {
          await exec(ctx, `DELETE FROM "TAX_MAST" WHERE tenant_id=$1 AND "TAX_CODE"='22'`);
        }
        // 60,000 × 3% = 1,800; SGST = CGST = 900.
        for (const [i, code] of ['22', '10'].entries()) {
          assert.equal(saved[i].code, code);
          assert.deepEqual(saved[i].taxRows, [
            { code, type: 'CGST', amt: 900 },
            { code, type: 'SGST', amt: 900 },
          ]);
        }
        return {
          observation: JSON.stringify(saved),
          expected: 'code 22 and code 10 each saved with their own CGST/SGST 900 rows',
          database: saved,
          downstream: { taxData: saved.map((s) => s.taxRows) },
        };
      },
    ),

    C(
      'old-gold.linked-urd-purchase-on-t-book',
      'T05',
      'mutation',
      'G15: TR_SALE_HM.cs:13619-13648 a T book Old Gold row opens the Gold URD Purchase (043) with the sale party; TR_PURC_HM.cs:8462-8478 its amount and weight come back (TR_SALE_HM.cs:12102-12118, OLD_GL_AMT/OLD_GL :11092, :11118); a non-T book keeps the in-bill grid (:13698-13703)',
      async (ctx) =>
        withUrdBook(ctx, async () => {
          const page = await newBill(ctx);
          assert.equal(
            await page.getByRole('button', { name: '+ Add exchange', exact: true }).count(),
            0,
            'a T book has no in-bill exchange grid',
          );
          await page.getByRole('button', { name: 'Old Gold purchase…', exact: true }).click();
          const dialog = page.getByRole('dialog', { name: 'Old Gold purchase' });
          await dialog.waitFor();
          const cell = (column) =>
            dialog
              .locator('table.grid tbody tr')
              .first()
              .locator('input')
              .nth(column === 0 ? 0 : column + 1); // input 1 is the item's name (TR_PURC.cs:6596-6599)
          await cell(0).fill(ITEMS.gold.code);
          await cell(0).press('Escape');
          for (const [column, value] of [
            // The purchase row (U220, B260): 1 WthStk, 2 pcs, 3 gross, 4 oth wt, 5 net, 6 touch, 7 west %, 8 rate.
            [2, '1'],
            [3, '2.1'],
            [5, '2'],
            [6, '90'],
            [8, '5000'],
          ])
            await cell(column).fill(value);
          await dialog.getByRole('button', { name: 'Done', exact: true }).click();
          await dialog.waitFor({ state: 'detached' });
          // 2 g × 90 = 1.800 fine × 5,000 (PR_AMT_TYPE F) = 9,000; Os = 61,800 − 9,000 = 52,800.
          assert.equal(await money(page, 'hallmark-old-gold'), 9000);
          assert.equal(await money(page, 'hallmark-os'), 52800);
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const sent = response.request().postDataJSON();
          assert.equal(sent.linkedOldPurchase.gold.lines.length, 1);
          await answerOldPurchasePrint(page);
          assert.equal(sent.oldGold, undefined);
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const row = await header(ctx, vchNo);
          const purchases = await ctx.rows(
            `SELECT "CO_BOOK" book,"AC_CODE" ac,"TOT_AMT"::float tot FROM "PR_DATA"
              WHERE tenant_id=$1 AND "SL_BILL_DBCD"='${BOOK}' AND "SL_BILL_NO"=$2`,
            vchNo,
          );
          assert.deepEqual([row.old_amt, row.old_wt, row.os], [9000, 2, 52800]);
          assert.deepEqual(purchases, [{ book: URD, ac: HM_PARTY.code, tot: 9000 }]);
          await deleteSale(page, vchNo);
          const gone = await ctx.rows(
            `SELECT count(*)::int n FROM "PR_DATA" WHERE tenant_id=$1 AND "SL_BILL_DBCD"='${BOOK}' AND "SL_BILL_NO"=$2`,
            vchNo,
          );
          return {
            observation: `SL_DATA old ${row.old_amt}/${row.old_wt} os ${row.os}; PR_DATA ${JSON.stringify(purchases)}; after delete ${gone[0].n}`,
            expected: 'old 9000 / 2.000 g, Os 52,800, one 043 purchase on the sale party',
            database: { header: row, purchases },
            downstream: { purchasesAfterDelete: gone[0].n },
          };
        }),
    ),

    C(
      'old-silver.linked-urd-purchase-create-edit-delete',
      'T09',
      'mutation',
      'G15: TR_SALE_HM.cs:13661-13676 a T book Old Silver row opens the Silver URD Purchase (044); its amount comes back (:12102-12111, OLD_SL_AMT/OLD_SL :11093, :11119); reopen and edit change the same purchase; delete removes it',
      async (ctx) =>
        withUrdBook(
          ctx,
          async () => {
            const page = await newBill(ctx);
            const dialog = page.getByRole('dialog', { name: 'Old Silver purchase' });
            const cell = (column) =>
              dialog
                .locator('table.grid tbody tr')
                .first()
                .locator('input')
                .nth(column === 0 ? 0 : column + 1); // input 1 is the item's name (TR_PURC.cs:6596-6599)
            await page.getByRole('button', { name: 'Old Silver purchase…', exact: true }).click();
            await dialog.waitFor();
            await cell(0).fill(ITEMS.silver.code);
            await cell(0).press('Escape');
            // 10 g at 92.5 touch: fine 9.250 × 80 (PR_AMT_TYPE F) = 740.
            for (const [column, value] of [
              [2, '1'], // B260: input 1 is WthStk
              [3, '10.2'],
              [5, '10'],
              [6, '92.5'],
              [8, '80'],
            ])
              await cell(column).fill(value);
            await dialog.getByRole('button', { name: 'Done', exact: true }).click();
            await dialog.waitFor({ state: 'detached' });
            // 61,800 − 740 = 61,060
            assert.equal(await money(page, 'hallmark-os'), 61060);
            const response = await save(page);
            assert.equal(response.status(), 201, await response.text());
            assert.equal(
              response.request().postDataJSON().linkedOldPurchase.silver.lines.length,
              1,
            );
            await answerOldPurchasePrint(page, { metal: 'Silver' });
            const vchNo = String((await response.json()).vchNo).padStart(5, '0');
            const purchases = async () =>
              ctx.rows(
                `SELECT "CO_BOOK" book,"VCH_NO" vch,"TOT_AMT"::float tot FROM "PR_DATA"
                  WHERE tenant_id=$1 AND "SL_BILL_DBCD"='${BOOK}' AND "SL_BILL_NO"=$2`,
                vchNo,
              );
            const silverHeader = async () =>
              (
                await ctx.rows(
                  `SELECT "OLD_SL_AMT"::float amt,"OLD_SL"::float wt,"BILL_OS"::float os FROM "SL_DATA"
                    WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
                  vchNo,
                )
              )[0];
            const created = { header: await silverHeader(), purchases: await purchases() };
            assert.deepEqual(created.header, { amt: 740, wt: 10, os: 61060 });
            assert.deepEqual(
              created.purchases.map((r) => [r.book, r.tot]),
              [['044', 740]],
            );
            // Reopen and edit the rate: 9.25 × 100 = 925; the same purchase is changed.
            await page.getByRole('button', { name: 'New', exact: true }).click();
            await label(page, 'Hallmark sale voucher').fill(vchNo);
            await page.getByRole('button', { name: 'Load', exact: true }).click();
            await page.getByText(`Editing #${vchNo}`).waitFor();
            await page.getByRole('button', { name: 'Old Silver purchase…', exact: true }).click();
            await dialog.waitFor();
            await cell(8).fill('100');
            await dialog.getByRole('button', { name: 'Done', exact: true }).click();
            await dialog.waitFor({ state: 'detached' });
            const edited = await save(page, 'Update Hallmark Sale');
            assert.equal(edited.status(), 200, await edited.text());
            await answerOldPurchasePrint(page, { metal: 'Silver' });
            const after = { header: await silverHeader(), purchases: await purchases() };
            assert.deepEqual(after.header, { amt: 925, wt: 10, os: 60875 });
            assert.deepEqual(
              after.purchases.map((r) => [r.book, r.vch, r.tot]),
              [['044', created.purchases[0].vch, 925]],
            );
            await deleteSale(page, vchNo);
            const gone = (await purchases()).length;
            assert.equal(gone, 0);
            return {
              observation: `create ${JSON.stringify(created)}; edit ${JSON.stringify(after)}; after delete ${gone}`,
              expected: 'OLD_SL_AMT 740 then 925 on the same 044 purchase; deleted with the sale',
              database: { created, after },
              downstream: { purchasesAfterDelete: gone },
            };
          },
          'S',
        ),
    ),
    C(
      'old-gold.t-book-stored-exchange-reopen',
      'T08',
      'mutation',
      'G15: a T-book bill with stored SL_PR_DETL rows and no linked purchase (moved over from another book) reopens with Old Gold = those rows, so Os matches BILL_OS (TR_SALE_HM.cs:10449-10452, :10764-10789, :13935-13950)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openHallmark(page);
        // 2 g at 90 touch: fine 1.800 × 5,000 = 9,000 (Math.Round, TR_SALE.cs CommPassTotal_Old).
        // The bill is written while the book is an estimate (M) one, as a T book takes no in-bill old metal
        // (TR_SALE.cs:18843-18847, :19098-19123); the book is T when it is reopened.
        const bookType = (type) =>
          exec(
            ctx,
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}'`,
            type,
          );
        await bookType('M');
        const created = await page.request.post('/api/sales', {
          headers: { 'idempotency-key': `hm-t-exchange-${Date.now()}` },
          data: {
            coBook: BOOK,
            acCode: (await ensureParty(ctx)).code,
            taxCode: '10',
            taxRatePct: 3,
            interState: false,
            oldGold: [{ itCode: 'OG', metal: 'G', netWt: 2, touch: 90, rate: 5000, amount: 9000 }],
            lines: [
              {
                itCode: ITEMS.gold.code,
                pcs: 1,
                grossWt: 10.25,
                netWt: 10,
                touch: 91.6,
                rate: 6000,
              },
            ],
          },
        });
        await bookType('T');
        assert.equal(created.status(), 201, await created.text());
        const vchNo = String((await created.json()).vchNo).padStart(5, '0');
        const saved = await header(ctx, vchNo);
        await label(page, 'Hallmark sale voucher').fill(vchNo);
        await page.getByRole('button', { name: 'Load', exact: true }).click();
        await page.getByText(`Editing #${vchNo}`).waitFor();
        const shown = {
          old: await money(page, 'hallmark-old-gold'),
          os: await money(page, 'hallmark-os'),
        };
        // 61,800 − 9,000 = 52,800 (no cash, so the party's cash limit is untouched)
        assert.deepEqual(saved.old_amt, 9000);
        assert.deepEqual(shown, { old: 9000, os: saved.os });
        assert.equal(saved.os, 52800);
        await deleteSale(page, vchNo);
        return {
          observation: `SL_DATA OLD_GL_AMT ${saved.old_amt}, BILL_OS ${saved.os}; screen ${JSON.stringify(shown)}`,
          expected: 'Old Gold 9,000 and Os 52,800 on screen and in SL_DATA',
          database: saved,
          downstream: shown,
        };
      },
    ),
    C(
      'approval.import-closes-issue-line',
      'T18',
      'mutation',
      'G16: TR_SALE_HM.cs:3958-3959 "A" Approval Help, :14563 open APR_DETL lines, :11160-11163 ISU_NO/ISU_DBCD, :11628 ISU_REC = Y',
      async (ctx) => {
        const seeded = await seedApprovalTag(ctx, 'HMA');
        const issue = await createApprovalIssue(ctx, seeded.tag, 'hallmark approval');
        const { page } = await ctx.session();
        await openHallmark(page);
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/sales/approval-help')),
          page.getByRole('button', { name: 'A', exact: true }).click(),
        ]);
        await page
          .getByRole('dialog', { name: 'Approval Help', exact: true })
          .locator(`tr[data-approval="${issue.voucherNo}"]`)
          .filter({ hasText: APPROVAL_BOOK })
          .first()
          .click();
        const aprNo = label(page, 'Apr No');
        await aprNo.focus();
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/sales/approval-import')),
          aprNo.press('Enter'),
        ]);
        for (let i = 0; i < 50 && (await itemCell(page, 1).inputValue()) !== seeded.tag; i++)
          await page.waitForTimeout(100);
        assert.equal(await itemCell(page, 1).inputValue(), seeded.tag);
        await itemCell(page, 7).fill('6000');
        // The bill takes the approval's party, the catalogue customer: settled by card so its cash limit is not touched.
        await label(page, 'Card Amt').fill('61800');
        await pickCode(label(page, 'Card A/c'), 'BANK');
        await page.getByTestId('hallmark-card-name').filter({ hasText: 'BANK A/C' }).waitFor();
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        const row = await header(ctx, vchNo);
        const lines = await approvalRows(ctx, APPROVAL_BOOK, issue.voucherNo);
        assert.equal(row.isu_no, issue.voucherNo);
        assert.equal(row.isu_book, APPROVAL_BOOK);
        assert.ok(
          lines.length > 0 && lines.every((l) => l.received === 'Y'),
          JSON.stringify(lines),
        );
        await deleteSale(page, vchNo);
        const reopened = await approvalRows(ctx, APPROVAL_BOOK, issue.voucherNo);
        assert.ok(
          reopened.every((l) => l.received === 'N'),
          JSON.stringify(reopened),
        );
        return {
          observation: `SL_DATA ISU ${row.isu_book}/${row.isu_no}; APR_DETL received ${lines.map((l) => l.received)}; after delete ${reopened.map((l) => l.received)}`,
          expected: 'ISU_NO set, APR_DETL ISU_REC Y, back to N on delete',
          database: { header: row, lines },
          downstream: { afterDelete: reopened },
        };
      },
    ),

    C(
      'print.choice-huid-and-rights',
      'T16',
      'output',
      'G17: TR_SALE_HM.cs:11837-11841 "You Have No Print Rights.....", :11879 chkHuIdPrint picks RtlHuidPrint over cboPrintfile, :10228 the box starts unchecked',
      async (ctx) => {
        const page = await newBill(ctx);
        await label(page, 'Cash Amt').fill('61800');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = String((await response.json()).vchNo).padStart(5, '0');
        assert.equal(await label(page, 'HUID print').isChecked(), false);
        const template = async (query) => {
          const r = await page.request.get(
            `/api/sales/${vchNo}/print?coBook=${BOOK}&format=html&copy=O&${query}`,
          );
          assert.equal(r.status(), 200, await r.text());
          return r.headers()['x-print-template'];
        };
        const seen = {
          plain: await template('file='),
          huid: await template('file=SalesBillA4&huid=1'),
        };
        assert.equal(seen.huid, 'huid; file=RtlHuidPrint');
        // CLEAR_DATA unchecks HuId Print (TR_SALE_HM.cs:10228): New and a load start unchecked.
        await label(page, 'HUID print').check();
        await page.getByRole('button', { name: 'New', exact: true }).click();
        const afterNew = await label(page, 'HUID print').isChecked();
        await label(page, 'HUID print').check();
        await label(page, 'Hallmark sale voucher').fill(vchNo);
        await page.getByRole('button', { name: 'Load', exact: true }).click();
        await page.getByText(`Editing #${vchNo}`).waitFor();
        const afterLoad = await label(page, 'HUID print').isChecked();
        assert.deepEqual([afterNew, afterLoad], [false, false]);
        // A user without the print right gets the desktop text and no document.
        const viewer = await ctx.session(as(USERS.printViewer.user));
        await openHallmark(viewer.page);
        await label(viewer.page, 'Hallmark sale voucher').fill(vchNo);
        await viewer.page.getByRole('button', { name: 'Load', exact: true }).click();
        await viewer.page.getByText(`Editing #${vchNo}`).waitFor();
        await viewer.page.getByRole('button', { name: 'Print file', exact: true }).click();
        await viewer.page.getByText('You Have No Print Rights.....', { exact: true }).waitFor();
        // The Recent-voucher Print link checks the right first too (TR_SALE_HM.cs:11837-11841).
        await viewer.page.getByRole('button', { name: /Recent vouchers/ }).click();
        let popups = 0;
        viewer.page.context().on('page', () => popups++);
        await viewer.page.getByRole('link', { name: 'Print', exact: true }).first().click();
        await viewer.page
          .getByText('You Have No Print Rights.....', { exact: true })
          .nth(1)
          .waitFor();
        assert.equal(popups, 0, 'no print document opened');
        const denied = await viewer.page.request.get(
          `/api/sales/${vchNo}/print?coBook=${BOOK}&format=html&copy=O`,
        );
        assert.equal(denied.status(), 403);
        await deleteSale(page, vchNo);
        return {
          observation: `${JSON.stringify(seen)}; no print right: message shown, GET print ${denied.status()}`,
          expected:
            'HUID box -> RtlHuidPrint; no print right -> "You Have No Print Rights....." and 403',
          output: { ...seen, denied: denied.status() },
        };
      },
    ),
    C(
      'keyboard.totals-enter-walk',
      'T17',
      'read-only',
      'U32: TR_SALE_HM.cs:13560-13716 MSG2_TOTAL Enter: a non-zero Cheque / Card amount enters the row account cell, Cash F2 opens UPI, Kasar goes Employee, Bank Name, Narration, Save (:13594-13600, :12913, :14018, :12950)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openHallmark(page);
        const focused = () =>
          page.evaluate(
            () =>
              document.activeElement?.getAttribute('aria-label') ??
              document.activeElement?.textContent?.trim(),
          );
        const seen = [];
        const enter = async (name) => {
          await label(page, name).focus();
          await page.keyboard.press('Enter');
          seen.push(`${name} -> ${await focused()}`);
        };
        await label(page, 'Cheque Amt').fill('0');
        await enter('Cheque Amt');
        assert.equal(await focused(), 'Card Amt');
        await label(page, 'Cheque Amt').fill('500');
        await enter('Cheque Amt');
        assert.equal(await focused(), 'Cheque Bank A/c');
        await enter('Chq No');
        assert.equal(await focused(), 'Card Amt');
        await label(page, 'Card Amt').fill('100');
        await enter('Card Amt');
        assert.equal(await focused(), 'Card A/c');
        await label(page, 'Cheque Amt').fill('');
        await label(page, 'Card Amt').fill('');
        await enter('Card Amt');
        assert.equal(await focused(), 'Scheme Amt');
        await enter('Scheme Amt');
        assert.equal(await focused(), 'Cash Amt');
        await enter('Cash Amt');
        assert.equal(await focused(), 'Cash Paid Amt');
        await enter('Cash Paid Amt');
        assert.equal(await focused(), 'Kasar Amt');
        await enter('Kasar Amt');
        assert.equal(await focused(), 'Employee');
        assert.equal(
          await label(page, 'Employee').inputValue(),
          '001',
          'a new bill takes employee 001',
        );
        await page.keyboard.press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Bank Name',
        );
        await enter('Bank Name');
        assert.equal(await focused(), 'Narration');
        await enter('Narration');
        assert.match(String(await focused()), /Save Hallmark Sale/);
        await label(page, 'Cash Amt').focus();
        await page.keyboard.press('F2');
        seen.push(`Cash F2 -> ${await focused()}`);
        assert.equal(await focused(), '+ UPI row');
        return {
          observation: seen.join('; '),
          expected: 'Enter order of the desktop totals grid; F2 on Cash reaches the UPI panel',
        };
      },
    ),
    ...lifecycleCases(),
    ...reviewCases(),
    ...[
      [
        'concurrency',
        'T12',
        'blocked: two browser sessions cannot be ordered deterministically in this harness; the stale-version refusal of PUT/DELETE /sales (the writer this screen shares) is a DB-layer case (saleVersion.routes.db.test.ts). Unblocks with a two-session barrier.',
      ],
      [
        'rollback',
        'T14',
        'blocked: no fault point is wired for the hallmark screen; the /sales writer rollback runs in the sales-invoice module (faults.mjs). Unblocks when faults.mjs gains a hallmark entry.',
      ],
    ].map(([name, group, reason]) => ({
      ...C(`${name}.pending`, group, 'read-only', `Playbook ${group}`, async () => ({})),
      blocked: reason,
    })),
  ],
};

/**
 * One bill through its lifecycle on the screen: create (T07), a field route (T02), reopen and unchanged save (T08),
 * edit (T09), a clerk without the delete right (T11), delete (T10), and the settlement help (T04). The cases run in
 * order and share the bill.
 */
function lifecycleCases() {
  let vchNo = '';
  const TABLES = ['SL_DATA', 'SL_DETL', 'AC_DATA', 'TAX_DATA', 'MAIN_STOCK', 'BILL_OS_DATA'];
  const snapshot = async (ctx) => {
    const out = {};
    for (const table of TABLES)
      out[table] = (
        await ctx.rows(
          `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        )
      )
        .map((row) => {
          const { row_id: _id, ...rest } = row;
          return JSON.stringify(rest, (_k, v) => (typeof v === 'bigint' ? String(v) : v));
        })
        .sort();
    return out;
  };
  const reopen = async (page) => {
    await label(page, 'Hallmark sale voucher').fill(vchNo);
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await page.getByText(`Editing #${vchNo}`).waitFor();
  };
  const update = async (page) => {
    const response = await save(page, 'Update Hallmark Sale');
    assert.equal(response.status(), 200, await response.text());
  };
  return [
    C(
      'create.footprint',
      'T07',
      'mutation',
      'TR_SALE_HM.cs:11040-11163 SL_DATA, SL_DETL with HM_ID, stock out, ledger, TAX_DATA by code (Ac_Tax.cs:92-98)',
      async (ctx) => {
        const page = await newBill(ctx);
        await label(page, 'Cash Amt').fill('61800');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        vchNo = String((await response.json()).vchNo).padStart(5, '0');
        await page.getByText(new RegExp(`^Saved — Voucher #0*${Number(vchNo)}$`)).waitFor();
        const row = await header(ctx, vchNo);
        const lines = await ctx.rows(
          `SELECT "IT_CODE" it,"HM_ID" huid,"ITM_NWT"::float nwt,"ITM_FINE"::float fine,"ITM_AMT"::float amt
             FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const stock = await ctx.rows(
          `SELECT "ITM_SIGN" sign,"ITM_NWT"::float nwt FROM "MAIN_STOCK"
            WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        // 10 g × 6,000 = 60,000; fine 10 × 91.6% = 9.160; GST 3% 1,800; total 61,800, all cash.
        assert.deepEqual([row.tax_code, row.tot, row.cash, row.os], ['10', 61800, 61800, 0]);
        assert.deepEqual(lines, [
          { it: ITEMS.gold.code, huid: 'HMT001', nwt: 10, fine: 9.16, amt: 60000 },
        ]);
        assert.deepEqual(stock, [{ sign: '-', nwt: 10 }]);
        assert.ok(await ledgerBalanced(ctx, vchNo));
        return {
          observation: `SL_DATA ${JSON.stringify(row)}; SL_DETL ${JSON.stringify(lines)}; stock ${JSON.stringify(stock)}`,
          expected:
            'total 61,800 cash, one HUID line 60,000 / 9.160 g, stock out 10 g, balanced ledger',
          database: { header: row, lines, stock },
          downstream: { ledgerBalanced: true },
        };
      },
    ),
    C(
      'reopen.unchanged-save',
      'T08',
      'mutation',
      'G45: a reopened hallmark sale saved unchanged writes back the same rows',
      async (ctx) => {
        assert.ok(vchNo, 'create.footprint ran');
        const before = await snapshot(ctx);
        const { page } = await ctx.session();
        await openHallmark(page);
        await reopen(page);
        await update(page);
        const after = await snapshot(ctx);
        assert.deepEqual(after, before);
        return {
          observation: `rows ${Object.values(after).flat().length}, identical`,
          expected: 'identical rows',
          database: { tables: TABLES, unchanged: true },
          downstream: { unchanged: true },
        };
      },
    ),
    C(
      'keyboard.voucher-number-keys',
      'T17',
      'read-only',
      'U14: tVchNo_KeyDown, TR_SALE_HM.cs:12330-12352: Enter opens the typed voucher, Up and Down step, F1 opens the list',
      async (ctx) => {
        assert.ok(vchNo, 'create.footprint ran');
        const { page } = await ctx.session();
        await openHallmark(page);
        const box = label(page, 'Hallmark sale voucher');
        await box.fill(vchNo);
        await box.press('Enter');
        await page.getByText(`Editing #${vchNo}`).waitFor();
        await box.press('F1');
        await page.locator('button[data-voucher-load]').first().waitFor();
        assert.equal(
          await page.evaluate(() => document.activeElement?.hasAttribute('data-voucher-load')),
          true,
        );
        return {
          observation: `Enter loaded #${vchNo}; F1 opened the voucher list`,
          expected: 'Enter opens the typed voucher and F1 the list',
        };
      },
    ),
    C(
      'zoom.address-opens-sale',
      'T05',
      'read-only',
      'RP_LEDR.cs:10674-10682 (and RP_CASH_BANK.cs:3697-4132) SALES -> TR_SALE_HM when MsSalesWithHmTax = Y: the zoom address ?vchNo=&coBook= opens the saved bill in its book',
      async (ctx) => {
        assert.ok(vchNo, 'create.footprint ran');
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto(`/txn/hallmark-sale?vchNo=${vchNo}&coBook=${BOOK}`);
        await page.getByText(`Editing #${vchNo}`).waitFor({ timeout: 15_000 });
        const [row] = [await header(ctx, vchNo)];
        assert.equal(await money(page, 'hallmark-total'), row.tot);
        return {
          observation: `/txn/hallmark-sale?vchNo=${vchNo}&coBook=${BOOK} opened bill ${vchNo}, total ${row.tot}`,
          expected: `bill ${vchNo} loaded, total ${row.tot}`,
        };
      },
    ),
    C(
      'field.bank-name-route',
      'T02',
      'mutation',
      'TR_SALE_HM.cs:11124 BANK_NAME from tBankName, :11164-11165 EMP_CODE and VCH_DESC from tEmpCode and tVchDesc',
      async (ctx) => {
        const { page } = await ctx.session();
        await openHallmark(page);
        await reopen(page);
        await label(page, 'Bank Name').fill('E2E ROUTE BRANCH');
        await label(page, 'Narration').fill('E2E HM NARRATION');
        await update(page);
        await page.getByRole('button', { name: 'New', exact: true }).click();
        await reopen(page);
        const shown = await label(page, 'Bank Name').inputValue();
        const stored = (await header(ctx, vchNo)).bank_name;
        assert.deepEqual([stored, shown], ['E2E ROUTE BRANCH', 'E2E ROUTE BRANCH']);
        const [row] = await ctx.rows(
          `SELECT "EMP_CODE" emp,"VCH_DESC" descr FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(row.descr, 'E2E HM NARRATION');
        assert.equal(row.emp, '001');
        assert.equal(await label(page, 'Narration').inputValue(), 'E2E HM NARRATION');
        return {
          observation: `stored ${stored}, reopened ${shown}`,
          expected: 'E2E ROUTE BRANCH both',
          database: { BANK_NAME: stored },
          downstream: { reopened: shown },
        };
      },
    ),
    C(
      'edit.kasar-and-cash',
      'T09',
      'mutation',
      'TR_SALE_HM.cs:11115-11117 KASAR_AMT, CASH_AMT, BILL_OS; :13966 Os',
      async (ctx) => {
        const { page } = await ctx.session();
        await openHallmark(page);
        await reopen(page);
        await label(page, 'Cash Amt').fill('61000');
        await label(page, 'Kasar Amt').fill('800');
        // 61,800 - 61,000 - 800 = 0.00
        assert.equal(await money(page, 'hallmark-os'), 0);
        await update(page);
        const row = await header(ctx, vchNo);
        assert.deepEqual([row.cash, row.kasar, row.os, row.tot], [61000, 800, 0, 61800]);
        assert.ok(await ledgerBalanced(ctx, vchNo));
        return {
          observation: JSON.stringify(row),
          expected: 'cash 61,000, kasar 800, Os 0, total unchanged',
          database: row,
          downstream: { ledgerBalanced: true },
        };
      },
    ),
    C(
      'rights.clerk-cannot-delete',
      'T11',
      'refusal',
      'TR_SALE_HM.cs:9729 UserDelete (FRM_DELETE): the clerk may not delete; the server refuses',
      async (ctx) => {
        const { page } = await ctx.session(as(USERS.clerk.user));
        await openHallmark(page);
        await reopen(page);
        const [response] = await Promise.all([
          page.waitForResponse((r) => r.request().method() === 'DELETE'),
          page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
        ]);
        assert.equal(response.status(), 403);
        const still = await header(ctx, vchNo);
        assert.ok(still, 'the bill is still there');
        return {
          observation: `DELETE ${response.status()}; bill present ${!!still}`,
          expected: '403, nothing removed',
          database: { present: true },
        };
      },
    ),
    C(
      'delete.screen',
      'T10',
      'mutation',
      'TR_SALE.cs:16316-16322 (shared writer): delete writes DELETE_DATA and removes stock and ledger',
      async (ctx) => {
        const { page } = await ctx.session();
        await openHallmark(page);
        await reopen(page);
        const [response] = await Promise.all([
          page.waitForResponse((r) => r.request().method() === 'DELETE'),
          page.getByRole('button', { name: 'Delete', exact: true }).first().click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        const left = await snapshot(ctx);
        const [audit] = await ctx.rows(
          `SELECT count(*)::int n FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(
          Object.values(left).map((rows) => rows.length),
          TABLES.map(() => 0),
        );
        assert.ok(audit.n >= 1);
        return {
          observation: `rows left ${JSON.stringify(Object.values(left).map((r) => r.length))}; DELETE_DATA ${audit.n}`,
          expected: 'no rows left, a DELETE_DATA row',
          database: { left: 0, deleteData: audit.n },
          downstream: { deleteData: audit.n },
        };
      },
    ),
    C(
      'lookup.settlement-help-groups',
      'T04',
      'read-only',
      'B17: TR_SALE_HM.cs:13313 cheque help groups 02/22/03/23, :13317 card 19/22/23, :13321 scheme 04',
      async (ctx) => {
        const { page } = await ctx.session();
        await openHallmark(page);
        const codes = async (kind, q) => {
          const r = await page.request.get(`/api/sales/settlement-accounts?kind=${kind}&q=${q}`);
          assert.equal(r.status(), 200, await r.text());
          return (await r.json()).map((row) => row.code);
        };
        const seen = {
          bank: await codes('bank', 'BANK'),
          card: await codes('card', 'BANK'),
          scheme: await codes('scheme', 'BANK'),
        };
        assert.ok(seen.bank.includes(PARTIES.bank.code) && seen.bank.includes('BANK'));
        assert.ok(seen.card.includes('BANK') && !seen.card.includes(PARTIES.bank.code));
        assert.deepEqual(seen.scheme, []);
        // On the screen: a bank-group code typed in Card A/c is not one of its accounts, so no name is filled.
        await pickCode(label(page, 'Card A/c'), PARTIES.bank.code);
        await page.waitForTimeout(500);
        const name = await page.getByTestId('hallmark-card-name').innerText();
        assert.equal(name.trim(), '');
        return {
          observation: `${JSON.stringify(seen)}; card name for ${PARTIES.bank.code}: "${name.trim()}"`,
          expected: 'bank lists E2EBANK and BANK; card lists BANK only; scheme none; no card name',
        };
      },
    ),
  ];
}

/** The review fixes of PR #375: the create's Idempotency-Key, the order-advance confirmation, Hm Amt and Hm Tax. */
function reviewCases() {
  const ORDER = '09082';
  const counts = async (ctx) =>
    (
      await ctx.rows(
        `SELECT (SELECT count(*) FROM "SL_DATA" WHERE tenant_id=$1)::int sl,
                (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1)::int ac,
                (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1)::int stock`,
      )
    )[0];
  return [
    C(
      'retry.same-key-replays-once',
      'T13',
      'mutation',
      'N52: the create carries the draft Idempotency-Key, so a resent create returns the first result and posts nothing twice (the linked URD purchase is written in the same transaction, owner decision 2B)',
      async (ctx) => {
        const page = await newBill(ctx);
        await label(page, 'Cash Amt').fill('61800');
        const response = await save(page);
        assert.equal(response.status(), 201, await response.text());
        const key = response.request().headers()['idempotency-key'];
        assert.ok(key, 'the create sends an Idempotency-Key');
        const first = await response.json();
        const before = await counts(ctx);
        const replay = await page.request.post('/api/sales', {
          data: response.request().postDataJSON(),
          headers: { 'idempotency-key': key },
        });
        assert.ok([200, 201].includes(replay.status()), await replay.text());
        const again = await replay.json();
        const after = await counts(ctx);
        assert.equal(String(again.vchNo), String(first.vchNo));
        assert.deepEqual(after, before);
        await deleteSale(page, String(first.vchNo).padStart(5, '0'));
        return {
          observation: `key ${key.slice(0, 8)}…; replay ${replay.status()} vch ${again.vchNo}; rows ${JSON.stringify(before)} -> ${JSON.stringify(after)}`,
          expected: 'the same voucher, no new rows',
          database: { before, after },
          downstream: { vchNo: again.vchNo },
        };
      },
    ),
    C(
      'confirm.order-advance-yes',
      'T09',
      'mutation',
      "Owner 3B: another customer's order advance on the order grid (TR_SALE_HM.cs:13578-13586) asks Yes/No; Yes saves with the acknowledgement",
      async (ctx) => {
        await exec(
          ctx,
          `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","HD_VCH_NO","VCH_DATE","AC_CODE","AC_NAME","ADV_AMT")
           SELECT $1::text,'01','01','2024-2025','SOR',$2::text,$2::text,$5::date,$3::text,$4::text,3000
            WHERE NOT EXISTS (SELECT 1 FROM "SL_ORD_DATA" WHERE tenant_id=$1::text AND "VCH_NO"=$2::text)`,
          ORDER,
          PARTIES.interState.code,
          PARTIES.interState.name,
          businessToday(),
        );
        try {
          const page = await newBill(ctx);
          await page.getByRole('button', { name: '+ Order', exact: true }).click();
          await label(page, 'Order No line 1').fill(ORDER);
          await label(page, 'Order Amt line 1').fill('3500');
          await label(page, 'Cash Amt').fill('58300');
          const refused = await save(page);
          assert.equal(refused.status(), 409, await refused.text());
          assert.equal((await refused.json()).error, 'order-advance-confirm');
          const dialog = page.getByRole('alertdialog', { name: 'Confirm order advance' });
          await dialog.waitFor();
          const [saved] = await Promise.all([
            page.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === '/api/sales' &&
                r.request().method() === 'POST' &&
                r.status() === 201,
            ),
            dialog.getByRole('button', { name: 'Yes', exact: true }).click(),
          ]);
          assert.equal(saved.request().postDataJSON().orderAdvanceAck.length, 1);
          const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
          const adj = await ctx.rows(
            `SELECT "ORD_NO","ORD_AMT"::float amt FROM "SL_ORD_ADJ"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const row = await header(ctx, vchNo);
          assert.deepEqual(adj, [{ ORD_NO: ORDER, amt: 3500 }]);
          // 61,800 − 3,500 order − 58,300 cash = 0.00
          assert.equal(row.os, 0);
          // G16: removing the last order row clears SL_ORD_ADJ and ADV_AMT (TR_SALE_HM.cs:11439-11493).
          await page.getByRole('button', { name: 'New', exact: true }).click();
          await label(page, 'Hallmark sale voucher').fill(vchNo);
          await page.getByRole('button', { name: 'Load', exact: true }).click();
          await page.getByText(`Editing #${vchNo}`).waitFor();
          await page.getByRole('button', { name: 'Remove order line 1', exact: true }).click();
          await label(page, 'Cash Amt').fill('61800');
          const cleared = await save(page, 'Update Hallmark Sale');
          assert.equal(cleared.status(), 200, await cleared.text());
          const left = await ctx.rows(
            `SELECT (SELECT count(*) FROM "SL_ORD_ADJ" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2)::int adj,
                    (SELECT "ADV_AMT"::float FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2) adv,
                    (SELECT "BILL_OS"::float FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2) os`,
            vchNo,
          );
          assert.deepEqual(left, [{ adj: 0, adv: 0, os: 0 }]);
          await deleteSale(page, vchNo);
          return {
            observation: `409 then Yes: SL_ORD_ADJ ${JSON.stringify(adj)}, Os ${row.os}`,
            expected: 'one SL_ORD_ADJ row of 3,500, Os 0',
            database: { adj, header: row },
            downstream: { os: row.os },
          };
        } finally {
          await exec(
            ctx,
            `DELETE FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SOR' AND "VCH_NO"=$2`,
            ORDER,
          );
        }
      },
    ),
    C(
      'hallmark.line-charges-and-hm-tax',
      'T02',
      'mutation',
      'B113: Hm Amt = Math.Round(sum of the lines HmAmt, 0) (TR_SALE_HM.cs:13833); Hm Tax by its own code, shown only with SALES_WITH_HMTAX Y (MDI_FORM.cs:7922), amount Round(Hm Amt × rate / 100) (:13836), saved as HM_TAX_CODE / HM_TAX_PRC (:11082-11084)',
      async (ctx) => {
        const flag = (v) =>
          exec(ctx, `UPDATE "CO_SET_NEW" SET "SALES_WITH_HMTAX"=$2 WHERE tenant_id=$1`, v);
        await flag('Y');
        try {
          const page = await newBill(ctx);
          await itemCell(page, 9).fill('45.4');
          await page.getByRole('button', { name: '+ Add line', exact: true }).click();
          for (const [column, value] of [
            [0, ITEMS.gold.code],
            [2, 'HMT002'],
            [5, '1'],
            [6, '91.6'],
            [7, '6000'],
            [9, '30'],
          ])
            await itemCell(page, column, 1).fill(value);
          assert.equal(await money(page, 'hallmark-hm-amt'), 75);
          await label(page, 'Hm Tax').selectOption({ label: 'GST 5%' });
          const shown = (await page.getByTestId('hallmark-hm-tax').innerText()).trim();
          assert.equal(shown, '5% · 3.75');
          await label(page, 'Cash Amt').fill('1000');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          const vchNo = String((await response.json()).vchNo).padStart(5, '0');
          const [row] = await ctx.rows(
            `SELECT "HM_AMT"::float hm,"HM_TAX_CODE" code,"HM_TAX_PRC"::float prc,"HM_TAX_AMT"::float tax
               FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          const lineCharges = (
            await ctx.rows(
              `SELECT "HM_AMT"::float hm FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
              vchNo,
            )
          ).map((r) => r.hm);
          assert.deepEqual(row, { hm: 75, code: '11', prc: 5, tax: 3.75 });
          assert.deepEqual(lineCharges, [45.4, 30]);
          await deleteSale(page, vchNo);
          return {
            observation: `screen Hm Amt 75, Hm Tax "${shown}"; SL_DATA ${JSON.stringify(row)}; SL_DETL HM_AMT ${JSON.stringify(lineCharges)}`,
            expected: { hm: 75, code: '11', prc: 5, tax: 3.75 },
            database: { header: row, lineCharges },
            downstream: { shown },
          };
        } finally {
          await flag('');
        }
      },
    ),
  ];
}

// The test customer's earlier cash is over the limit by now, and Sales refuses its next bill (TR_SALE.cs:14811-14822).
runWithoutCashLimit(hallmarkSale.cases, ['hallmark-sale.approval.import-closes-issue-line']);
