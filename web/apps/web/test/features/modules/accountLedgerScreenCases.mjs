import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import {
  as,
  button,
  C,
  exec,
  footCells,
  FROM_2024,
  openDrill,
  openScreen,
  ROUTE,
  rowCells,
  runSummary,
  seedAccount,
  seedAlpha,
  seedLeg,
  sessionYearOpening,
  setDates,
  TO_2024,
  withCase,
  yearOf,
} from './accountLedgerShared.mjs';

/**
 * Ledger Report cases of work package WP-R1 (RP_LEDR): the Op Balance row and its footer (B111), the Cr/Dr tiles (U114),
 * the voucher's first remark (U115), the form defaults (U07), the account selectors and the summary's date window
 * (G50), the voucher zoom (G51) and the 1366x768 fit. The helpers are in accountLedgerShared.mjs.
 */
export const screenCases = [
  C(
    'entry.default-dates',
    'T01',
    'read-only',
    'RP_LEDR.cs:4595 {{mFromDt.Text = Conversions.ToString(DC_Main.MOp_dt);}} and :4596 {{mToDt.Text = Conversions.ToString(DC_Main.MsSysDate);}}: From opens on the year opening date, To on today (U07); Cancel resets them (CLEAR_DATA :4629-4630)',
    async (ctx) =>
      withCase(ctx, async () => {
        const { page } = await ctx.session();
        // The in-process API of this run cannot be frozen (the API test freezes it and asserts literal dates), so the
        // opening comes from the session year's own YEAR_MAST row and today is the shop's day read before and after
        // the screen loaded: a midnight in between cannot fail the case.
        const before = businessToday();
        await openScreen(page);
        const { opening } = await sessionYearOpening(ctx, page);
        await page.waitForFunction(() => document.querySelector('#al-from')?.value);
        const after = businessToday();
        assert.equal(await page.locator('#al-from').inputValue(), opening);
        const to = await page.locator('#al-to').inputValue();
        assert.ok(
          [before, after].includes(to),
          `To opens on the shop's day (${before}/${after}): ${to}`,
        );
        // Typed dates are kept until Cancel puts the defaults back.
        await setDates(page, FROM_2024, TO_2024);
        await button(page, 'Cancel').click();
        await page.waitForFunction((o) => document.querySelector('#al-from')?.value === o, opening);
        assert.equal(await page.locator('#al-to').inputValue(), to);
        return {
          observation: 'From = year opening, To = today; Cancel restores both',
          expected: { from: opening, to },
        };
      }),
  ),
  C(
    'entry.defaults-failure-retry',
    'T01',
    'read-only',
    'engineering-standards section 6 (a failed load is shown and can be retried); RP_LEDR.cs:4595-4596 and :4546-4558: the dates and the company settings are read when the form opens, so nothing runs before they are in',
    async (ctx) =>
      withCase(ctx, async () => {
        const session = await ctx.session();
        const { page } = session;
        let asked = 0;
        // The first answer of the defaults is a 503; the retry reaches the real server.
        await page.route('**/api/reports/account-ledger/defaults', async (route) => {
          asked += 1;
          if (asked > 1) return route.continue();
          return route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'unavailable' }),
          });
        });
        let reports = 0;
        page.on('request', (r) => {
          if (new URL(r.url()).pathname === '/api/reports/account-ledger') reports += 1;
        });
        try {
          // Not openScreen: it waits for Run, which stays off while the defaults are refused.
          await page.goto(ROUTE);
          await page.getByRole('heading', { name: 'Ledger Report', exact: true }).waitFor();
          const alert = page.getByTestId('ledger-defaults-error');
          await alert.waitFor();
          assert.match(await alert.innerText(), /defaults could not be loaded/);
          // The refused load is the one console error of this case (a 5xx answer is logged by the browser).
          assert.deepEqual(
            session.consoleErrors.filter((text) => /status of 503/.test(text)).length,
            1,
            `one logged 503: ${session.consoleErrors}`,
          );
          session.consoleErrors.length = 0;
          assert.equal(await button(page, 'Run').isDisabled(), true, 'Run is off without defaults');
          assert.equal(await page.locator('#al-from').inputValue(), '', 'no half-set dates');
          // Enter in the To box runs a report on the desktop; here it must not, for the same reason.
          await page.locator('#al-to').press('Enter');
          await page.waitForTimeout(300);
          assert.equal(reports, 0, 'no report request before the defaults are in');
          await button(page, 'Retry').click();
          await alert.waitFor({ state: 'detached' });
          assert.equal(asked, 2, 'the retry asked again');
          await page.waitForFunction(() => document.querySelector('#al-from')?.value);
          assert.equal(await button(page, 'Run').isDisabled(), false);
          await runSummary(page);
          assert.equal(reports, 1, 'the report runs once, after the retry');
        } finally {
          await page.unroute('**/api/reports/account-ledger/defaults');
        }
        return {
          observation:
            'a refused defaults load shows an alert and Retry; Run stays off until it succeeds',
          expected: { asked: 2, reportsBeforeRetry: 0 },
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
        assert.equal(await page.locator('[data-testid="ledger-detail-grid"] tbody tr').count(), 4);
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
        const tile = async (id) => (await page.getByTestId(id).locator('.kpi').innerText()).trim();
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
            document.querySelector('[data-testid="tile-opening"] .kpi')?.textContent === '40.00 Dr',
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
    'drill.voucher-summary-two-years',
    'T05',
    'read-only',
    'RP_LEDR.cs:7716 {{GROUP BY B.BOOK_NAME,A.CO_BOOK,A.VCH_NO,A.ENTRY_TIME,...}} and :7993 {{dataView2[0]["VCH_REMARK"]}}: a voucher number used again in the next year is another voucher with its own first remark (U115)',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAccount(ctx, 'Z700', 'ZZ KAPPA');
        // SL/Z0099 exists in the previous and in the current fiscal year; only the year label and the remark differ.
        const current = yearOf();
        const previous = `${Number(current.slice(0, 4)) - 1}-${current.slice(0, 4)}`;
        await seedLeg(ctx, 'Z700', { vchNo: 'Z0099', date: '2024-06-01', dr: 10, year: previous });
        await seedLeg(ctx, 'Z700', { vchNo: 'Z0099', date: '2024-07-01', dr: 20, year: current });
        await exec(
          ctx,
          `INSERT INTO "REMARK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_REMARK")
             VALUES($1,'01','01',$2,'SL','Z0099',1,'ZZ note of the previous year'),
                   ($1,'01','01',$3,'SL','Z0099',1,'ZZ note of this year')`,
          previous,
          current,
        );
        const { page } = await ctx.session();
        await openDrill(page, 'voucher-summary', 'Z700', '2024-04-01', '2024-12-31');
        assert.equal(await page.locator('[data-testid="ledger-detail-grid"] tbody tr').count(), 2);
        const first = await rowCells(page, 0);
        const second = await rowCells(page, 1);
        // VchNo, Dr Amt and Remark of each row: two vouchers, never one merged row with the later year's remark.
        assert.deepEqual(
          [first[2], first[6], first[17]],
          ['Z0099', '10.00', 'ZZ note of the previous year'],
        );
        assert.deepEqual(
          [second[2], second[6], second[17]],
          ['Z0099', '20.00', 'ZZ note of this year'],
        );
        return {
          observation: 'two years of SL/Z0099 are two rows, each with the remark of its own year',
          expected: { rows: 2, remarks: ['previous year', 'this year'] },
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
        const { page } = await ctx.session();
        await openScreen(page);
        // One leg before the session year's opening date and one on the opening day itself (read from YEAR_MAST, so
        // no date is worked out from the day the case runs on).
        const { opening: yearOpening } = await sessionYearOpening(ctx, page);
        await seedAccount(ctx, 'Z800', 'ZZ IOTA');
        await seedLeg(ctx, 'Z800', { vchNo: 'Z8010', date: '2024-05-01', dr: 7 });
        await seedLeg(ctx, 'Z800', { vchNo: 'Z8011', date: yearOpening, dr: 5 });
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
    'config.summary-ignores-dates',
    'T15',
    'read-only',
    'RP_LEDR.cs:6417 {{A.VCH_DATE <= MsSysDate}}, :6426 and :6408 {{A.VCH_DATE < MOp_dt}}: the account summary reads every leg up to today and neither the From nor the To box; "Opning Balance" reads what precedes the year opening, whatever From says (G50)',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAlpha(ctx);
        const { page } = await ctx.session();
        await openScreen(page);
        await page.waitForFunction(() => document.querySelector('#al-from')?.value);
        const alpha = (answer) => answer.rows.find((r) => r.acName === 'ZZ ALPHA');
        // A To box that ends before most of the legs does not narrow the summary: ZZ ALPHA is still Dr 40,
        // gold Cr 1.750 and silver Dr 6.250 over all five legs.
        await setDates(page, '2024-01-01', '2024-04-01');
        const all = alpha(await runSummary(page));
        assert.deepEqual(
          [all.drAmt, all.crAmt, all.crGold, all.drSilver],
          [40, 0, 1.75, 6.25],
          'every leg up to today',
        );
        // "Opning Balance" is bound by the year opening, not by a From typed in the middle of the legs.
        await setDates(page, '2024-04-04', '2024-04-30');
        await page.getByLabel('Opning Balance').check();
        const opening = alpha(await runSummary(page));
        assert.deepEqual(
          [opening.drAmt, opening.crGold, opening.drSilver],
          [40, 1.75, 6.25],
          'all five legs precede the year opening, so the typed From changes nothing',
        );
        return {
          observation: 'the summary ignores both date boxes; Opning Balance ignores From',
          expected: { dr: 40, crGold: 1.75, drSilver: 6.25 },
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
    'zoom.fine-jv-bank-rec-and-no-target',
    'T05',
    'read-only',
    'RP_LEDR.cs:10788 FINE JV -> TR_CONTRA (the screen reads ?vch=&book=); :10760 BANK REC -> TR_CASH, which the web opens as Bank Received, the receipt screen with ?mode=BANK (G110); a family whose web screen cannot open a voucher yet (Sales Order, :10667) opens nothing (G51, G110)',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAccount(ctx, 'Z100', 'ZZ ALPHA');
        const books = await ctx.owner.$queryRawUnsafe(
          `SELECT "MAIN_BOOK" AS main, min("CO_BOOK") AS book FROM "BOOK_DATA"
              WHERE tenant_id=$1 AND "MAIN_BOOK" IN ('FINE JV','BANK REC','SALES ORDER') GROUP BY "MAIN_BOOK"`,
          ctx.tenantId,
        );
        const bookOf = (main) => books.find((b) => b.main === main)?.book;
        assert.ok(
          bookOf('FINE JV') && bookOf('BANK REC') && bookOf('SALES ORDER'),
          'the seeded company has the three books',
        );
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
        await seedLeg(ctx, 'Z100', {
          vchNo: 'Z0023',
          date: '2024-04-04',
          book: bookOf('SALES ORDER'),
          bookName: 'SALES ORDER',
          cr: 7,
        });
        const { page } = await ctx.session();
        const row = (vch) =>
          page.locator('[data-testid="ledger-detail-grid"] tbody tr', { hasText: vch });
        await openDrill(page, 'detail', 'Z100');
        // Sales Order: no target, so nothing opens and no error is shown.
        await row('Z0023').dblclick();
        await page.waitForTimeout(400);
        assert.match(page.url(), /\/reports\/account-ledger/);
        assert.equal(await page.getByTestId('ledger-error').count(), 0);
        // Fine Jv keeps its own address names.
        await row('Z0021').dblclick();
        await page.waitForURL(/\/txn\/fine-jv\?/);
        const fine = new URL(page.url());
        assert.equal(fine.searchParams.get('vch'), 'Z0021');
        assert.equal(fine.searchParams.get('book'), bookOf('FINE JV'));
        // Bank Rec opens Bank Received: the receipt screen in bank mode, on the row's book and number.
        await openDrill(page, 'detail', 'Z100');
        await row('Z0022').dblclick();
        await page.waitForURL(/\/txn\/receipt\?/);
        const bank = new URL(page.url());
        assert.deepEqual(
          [
            bank.searchParams.get('mode'),
            bank.searchParams.get('vchNo'),
            bank.searchParams.get('coBook'),
          ],
          ['BANK', 'Z0022', bookOf('BANK REC')],
        );
        return {
          observation: `Sales Order opens nothing; Fine Jv opens ${fine.pathname}${fine.search}; Bank Rec opens ${bank.pathname}${bank.search}`,
          expected: {
            fineJv: '/txn/fine-jv?vch=Z0021',
            bankRec: '/txn/receipt?mode=BANK&vchNo=Z0022',
          },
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
];
