import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';
import { SECOND_TENANT } from '../harness.mjs';

/**
 * Feature: Reports → Ledger Report (desktop RP_LEDR, web /reports/account-ledger).
 *
 * RP_LEDR is a READ-ONLY report (MDI_FORM.cs:8871-8880 opens it; it writes nothing). So the mutation
 * groups T07-T10 and T12-T14 are not applicable, each with a recorded reason. The applicable groups:
 *   T01 defaults and the single primary action; T02 the selectors; T03 the view switch (summary vs
 *   ageing recalculates); T04 the account lookup; T05 the drill-down child rows; T06 the empty-account
 *   refusal (no request, visible message); T11 rights/scope; T15 the With-Zero filter effect; T16 the
 *   PDF/Excel/CSV outputs; T17 Enter/Esc keyboard; T18 the summary -> detail drill-down journey.
 *
 * Expected values are derived from the desktop arithmetic (RP_LEDR.cs:6408/6417/6426 for the summary
 * sign split; :6989-7160 for running balances; :9877-10282 for FIFO ageing), seeded into AC_DATA/AC_MAST
 * directly because the report has no web writer.
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `account-ledger.${id}`,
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

const ROUTE = '/reports/account-ledger';
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
const button = (page, name) => page.getByRole('button', { name, exact: true });

/** Codes/names the cases own, so cleanup is exact. */
const CODES = ['Z100', 'Z200', 'Z300', 'Z400', 'Z500', 'Z600', 'Z700', 'Z800'];

async function cleanCase(ctx) {
  await exec(
    ctx,
    `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE" = ANY($2::text[])`,
    CODES,
  );
  await exec(
    ctx,
    `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" = ANY($2::text[])`,
    CODES,
  );
  await exec(ctx, `DELETE FROM "REMARK_DATA" WHERE tenant_id=$1 AND "VCH_NO" LIKE 'Z%'`);
  await exec(
    ctx,
    `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Ledger Report'`,
    USERS.printViewer.user,
  );
}

async function seedAccount(ctx, code, name, extra = {}) {
  await exec(
    ctx,
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_CITY","AC_MOBILE",
       "AC_TYPE","AC_KHATA_NO","AC_AREA","AC_STATE","AC_REF_CODE")
     VALUES($1,'01','01',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    code,
    name,
    extra.gr ?? 'DEBTOR',
    extra.city ?? 'RAJKOT',
    extra.mobile ?? '9000000009',
    extra.type ?? null,
    extra.khata ?? null,
    extra.area ?? null,
    extra.state ?? null,
    extra.ref ?? null,
  );
}

let seq = 0;
async function seedLeg(ctx, code, o) {
  seq += 1;
  await exec(
    ctx,
    `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY",
       "BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_TYPE","SIGN","FINE_WT","ENTRY_TIME","DATA_TYPE")
     VALUES($1,'01','01',$2,$3,$4,'SAL',$5::date,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::timestamp,'A')`,
    ctx.coYear ?? yearOf(),
    o.book ?? 'SL',
    o.vchNo,
    o.date,
    `${ctx.tenantId}-ZK${seq}`,
    o.bookName ?? 'SALES',
    code,
    o.ldCode ?? null,
    o.cr ?? 0,
    o.dr ?? 0,
    o.itType ?? null,
    o.sign ?? null,
    o.fine ?? null,
    o.entry ?? `${o.date} 09:00:00`,
  );
}

function yearOf() {
  const now = new Date();
  const start = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

/** The business day (Asia/Kolkata, B37): the screen's To box opens on it (RP_LEDR.cs:4596). */
function businessToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

/** The desktop screen opens with the Op Balance row when anything precedes From; these dates bound the 2024 legs. */
const FROM_2024 = '2024-04-01';
const TO_2024 = '2024-04-30';

/** Fill the two date boxes (they open on the year opening and today, RP_LEDR.cs:4595-4596). */
async function setDates(page, from, to) {
  await page.locator('#al-from').fill(from);
  await page.locator('#al-to').fill(to);
}

/** Open Ledger Detail (or Voucher Summary) of one account for a period. */
async function openDrill(page, view, code, from = FROM_2024, to = TO_2024) {
  await openScreen(page);
  await page.locator('#al-view').selectOption(view);
  await page.getByLabel('Account', { exact: true }).fill(code);
  await setDates(page, from, to);
  await button(page, 'Run').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="ledger-detail-grid"]'));
}

/**
 * Press Run (or the given key in a field) and return what the report route answered: its address and the account
 * names, so a case judges the answer the screen received and never the rows of an earlier run still on screen.
 */
async function runSummary(page, trigger) {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/reports/account-ledger?view=summary')),
    trigger ? trigger() : button(page, 'Run').click(),
  ]);
  assert.equal(res.status(), 200);
  const body = await res.json();
  return {
    url: new URL(res.url()),
    names: body.rows.map((r) => r.acName),
    rows: body.rows,
  };
}

/** The text of every cell of the n-th body row of the drill-down grid. */
async function rowCells(page, n) {
  const row = page.locator('[data-testid="ledger-detail-grid"] tbody tr').nth(n);
  return (await row.locator('td').allInnerTexts()).map((c) => c.trim());
}

/** The footer cells of the drill-down grid. */
async function footCells(page) {
  const row = page.locator('[data-testid="ledger-detail-grid"] tfoot tr').first();
  return (await row.locator('td').allInnerTexts()).map((c) => c.trim());
}

async function openScreen(page) {
  await page.goto(ROUTE);
  await page.getByRole('heading', { name: 'Ledger Report', exact: true }).waitFor();
}

async function withCase(ctx, fn) {
  await cleanCase(ctx);
  try {
    return await fn();
  } finally {
    await cleanCase(ctx);
  }
}

/** Scenario A account: money -40 -> Dr 40; gold +1.75 -> Cr; silver -6.25 -> Dr. */
async function seedAlpha(ctx) {
  await seedAccount(ctx, 'Z100', 'ZZ ALPHA');
  await seedLeg(ctx, 'Z100', { vchNo: 'Z0001', date: '2024-04-01', cr: 100 });
  await seedLeg(ctx, 'Z100', { vchNo: 'Z0002', date: '2024-04-02', dr: 140 });
  await seedLeg(ctx, 'Z100', {
    vchNo: 'Z0003',
    date: '2024-04-03',
    itType: 'G',
    sign: '+',
    fine: 2.5,
  });
  await seedLeg(ctx, 'Z100', {
    vchNo: 'Z0004',
    date: '2024-04-04',
    itType: 'G',
    sign: '-',
    fine: 0.75,
  });
  await seedLeg(ctx, 'Z100', {
    vchNo: 'Z0005',
    date: '2024-04-05',
    itType: 'S',
    sign: '-',
    fine: 6.25,
  });
}

/**
 * WP-20 print account Z600 (cases.md output.gold-figures): opening before the from date CR 100, G+ 1.5, S+ 2.256;
 * 2024-05-10 DR 40 with G- 0.5; 2024-06-15 CR 60 with G+ 2.0 and S- 1.0.
 */
const PRINT_FROM = '2024-04-01';
const PRINT_TO = '2024-06-30';
async function seedPrintAccount(ctx) {
  await seedAccount(ctx, 'Z600', 'ZZ PRINT');
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6001',
    date: '2024-03-31',
    cr: 100,
    itType: 'G',
    sign: '+',
    fine: 1.5,
  });
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6002',
    date: '2024-03-31',
    itType: 'S',
    sign: '+',
    fine: 2.256,
  });
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6003',
    date: '2024-05-10',
    dr: 40,
    itType: 'G',
    sign: '-',
    fine: 0.5,
  });
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6004',
    date: '2024-06-15',
    cr: 60,
    itType: 'G',
    sign: '+',
    fine: 2.0,
  });
  await seedLeg(ctx, 'Z600', {
    vchNo: 'Z6005',
    date: '2024-06-15',
    bookName: 'FINE JV',
    itType: 'S',
    sign: '-',
    fine: 1.0,
  });
}

/** Run the summary for the print dates and double-click Z600 into its detail drill-down. */
async function drillIntoPrintAccount(page) {
  await openScreen(page);
  await page.locator('#al-from').fill(PRINT_FROM);
  await page.locator('#al-to').fill(PRINT_TO);
  await button(page, 'Run').click();
  const row = page.locator('table.grid tbody tr', { hasText: 'ZZ PRINT' }).first();
  await row.waitFor();
  await row.dblclick();
  await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'detail');
  await button(page, 'Gold').waitFor();
}

/** Click a print button, answer the layout question, and return the question and the PDF response. */
async function pressPrint(page, name, answerYes) {
  let question = null;
  // The harness accepts every dialog by default; this print answers its own question, then restores it.
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    question = dialog.message();
    void (answerYes ? dialog.accept() : dialog.dismiss());
  });
  try {
    const [response] = await Promise.all([
      page.waitForResponse((r) =>
        /\/api\/reports\/account-ledger\/[a-z-]+\/export\.pdf/.test(r.url()),
      ),
      button(page, name).click(),
    ]);
    return {
      question,
      url: response.url(),
      status: response.status(),
      type: response.headers()['content-type'] ?? '',
    };
  } finally {
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => void dialog.accept());
  }
}

/** The JSON behind a print: the same query the PDF used, from its data route. */
async function printData(page, pdfUrl) {
  const path = new URL(pdfUrl).pathname.replace('/export.pdf', '') + new URL(pdfUrl).search;
  return page.evaluate(async (p) => {
    const res = await fetch(p, { credentials: 'include' });
    return { status: res.status, body: await res.json() };
  }, path);
}

export const accountLedger = {
  feature: 'account-ledger',
  title: 'Reports → Ledger Report (RP_LEDR)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/reports/account-ledger/page.tsx',
    'web/apps/web/app/(app)/reports/account-ledger/useAccountLedger.ts',
    'web/apps/web/app/(app)/reports/account-ledger/AccountLedgerGrid.tsx',
    'web/apps/web/app/(app)/reports/account-ledger/types.ts',
    'web/apps/api/src/modules/reports/accountLedgerReport.ts',
    'web/apps/api/src/modules/reports/accountLedgerQueries.ts',
    'web/apps/api/src/modules/reports/accountLedgerShared.ts',
    'web/apps/api/src/modules/reports/accountLedgerDefaults.ts',
    'web/apps/api/src/modules/reports/ledgerZoom.ts',
    'web/apps/api/src/routes/accountLedger.ts',
    'web/apps/api/src/routes/ledgerFinePrints.ts',
    'web/apps/api/src/modules/reports/ledgerFinePrints.ts',
    'web/apps/api/src/modules/reports/ledgerFineSources.ts',
    'web/apps/web/test/features/modules/accountLedger.mjs',
  ],
  fixtureManifest: { base: 'seedCompany; cases seed AC_DATA/AC_MAST/REMARK_DATA directly' },
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    C(
      'entry.defaults',
      'T01',
      'read-only',
      'MDI_FORM.cs:8871-8880 opens RP_LEDR; the summary is the default view; the single main action is Run',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await ctx.session();
          await openScreen(page);
          const primaries = (await page.locator('main button.primary').allInnerTexts()).map((t) =>
            t.trim(),
          );
          assert.deepEqual(primaries, ['Run']);
          assert.equal(await page.locator('#al-view').inputValue(), 'summary');
          return { observation: 'summary default; one primary Run', expected: { primaries } };
        }),
    ),
    C(
      'summary.sign-split',
      'T03',
      'read-only',
      'AcSumm (:6408/6417/6426): money Σ(CR-DR); gold/silver signed fine; negative -> Dr, positive -> Cr',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          await button(page, 'Run').click();
          const row = page.locator('table.grid tbody tr', { hasText: 'ZZ ALPHA' }).first();
          await row.waitFor();
          const cells = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
          // Sr, Name, Mobile, DrAmt, CrAmt, DrGold, CrGold, DrSilver, CrSilver
          assert.equal(cells[3], '40.00'); // Dr Amt
          assert.equal(cells[4], ''); // Cr Amt blank
          assert.equal(cells[6], '1.750'); // Cr Gold
          assert.equal(cells[7], '6.250'); // Dr Silver
          return {
            observation: 'ALPHA splits to Dr 40 / Cr Gold 1.750 / Dr Silver 6.250',
            expected: { drAmt: '40.00', crGold: '1.750', drSilver: '6.250' },
          };
        }),
    ),
    C(
      'filter.account-lookup',
      'T04',
      'read-only',
      'RP_LEDR account selector (F1 opens the help; a typed code resolves): the web account LookupPicker',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          const lookup = page.getByLabel('Account', { exact: true });
          await lookup.click();
          await lookup.fill('ZZ');
          // the dropdown lists the matching account
          await page.getByText('ZZ ALPHA', { exact: false }).first().waitFor();
          return { observation: 'account lookup lists ZZ ALPHA', expected: { typed: 'ZZ' } };
        }),
    ),
    C(
      'drill.detail-children',
      'T05',
      'read-only',
      'DGV_DETL_FILL (:6862-7266): a selected account shows its per-voucher detail rows with running balances',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          await page.locator('#al-view').selectOption('detail');
          await page.getByLabel('Account', { exact: true }).fill('Z100');
          // From opens on the year opening (U07); the legs are dated April 2024, so the period is typed.
          await setDates(page, FROM_2024, TO_2024);
          await button(page, 'Run').click();
          await page.locator('table.grid tbody tr').first().waitFor();
          const count = await page.locator('table.grid tbody tr').count();
          assert.ok(count >= 5, `detail shows the legs (got ${count})`);
          return { observation: `detail drill shows ${count} rows`, expected: { atLeast: 5 } };
        }),
    ),
    C(
      'entry.default-dates',
      'T01',
      'read-only',
      'RP_LEDR.cs:4595 {{mFromDt.Text = Conversions.ToString(DC_Main.MOp_dt);}} and :4596 {{mToDt.Text = Conversions.ToString(DC_Main.MsSysDate);}}: From opens on the year opening date, To on today (U07); Cancel resets them (CLEAR_DATA :4629-4630)',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await ctx.session();
          await openScreen(page);
          const opening = `${yearOf().slice(0, 4)}-04-01`;
          await page.waitForFunction(() => document.querySelector('#al-from')?.value);
          assert.equal(await page.locator('#al-from').inputValue(), opening);
          assert.equal(await page.locator('#al-to').inputValue(), businessToday());
          // Typed dates are kept until Cancel puts the defaults back.
          await setDates(page, FROM_2024, TO_2024);
          await button(page, 'Cancel').click();
          await page.waitForFunction(
            (o) => document.querySelector('#al-from')?.value === o,
            opening,
          );
          assert.equal(await page.locator('#al-to').inputValue(), businessToday());
          return {
            observation: 'From = year opening, To = today; Cancel restores both',
            expected: { from: opening, to: businessToday() },
          };
        }),
    ),
    C(
      'drill.op-balance-row',
      'T05',
      'read-only',
      'RP_LEDR.cs:7023-7083 {{((DataGridView)dGV_DETL)[1, DC_Main.R].Value = "Op Balance";}}: the first row of Ledger Detail carries the balance before From as Dr/Cr, takes Sr 1, and the next voucher is Sr 2 (B111)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          // Z100 before 03/04/2024: Cr 100 - Dr 140 = Dr 40; gold and silver 0.
          await openDrill(page, 'detail', 'Z100', '2024-04-03', TO_2024);
          // Sr, Book, Vch No, Date, Party, Cr Amt, Dr Amt, Bal Amt, Cr/Dr, Cr Gold, Dr Gold, Bal Gold, Cr/Dr,
          // Cr Silver, Dr Silver, Bal Silver, Cr/Dr, Remark.
          const op = await rowCells(page, 0);
          assert.deepEqual(op.slice(0, 9), [
            '1',
            'Op Balance',
            '',
            '',
            '',
            '',
            '40.00',
            '40.00',
            'Dr',
          ]);
          const first = await rowCells(page, 1);
          assert.equal(first[0], '2');
          assert.equal(first[2], 'Z0003');
          assert.equal(first[9], '2.500'); // Cr Gold
          assert.equal(first[11], '2.500'); // Bal Gold
          assert.equal(first[12], 'Cr');
          assert.equal(
            await page.locator('[data-testid="ledger-detail-grid"] tbody tr').count(),
            4,
          );
          // The footer counts the opening row: Dr 40.00, gold Cr 2.500 / Dr 0.750 (bal 1.750 Cr), silver Dr 6.250.
          const foot = await footCells(page);
          assert.deepEqual(foot.slice(0, 5), ['Total', '', '40.00', '40.00', 'Dr']);
          assert.deepEqual(foot.slice(5, 9), ['2.500', '0.750', '1.750', 'Cr']);
          assert.deepEqual(foot.slice(9, 13), ['', '6.250', '6.250', 'Dr']);
          // With nothing before From there is no Op Balance row and the first voucher is Sr 1.
          await setDates(page, '2024-01-01', TO_2024);
          await button(page, 'Run').click();
          await page.waitForFunction(
            () =>
              document.querySelector('[data-testid="ledger-detail-grid"] tbody tr td:nth-child(2)')
                ?.textContent !== 'Op Balance',
          );
          assert.equal((await rowCells(page, 0))[0], '1');
          assert.equal((await rowCells(page, 0))[2], 'Z0001');
          return {
            observation:
              'Op Balance is Sr 1 with Dr 40.00; the footer includes it; absent when nothing precedes From',
            expected: { opening: '40.00 Dr', footerDr: '40.00' },
          };
        }),
    ),
    C(
      'drill.footer-includes-opening',
      'T05',
      'read-only',
      'RP_LEDR.cs:7197-7231 and :7841-7900, :7994-8040: the Dr/Cr footer of Ledger Detail and Voucher Summary starts from the Op Balance row (Mac QA 1 Dec: Cr 1,965.50 instead of 3,199.50, gold 0 instead of 8.370)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAccount(ctx, 'Z700', 'ZZ OPENING');
          await seedLeg(ctx, 'Z700', { vchNo: 'Z7001', date: '2024-03-20', cr: 1234 });
          await seedLeg(ctx, 'Z700', {
            vchNo: 'Z7002',
            date: '2024-03-21',
            itType: 'G',
            sign: '+',
            fine: 8.37,
          });
          await seedLeg(ctx, 'Z700', { vchNo: 'Z7003', date: '2024-04-15', cr: 1965.5 });
          const { page } = await ctx.session();
          for (const view of ['detail', 'voucher-summary']) {
            await openDrill(page, view, 'Z700');
            const op = await rowCells(page, 0);
            assert.equal(op[1], 'Op Balance', `${view}: opening row`);
            assert.equal(op[5], '1,234.00', `${view}: opening Cr`);
            assert.equal(op[9], '8.370', `${view}: opening gold Cr`);
            const foot = await footCells(page);
            assert.equal(foot[1], '3,199.50', `${view}: footer Cr Amt`);
            assert.equal(foot[3], '3,199.50', `${view}: footer balance`);
            assert.equal(foot[4], 'Cr');
            assert.equal(foot[5], '8.370', `${view}: footer Cr Gold`);
            assert.equal(foot[7], '8.370', `${view}: footer gold balance`);
          }
          return {
            observation: 'footer Cr 3,199.50 and gold 8.370 in both drill-downs',
            expected: { footerCr: '3,199.50', footerGold: '8.370' },
          };
        }),
    ),
    C(
      'drill.balance-tiles-cr-dr',
      'T05',
      'read-only',
      'RP_LEDR.cs:7038-7042 {{((DataGridView)dGV_DETL)[9, DC_Main.R].Value = "Cr";}} / "Dr": balances are a size with Cr or Dr, not a signed number (U114)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          await openDrill(page, 'detail', 'Z100');
          const tile = async (id) =>
            (await page.getByTestId(id).locator('.kpi').innerText()).trim();
          // Z100 ends Dr 40.00, gold Cr 1.750, silver Dr 6.250; nothing precedes 01/04/2024 so the opening is 0.00.
          assert.equal(await tile('tile-opening'), '0.00');
          assert.equal(await tile('tile-closing'), '40.00 Dr');
          assert.equal(await tile('tile-gold'), '1.750 Cr');
          assert.equal(await tile('tile-silver'), '6.250 Dr');
          // The same account from 03/04/2024 opens Dr 40.00.
          await setDates(page, '2024-04-03', TO_2024);
          await button(page, 'Run').click();
          await page.waitForFunction(
            () =>
              document.querySelector('[data-testid="tile-opening"] .kpi')?.textContent ===
              '40.00 Dr',
          );
          assert.equal(await tile('tile-closing'), '40.00 Dr');
          return {
            observation: 'tiles read 40.00 Dr / 1.750 Cr / 6.250 Dr, no minus sign',
            expected: { closing: '40.00 Dr', gold: '1.750 Cr', silver: '6.250 Dr' },
          };
        }),
    ),
    C(
      'drill.first-remark',
      'T05',
      'read-only',
      'RP_LEDR.cs:6894 {{ORDER BY SR_NO}} and :7178-7181 {{dataView2[0]["VCH_REMARK"]}}: the Remark column shows the voucher first remark only (U115)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          await exec(
            ctx,
            `INSERT INTO "REMARK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_REMARK")
             VALUES($1,'01','01',$2,'SL','Z0003',2,'ZZ second line'),
                   ($1,'01','01',$2,'SL','Z0003',1,'ZZ first line'),
                   ($1,'01','01','1999-2000','SL','Z0003',0,'ZZ other year')`,
            ctx.coYear ?? yearOf(),
          );
          const { page } = await ctx.session();
          await openDrill(page, 'detail', 'Z100');
          const row = await rowCells(page, 2); // Z0003 is the third voucher of April 2024
          assert.equal(row[2], 'Z0003');
          assert.equal(row[17], 'ZZ first line');
          return {
            observation: 'Remark shows ZZ first line only',
            expected: { remark: 'ZZ first line' },
          };
        }),
    ),
    C(
      'filter.summary-selectors',
      'T02',
      'read-only',
      'AcSumm (RP_LEDR.cs:6408-6426): Type, Ac Group, Khata, Ref by, City, Area and State narrow the account summary; Enter in a selector runs it (:8139-8226, :9277, :9509) (G50)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          await seedAccount(ctx, 'Z800', 'ZZ THETA', {
            gr: 'CREDITOR',
            city: 'SURAT',
            area: 'WARD2',
            state: 'MH',
            khata: '20',
            type: 'B',
            ref: 'Z100',
          });
          await seedLeg(ctx, 'Z800', { vchNo: 'Z8001', date: '2024-04-20', dr: 10 });
          const { page } = await ctx.session();
          await openScreen(page);
          await page.waitForFunction(() => document.querySelector('#al-from')?.value);
          const heading = () =>
            page.getByRole('heading', { name: 'Ledger Report', exact: true }).click();
          const only = (a, label) => {
            assert.ok(a.names.includes('ZZ THETA'), `${label}: ZZ THETA is listed`);
            assert.ok(!a.names.includes('ZZ ALPHA'), `${label}: ZZ ALPHA is dropped`);
          };
          // The baseline lists both accounts, so the narrowing below is the selector's doing.
          const base = await runSummary(page);
          assert.ok(base.names.includes('ZZ THETA') && base.names.includes('ZZ ALPHA'));
          // Type
          await page.locator('#al-type').selectOption('B');
          const byType = await runSummary(page);
          assert.equal(byType.url.searchParams.get('accountType'), 'B');
          only(byType, 'Type');
          await page.locator('#al-type').selectOption('');
          // City, Area, State, Khata: typed (upper-cased) and applied on Enter.
          for (const [id, value, param] of [
            ['#al-city', 'surat', 'city'],
            ['#al-area', 'ward2', 'area'],
            ['#al-state', 'mh', 'state'],
            ['#al-khata', '20', 'khataNo'],
          ]) {
            await page.locator(id).fill(value);
            const answer = await runSummary(page, () => page.locator(id).press('Enter'));
            assert.equal(answer.url.searchParams.get(param), value.toUpperCase(), `${id} sent`);
            only(answer, id);
            await page.locator(id).fill('');
          }
          // Ac Group and Ref by (lookups: the typed text is the selector value).
          await page.getByLabel('Ac Group', { exact: true }).fill('CREDITOR');
          await heading();
          const byGroup = await runSummary(page);
          assert.equal(byGroup.url.searchParams.get('accountGroup'), 'CREDITOR');
          only(byGroup, 'Ac Group');
          await page.getByLabel('Ac Group', { exact: true }).fill('');
          await page.getByLabel('Ref by', { exact: true }).fill('Z100');
          await heading();
          const byRef = await runSummary(page);
          assert.equal(byRef.url.searchParams.get('refAccount'), 'Z100');
          only(byRef, 'Ref by');
          // A selector that matches nothing leaves an empty answer.
          await page.getByLabel('Ref by', { exact: true }).fill('');
          await page.locator('#al-city').fill('NOWHERE');
          const none = await runSummary(page, () => page.locator('#al-city').press('Enter'));
          assert.deepEqual(none.names, []);
          return {
            observation: 'each selector narrows the summary to ZZ THETA',
            expected: { only: 'ZZ THETA' },
          };
        }),
    ),
    C(
      'config.opening-balance',
      'T15',
      'read-only',
      'chkOpBal (RP_LEDR.cs:6406-6407, :6408 {{A.VCH_DATE < MOp_dt}}): "Opning Balance" lists the balances before the year opening date',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAccount(ctx, 'Z800', 'ZZ IOTA');
          await seedLeg(ctx, 'Z800', { vchNo: 'Z8010', date: '2024-05-01', dr: 7 });
          await seedLeg(ctx, 'Z800', {
            vchNo: 'Z8011',
            date: `${yearOf().slice(0, 4)}-04-02`,
            dr: 5,
          });
          const { page } = await ctx.session();
          await openScreen(page);
          await page.waitForFunction(() => document.querySelector('#al-from')?.value);
          const iota = (a) => a.rows.find((r) => r.acName === 'ZZ IOTA')?.drAmt;
          const all = await runSummary(page);
          assert.equal(iota(all), 12);
          await page.getByLabel('Opning Balance').check();
          const opening = await runSummary(page);
          assert.equal(opening.url.searchParams.get('openingOnly'), 'true');
          assert.equal(iota(opening), 7);
          // The grid shows what the server answered.
          await page.waitForFunction(() => {
            const row = [...document.querySelectorAll('table.grid tbody tr')].find((r) =>
              r.textContent.includes('ZZ IOTA'),
            );
            return row?.querySelectorAll('td')[3]?.textContent?.trim() === '7.00';
          });
          return {
            observation: 'Opning Balance shows only the leg before the year opening',
            expected: { all: 12, opening: 7 },
          };
        }),
    ),
    C(
      'zoom.opens-voucher-screen',
      'T05',
      'read-only',
      'RP_LEDR.cs:10624-10690 DGV_VCH_DoubleClick / :11120 DGV_DETL_DoubleClick: a row opens its voucher in the entry screen of its book family; the Op Balance row opens nothing (G51)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          // The Op Balance row opens nothing.
          await openDrill(page, 'detail', 'Z100', '2024-04-03', TO_2024);
          await page
            .locator('[data-testid="ledger-detail-grid"] tbody tr[data-opening="true"]')
            .dblclick();
          assert.match(page.url(), /\/reports\/account-ledger/);
          // A SALES-book row opens /txn/sales on its voucher and book.
          await page
            .locator('[data-testid="ledger-detail-grid"] tbody tr', { hasText: 'Z0003' })
            .dblclick();
          await page.waitForURL(/\/txn\/sales\?/);
          const url = new URL(page.url());
          assert.equal(url.searchParams.get('vchNo'), 'Z0003');
          assert.equal(url.searchParams.get('coBook'), 'SL');
          // The keyboard reaches the same screen from the Voucher Summary.
          await openDrill(page, 'voucher-summary', 'Z100');
          const row = page.locator('[data-testid="ledger-detail-grid"] tbody tr', {
            hasText: 'Z0004',
          });
          await row.focus();
          await page.keyboard.press('Enter');
          await page.waitForURL(/\/txn\/sales\?/);
          assert.equal(new URL(page.url()).searchParams.get('vchNo'), 'Z0004');
          return {
            observation:
              'double click and Enter open /txn/sales on the voucher; Op Balance opens nothing',
            expected: { path: '/txn/sales', vchNo: 'Z0004', coBook: 'SL' },
          };
        }),
    ),
    C(
      'zoom.fine-jv-and-no-target',
      'T05',
      'read-only',
      'RP_LEDR.cs:10788 FINE JV -> TR_CONTRA (the screen reads ?vch=&book=); a family whose web screen cannot open a voucher yet (Bank Rec, :10760) opens nothing (G51, G110)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAccount(ctx, 'Z100', 'ZZ ALPHA');
          const books = await ctx.owner.$queryRawUnsafe(
            `SELECT "MAIN_BOOK" AS main, min("CO_BOOK") AS book FROM "BOOK_DATA"
              WHERE tenant_id=$1 AND "MAIN_BOOK" IN ('FINE JV','BANK REC') GROUP BY "MAIN_BOOK"`,
            ctx.tenantId,
          );
          const bookOf = (main) => books.find((b) => b.main === main)?.book;
          assert.ok(bookOf('FINE JV') && bookOf('BANK REC'), 'the seeded company has both books');
          await seedLeg(ctx, 'Z100', {
            vchNo: 'Z0021',
            date: '2024-04-02',
            book: bookOf('FINE JV'),
            bookName: 'FINE JV',
            cr: 5,
          });
          await seedLeg(ctx, 'Z100', {
            vchNo: 'Z0022',
            date: '2024-04-03',
            book: bookOf('BANK REC'),
            bookName: 'BANK REC',
            cr: 6,
          });
          const { page } = await ctx.session();
          await openDrill(page, 'detail', 'Z100');
          // Bank Rec: no target, so nothing opens and no error is shown.
          await page
            .locator('[data-testid="ledger-detail-grid"] tbody tr', { hasText: 'Z0022' })
            .dblclick();
          await page.waitForTimeout(400);
          assert.match(page.url(), /\/reports\/account-ledger/);
          assert.equal(await page.getByTestId('ledger-error').count(), 0);
          // Fine Jv keeps its own address names.
          await page
            .locator('[data-testid="ledger-detail-grid"] tbody tr', { hasText: 'Z0021' })
            .dblclick();
          await page.waitForURL(/\/txn\/fine-jv\?/);
          const url = new URL(page.url());
          assert.equal(url.searchParams.get('vch'), 'Z0021');
          assert.equal(url.searchParams.get('book'), bookOf('FINE JV'));
          return {
            observation: 'Fine Jv opens on ?vch=&book=; Bank Rec opens nothing',
            expected: { path: '/txn/fine-jv', vch: 'Z0021' },
          };
        }),
    ),
    C(
      'refuse.zoom-no-rights',
      'T06',
      'refusal',
      'RP_LEDR.cs:10647-10651 {{Interaction.MsgBox((object)"You Have No Rights...", ...)}}: the zoom needs the target menu View right (the user has Ledger Report but not Purchase Return)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAccount(ctx, 'Z100', 'ZZ ALPHA');
          await exec(
            ctx,
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES($1,'01','01',$2,'Report','Ledger Report','Y','N','N','Y')`,
            USERS.printViewer.user,
          );
          const [book] = await ctx.owner.$queryRawUnsafe(
            `SELECT min("CO_BOOK") AS book FROM "BOOK_DATA" WHERE tenant_id=$1 AND "MAIN_BOOK"='PURC RETURN'`,
            ctx.tenantId,
          );
          assert.ok(book?.book, 'the seeded company has a Purchase Return book');
          await seedLeg(ctx, 'Z100', {
            vchNo: 'Z0031',
            date: '2024-04-02',
            book: book.book,
            bookName: 'PURC RETURN',
            dr: 9,
          });
          const { page } = await ctx.session(as(USERS.printViewer.user));
          await openDrill(page, 'detail', 'Z100');
          await page
            .locator('[data-testid="ledger-detail-grid"] tbody tr', { hasText: 'Z0031' })
            .dblclick();
          const alertBox = page.getByTestId('ledger-error');
          await alertBox.waitFor();
          assert.equal((await alertBox.innerText()).trim(), 'You Have No Rights...');
          assert.match(page.url(), /\/reports\/account-ledger/);
          return {
            observation: 'the desktop refusal text and no navigation',
            expected: { message: 'You Have No Rights...' },
            database: { unchanged: true },
          };
        }),
    ),
    C(
      'layout.fits-1366',
      'T01',
      'read-only',
      'the shared adaptation rule (plan §1): the selector rows and the first grid row fit 1366x768 without page scroll',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await page.waitForFunction(() => document.querySelector('#al-from')?.value);
          await button(page, 'Run').click();
          await page.locator('table.grid tbody tr', { hasText: 'ZZ ALPHA' }).first().waitFor();
          await ctx.shot(page, 'ledger-1366');
          const boxes = {};
          for (const [name, locator] of [
            ['view', page.locator('#al-view')],
            ['from', page.locator('#al-from')],
            ['to', page.locator('#al-to')],
            ['type', page.locator('#al-type')],
            ['state', page.locator('#al-state')],
            ['run', button(page, 'Run')],
            ['cancel', button(page, 'Cancel')],
            ['firstRow', page.locator('table.grid tbody tr').first()],
          ]) {
            boxes[name] = await locator.boundingBox();
            const b = boxes[name];
            assert.ok(
              b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 1366 && b.y + b.height <= 768,
              `${name} is inside 1366x768 without scrolling: ${JSON.stringify(b)}`,
            );
          }
          return {
            observation: 'selectors, Run, Cancel and the first grid row are inside 1366x768',
            expected: { inside: Object.keys(boxes) },
          };
        }),
    ),
    C(
      'refuse.empty-account',
      'T06',
      'refusal',
      'detail/voucher-summary require an account (RP_LEDR has no account selected on load); the web shows a message and sends no request',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await ctx.session();
          await openScreen(page);
          await page.locator('#al-view').selectOption('detail');
          let sawRequest = false;
          page.on('request', (r) => {
            if (new URL(r.url()).pathname.startsWith('/api/reports/account-ledger'))
              sawRequest = true;
          });
          await button(page, 'Run').click();
          const alertBox = page.getByTestId('ledger-error');
          await alertBox.waitFor();
          const alert = (await alertBox.innerText()).trim();
          assert.match(alert, /account/i);
          assert.equal(sawRequest, false, 'no report request on an empty account');
          return {
            observation: 'empty-account detail shows an alert and sends no request',
            expected: { alert },
            database: { unchanged: true },
          };
        }),
    ),
    C(
      'config.with-zero',
      'T15',
      'read-only',
      'chkZero (:6424-6433): a transaction-backed zero-balance account appears only when With Zero is on',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAccount(ctx, 'Z200', 'ZZ BETA');
          await seedLeg(ctx, 'Z200', { vchNo: 'Z0010', date: '2024-04-01', cr: 50 });
          await seedLeg(ctx, 'Z200', { vchNo: 'Z0011', date: '2024-04-02', dr: 50 });
          const { page } = await ctx.session();
          await openScreen(page);
          await button(page, 'Run').click();
          await page.locator('table.grid').waitFor();
          assert.equal(await page.getByText('ZZ BETA', { exact: false }).count(), 0);
          await page.getByText('With Zero', { exact: false }).locator('input').check();
          await button(page, 'Run').click();
          await page.getByText('ZZ BETA', { exact: false }).first().waitFor();
          return {
            observation: 'ZZ BETA hidden by default, shown with With Zero',
            expected: { withZeroShows: 'ZZ BETA' },
          };
        }),
    ),
    C(
      'output.exports',
      'T16',
      'output',
      'RP_LEDR Print and Excel (BtnPrint/BtnSave); the web adds PDF/Excel/CSV, all from the same dataset',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          await button(page, 'Run').click();
          await page.locator('table.grid').waitFor();
          // The export buttons appear only after a run.
          for (const name of ['Print', 'Download PDF', 'Excel', 'CSV'])
            assert.ok(await button(page, name).isVisible(), `${name} is offered after a run`);
          // A direct fetch proves the export resolves the same rows (ALPHA present).
          const csv = await page.evaluate(async () => {
            const res = await fetch('/api/reports/account-ledger/export.csv?view=summary', {
              credentials: 'include',
            });
            return { status: res.status, body: await res.text() };
          });
          assert.equal(csv.status, 200);
          assert.match(csv.body, /ZZ ALPHA/);
          return {
            observation: 'PDF/Excel/CSV offered; CSV contains ALPHA',
            expected: { csvHasAlpha: true },
            output: { csvStatus: csv.status },
          };
        }),
    ),
    C(
      'keyboard.enter-esc',
      'T17',
      'read-only',
      'RP_LEDR keys (:5998-6095): Enter on the last selector runs; Esc leaves a drill-down back to the summary',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          // Enter on the To date runs the report.
          await page.locator('#al-to').focus();
          await page.keyboard.press('Enter');
          await page.locator('table.grid').waitFor();
          assert.ok((await page.locator('table.grid tbody tr').count()) >= 1);
          // Drill into detail, then Esc returns to the summary view.
          await page.locator('#al-view').selectOption('detail');
          await page.getByLabel('Account', { exact: true }).fill('Z100');
          await button(page, 'Run').click();
          await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'detail');
          await page.locator('table.grid').waitFor();
          // Close any open lookup dropdown so the page-level Esc handler (not the lookup's) runs, then Esc.
          await page.getByRole('heading', { name: 'Ledger Report', exact: true }).click();
          await page.waitForFunction(() => !document.querySelector('[data-lookup-open]'));
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'summary');
          return {
            observation: 'Enter runs; Esc returns a drill-down to the summary',
            expected: { afterEsc: 'summary' },
          };
        }),
    ),
    C(
      'journey.summary-to-detail',
      'T18',
      'read-only',
      'DGV_AC double-click -> DGV_DETL (:6500-6680): the full summary -> drill-down journey',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          await button(page, 'Run').click();
          const row = page.locator('table.grid tbody tr', { hasText: 'ZZ ALPHA' }).first();
          await row.waitFor();
          await row.dblclick();
          await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'detail');
          await page.locator('table.grid tbody tr').first().waitFor();
          return {
            observation: 'double-click on a summary row drills into its detail',
            expected: { view: 'detail' },
          };
        }),
    ),
    C(
      'scope.rights',
      'T11',
      'read-only',
      'the Ledger Report route is guarded by its own form right (routePolicy Reports/Account Ledger -> Ledger Report); reads are tenant-scoped',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAlpha(ctx);
          // The same account code with a moved balance in the sentinel tenant. A name test on this tenant's own
          // accounts (for example its seeded OTHER CHARGES A/C, which earlier modules' vouchers move) proves nothing.
          const other = { ...ctx, tenantId: SECOND_TENANT };
          await cleanCase(other);
          try {
            await seedAccount(other, 'Z100', 'ZZ SENTINEL TENANT');
            await seedLeg(other, 'Z100', { vchNo: 'Z0001', date: '2024-04-01', dr: 999 });
            const { page } = await ctx.session();
            await openScreen(page);
            await button(page, 'Run').click();
            await page.locator('table.grid').waitFor();
            const names = await page.locator('table.grid tbody tr td:nth-child(2)').allInnerTexts();
            assert.ok(
              names.some((n) => n.includes('ZZ ALPHA')),
              `this tenant's account is listed: ${names}`,
            );
            assert.ok(
              names.every((n) => !n.includes('ZZ SENTINEL TENANT')),
              `the other tenant's account is never listed: ${names}`,
            );
            return { observation: 'only this tenant rows', expected: { scoped: true } };
          } finally {
            await cleanCase(other);
          }
        }),
    ),
    C(
      'entry.print-buttons-drill-only',
      'T01',
      'read-only',
      'RP_LEDR.cs:6024 {{((Control)BtnGold).Visible = false;}} on Esc; captions RP_LEDR.cs:2439 {{BtnGold.Text = "&Gold";}}, :2453 &Silver, :2425 &JmaUdr',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          await page.locator('#al-from').fill(PRINT_FROM);
          await page.locator('#al-to').fill(PRINT_TO);
          await button(page, 'Run').click();
          await page.locator('table.grid tbody tr', { hasText: 'ZZ PRINT' }).first().waitFor();
          for (const name of ['Gold', 'Silver', 'JmaUdr'])
            assert.equal(await button(page, name).count(), 0, `${name} hidden on the summary`);
          await page.locator('table.grid tbody tr', { hasText: 'ZZ PRINT' }).first().dblclick();
          await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'detail');
          for (const name of ['Gold', 'Silver', 'JmaUdr']) {
            await button(page, name).waitFor();
            assert.equal(
              await button(page, name).evaluate((b) => b.classList.contains('primary')),
              false,
              `${name} is not a primary button`,
            );
          }
          await page.getByRole('heading', { name: 'Ledger Report', exact: true }).click();
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'summary');
          // The buttons leave with the drill-down result once the summary has loaded.
          await button(page, 'Gold').waitFor({ state: 'detached' });
          for (const name of ['Gold', 'Silver', 'JmaUdr'])
            assert.equal(await button(page, name).count(), 0, `${name} hidden after Esc`);
          return {
            observation: 'Gold/Silver/JmaUdr only inside the drill-down; Esc hides them',
            expected: { drillOnly: ['Gold', 'Silver', 'JmaUdr'] },
          };
        }),
    ),
    C(
      'output.gold-figures',
      'T16',
      'output',
      'RP_LEDR.cs:8382 {{Hz Jama Udhar Gold Report}}; :8384 JmUdFineHz / :8388 JmUdFine; :8411 {{Cr[(short)3] = ("OpBal = " + Strings.Format((object)num2, "0.000")) ?? "";}}',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await drillIntoPrintAccount(page);
          const no = await pressPrint(page, 'Gold', false);
          assert.equal(no.question, 'Hz Jama Udhar Gold Report');
          assert.equal(no.status, 200);
          assert.match(no.type, /application\/pdf/);
          assert.match(no.url, /hz=N/);
          const yes = await pressPrint(page, 'Gold', true);
          assert.equal(yes.status, 200);
          assert.match(yes.url, /hz=Y/);
          const dataNo = await printData(page, no.url);
          const dataYes = await printData(page, yes.url);
          assert.equal(dataNo.body.report, 'JmUdFine');
          assert.equal(dataYes.body.report, 'JmUdFineHz');
          const expected = [
            "RptTitel = 'Ledr With Gold Fine Report As On 30/06/2024'",
            'FromDate = Date(2024,4,01) ',
            'ToDate = Date(2024,6,30) ',
            'OpBal = 1.500',
            'ClBal = 3.000',
            'OpAmtBal = 100.00',
            'ClAmtBal = 120.00',
          ];
          for (const p of expected) assert.ok(dataNo.body.parameters.includes(p), `parameter ${p}`);
          assert.deepEqual(
            dataYes.body.parameters,
            dataNo.body.parameters,
            'both layouts carry the same figures',
          );
          return {
            observation: 'Gold asks the Hz question; both answers print the same AC_DATA figures',
            expected: { parameters: expected },
            output: { pdfStatus: no.status, contentType: no.type },
          };
        }),
    ),
    C(
      'output.silver-print',
      'T16',
      'output',
      'RP_LEDR.cs:9013 {{Hz Jama Udhar Silver Report}}; :9019 {{DC_Main.RptName = "JmUdFineSl";}}; D14 silver balance at two decimals (RP_LEDR.cs:8954)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await drillIntoPrintAccount(page);
          const res = await pressPrint(page, 'Silver', false);
          assert.equal(res.question, 'Hz Jama Udhar Silver Report');
          assert.equal(res.status, 200);
          const data = await printData(page, res.url);
          assert.equal(data.body.report, 'JmUdFineSl');
          // Opening silver 2.256 reads as 2.26, closing 1.256 as 1.26 (SILVER_THREE_DIGIT off).
          assert.ok(data.body.parameters.includes('OpBal = 2.260'));
          assert.ok(data.body.parameters.includes('ClBal = 1.260'));
          // RP_LEDR.cs:8920 the silver FINE JV leg of the period prints; the gold legs do not.
          const fines = data.body.rows.map((r) => r.fine);
          assert.ok(fines.includes(1), 'the silver 1.000 leg prints');
          assert.ok(!fines.includes(2) && !fines.includes(0.5), 'no gold leg prints');
          return {
            observation: 'Silver prints JmUdFineSl with the silver rows and two-decimal balances',
            expected: { opBal: 'OpBal = 2.260', clBal: 'ClBal = 1.260' },
            output: { pdfStatus: res.status },
          };
        }),
    ),
    C(
      'output.jmaudr-print',
      'T16',
      'output',
      'RP_LEDR.cs:4050 {{DC_Main.RptName = "JmUdAmt";}}; :4065 {{Cr[(short)3] = ("OpBal = " + Strings.Format((object)num, "0.00")) ?? "";}}',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await drillIntoPrintAccount(page);
          const res = await pressPrint(page, 'JmaUdr', true);
          assert.equal(res.question, null, 'JmaUdr asks no layout question');
          assert.equal(res.status, 200);
          const data = await printData(page, res.url);
          assert.equal(data.body.report, 'JmUdAmt');
          assert.ok(data.body.parameters.includes('OpBal = 100.00'));
          assert.ok(data.body.parameters.includes('ClBal = 120.00'));
          return {
            observation: 'JmaUdr prints JmUdAmt with OpBal 100.00 / ClBal 120.00',
            expected: { opBal: 'OpBal = 100.00' },
            output: { pdfStatus: res.status },
          };
        }),
    ),
    C(
      'refuse.print-rights-gold',
      'T06',
      'refusal',
      'RP_LEDR.cs:8234 {{if (Operators.CompareString(UserPrint, "Y", false) != 0)}} then :8236 {{Interaction.MsgBox((object)"You Have No Print Rights.....", (MsgBoxStyle)0, (object)null);}}',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          await exec(
            ctx,
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES($1,'01','01',$2,'Report','Ledger Report','Y','N','N','N')`,
            USERS.printViewer.user,
          );
          const { page } = await ctx.session(as(USERS.printViewer.user));
          await drillIntoPrintAccount(page);
          for (const name of ['Gold', 'Silver', 'JmaUdr']) {
            const res = await pressPrint(page, name, false);
            assert.equal(res.status, 403, `${name} refuses`);
            const alertBox = page.getByTestId('ledger-error');
            await alertBox.waitFor();
            assert.equal((await alertBox.innerText()).trim(), 'You Have No Print Rights.....');
          }
          return {
            observation:
              'a user without the print right gets the desktop text on every print button',
            expected: { message: 'You Have No Print Rights.....' },
            database: { unchanged: true },
          };
        }),
    ),
    C(
      'keyboard.print-hotkeys',
      'T17',
      'read-only',
      'the caption hot keys: RP_LEDR.cs:2439 {{BtnGold.Text = "&Gold";}} = Alt+G, :2453 &Silver = Alt+S, :2425 &JmaUdr = Alt+J',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await drillIntoPrintAccount(page);
          await page.getByRole('heading', { name: 'Ledger Report', exact: true }).click();
          const seen = [];
          for (const [key, kind] of [
            ['Alt+KeyJ', 'jama-udhar'],
            ['Alt+KeyG', 'gold-fine'],
            ['Alt+KeyS', 'silver-fine'],
          ]) {
            const [response] = await Promise.all([
              page.waitForResponse((r) =>
                r.url().includes(`/api/reports/account-ledger/${kind}/export.pdf`),
              ),
              page.keyboard.press(key),
            ]);
            assert.equal(response.status(), 200, `${key} prints ${kind}`);
            seen.push(kind);
          }
          return { observation: 'Alt+J/G/S trigger the prints', expected: { seen } };
        }),
    ),
    C(
      'config.lite-ageing-hidden',
      'T15',
      'read-only',
      'RP_LEDR.cs:4587 {{if ((Operators.CompareString(DC_Main.MsSoftType, "L", false) == 0) | (Operators.CompareString(DC_Main.MsSoftType, "B", false) == 0))}} then :4589 {{((Control)BtnTimeWise).Visible = false;}}',
      async (ctx) =>
        withCase(ctx, async () => {
          const { page } = await ctx.session();
          await openScreen(page);
          // The feature stack runs the Lite default (no edition gate, D33), so the ageing view is not offered.
          const views = await page
            .locator('#al-view option')
            .evaluateAll((os) => os.map((o) => o.value));
          assert.ok(!views.includes('ageing'), `views offered: ${views.join(',')}`);
          assert.ok(views.includes('summary') && views.includes('detail'));
          return {
            observation: 'Debit Ageing is not offered in the Lite default',
            expected: { views },
          };
        }),
    ),
    notApplicable(
      'create',
      'T07',
      'RP_LEDR is a read-only report (MDI_FORM.cs:8871-8880); it writes no voucher',
      'read-only report has no create',
    ),
    notApplicable(
      'reopen',
      'T08',
      'RP_LEDR writes nothing; there is no saved voucher to reopen',
      'read-only report has no reopen/unchanged-save',
    ),
    notApplicable('edit', 'T09', 'RP_LEDR writes nothing', 'read-only report has no edit'),
    notApplicable(
      'delete',
      'T10',
      'RP_LEDR writes nothing',
      'read-only report has no delete/cancel/reverse',
    ),
    notApplicable(
      'concurrency',
      'T12',
      'RP_LEDR writes nothing; there is no lost-update path',
      'read-only report has no concurrency',
    ),
    notApplicable(
      'retry',
      'T13',
      'RP_LEDR writes nothing; a duplicate read is idempotent by nature',
      'read-only report has no write to retry',
    ),
    notApplicable(
      'rollback',
      'T14',
      'RP_LEDR writes nothing; there is no partial write to roll back',
      'read-only report has no rollback',
    ),
    notApplicable(
      'field-route',
      'T02',
      'the selectors are a view dropdown, an account lookup and date inputs; their behaviour is covered by T03/T04/T06',
      'selector routing is covered by the view/lookup/refusal cases',
    ),
  ],
};
