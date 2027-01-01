import { familyCases } from './accountLedgerFamilies.mjs';
import assert from 'node:assert/strict';
import { blankEnterHelpCase } from './blankEnterHelp.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import { SECOND_TENANT } from '../harness.mjs';
import {
  as,
  C,
  CODES,
  notApplicable,
  exec,
  button,
  cleanCase,
  seedAccount,
  seedLeg,
  FROM_2024,
  TO_2024,
  setDates,
  openScreen,
  withCase,
  seedAlpha,
  yearOf,
  PRINT_FROM,
  PRINT_TO,
  seedPrintAccount,
  drillIntoPrintAccount,
  pressPrint,
  printData,
} from './accountLedgerShared.mjs';
import { screenCases } from './accountLedgerScreenCases.mjs';
import { printField, printHeads, printRows } from '../printRows.mjs';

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
/** The printed page of an In Out / Ac Purc print (the same query as its PDF, format=html). */
async function printedHtml(page, pdfUrl) {
  const url = new URL(pdfUrl);
  url.searchParams.set('format', 'html');
  const path = url.pathname + url.search;
  return page.evaluate(async (p) => (await fetch(p, { credentials: 'include' })).text(), path);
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
    'web/apps/api/src/modules/reports/accountLedgerDefaultsSql.ts',
    'web/apps/api/src/modules/reports/ledgerZoom.ts',
    // The entry screens open a zoomed voucher through these (G110); the Sales Order and Hallmark Sale screens too (G51).
    'web/apps/web/lib/voucherZoom.ts',
    'web/apps/web/components/VoucherNumberKeys.tsx',
    'web/apps/api/src/routes/accountLedger.ts',
    'web/apps/api/src/routes/ledgerFinePrints.ts',
    'web/apps/api/src/modules/reports/ledgerFinePrintPage.ts',
    'web/apps/api/src/routes/ledgerSummPrints.ts',
    'web/apps/api/src/modules/reports/ledgerSumm.ts',
    'web/apps/api/src/modules/reports/ledgerSummSql.ts',
    'web/apps/api/src/modules/reports/ledgerSummPrint.ts',
    'web/apps/api/src/modules/reports/ledgerSummPdf.ts',
    'web/apps/api/src/modules/reports/ledgerWithWt.ts',
    'web/apps/api/src/modules/reports/ledgerFinePrints.ts',
    'web/apps/api/src/modules/reports/ledgerFineSources.ts',
    'web/apps/web/test/features/modules/accountLedger.mjs',
    'web/apps/web/test/features/modules/accountLedgerShared.mjs',
    'web/apps/web/test/features/modules/accountLedgerFamilies.mjs',
    'web/apps/web/test/features/modules/accountLedgerScreenCases.mjs',
  ],
  fixtureManifest: { base: 'seedCompany; cases seed AC_DATA/AC_MAST/REMARK_DATA directly' },
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    blankEnterHelpCase(C, {
      source: 'RP_LEDR.cs:8069',
      boxes: [['/reports/account-ledger', 'Account', 'label']],
    }),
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
      'summary.stands-on-the-last-line',
      'T15',
      'read-only',
      'RP_LEDR.cs:5039, :7255-7260, :8052-8057 (RLD-051): with CO_SET_NEW.RPT_TOT_SHOW = Y the list stands on its last line; with N on its first',
      async (ctx) =>
        withCase(ctx, async () => {
          for (const code of CODES) {
            await seedAccount(ctx, code, `ZZ LINE ${code}`);
            await seedLeg(ctx, code, {
              vchNo: `Z${code}`,
              date: `${yearOf().slice(0, 4)}-06-01`,
              dr: 10,
            });
          }
          const setting = (value) =>
            exec(
              ctx,
              `UPDATE "CO_SET_NEW" SET "RPT_TOT_SHOW"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
              value,
            );
          const { page } = await ctx.session();
          // Low enough for the last of the eight lines to start below the edge with any font (it ends at 362 on Windows).
          await page.setViewportSize({ width: 1366, height: 300 });
          const lastSeen = async () => {
            await openScreen(page);
            await button(page, 'Run').click();
            const last = page.locator('[data-testid="ledger-summary-grid"] tbody tr').last();
            await last.waitFor();
            await page.waitForTimeout(500);
            return last.evaluate((row) => {
              const box = row.getBoundingClientRect();
              // The browser scrolls by whole pixels: a part of one may stay below the edge.
              return box.bottom < window.innerHeight + 1 && box.top >= 0;
            });
          };
          try {
            await setting('N');
            const plain = await lastSeen();
            await setting('Y');
            const standing = await lastSeen();
            assert.deepEqual({ plain, standing }, { plain: false, standing: true });
            return {
              observation: 'N: the last line is below the window; Y: it is in view',
              expected: { plain, standing },
            };
          } finally {
            await setting('N');
          }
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
          // Dr Silver: N2 unless CO_SET_NEW.SILVER_THREE_DIGIT = Y (RP_LEDR.cs:5252, U145)
          assert.equal(cells[7], '6.25');
          return {
            observation: 'ALPHA splits to Dr 40 / Cr Gold 1.750 / Dr Silver 6.25',
            expected: { drAmt: '40.00', crGold: '1.750', drSilver: '6.25' },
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
          const [answer] = await Promise.all([
            page.waitForResponse((r) => {
              const url = new URL(r.url());
              return url.pathname === '/api/lookup/accounts' && url.searchParams.get('q') === 'ZZ';
            }),
            lookup.fill('ZZ'),
          ]);
          const listed = (await answer.json()).map((row) => JSON.stringify(row));
          assert.ok(
            listed.some((row) => row.includes('ZZ ALPHA')),
            listed.join('|'),
          );
          assert.ok(!listed.some((row) => row.includes('CASH ON HAND')), 'only what matches');
          // the dropdown lists the matching account
          await page.getByText('ZZ ALPHA', { exact: false }).first().waitFor();
          return {
            observation: `typing ZZ lists ${listed.length} account(s), ZZ ALPHA among them`,
            expected: { typed: 'ZZ' },
          };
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
          // Voucher Z0002 of 2 April was entered on 9 May.
          await exec(
            ctx,
            `UPDATE "AC_DATA" SET "ENTRY_TIME"='2024-05-09 10:00:00' WHERE tenant_id=$1 AND "VCH_NO"='Z0002'`,
          );
          const { page } = await ctx.session();
          await openScreen(page);
          await page.locator('#al-view').selectOption('detail');
          await page.getByLabel('Account', { exact: true }).fill('Z100');
          // From opens on the year opening (U07); the legs are dated April 2024, so the period is typed.
          await setDates(page, FROM_2024, TO_2024);
          await button(page, 'Run').click();
          // The screen opens on the Account Summary (G203), so the detail is waited for by its own grid.
          const grid = page.getByTestId('ledger-detail-grid');
          await grid.locator('tbody tr').first().waitFor();
          const count = await grid.locator('tbody tr').count();
          assert.ok(count >= 5, `detail shows the legs (got ${count})`);
          // The Date column is the day of the entry; the period went by the voucher date (RP_LEDR.cs:7097, RLD-036).
          const late = await grid.locator('tbody tr', { hasText: 'Z0002' }).first().innerText();
          assert.match(late, /09\/05\/2024/);
          assert.doesNotMatch(late, /02\/04\/2024/);
          // U487: the Report box back on Account Summary lists every account; one chosen then is opened by Run.
          await page.locator('#al-view').selectOption('summary');
          assert.equal(await page.getByLabel('Account', { exact: true }).inputValue(), '');
          await button(page, 'Run').click();
          await page.locator('tr[data-account="Z100"]').waitFor();
          await page.getByLabel('Account', { exact: true }).fill('Z100');
          await button(page, 'Run').click();
          await grid.locator('tbody tr').first().waitFor();
          assert.equal(await grid.locator('tbody tr').count(), count, 'the same ledger');
          return { observation: `detail drill shows ${count} rows`, expected: { atLeast: 5 } };
        }),
    ),
    ...screenCases,
    ...familyCases(),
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
      'chkZero (:6424-6433): a transaction-backed zero-balance account appears only when With Zero is on; ticking the box refreshes the summary itself (chkZero_CheckedChanged -> AcSumm(), NextDm RP_LEDR.cs:8184-8187; WP-A1 U143)',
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
          const [refresh] = await Promise.all([
            page.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === '/api/reports/account-ledger' &&
                new URL(r.url()).searchParams.get('view') === 'summary',
            ),
            page.getByText('With Zero', { exact: false }).locator('input').check(),
          ]);
          assert.equal(refresh.status(), 200, 'the tick refreshes the summary without Run');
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
          // The summary grid is already on screen (G203): wait for the detail's own grid.
          await page.getByTestId('ledger-detail-grid').waitFor();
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
          const [asked] = await Promise.all([
            page.waitForRequest((r) => {
              const url = new URL(r.url());
              return (
                url.pathname.startsWith('/api/reports/account-ledger') &&
                url.search.includes('Z100')
              );
            }),
            row.dblclick(),
          ]);
          await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'detail');
          await page.locator('table.grid tbody tr').first().waitFor();
          assert.equal(await page.locator('#al-view').inputValue(), 'detail');
          assert.match(asked.url(), /Z100/, 'the detail is of the account that was opened');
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
          for (const name of ['Gold', 'Silver', 'JmaUdr', 'In Out', 'Ac Purc'])
            assert.equal(await button(page, name).count(), 0, `${name} hidden on the summary`);
          await page.locator('table.grid tbody tr', { hasText: 'ZZ PRINT' }).first().dblclick();
          await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'detail');
          for (const name of ['Gold', 'Silver', 'JmaUdr', 'In Out', 'Ac Purc']) {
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
          for (const name of ['Gold', 'Silver', 'JmaUdr', 'In Out', 'Ac Purc'])
            assert.equal(await button(page, name).count(), 0, `${name} hidden after Esc`);
          return {
            observation: 'Gold/Silver/JmaUdr only inside the drill-down; Esc hides them',
            expected: { drillOnly: ['Gold', 'Silver', 'JmaUdr', 'In Out', 'Ac Purc'] },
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
          // G342: both are the page of their Crystal file; the opening and the balance stand on both.
          for (const [res, template] of [
            [no, 'JmUdFine'],
            [yes, 'JmUdFineHz'],
          ]) {
            const html = await printedHtml(page, res.url);
            assert.ok(html.includes(`data-template="${template}"`), `${template} is drawn`);
            assert.deepEqual(
              ['opFineJma', 'opAmtJma', 'clFine', 'clFineSide', 'clAmt', 'clAmtSide'].map((n) =>
                printField(html, n),
              ),
              ['1.500', '100.00', '3.000', 'Jama', '120.00', 'Jama'],
            );
          }
          return {
            observation: 'Gold asks the Hz question; both answers print the same AC_DATA figures',
            expected: { parameters: expected },
            output: { pdfStatus: no.status, contentType: no.type },
          };
        }),
    ),
    // G398a: JmUdFine / JmUdFineSl's frame and column rules end in the page footer (JmUdFine.xml:596, 648-698, 1816;
    // JmUdFineSl.xml:605, 657-707, 1825): they run to the foot of every sheet (D2-gold-no-off-p1-desk.png).
    ...[
      ['Gold', 'G', 'JmUdFine'],
      ['Silver', 'S', 'JmUdFineSl'],
    ].map(([name, itType, template]) =>
      C(
        `output.${name.toLowerCase()}-no-frame-every-sheet`,
        'T16',
        'output',
        `${template}.xml: the page header's rules end in Section15, the page footer; G398a`,
        async (ctx) =>
          withCase(ctx, async () => {
            await seedPrintAccount(ctx);
            // Enough lines for two sheets: 130 legs over five days of the print period.
            for (let i = 0; i < 130; i += 1)
              await seedLeg(ctx, 'Z600', {
                vchNo: `Z6F${String(i).padStart(3, '0')}`,
                date: `2024-05-${String(11 + (i % 5)).padStart(2, '0')}`,
                ...(i % 2 ? { cr: 10 + i } : { dr: 10 + i }),
                itType,
                sign: i % 2 ? '+' : '-',
                fine: 0.125,
              });
            const { page } = await ctx.session();
            await drillIntoPrintAccount(page);
            const res = await pressPrint(page, name, false);
            assert.equal(res.status, 200);
            const html = await printedHtml(page, res.url);
            assert.ok(html.includes(`data-template="${template}"`), `${template} is drawn`);
            // One fixed layer with the seven rules down and the footer's rule, the foot kept free on every sheet.
            const frame = html.match(/<div data-frame="page"[^>]*>(.*?)<\/div><\/div>/s);
            assert.ok(frame, 'the frame of the page is drawn');
            assert.equal((frame[1].match(/<i style="left:/g) ?? []).length, 7, 'seven rules down');
            assert.ok(
              frame[1].includes('<div class="foot">'),
              'the page footer stands at the foot',
            );
            assert.ok(html.includes('<tfoot><tr><td style="height:8.0pt"></td></tr></tfoot>'));
            const pdf = await (
              await page.request.get(new URL(res.url).pathname + new URL(res.url).search)
            ).body();
            assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
            const sheets = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
            assert.ok(sheets >= 2, `two sheets at least (${sheets})`);
            return {
              observation: `${template}: ${sheets} sheets, the frame and its seven rules to the footer on each`,
              expected: { template, sheets: '>= 2', rules: 7 },
              output: pdf,
            };
          }),
      ),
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
          const html = await printedHtml(page, res.url);
          assert.ok(html.includes('data-template="JmUdFineSl"'), 'JmUdFineSl is drawn');
          assert.deepEqual(
            ['opFineJma', 'fineUdr', 'clFine'].map((n) => printField(html, n)),
            ['2.260', '1.000', '1.260'],
          );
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
          const html = await printedHtml(page, res.url);
          assert.ok(html.includes('data-template="JmUdAmt"'), 'JmUdAmt is drawn');
          assert.deepEqual(
            ['opAmtJma', 'amtJma', 'amtUdr', 'clAmt', 'clAmtSide'].map((n) => printField(html, n)),
            ['100.00', '60.00', '40.00', '120.000', 'Jama'], // three places: D2-jmaudr-off-p1-desk.png (U480)
          );
          return {
            observation: 'JmaUdr prints JmUdAmt with OpBal 100.00 / ClBal 120.00',
            expected: { opBal: 'OpBal = 100.00' },
            output: { pdfStatus: res.status },
          };
        }),
    ),
    C(
      'output.gold-silver-summ',
      'T16',
      'output',
      'RP_LEDR.cs:8252 {{Gold_Summ();}} and :8896 {{Silver_Summ();}} when chkVchSum is ticked; Gold_Summ :8437-8658; question :8626 {{Hz Jama Udhar Gold Voucher Wise Summ Report}}, :8851 {{Silver Report Summery}}; Print question :6226 {{Hz Repor With Gold and Silver....}}',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedAccount(ctx, 'Z800', 'ZZ SUMM');
          // the opening, one sale with a money leg and one rate cut: the account's own legs are the 'A' rows
          const g = (vchNo, date, o) => seedLeg(ctx, 'Z800', { vchNo, date, ...o });
          await g('Z8001', '2024-03-31', { cr: 100, itType: 'A' });
          await g('Z8001', '2024-03-31', { itType: 'G', sign: '+', fine: 1.5 });
          await g('Z8002', '2024-05-10', { dr: 40, itType: 'A' });
          await g('Z8002', '2024-05-10', { itType: 'G', sign: '-', fine: 0.5 });
          await g('Z8003', '2024-06-15', { cr: 60, itType: 'A' });
          await g('Z8003', '2024-06-15', { itType: 'G', sign: '+', fine: 2 });
          await exec(
            ctx,
            `UPDATE "AC_DATA" SET "FINE_RATE"=5000 WHERE tenant_id=$1 AND "VCH_NO"='Z8003' AND "IT_TYPE"='G'`,
          );
          const { page } = await ctx.session();
          await openScreen(page);
          await page.locator('#al-from').fill(PRINT_FROM);
          await page.locator('#al-to').fill(PRINT_TO);
          await page.getByLabel('Vch Summ').check();
          await button(page, 'Run').click();
          const row = page.locator('table.grid tbody tr', { hasText: 'ZZ SUMM' }).first();
          await row.waitFor();
          await row.dblclick();
          await page.waitForFunction(
            () => document.querySelector('#al-view')?.value === 'voucher-summary',
          );
          await button(page, 'Gold').waitFor();
          // The double click put the year's opening in From (RP_LEDR.cs:6691-6724, B149): run the print dates again.
          await page.locator('#al-from').fill(PRINT_FROM);
          await Promise.all([
            page.waitForResponse((r) =>
              r.url().includes(`view=voucher-summary&acCode=Z800&fromDate=${PRINT_FROM}`),
            ),
            button(page, 'Run').click(),
          ]);
          // Gold with Vch Summ ticked: Gold_Summ, its own question, the voucher-wise layout on Yes
          const gold = await pressPrint(page, 'Gold', true);
          assert.equal(gold.question, 'Hz Jama Udhar Gold Voucher Wise Summ Report');
          assert.equal(gold.status, 200);
          assert.match(gold.type, /application\/pdf/);
          assert.match(gold.url, /\/gold-summ\/export\.pdf/);
          const data = await printData(page, gold.url);
          assert.equal(data.body.report, 'JmUdFineHzSummVch');
          for (const p of [
            'OpBal = 1.50',
            'ClBal = 3.00',
            'OpAmtBal = 100.00',
            'ClAmtBal = 120.00',
          ])
            assert.ok(data.body.parameters.includes(p), `parameter ${p}`);
          // the account's own legs (ISR 1) and the rate cut (ISR 2), one per voucher line
          assert.deepEqual(
            data.body.rows.map((r) => [r.vchNo, r.ord, r.crAmt, r.drAmt, r.fine]),
            [
              ['Z8002', 0, 0, 40, 0],
              ['Z8003', 0, 60, 0, 0],
              ['Z8003', 1, 0, 0, 2],
            ],
          );
          const html = await printedHtml(page, gold.url);
          const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          for (const part of ['data-half="Jma"', 'data-half="Udr"', 'data-col="opFineJma"'])
            assert.ok(html.includes(part), `printed page has ${part}`);
          for (const caption of [
            'Opening Balance',
            'Closing Balance',
            'Net Fine Balance',
            'RATE CUT',
            '10/05/24',
          ])
            assert.ok(text.includes(caption), `printed page says ${caption}`);
          const fields = (...names) => names.map((n) => printField(html, n));
          assert.deepEqual(fields('clAmt', 'clAmtSide', 'clFine', 'clFineSide'), [
            '120.00',
            'Jama',
            '3.000',
            'Jama',
          ]);
          // U251: each half's Closing Balance (FilneCrTot / AmtCrTot, FineDrTot / AmtDrTot), gold amounts without
          // decimals; the opening figures on the Jama half (V9-G111-gold-yes-desk.png)
          assert.deepEqual(fields('opFineJma', 'opAmtJma'), ['1.500', '100.00']);
          assert.deepEqual(fields('fineJma', 'amtJma'), ['3.500', '160']);
          assert.deepEqual(fields('fineUdr', 'amtUdr'), ['0.000', '40']);
          // U251: no voucher-number heading (Hide (Drill-Down OK)), no combined Fine / Amount line, no 4-digit year
          assert.ok(!html.includes('data-row="group-vch"'), 'no voucher-number line');
          assert.ok(!text.includes('Fine Jma'), 'no combined fine line');
          assert.ok(!/\d\d\/\d\d\/\d{4}/.test(html.split('</thead>')[1]), 'row dates dd/MM/yy');
          // Silver with Vch Summ ticked: Silver_Summ
          const silver = await pressPrint(page, 'Silver', true);
          assert.equal(silver.question, 'Silver Report Summery');
          assert.equal(silver.status, 200);
          assert.match(silver.url, /\/silver-summ\/export\.pdf/);
          assert.equal((await printData(page, silver.url)).body.report, 'JmUdFineSlSum');
          // Print asks the Hz question; Yes prints the AcWithWt layout of the ticked box
          const wt = await pressPrint(page, 'Print', true);
          assert.equal(wt.question, 'Hz Repor With Gold and Silver....');
          assert.equal(wt.status, 200);
          assert.match(wt.url, /\/with-wt\/export\.pdf/);
          assert.match(wt.url, /vchSumm=Y/);
          const wtHtml = await printedHtml(page, wt.url);
          assert.ok(wtHtml.includes('data-template="AcWithWtSumm"'));
          // The closing line of the file has figures only, no caption (AcWithWtSumm.xml, Section7).
          assert.ok(wtHtml.includes('Opening Balance :'));
          const wtClosing = printRows(wtHtml)
            .find((r) => r[0] === 'closing')
            .join(' ');
          for (const figure of ['120.00 Cr', '3.000 Cr'])
            assert.ok(wtClosing.includes(figure), `With Wt page closes on ${figure}`);
          return {
            observation:
              'Vch Summ ticked: Gold and Silver print the voucher-wise summaries and Print the AcWithWtSumm page',
            expected: { report: 'JmUdFineHzSummVch', withWt: 'AcWithWtSumm' },
            output: { pdfStatus: gold.status, contentType: gold.type },
          };
        }),
    ),
    C(
      'output.in-out-print',
      'T16',
      'output',
      'RP_LEDR.cs:9068 BtnJmaUdhar_Click: {{DC_Main.RptName = "LedrInOut";}}; balances :9205-9217; title {{Party Wise Sales Purchase Report As On }}',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await drillIntoPrintAccount(page);
          const res = await pressPrint(page, 'In Out', false);
          assert.equal(res.question, null, 'In Out asks no layout question');
          assert.equal(res.status, 200);
          assert.match(res.type, /application\/pdf/);
          const data = await printData(page, res.url);
          assert.equal(data.body.report, 'LedrInOut');
          assert.equal(data.body.title, 'Party Wise Sales Purchase Report As On 30/06/2024');
          assert.ok(data.body.parameters.includes('OpAmtBal = 100.00'));
          assert.ok(data.body.parameters.includes('ClAmtBal = 120.00'));
          // the printed page: the Crystal sections, read back from the same print
          const html = await printedHtml(page, res.url);
          assert.match(html, /size:A4 landscape/);
          for (const part of [
            'data-half="Jma"',
            'data-half="Udr"',
            'data-col="opAmtJma"',
            'data-row="closing"',
          ])
            assert.ok(html.includes(part), `printed page has ${part}`);
          const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          for (const caption of [
            'Opening Balance',
            'Closing Balance',
            'Net Fine Balance',
            'Jma Amt',
            'Udr Amt',
          ])
            assert.ok(text.includes(caption), `printed page says ${caption}`);
          assert.deepEqual(
            ['clAmt', 'clAmtSide', 'opAmtJma'].map((n) => printField(html, n)),
            ['120.00', 'Jama', '100.00'],
          );
          return {
            observation: 'In Out prints LedrInOut with OpAmtBal 100.00 / ClAmtBal 120.00',
            expected: { opAmtBal: 'OpAmtBal = 100.00' },
            output: { pdfStatus: res.status },
          };
        }),
    ),
    C(
      'output.ac-ledger-print',
      'T16',
      'output',
      'RP_LEDR.cs:6301-6362 BtnPrint_Click in a drill-down, "Hz Repor With Gold and Silver...." answered No: AcLedger.RPT, title {{Ledr Report As On }} + To (C7-ledger-print-after-no-desk.png); rpt_xml/AcLedger.xml: account band, "Opening Balance :" (@AcOpAmt in Credit Rs when not below 0), one line per AC_DATA record with CR_AMT + DR_AMT <> 0, running Balance with Cr/Dr, "Transaction Total :" (@DrTotAmt / @CrTotAmt) and "Closing Balance :" (@BalDiff) (G117)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await drillIntoPrintAccount(page);
          let question = null;
          page.removeAllListeners('dialog');
          page.on('dialog', (dialog) => {
            question = dialog.message();
            void dialog.dismiss();
          });
          // the document opens in a new window; its request carries the print's query
          const documentRequest = page
            .context()
            .waitForEvent(
              'request',
              (r) => /\/api\/reports\/account-ledger\/ac-ledger\/export\.pdf/.test(r.url()),
              {
                timeout: 15_000,
              },
            );
          const [popup] = await Promise.all([
            page.waitForEvent('popup'),
            button(page, 'Print').click(),
          ]);
          const url = (await documentRequest).url();
          await popup.close().catch(() => {});
          page.removeAllListeners('dialog');
          page.on('dialog', (dialog) => void dialog.accept());
          assert.equal(question, 'Hz Repor With Gold and Silver....');
          const data = await printData(page, url);
          assert.equal(data.status, 200);
          assert.equal(data.body.report, 'AcLedger');
          assert.equal(data.body.title, 'Ledr Report As On 30/06/2024');
          assert.equal(data.body.openingNet, 100);
          const html = await printedHtml(page, url);
          assert.ok(html.includes('data-template="AcLedger"'));
          const rows = printRows(html);
          const row = (kind) => rows.filter((r) => r[0] === kind);
          assert.deepEqual(row('account')[0].slice(1), ['ZZ PRINT']);
          // opening 100 Cr: Debit Rs blank, Credit Rs 100.00
          assert.deepEqual(row('opening')[0].slice(1, 4), ['Opening Balance :', '', '100.00']);
          // Z6003 dr 40 -> 60.00 Cr; Z6004 cr 60 -> 120.00 Cr; the FINE JV leg (no amount) is not printed
          assert.deepEqual(
            row('line').map((r) => [r[2], r[3], r[5], r[6], r[7], r[8]]),
            [
              ['Z6003', '10/05/2024', '40.00', '', '60.00', 'Cr'],
              ['Z6004', '15/06/2024', '', '60.00', '120.00', 'Cr'],
            ],
          );
          // Dr 40; Cr 100 (the Cr opening) + 60 = 160; @BalDiff 120 in Debit Rs, Balance 120.00 Cr
          assert.deepEqual(row('transaction-total')[0].slice(1, 4), [
            'Transaction Total :',
            '40.00',
            '160.00',
          ]);
          assert.deepEqual(row('closing')[0].slice(1), [
            'Closing Balance :',
            '120.00',
            '',
            '120.00',
            'Cr',
          ]);
          return {
            observation:
              'No prints AcLedger: opening 100.00 Cr, two lines, Transaction Total 40.00 / 160.00, Closing 120.00 Cr',
            expected: { closing: '120.00 Cr' },
            output: Buffer.from(rows.map((r) => r.join(' | ')).join('\n')),
          };
        }),
    ),
    C(
      'output.ac-ledger-print-opening-only',
      'T16',
      'output',
      'U289 (WIN2-VERIFY-7 V13-03): AcLedger.rpt places Debit Rs, Credit Rs and Balance at fixed x (rpt_xml/AcLedger.xml Text2 6616, Text3 8101, Field22 9420 twips), so a drill-down page with only an opening balance prints its columns where a page with movement rows has them; RP_LEDR.cs:6301-6362. Both pages are laid out at A4 width in the browser and the caption x positions compared.',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await drillIntoPrintAccount(page);
          page.removeAllListeners('dialog');
          page.on('dialog', (dialog) => void dialog.dismiss());
          const documentRequest = page
            .context()
            .waitForEvent(
              'request',
              (r) => /\/api\/reports\/account-ledger\/ac-ledger\/export\.pdf/.test(r.url()),
              { timeout: 15_000 },
            );
          const [popup] = await Promise.all([
            page.waitForEvent('popup'),
            button(page, 'Print').click(),
          ]);
          const url = (await documentRequest).url();
          await popup.close().catch(() => {});
          page.removeAllListeners('dialog');
          page.on('dialog', (dialog) => void dialog.accept());
          // The same account from the To date: no movement rows, only the opening (B149 drill From = Ledger Date).
          const opening = new URL(url);
          const to = opening.searchParams.get('toDate');
          assert.ok(to, 'the print carries its To date');
          opening.searchParams.set('fromDate', to);
          const withLines = await printedHtml(page, url);
          const openingOnly = await printedHtml(page, opening.toString());
          assert.equal((openingOnly.match(/data-row="line"/g) ?? []).length, 0, 'opening only');
          assert.ok((withLines.match(/data-row="line"/g) ?? []).length > 0, 'movement rows');
          const measure = async (html) => {
            const sheet = await page.context().newPage();
            try {
              await sheet.setViewportSize({ width: 794, height: 1123 });
              await sheet.setContent(html);
              return await sheet.evaluate(() =>
                Object.fromEntries(
                  [...document.querySelectorAll('[data-template="AcLedger"] thead b')]
                    .filter((th) => ['Debit Rs', 'Credit Rs', 'Balance'].includes(th.textContent))
                    .map((th) => [th.textContent, Math.round(th.getBoundingClientRect().right)]),
                ),
              );
            } finally {
              await sheet.close();
            }
          };
          const linesAt = await measure(withLines);
          const openingAt = await measure(openingOnly);
          assert.deepEqual(Object.keys(linesAt), ['Debit Rs', 'Credit Rs', 'Balance']);
          assert.deepEqual(openingAt, linesAt, 'Debit / Credit / Balance at the same x');
          // Debit Rs ends at 6616 + 1439 = 8055 twips of the page; 15 twips are a CSS pixel.
          assert.ok(
            Math.abs(linesAt['Debit Rs'] - 8055 / 15) < 3,
            `Debit Rs at the Crystal x: ${linesAt['Debit Rs']}`,
          );
          return {
            observation: `Debit/Credit/Balance x: movement page ${JSON.stringify(linesAt)}, opening-only page ${JSON.stringify(openingAt)}`,
            expected: 'the same x on both pages (fixed Crystal columns)',
            output: Buffer.from(openingOnly),
          };
        }),
    ),
    C(
      'output.ac-summ-ldr-print',
      'T16',
      'output',
      'RP_LEDR.cs:6123-6214 BtnPrint_Click on the summary: the grid rows with a Code fill LEDR_AC_DATA (CrAmt / DrAmt / CrGold / DrGold / CrSilver / DrSilver) and AcSummLdr.RPT prints {{Ledr Report As On }} + To; rpt_xml/AcSummLdr.xml: groups AC_GROUP.AC_GR > AC_MAST.AC_NAME, captions Ac Name, Debit Rs, Credit Rs, G Dr Wt, G Cr Wt, Sl Dr Wt, Sl Cr Wt, "Group Total :" and "Grand Total :" (G117)',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await page.locator('#al-from').fill(PRINT_FROM);
          await page.locator('#al-to').fill(PRINT_TO);
          // The account is in the first list too, which runs with the default dates: wait for this run's own answer.
          await Promise.all([
            page.waitForResponse(
              (r) => r.url().includes('view=summary') && r.url().includes(`fromDate=${PRINT_FROM}`),
            ),
            button(page, 'Run').click(),
          ]);
          await page.waitForTimeout(200);
          await page.locator('table.grid tbody tr', { hasText: 'ZZ PRINT' }).first().waitFor();
          // the document opens in a new window; its request carries the print's query
          const documentRequest = page
            .context()
            .waitForEvent(
              'request',
              (r) => /\/api\/reports\/account-ledger\/ac-summ-ldr\/export\.pdf/.test(r.url()),
              {
                timeout: 15_000,
              },
            );
          const [popup] = await Promise.all([
            page.waitForEvent('popup'),
            button(page, 'Print').click(),
          ]);
          const url = (await documentRequest).url();
          await popup.close().catch(() => {});
          const html = await printedHtml(page, url);
          assert.ok(html.includes('data-template="AcSummLdr"'));
          assert.ok(html.includes('Ledr Report As On 30/06/2024'));
          assert.deepEqual(printHeads(html), [
            'Ac Name',
            'Debit Rs',
            'Credit Rs',
            'G Dr Wt',
            'G Cr Wt',
            'Sl Dr Wt',
            'Sl Cr Wt',
          ]);
          const rows = printRows(html);
          // ZZ PRINT on 30/06: money 100 - 40 + 60 = 120 Cr; gold 1.5 - 0.5 + 2 = 3.000 Cr; silver 2.256 - 1 = 1.256 Cr
          const mine = rows.find((r) => r[0] === 'account' && r[1] === 'ZZ PRINT');
          assert.ok(mine, 'the account prints under its group');
          // U389: a zero of an account's line prints `-`.
          assert.deepEqual(mine.slice(2, 5), ['-', '120.00', '-']);
          assert.equal(mine[5], '3.000');
          // its group (AC_GR DEBTOR) heads the lines and closes with Group Total; the page ends with Grand Total
          const at = rows.indexOf(mine);
          const header = rows
            .slice(0, at)
            .reverse()
            .find((r) => r[0] === 'group');
          assert.match(header[1], /^DEBTOR/);
          assert.ok(rows.slice(at).some((r) => r[0] === 'group-total' && r[1] === 'Group Total :'));
          assert.equal(rows.at(-1)[0], 'grand-total');
          assert.equal(rows.at(-1)[1], 'Grand Total :');
          return {
            observation: `AcSummLdr: ${mine.join(' | ')}; ${rows.at(-1).slice(1).join(' | ')}`,
            expected: { credit: '120.00', goldCr: '3.000' },
            output: Buffer.from(rows.map((r) => r.join(' | ')).join('\n')),
          };
        }),
    ),
    C(
      'output.ac-purc-print',
      'T16',
      'output',
      'RP_LEDR.cs:10481 btnPurcRpt_Click: {{DC_Main.RptName = "AcPurcRpt";}}, title {{Party Purchase Report From }}',
      async (ctx) =>
        withCase(ctx, async () => {
          await seedPrintAccount(ctx);
          const { page } = await ctx.session();
          await drillIntoPrintAccount(page);
          const res = await pressPrint(page, 'Ac Purc', false);
          assert.equal(res.status, 200);
          assert.match(res.type, /application\/pdf/);
          const data = await printData(page, res.url);
          assert.equal(data.body.report, 'AcPurcRpt');
          assert.equal(data.body.title, 'Party Purchase Report From 01/04/2024 To 30/06/2024');
          const html = await printedHtml(page, res.url);
          assert.ok(html.includes('data-template="AcPurcRpt"'));
          const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          for (const caption of ['Vch No', 'Party_Name', 'BillAmt', 'Total :'])
            assert.ok(text.includes(caption), `printed page says ${caption}`);
          return {
            observation: 'Ac Purc prints AcPurcRpt for the account and dates',
            expected: { title: data.body.title },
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
          for (const name of ['Gold', 'Silver', 'JmaUdr', 'In Out']) {
            const res = await pressPrint(page, name, false);
            assert.equal(res.status, 403, `${name} refuses`);
            const alertBox = page.getByTestId('ledger-error');
            await alertBox.waitFor();
            assert.equal((await alertBox.innerText()).trim(), 'You Have No Print Rights.....');
          }
          // Ac Purc has no print-right test on the desktop (RP_LEDR.cs:10481-10487), so it prints.
          const purc = await pressPrint(page, 'Ac Purc', false);
          assert.equal(purc.status, 200, 'Ac Purc is not refused');
          return {
            observation:
              'a user without the print right gets the desktop text on every print button except Ac Purc',
            expected: { message: 'You Have No Print Rights.....' },
            database: { unchanged: true },
          };
        }),
    ),
    C(
      'keyboard.print-hotkeys',
      'T17',
      'read-only',
      'the caption hot keys: RP_LEDR.cs:2439 {{BtnGold.Text = "&Gold";}} = Alt+G, :2453 &Silver = Alt+S, :2425 &JmaUdr = Alt+J, :2467 &In Out = Alt+I, :2481 &Ac Purc = Alt+A',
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
            ['Alt+KeyI', 'in-out'],
            ['Alt+KeyA', 'ac-purc'],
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
          // RLD-070: the prints take the dates in the boxes, changed without a run (RP_LEDR.cs:6231-6239, :8327-8343).
          await page.locator('#al-to').fill('2024-05-15');
          const [later] = await Promise.all([
            page.waitForResponse((r) =>
              r.url().includes('/api/reports/account-ledger/in-out/export.pdf'),
            ),
            page.getByTestId('ledger-print-in-out').click(),
          ]);
          assert.equal(new URL(later.url()).searchParams.get('toDate'), '2024-05-15');
          // RLD-069: the letters work in Voucher Summary too.
          await page.locator('#al-view').selectOption('voucher-summary');
          await Promise.all([
            page.waitForResponse((r) => r.url().includes('view=voucher-summary')),
            button(page, 'Run').click(),
          ]);
          await page.locator('table.grid tbody tr').first().waitFor();
          await page.getByRole('heading', { name: 'Ledger Report', exact: true }).click();
          const [summ] = await Promise.all([
            page.waitForResponse((r) =>
              r.url().includes('/api/reports/account-ledger/jama-udhar/export.pdf'),
            ),
            page.keyboard.press('Alt+KeyJ'),
          ]);
          assert.equal(summ.status(), 200);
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
