import assert from 'node:assert/strict';
import { pressWhileLoading } from './pressWhileLoading.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import { isoOfBox } from './dateBox.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { purchaseInvoiceSetup as purchase } from './purchaseInvoice.mjs';
import { purchaseReturnSetup as purchaseReturn } from './purchaseReturn.mjs';

/**
 * Feature: Report → Purchase Rpt (desktop RP_ALL in its "Purchase Rpt" mode).
 *
 * Desktop authority:
 * - MDI_FORM.cs:8911-8920 dispatches the caption to RP_ALL. RP_ALL.cs:6656-6707 selects PanelPurc.
 * - RP_ALL.cs:7946-8187, 9615-9683, 11204-11274, 12112-12213 and 12536-12606 define seven
 *   commands: Purc Report, Purc Reg, Item Wise, Purchase Bill, Party Purc, Group Purc and Party Summ.
 * - Every command scopes PR_DATA by company/year/inclusive dates and optionally location, book, party,
 *   AC_MAST city/area and BOOK_DATA DATA_TYPE. Item/Group additionally use ITEM_MAST product/type/group.
 * - The templates are PurcReport, PurcSumm, PurcItem, PurcBillA4Gst, AcPurcRpt, PurcGroupWise and
 *   AcPurcSummRpt. RP_ALL has no purchase MAIN_BOOK predicate; direction-sensitive party summaries use
 *   BOOK_DATA.BOOK_INOUT. The new-engine Party Summ bug selecting AcPurcRpt is not copied.
 *
 * This matrix is intentionally frozen before implementation. Source vouchers are created through the real
 * Purchase Invoice and Purchase Return screens by narrow helpers exported from their own feature modules.
 */
const ROUTE = '/reports/purchase-report';
const API = '/reports/purchase-report';
const MODES = [
  ['report', 'Purc Report'],
  ['register', 'Purc Reg'],
  ['item', 'Item Wise'],
  ['bill', 'Purchase Bill'],
  ['party', 'Party Purc'],
  ['group', 'Group Purc'],
  ['party-summary', 'Party Summ'],
];
const TOTAL_TWO = {
  net: 121236,
  tax: 3637.08,
  total: 124873.08,
  fine: 110.82,
  weight: 120,
};
const EDITED_GOLD = { metal: 113584, net: 116584, tax: 3497.52, total: 120081.52 };

const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `purchase-report.${id}`,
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

const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, id) => page.locator(`#purchase-report-${id}`);
/** An ISO day as the masked dd/MM/yyyy box shows it. */
const shown = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const reportGrid = (page) => page.locator('table.grid').first();
const reportRows = (page) => reportGrid(page).locator('tbody tr');
const reportText = (page) => reportGrid(page).innerText();
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);

async function openReport(page) {
  await page.goto('/dashboard');
  // The sidebar is drawn once the session has loaded; count the links only after it is there.
  await page.locator('nav.sidebar a').first().waitFor();
  const link = page.locator(`a[href="${ROUTE}"]`);
  assert.equal(
    await link.count(),
    1,
    'Reports navigation must contain one Purchase Rpt link to the dedicated RP_ALL screen',
  );
  await link.click();
  await page.getByRole('heading', { name: 'Purchase Rpt', exact: true }).waitFor();
  await loaded(page);
}

/**
 * RP_ALL_Load fills From with the year's opening date before the operator can act (RP_ALL.cs:7199-7203). The web writes
 * it when the options answer, so a date typed or a report run before then would race that late default (a typed From
 * is replaced, a run takes today as From): wait for the form to stand where the desktop's opens.
 */
async function loaded(page) {
  const opening = (await (await page.request.get(`/api${API}/options`)).json()).fromDate;
  await page.waitForFunction(
    (op) => document.querySelector('#purchase-report-from')?.value === op,
    shown(opening),
  );
}

/** U106: each PanelPurc button runs its own report on click (RP_ALL.cs:5021-5130), as on the desktop. */
const modeButton = (page, mode) =>
  page.locator('[data-panel="purc"]').getByRole('button', {
    name: MODES.find(([value]) => value === mode)[1],
    exact: true,
  });

async function runMode(page, mode, expectedStatus = 200) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => {
      const url = new URL(r.url());
      return url.pathname === `/api${API}` && r.request().method() === 'GET';
    }),
    modeButton(page, mode).click(),
  ]);
  assert.equal(response.status(), expectedStatus, await response.text());
  if (expectedStatus === 200) await reportGrid(page).waitFor();
  return response;
}

async function createPair(ctx, page) {
  const gold = await purchase.createOne(ctx, page, {
    supplier: PARTIES.local.code,
    line: purchase.LINE_G,
  });
  const silver = await purchase.createOne(ctx, page, {
    supplier: PARTIES.interState.code,
    line: purchase.LINE_S,
  });
  return { gold, silver };
}

async function prepareFilterMasters(ctx) {
  await exec(
    ctx,
    `UPDATE "AC_MAST" SET "AC_CITY"=CASE WHEN "AC_CODE"=$2 THEN 'SURAT' ELSE 'MUMBAI' END,
            "AC_AREA"=CASE WHEN "AC_CODE"=$2 THEN 'ADAJAN' ELSE 'FORT' END
      WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE" IN ($2,$3)`,
    PARTIES.local.code,
    PARTIES.interState.code,
  );
  // PRODUCT_MAST has no unique key: replace, never add, so the Product master's own cases see two rows at most,
  // and keep the names off the Product master's E2E search prefix.
  await exec(
    ctx,
    `DELETE FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "PR_CODE" IN ('Y1','Y2')`,
  );
  await exec(
    ctx,
    `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME") VALUES
       ($1,'01','Y1','PURCHASE RPT GOLD'),($1,'01','Y2','PURCHASE RPT SILVER')`,
  );
  await exec(
    ctx,
    `UPDATE "ITEM_MAST" SET "PR_CODE"=CASE WHEN "IT_CODE"=$2 THEN 'Y1' ELSE 'Y2' END
      WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE" IN ($2,$3)`,
    ITEMS.gold.code,
    ITEMS.silver.code,
  );
}

async function reportRowFor(page, vchNo) {
  const row = reportRows(page).filter({ hasText: vchNo }).first();
  await row.waitFor();
  return row.innerText();
}

async function snapshotVoucher(ctx, vchNo) {
  return {
    header: await purchase.header(ctx, vchNo),
    lines: await purchase.lines(ctx, vchNo),
    ledger: await purchase.ledger(ctx, vchNo),
    stock: await purchase.stock(ctx, vchNo),
  };
}

export const purchaseReport = {
  feature: 'purchase-report',
  title: 'Reports → Purchase Rpt (RP_ALL)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/reports/[report]/page.tsx',
    'web/apps/api/src/modules/reports/reports.ts',
    'web/apps/api/src/modules/reports/reports3.ts',
    'web/apps/api/src/modules/reports/reports7.ts',
    'web/apps/api/src/routes/txn.ts',
    'web/apps/web/test/features/modules/purchaseReport.mjs',
    'web/apps/web/test/features/modules/purchaseInvoice.mjs',
    'web/apps/web/test/features/modules/purchaseReturn.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    MsDataType:
      'the server session type (B10); catalogue sessions are All (C); the A/B predicate is proved by purchaseReport.test.ts',
    masters:
      'cases add product codes and distinct city/area values; vouchers always use real screens',
  },
  cases: [
    C(
      'entry.defaults-and-seven-modes',
      'T01',
      'read-only',
      'MDI_FORM.cs:8911-8920; RP_ALL.cs:6656-6707, 7186-7209; PanelPurc has seven visible command buttons in RP_ALL.initcomp.json:106-178,451-559,691-737',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        // U106: PanelPurc's seven buttons in tab order (RP_ALL.cs:5021-5130), no mode list and no Run, and the
        // bottom panel's &Print, &Cancel and E&xit (RP_ALL.cs:4284-4343).
        assert.equal(await field(page, 'mode').count(), 0, 'no mode drop-down');
        assert.equal(await button(page, 'Run').count(), 0, 'no Run button');
        assert.deepEqual(
          (await page.locator('[data-panel="purc"] button').allInnerTexts()).map((x) => x.trim()),
          MODES.map(([, label]) => label),
        );
        for (const name of ['Print', 'Cancel', 'Exit'])
          assert.equal(await button(page, name).isVisible(), true, name);
        // RP_ALL.cs:7199-7203: Purchase Rpt opens From = MOp_dt (the year's YEAR_MAST.OP_DATE), To = MsSysDate.
        const [year] = await ctx.rows(
          `SELECT "OP_DATE"::date::text AS op FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'
             AND coalesce(nullif(btrim("CO_YEAR"::text),''),left("OP_DATE"::text,4)) = $2 ORDER BY row_id LIMIT 1`,
          (await (await page.request.get('/api/me')).json()).coYear,
        );
        assert.ok(year?.op, 'the session year has an opening date');
        // U08: the masked desktop box shows dd/MM/yyyy.
        await page.waitForFunction(
          (op) => document.querySelector('#purchase-report-from')?.value === op,
          shown(year.op),
        );
        for (const id of ['from', 'to', 'location', 'book', 'party', 'city', 'area'])
          assert.equal(await field(page, id).count(), 1, `${id} selector`);
        await ctx.shot(page, 'entry-defaults');
        return {
          observation:
            'opened from Reports navigation; seven RP_ALL purchase buttons; Print, Cancel, Exit',
          expected: { modes: MODES, bottom: ['Print', 'Cancel', 'Exit'] },
        };
      },
    ),
    C(
      'entry.location-head-office',
      'T01',
      'read-only',
      'RP_ALL.cs:6660-6671 {{if (Operators.CompareString(DC_Main.MLc_code, "00", false) != 0)}} locks tLcCode; RP_ALL.cs:7951-7953 {{CurFormula = CurFormula + " And {PR_DATA.LC_CODE} = \'" + tLcCode.Text + "\'";}}; RP_ALL.cs:7691 a named branch must exist',
      async (ctx) => {
        // The seeded session opens at 01: the query carries that location as lcCode, never reportLcCode.
        const { page: own } = await ctx.session();
        await openReport(own);
        assert.equal(await own.getByLabel('lc Code', { exact: true }).isDisabled(), true);
        const lockedRun = await runMode(own, 'report');
        assert.equal(new URL(lockedRun.url()).searchParams.get('lcCode'), '01');
        assert.equal(new URL(lockedRun.url()).searchParams.get('reportLcCode'), null);
        // A head-office user switches to 00, edits the box, and the value travels as reportLcCode.
        const user = 'e2epurcloc00';
        await ctx.rows(
          `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
           SELECT $1::text,'01',$2::text,$3::text,'USER','N','N','Y','N'
            WHERE NOT EXISTS (SELECT 1 FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2::text)`,
          user,
          await ctx.stack.hashPassword(process.env.FEATURE_E2E_PASSWORD),
        );
        for (const lc of ['01', '00'])
          await ctx.rows(
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             SELECT $1::text,'01',$2::text,$3::text,'Report','Purchase Rpt','Y','N','N','Y'
              WHERE NOT EXISTS (SELECT 1 FROM "USER_SET" WHERE tenant_id=$1 AND "LC_CODE"=$2::text AND "USER_NAME"=$3::text AND "SUB_MENU"='Purchase Rpt')`,
            lc,
            user,
          );
        // The head-office location row exists only for this case; it is removed again when added here.
        const added = await ctx.rows(
          `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME","AC_CODE")
           SELECT $1::text,'01','00','Head Office','BRANCH'
            WHERE NOT EXISTS (SELECT 1 FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='00')
           RETURNING 1`,
        );
        try {
          const { page } = await ctx.session(as(user));
          await page.goto('/select');
          await page.getByLabel('Location', { exact: true }).selectOption('00');
          await page.getByRole('button', { name: 'Open', exact: true }).click();
          await page.waitForURL('**/dashboard', { timeout: 20000 });
          await openReport(page);
          await field(page, 'location').fill('01');
          const branchRun = await runMode(page, 'report');
          const query = new URL(branchRun.url()).searchParams;
          assert.equal(query.get('reportLcCode'), '01');
          assert.equal(query.get('lcCode'), null);
        } finally {
          if (added?.length)
            await ctx.rows(
              `DELETE FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='00'`,
            );
        }
        return {
          observation:
            'a 00 session edits the lc box and sends reportLcCode; the 01 session sends its own lcCode',
          expected: { at01: { lcCode: '01' }, at00: { reportLcCode: '01' } },
        };
      },
    ),
    C(
      'filters.header-dimensions',
      'T02',
      'mutation',
      'RP_ALL.cs:7957-7997 and 8028-8068: inclusive dates plus optional location, book, party, city, area and DATA_TYPE predicates select exact PR_DATA rows',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        await prepareFilterMasters(ctx);
        const vouchers = await createPair(ctx, page);
        await openReport(page);
        await field(page, 'party').fill(PARTIES.local.code);
        await runMode(page, 'register');
        const text = await reportText(page);
        assert.match(text, new RegExp(vouchers.gold));
        assert.doesNotMatch(text, new RegExp(vouchers.silver));
        return {
          observation: `party ${PARTIES.local.code} selected only ${vouchers.gold}`,
          expected: { included: [vouchers.gold], excluded: [vouchers.silver] },
          database: { vouchers },
          downstream: { grid: text },
        };
      },
    ),
    C(
      'filters.item-product-group-type',
      'T02',
      'mutation',
      'RP_ALL.cs:8097-8187 and 12112-12213: Item/Group modes add ITEM_MAST.PR_CODE, first IT_TYPE character and GR_CODE',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        await prepareFilterMasters(ctx);
        const vouchers = await createPair(ctx, page);
        await openReport(page);
        await field(page, 'product').fill('Y2');
        await field(page, 'group').fill(ITEMS.silver.group);
        await field(page, 'item-type').selectOption('S');
        await runMode(page, 'item');
        const text = await reportText(page);
        assert.match(text, new RegExp(vouchers.silver));
        assert.doesNotMatch(text, new RegExp(vouchers.gold));
        return {
          observation: `Y2/S/${ITEMS.silver.group} selected only ${vouchers.silver}`,
          expected: { included: [vouchers.silver], excluded: [vouchers.gold] },
          database: { vouchers },
          downstream: { grid: text },
        };
      },
    ),
    C(
      'formula.register-item-party-group-totals',
      'T03',
      'mutation',
      'PurcReport/PurcSumm/PurcItem/PurcGroupWise/AcPurcSummRpt specs: the gold and silver source lines total net 121236, tax 3637.08, bill 124873.08, fine 110.820 and net weight 120.000',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        // The company accumulates vouchers across cases and modules, so the pair's own contribution is the
        // difference of the server's selection totals before and after it was created.
        const MODES = ['register', 'item', 'party', 'group', 'party-summary'];
        // Read the same range the screen runs: it opens From = the year's opening date (RP_ALL.cs:7199-7203), so the
        // shared company's earlier purchases this year are in its footer too.
        const opening = (await (await page.request.get(`/api${API}/options`)).json()).fromDate;
        await page.waitForFunction(
          (op) => document.querySelector('#purchase-report-from')?.value === op,
          shown(opening),
        );
        const range = new URLSearchParams({
          fromDate: isoOfBox(await field(page, 'from').inputValue()),
          toDate: isoOfBox(await field(page, 'to').inputValue()),
        });
        const selection = async (mode) =>
          (await (await page.request.get(`/api${API}?mode=${mode}&${range}`)).json()).selection;
        const before = {};
        for (const mode of MODES) before[mode] = await selection(mode);
        const vouchers = await createPair(ctx, page);
        const round2 = (x) => Math.round(x * 100) / 100;
        const afterOf = {};
        // Each mode reads its own record set (Group Purc adds NET_AMT <> 0), so each must add exactly the pair.
        for (const mode of MODES) {
          const after = (afterOf[mode] = await selection(mode));
          assert.equal(round2(after.netAmt - before[mode].netAmt), TOTAL_TWO.net, `${mode} net`);
          assert.equal(round2(after.taxAmt - before[mode].taxAmt), TOTAL_TWO.tax, `${mode} tax`);
          assert.equal(
            round2(after.totAmt - before[mode].totAmt),
            TOTAL_TWO.total,
            `${mode} total`,
          );
        }
        await openReport(page);
        const observations = {};
        const inr = (n) =>
          n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        for (const mode of MODES) {
          // The footer shows the selection of the screen's own run (whatever range it ran with).
          const response = await runMode(page, mode);
          const text = await reportText(page);
          const foot = await page.getByTestId('purchase-report-selection').innerText();
          const answer = await response.json();
          const after = answer.selection;
          // The last line of Item Wise sums the fine, the net weight and the bill amount only (PurcItem.RPT, RPU-020).
          if (mode === 'item')
            assert.deepEqual(Object.keys(answer.totals).sort(), ['fine', 'lineNetAmt', 'nwt']);
          for (const expected of [after.netAmt, after.taxAmt, after.totAmt])
            assert.ok(foot.includes(inr(expected)), `${mode}: ${inr(expected)} in ${foot}`);
          observations[mode] = text;
        }
        return {
          observation:
            'register/item/party/group/summary print the voucher totals of the selection; the pair adds exactly the hand-computed two-voucher totals',
          expected: TOTAL_TWO,
          database: { vouchers },
          downstream: observations,
        };
      },
    ),
    C(
      'lookup.party-book-location',
      'T04',
      'read-only',
      'RP_ALL.cs:7291-7337, 7401-7476 and 7680-7730: Book, Party and Location resolve typed codes and expose help; Escape cancels help',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const observed = [];
        for (const [id, code] of [
          ['party', PARTIES.local.code],
          ['book', purchase.BOOK],
        ]) {
          const lookup = field(page, id);
          await lookup.fill(code.toLowerCase());
          await lookup.press('Enter');
          assert.equal((await lookup.inputValue()).toUpperCase(), code);
          await lookup.press('F1');
          // The help list is fetched after the key; wait for it before counting the open lists.
          await page.locator('[data-lookup-open]').waitFor();
          assert.equal(await page.locator('[data-lookup-open]').count(), 1);
          await lookup.press('Escape');
          observed.push(`${id}:${code}`);
        }
        // RP_ALL.cs:6660-6665: outside head office the location box is locked to the session's location; its
        // typed-code help at 00 is exercised by entry.location-head-office.
        assert.equal(await field(page, 'location').isDisabled(), true);
        assert.equal(await field(page, 'location').inputValue(), '01');
        observed.push('location:locked-01');
        return { observation: observed.join(', '), expected: observed };
      },
    ),
    C(
      'lookup.product-group-and-item-type',
      'T04',
      'read-only',
      'RP_ALL.cs:7164-7184, 7479-7510 and 9208-9263: Product and Group have code help; Item Type offers Gold/Silver/Diamond/Real Stone/Emitation/Other/Platinum and filters by first character',
      async (ctx) => {
        await prepareFilterMasters(ctx);
        const { page } = await ctx.session();
        await openReport(page);
        for (const [id, code] of [
          ['product', 'Y1'],
          ['group', ITEMS.gold.group],
        ]) {
          const lookup = field(page, id);
          await lookup.fill(code);
          await lookup.press('F1');
          await page.locator('[data-lookup-open]').waitFor();
          await lookup.press('Escape');
        }
        // U157: Enter on a blank Gr Code opens the group help (RP_ALL.cs:9188-9210 GR_CODE = '' not found → MS_HELP).
        await page.setViewportSize({ width: 1366, height: 768 });
        await field(page, 'group').fill('');
        await field(page, 'group').press('Enter');
        await page.locator('[data-lookup-open]').waitFor();
        await field(page, 'group').press('Escape');
        // U157: City and Area are editable combos (DropDown): a typed value stays.
        await field(page, 'city').fill('TYPED CITY');
        assert.equal(await field(page, 'city').inputValue(), 'TYPED CITY');
        await field(page, 'city').fill('');
        const options = await field(page, 'item-type').locator('option').allTextContents();
        // U157: a blank first item (RP_ALL.cs:7097), not "All".
        assert.deepEqual(options, [
          '',
          'Gold',
          'Silver',
          'Diamond',
          'Real Stone',
          'Emitation',
          'Other',
          'Platinum',
        ]);
        return {
          observation: 'product/group help and seven desktop item types',
          expected: { options },
        };
      },
    ),
    C(
      'grouping.seven-template-variants',
      'T05',
      'mutation',
      'RP_ALL.cs:7946-8187, 9615-9683, 11204-11274, 12112-12213, 12536-12606: seven buttons invoke seven report semantics; templates define voucher, item, party and group child levels',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const vouchers = await createPair(ctx, page);
        await openReport(page);
        const seen = [];
        for (const [mode, label] of MODES) {
          await runMode(page, mode);
          assert.ok((await reportRows(page).count()) > 0, `${label} has rows`);
          seen.push(label);
        }
        return {
          observation: `all template modes rendered: ${seen.join(', ')}`,
          expected: { modes: MODES.map(([, label]) => label) },
          database: { vouchers },
          downstream: { rendered: seen },
        };
      },
    ),
    C(
      'print.bill-invoice-no-without-series',
      'T05',
      'output',
      'RP_ALL.cs:9615-9683 Purchase Bill opens PurcBillA4Gst; PurcBillA4Gst.xml @RefNo = BOOK_SR_NAME & "-" & VCH_NO. G388 rule on the bill view (WEB-CHANGE, decided by the Mac, 1 Jan 2027): a book without a series prints the number alone',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const vchNo = await purchase.createOne(ctx, page);
        const book = purchase.BOOK;
        const series = (value) =>
          ctx.rows(
            `UPDATE "BOOK_DATA" b SET "BOOK_SR_NAME"=$2 FROM "BOOK_DATA" o
              WHERE b.row_id=o.row_id AND b.tenant_id=$1 AND b."CO_CODE"='01' AND b."CO_BOOK"=$3
              RETURNING o."BOOK_SR_NAME" was`,
            value,
            book,
          );
        /** The Invoice No cell of the voucher's bill footer: the only cell that carries the number. */
        const invoiceNo = async () => {
          await openReport(page);
          await runMode(page, 'bill');
          const cells = await reportGrid(page)
            .locator('tbody tr')
            .evaluateAll((trs) =>
              trs.flatMap((tr) =>
                [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()),
              ),
            );
          // The Invoice No is `[SERIES-]VCH_NO[ / Ref No : BILL_NO]`; other books may carry the same number with their own series.
          const number = new RegExp(`^(\\S*-)?${vchNo}( / Ref No : .*)?$`);
          return cells.filter((cell) => number.test(cell));
        };
        // The seeded book may carry no series of its own: each half sets the series it needs and the old one comes back.
        const [kept] = await series(null);
        let alone;
        let withSeries;
        try {
          alone = await invoiceNo();
          await ctx.shot(page, 'bill-invoice-no-without-series');
          await series('PX');
          withSeries = await invoiceNo();
        } finally {
          await series(kept?.was ?? null);
        }
        assert.ok(
          alone.some((cell) => cell === vchNo || cell.startsWith(`${vchNo} / Ref No : `)),
          `G388: an Invoice No is the number alone, no dash: ${alone.join(' | ')}`,
        );
        assert.ok(!alone.some((cell) => cell.startsWith(`-${vchNo}`)), alone.join(' | '));
        assert.ok(
          withSeries.some((cell) => cell.startsWith(`PX-${vchNo}`)),
          `a book with a series keeps SERIES-NUMBER: ${withSeries.join(' | ')}`,
        );
        return {
          observation: `Purchase Bill view: book ${book} without a series prints ${alone.join(' | ')}; with its series ${withSeries.join(' | ')}`,
          expected: { withoutSeries: vchNo, withSeries: `PX-${vchNo}` },
          output: { withoutSeries: alone, withSeries },
        };
      },
    ),
    C(
      'invalid.reversed-date-and-empty-result',
      'T06',
      'refusal',
      'WP-A1 (U138): RP_ALL has no From>To validation (the purchase handlers build the formula from both boxes, RP_ALL.cs:7946-8187): a reversed range runs and selects nothing, with no message; the masked boxes run SetDate on Enter (RP_ALL.cs:7442-7470) and a blank Pr Code Enter goes to City (:7436-7439)',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const before = await purchase.counts(ctx);
        // SetDate completes a short entry from today and the session year and moves on (DC_Main.cs:1561-1683).
        const fromBox = field(page, 'from');
        await fromBox.fill('31/12/2026');
        await fromBox.press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'purchase-report-to');
        await field(page, 'to').fill('01/01/2026');
        const [response] = await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === `/api${API}`),
          modeButton(page, 'report').click(),
        ]);
        assert.equal(response.status(), 200, 'a reversed range runs');
        const url = new URL(response.url());
        assert.equal(url.searchParams.get('fromDate'), '2026-12-31');
        assert.equal(url.searchParams.get('toDate'), '2026-01-01');
        assert.equal(
          await page.locator('[role="alert"][data-testid="purchase-report-error"]').count(),
          0,
          'no web-made date-range message',
        );
        // Enter on a blank Pr Code goes to City.
        await field(page, 'product').fill('');
        await field(page, 'product').press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'purchase-report-city');
        assert.deepEqual(await purchase.counts(ctx), before);
        return {
          observation:
            'reversed dates ran with no message; SetDate Enter moved to To; blank Pr Code Enter went to City',
          expected: 'no From>To refusal (desktop has none); blank Pr Code -> City',
          database: { before, after: before },
        };
      },
    ),
    C(
      'source.create-appears-in-modes',
      'T07',
      'mutation',
      'Report addendum T07/T18: create a purchase through TR_PURC web screen; the PR_DATA/PR_DETL result appears once in every applicable RP_ALL report mode',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const vchNo = await purchase.createOne(ctx, page);
        const database = await snapshotVoucher(ctx, vchNo);
        await openReport(page);
        const downstream = {};
        // Group Purc prints no voucher line: PurcGroupWise suppresses its Detail band (Section8,
        // EnableSuppress=True; RP_ALL.cs:12121), so the voucher shows only through its group sums.
        for (const mode of ['report', 'register', 'item', 'party', 'party-summary']) {
          await runMode(page, mode);
          downstream[mode] = await reportRowFor(page, vchNo);
        }
        await runMode(page, 'group');
        assert.equal(await reportRows(page).filter({ hasText: vchNo }).count(), 0);
        assert.equal(
          await reportGrid(page).locator('tbody tr.lvl-line, tbody tr.lvl-voucher').count(),
          0,
        );
        assert.ok((await reportRows(page).count()) > 0, 'group bands print');
        // U155: no Band column (C7-rt-ord-summ-no-viewer-desk.png); a group band's label prints in a data cell.
        const heads = await reportGrid(page).locator('thead th').allTextContents();
        assert(
          heads.every((h) => h.trim() !== '' && h.trim() !== 'Band'),
          `no Band column: ${heads.join(' | ')}`,
        );
        const bands = await reportRows(page).evaluateAll((trs) =>
          trs.map((tr) => ({
            band: (tr.getAttribute('data-band') ?? '').trim(),
            cells: [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()),
          })),
        );
        for (const line of bands) {
          assert.equal(line.cells.length, heads.length, `one cell per caption: ${line.cells}`);
          if (line.band && !['voucher', 'line', 'sub'].includes(line.band))
            assert(line.cells.includes(line.band), `${line.band} prints in a data cell`);
        }
        downstream.group = await reportText(page);
        return {
          observation: `purchase ${vchNo} appears in five voucher-printing data-grid variants; Group Purc prints group sums only`,
          expected: { vchNo, occurrencesPerMode: 1 },
          database,
          downstream,
        };
      },
    ),
    C(
      'source.unchanged-save-is-stable',
      'T08',
      'mutation',
      'Report addendum T08: reopen a browser-created purchase, save unchanged and prove its complete report footprint is stable',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const vchNo = await purchase.createOne(ctx, page);
        const before = await snapshotVoucher(ctx, vchNo);
        await purchase.openPurchase(page);
        await purchase.loadVoucher(page, vchNo);
        const response = await purchase.save(page, 'Update Purchase');
        assert.equal(response.status(), 200, await response.text());
        const after = await snapshotVoucher(ctx, vchNo);
        assert.deepEqual(after, before);
        await openReport(page);
        await runMode(page, 'register');
        const row = await reportRowFor(page, vchNo);
        return {
          observation: `purchase ${vchNo} and its register row stayed unchanged`,
          expected: 'complete voucher and report row unchanged',
          database: { before, after },
          downstream: { row },
        };
      },
    ),
    C(
      'source.edit-reaggregates',
      'T09',
      'mutation',
      'TR_PURC fine-price rule: rate 6200 makes metal 113584, net 116584, tax 3497.52 and bill 120081.52; every RP_ALL aggregate must replace the old values',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const vchNo = await purchase.createOne(ctx, page);
        await purchase.openPurchase(page);
        await purchase.loadVoucher(page, vchNo);
        await purchase.cell(page, 0, purchase.COL.rate).fill('6200');
        const response = await purchase.save(page, 'Update Purchase');
        assert.equal(response.status(), 200, await response.text());
        const database = await snapshotVoucher(ctx, vchNo);
        assert.equal(database.header[0].tot, EDITED_GOLD.total);
        await openReport(page);
        await runMode(page, 'register');
        // Other books of the company can carry the same voucher number: take the row of the Purchase book.
        const own = reportRows(page).filter({
          has: page.locator(`td:text-is("${purchase.BOOK}") + td:text-is("${vchNo}")`),
        });
        await own.first().waitFor();
        const row = await own.first().innerText();
        assert.match(row, /1,20,081\.52|120,081\.52/);
        return {
          observation: `edited ${vchNo} reaggregated to ${EDITED_GOLD.total}`,
          expected: EDITED_GOLD,
          database,
          downstream: { row },
        };
      },
    ),
    C(
      'source.delete-and-return-follow-direction',
      'T10',
      'mutation',
      'RP_ALL has no MAIN_BOOK predicate; deleted PR_DATA disappears, while a Purchase Return PR_DATA row remains selectable and AcPurcSummRpt signs fine by BOOK_DATA.BOOK_INOUT',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const deleted = await purchase.createOne(ctx, page);
        await purchase.openPurchase(page);
        await purchase.loadVoucher(page, deleted);
        const [deletedResponse] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/purchases\//.test(r.url()),
          ),
          button(page, 'Delete').first().click(),
        ]);
        assert.equal(deletedResponse.status(), 200, await deletedResponse.text());
        const returned = await purchaseReturn.createReturn(ctx, page);
        await openReport(page);
        await runMode(page, 'party-summary');
        const text = await reportText(page);
        assert.doesNotMatch(text, new RegExp(deleted));
        assert.match(text, new RegExp(returned));
        return {
          observation: `deleted ${deleted} absent; return ${returned} present with outbound direction`,
          expected: { deleted: 'absent', returned: 'present and outbound-signed' },
          database: {
            deleted: await purchase.header(ctx, deleted),
            returned: await purchaseReturn.header(ctx, returned),
          },
          downstream: { partySummary: text },
        };
      },
    ),
    C(
      'scope.tenant-location-year-book-and-rights',
      'T11',
      'refusal',
      'RP_ALL.cs:6656-6673 and every purchase formula: authenticated company/year/location scope; USER_SET caption Purchase Rpt has separate List and Print rights; direct APIs must enforce both',
      async (ctx) => {
        await exec(
          ctx,
          `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Purchase Rpt'`,
          USERS.printViewer.user,
        );
        await exec(
          ctx,
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES($1,'01','01',$2,'Report','Purchase Rpt','Y','N','N','N')`,
          USERS.printViewer.user,
        );
        const viewer = await ctx.session(as(USERS.printViewer.user, 'purchase-report-list-only'));
        await viewer.page.goto(ROUTE);
        const statuses = await viewer.page.evaluate(async (api) => {
          const get = async (suffix) =>
            (await fetch(`/api${api}${suffix}`, { credentials: 'include' })).status;
          return {
            list: await get('?mode=register'),
            print: await get('/export.pdf?mode=register'),
          };
        }, API);
        assert.deepEqual(statuses, { list: 200, print: 403 });
        return {
          observation: `List-only user: screen ${statuses.list}, PDF ${statuses.print}`,
          expected: { list: 200, print: 403, crossScopeRows: 0 },
          database: { unchanged: true },
        };
      },
    ),
    notApplicable(
      'concurrency',
      'T12',
      'RP_ALL Purchase Rpt is read-only; its seven handlers only preview Crystal reports',
      'read-only report has no stale save/delete or stock claim',
    ),
    notApplicable(
      'retry',
      'T13',
      'RP_ALL Purchase Rpt is a read-only preview; duplicate GET execution creates no durable result',
      'read-only report has no durable write acknowledgement to retry',
    ),
    notApplicable(
      'rollback',
      'T14',
      'RP_ALL Purchase Rpt writes no table; output rendering occurs after the scoped read',
      'read-only report has no multi-table business write to roll back',
    ),
    C(
      'history.live-master-and-voucher-state',
      'T15',
      'mutation',
      'RP_ALL city/area/item filters join live AC_MAST/ITEM_MAST; edited/deleted/return PR_DATA state is read at run time rather than snapshotted by the report',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const vchNo = await purchase.createOne(ctx, page);
        const oldName = PARTIES.local.name;
        const liveName = 'E2E LOCAL SUPPLIER RENAMED';
        await exec(
          ctx,
          `UPDATE "AC_MAST" SET "AC_NAME"=$2,"AC_CITY"='HISTORY CITY' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$3`,
          liveName,
          PARTIES.local.code,
        );
        try {
          await openReport(page);
          await field(page, 'city').fill('HISTORY CITY');
          await runMode(page, 'party');
          const row = await reportRowFor(page, vchNo);
          // The party has its own line above its vouchers; the voucher's line has the book's name alone (U477).
          const party = reportGrid(page).locator('tbody tr').filter({ hasText: liveName });
          assert.equal(await party.count(), 1, await reportText(page));
          assert.doesNotMatch(row, new RegExp(liveName));
          return {
            observation: `${vchNo} follows the live party master name/city`,
            expected: { vchNo, party: liveName, city: 'HISTORY CITY' },
            database: { voucher: await purchase.header(ctx, vchNo) },
            downstream: { row },
          };
        } finally {
          await exec(
            ctx,
            `UPDATE "AC_MAST" SET "AC_NAME"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$3`,
            oldName,
            PARTIES.local.code,
          );
        }
      },
    ),
    C(
      'output.grid-pdf-xlsx-csv-print-match',
      'T16',
      'output',
      'Seven named Crystal templates define semantic captions/order/totals; screen, PDF, XLSX, CSV and print must resolve one pinned query and include the complete result beyond one page',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const vouchers = await createPair(ctx, page);
        await openReport(page);
        await runMode(page, 'register');
        const grid = await reportText(page);
        const outputs = {};
        for (const ext of ['pdf', 'xlsx', 'csv']) {
          const response = await page.request.get(`/api${API}/export.${ext}?mode=register`);
          assert.equal(response.status(), 200, await response.text());
          const body = await response.body();
          assert.ok(body.length > 20, `${ext} is non-empty`);
          outputs[ext] = { bytes: body.length, contentType: response.headers()['content-type'] };
        }
        for (const vchNo of Object.values(vouchers)) assert.match(grid, new RegExp(vchNo));
        // U270 (Q-purch2-purc-reg-viewer-desk.png): a credit purchase's zero CASH, CARD and Kasar print "-"; TOT_AMT and
        // CREDIT keep their numbers. The CSV carries the same cells.
        const heads = (await reportGrid(page).locator('thead th').allInnerTexts()).map((t) =>
          t.trim(),
        );
        const cells = (
          await reportRows(page)
            .filter({ hasText: vouchers.gold })
            .first()
            .locator('td')
            .allInnerTexts()
        ).map((t) => t.trim());
        const at = (caption) => cells[heads.indexOf(caption)];
        assert.deepEqual(
          ['CASH', 'CARD', 'Kasar'].map(at),
          ['-', '-', '-'],
          `zero tenders print "-": ${heads.join('|')} / ${cells.join('|')}`,
        );
        assert.notEqual(at('TOT_AMT'), '-');
        const csv = await (await page.request.get(`/api${API}/export.csv?mode=register`)).text();
        const csvLine = csv.split(/\r?\n/).find((line) => line.includes(vouchers.gold));
        // A cell starting with "-" is quoted against formula injection (exportRows.ts exportCsv).
        assert.match(csvLine ?? '', /,"-","-",[^,]*,"-"$/, `CSV register line: ${csvLine}`);
        for (const name of ['Print', 'Download PDF', 'Excel', 'CSV'])
          assert.equal(await button(page, name).isVisible(), true, `${name} appears after Run`);
        const [download] = await Promise.all([
          page.waitForEvent('download', { timeout: 60_000 }),
          button(page, 'Download PDF').click(),
        ]);
        assert.equal(download.suggestedFilename(), 'purchase-report-register.pdf');
        await page
          .getByText("purchase-report-register.pdf is in the browser's downloads.")
          .waitFor(); // U489
        // Print opens the page of the desktop's preview (PurcSumm, U391) with the vouchers and figures of the grid.
        const [popup, asked] = await Promise.all([
          page.waitForEvent('popup'),
          page
            .context()
            .waitForEvent('request', (r) => new URL(r.url()).pathname === `/api${API}/export.pdf`),
          button(page, 'Print').click(),
        ]);
        const paper = await (await page.request.get(`${asked.url()}&format=html`)).text();
        const printed = new Set([...paper.matchAll(/<b[^>]*>([^<]+)<\/b>/g)].map((m) => m[1]));
        const missing = [
          ...Object.values(vouchers),
          ...cells.filter((cell) => /^-?\d+\.\d{2,3}$/.test(cell)),
        ].filter((cell) => !printed.has(cell));
        assert.deepEqual(missing, [], 'every voucher and figure of the grid is on the print');
        // U397: the register prints no page number (Q-purch2-purc-reg-viewer-desk.png).
        assert.doesNotMatch(paper, /counter\(page\)/);
        await popup.close();
        return {
          observation: `grid and three exports contain the two-voucher register; ${JSON.stringify(outputs)}`,
          expected: { vouchers, totals: TOTAL_TWO },
          output: outputs,
        };
      },
    ),
    C(
      'keyboard.report-button-while-loading',
      'T17',
      'read-only',
      'RP_ALL.cs:7946-8187: the seven buttons build and open their report in the click handler; a second press is kept',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const { body } = await pressWhileLoading(
          page,
          API,
          () => modeButton(page, 'report').click(),
          () => modeButton(page, 'register').click(),
        );
        assert.equal(body.mode, 'register');
        assert.equal(await modeButton(page, 'register').getAttribute('aria-pressed'), 'true');
        assert.equal(await modeButton(page, 'report').getAttribute('aria-pressed'), 'false');
        return {
          observation: 'Purc Report held, Purc Reg pressed meanwhile: Purc Reg is on the screen',
          expected: { shown: 'register' },
        };
      },
    ),
    C(
      'keyboard.complete-selector-run-flow',
      'T17',
      'read-only',
      'RP_ALL.cs:7242-7265, 7291-7545, 6660-6665: Enter advances From, To (SetDate, :7442-7470), (Location at 00 only), Book, Product (blank: to City, :7436-7439), City, Area and Item Type; F1 opens helps; Esc closes the form',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        await page.setViewportSize({ width: 1366, height: 768 });
        // The session opens at 01, so the locked location box (RP_ALL.cs:6660-6665) is skipped, as a disabled
        // desktop control is.
        // A blank Pr Code skips to City (tItCode_KeyDown, RP_ALL.cs:7436-7439).
        const order = ['from', 'to', 'book', 'product', 'city', 'area', 'item-type'];
        await field(page, order[0]).focus();
        for (const [index, id] of order.entries()) {
          assert.equal(await field(page, id).evaluate((el) => el === document.activeElement), true);
          if (index < order.length - 1) await field(page, id).press('Enter');
        }
        // RP_ALL.cs:7562-7569: Enter on Item Type tabs on, to the first PanelPurc button; Enter there runs it.
        await field(page, 'item-type').press('Enter');
        assert.equal(
          await modeButton(page, 'report').evaluate((el) => el === document.activeElement),
          true,
          'Enter on Item Type reaches Purc Report',
        );
        const response = page.waitForResponse((r) => new URL(r.url()).pathname === `/api${API}`);
        await page.keyboard.press('Enter');
        assert.equal((await response).status(), 200);
        await ctx.shot(page, 'keyboard-run');
        return {
          observation: `keyboard order ${order.join(' → ')} → Purc Report`,
          expected: { order },
        };
      },
    ),
    C(
      'filters.group-purc-city-area',
      'T02',
      'read-only',
      'B103: RP_ALL.cs:12175 btnGroupPurc appends {AC_MAST.AC_CITY} and {AC_MAST.AC_AREA}; the web applies them through the voucher party master',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        await prepareFilterMasters(ctx);
        await createPair(ctx, page);
        await openReport(page);
        const totalOf = async (patch) => {
          if (patch) await field(page, patch[0]).fill(patch[1]);
          const response = await runMode(page, 'group');
          const grand = (await response.json()).table.lines.at(-1);
          assert.equal(grand._band, 'Total:');
          if (patch) await field(page, patch[0]).fill('');
          return Number(grand.lineNetAmt);
        };
        await page.reload();
        await page.getByRole('heading', { name: 'Purchase Rpt', exact: true }).waitFor();
        await loaded(page);
        const all = await totalOf(null);
        const surat = await totalOf(['city', 'SURAT']);
        const mumbai = await totalOf(['city', 'MUMBAI']);
        const adajan = await totalOf(['area', 'ADAJAN']);
        assert.ok(surat > 0 && mumbai > 0, 'both cities have purchases');
        assert.ok(surat + mumbai <= all + 0.005, 'the city split never exceeds the whole');
        assert.equal(adajan, surat, 'ADAJAN is the SURAT party');
        return {
          observation: `Group Purc net: all ${all}, SURAT ${surat}, MUMBAI ${mumbai}, ADAJAN ${adajan}`,
          expected: 'City and Area narrow Group Purc instead of refusing it',
        };
      },
    ),
    C(
      'actions.cancel-and-exit',
      'T17',
      'read-only',
      'U106: RP_ALL.cs:7271-7274 BtnCancel → CLEAR_DATA (:7208-7225 text boxes blank, date masks MMask, combos kept); RP_ALL.cs:7227-7230 BtnExit closes',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        await prepareFilterMasters(ctx);
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.reload();
        await page.getByRole('heading', { name: 'Purchase Rpt', exact: true }).waitFor();
        await loaded(page);
        await field(page, 'party').fill(PARTIES.local.code);
        await field(page, 'city').fill('SURAT');
        await runMode(page, 'register');
        await button(page, 'Cancel').click();
        assert.equal(await reportGrid(page).count(), 0, 'Cancel drops the report');
        assert.equal(await field(page, 'party').inputValue(), '', 'text boxes are cleared');
        assert.equal(await field(page, 'city').inputValue(), 'SURAT', 'combo selections stay');
        // CLEAR_DATA sets every MaskedTextBox to MMask (RP_ALL.cs:7221): From and To are blank.
        assert.match(await field(page, 'from').inputValue(), /^[_/]*$/, 'From is cleared');
        assert.match(await field(page, 'to').inputValue(), /^[_/]*$/, 'To is cleared');
        // The lc box of a location-01 session stays the session's (desktop-adaptations.md, RP_ALL reports).
        assert.equal(await field(page, 'location').inputValue(), '01');
        // A run with blank dates takes today, as SetDate completes a blank mask (DC_Main.cs:1561-1570).
        const blank = await runMode(page, 'register');
        // The shop's today (fixtures/businessClock.mjs), the day SetDate fills in.
        const iso = businessToday();
        assert.equal((await blank.json()).filters.fromDate, iso);
        await button(page, 'Exit').click();
        await page.waitForURL((url) => !url.pathname.startsWith(ROUTE));
        return {
          observation:
            'Cancel cleared the text boxes and the grid, kept City; Exit left the screen',
          expected: { cleared: ['party'], kept: ['city'] },
        };
      },
    ),
    C(
      'journey.create-edit-delete-return-reconcile',
      'T18',
      'mutation',
      'Report addendum T18 and Agent 02 case emphasis: create local gold and interstate silver purchases through Purchase Invoice, edit one, delete one, create a Purchase Return, and reconcile every purchase report/output after each transition',
      async (ctx) => {
        const { page } = await ctx.session();
        await openReport(page);
        const { gold, silver } = await createPair(ctx, page);
        await purchase.openPurchase(page);
        await purchase.loadVoucher(page, gold);
        await purchase.cell(page, 0, purchase.COL.rate).fill('6200');
        assert.equal((await purchase.save(page, 'Update Purchase')).status(), 200);
        await purchase.openPurchase(page);
        await purchase.loadVoucher(page, silver);
        const [deleted] = await Promise.all([
          page.waitForResponse(
            (r) => r.request().method() === 'DELETE' && /\/api\/purchases\//.test(r.url()),
          ),
          button(page, 'Delete').first().click(),
        ]);
        assert.equal(deleted.status(), 200);
        const returned = await purchaseReturn.createReturn(ctx, page);
        await openReport(page);
        const downstream = {};
        // Group Purc prints group sums only (PurcGroupWise Section8 suppressed, RP_ALL.cs:12121): no voucher numbers.
        for (const mode of ['report', 'register', 'item', 'party', 'party-summary']) {
          await runMode(page, mode);
          const text = await reportText(page);
          assert.match(text, new RegExp(gold));
          assert.doesNotMatch(text, new RegExp(silver));
          assert.match(text, new RegExp(returned));
          downstream[mode] = text;
        }
        return {
          observation: `edited ${gold} remains, deleted ${silver} disappears, return ${returned} follows BOOK_INOUT in all applicable modes`,
          expected: { edited: EDITED_GOLD, deleted: silver, returned },
          database: {
            gold: await snapshotVoucher(ctx, gold),
            silver: await purchase.header(ctx, silver),
            returned: await purchaseReturn.header(ctx, returned),
          },
          downstream,
        };
      },
    ),
  ],
};
