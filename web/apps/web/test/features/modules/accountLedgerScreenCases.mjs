import assert from 'node:assert/strict';
import { pressWhileLoading } from './pressWhileLoading.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import {
  as,
  button,
  C,
  datesIn,
  desk,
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
import { pickHelpRow } from './codeHelpShared.mjs';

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
        await datesIn(page);
        const after = businessToday();
        assert.equal(await page.locator('#al-from').inputValue(), desk(opening));
        const to = await page.locator('#al-to').inputValue();
        assert.ok(
          [desk(before), desk(after)].includes(to),
          `To opens on the shop's day (${before}/${after}): ${to}`,
        );
        // Typed dates are kept until Cancel puts the defaults back.
        await setDates(page, FROM_2024, TO_2024);
        await button(page, 'Cancel').click();
        await page.waitForFunction(
          (o) => document.querySelector('#al-from')?.value === o,
          desk(opening),
        );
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
          assert.equal(
            await page.locator('#al-from').inputValue(),
            '__/__/____',
            'no half-set dates',
          );
          // Enter in the To box runs a report on the desktop; here it must not, for the same reason.
          await page.locator('#al-to').press('Enter');
          await page.waitForTimeout(300);
          assert.equal(reports, 0, 'no report request before the defaults are in');
          await button(page, 'Retry').click();
          await alert.waitFor({ state: 'detached' });
          assert.equal(asked, 2, 'the retry asked again');
          await datesIn(page);
          // The defaults are in, so the screen fills the Account Summary itself (G203): one report request, no Run.
          await page.getByTestId('ledger-summary-grid').waitFor();
          assert.equal(await button(page, 'Run').isDisabled(), false);
          assert.equal(reports, 1, 'the summary runs once, after the retry, without pressing Run');
          await runSummary(page);
          assert.equal(reports, 2, 'Run runs it again');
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
    'entry.summary-opens-ready-with-search',
    'T01',
    'read-only',
    'RP_LEDR.cs:6381-6401 RP_LEDR_Activated runs AcSumm() whenever the form shows the summary, and :4597 CurActCtrl = tSearch puts the cursor in the search box; :5682-5778 tSearch_TextChanged narrows the grid by name while typing (the totals strip stays global); :6076-6093 Down moves into the grid; :8216 DGV_KeyDown Enter opens the account (G203)',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAlpha(ctx);
        await seedAccount(ctx, 'Z200', 'ZZ BRAVO', { mobile: '9811100002' });
        await seedLeg(ctx, 'Z200', { vchNo: 'Z0050', date: '2024-04-02', cr: 25 });
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // The report requests are watched from before the page loads: nothing presses Run in this case.
        const requests = [];
        page.on('request', (r) => {
          const url = new URL(r.url());
          if (url.pathname === '/api/reports/account-ledger') requests.push(url);
        });
        const before = businessToday();
        await page.goto(ROUTE);
        await page.getByRole('heading', { name: 'Ledger Report', exact: true }).waitFor();
        const grid = page.getByTestId('ledger-summary-grid');
        const search = page.getByLabel('Search', { exact: true });
        // 1. The Account Summary is there without Run, and it is the only report request so far.
        await grid.waitFor();
        assert.equal(requests.length, 1, 'one report request, made by the screen itself');
        assert.equal(requests[0].searchParams.get('view'), 'summary');
        const nameCells = async () =>
          (await grid.locator('tbody tr td:nth-child(2)').allInnerTexts()).map((t) => t.trim());
        const all = await nameCells();
        assert.ok(all.includes('ZZ ALPHA') && all.includes('ZZ BRAVO'), `both accounts: ${all}`);
        // 2. The cursor starts in the Search box, the first control in tab order, and it fits 1366x768.
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'al-search');
        const firstControl = await page.evaluate(
          () =>
            [...document.querySelectorAll('main input, main select, main button')].find(
              (el) => !el.disabled && el.offsetParent !== null,
            )?.id,
        );
        assert.equal(firstControl, 'al-search', 'the Search box is first in tab order');
        const box = await search.boundingBox();
        assert.ok(
          box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1366 && box.y + box.height <= 768,
        );
        // 3. Typing narrows the rows while the totals stay those of every account (the strip does not change).
        const footer = async () =>
          (await grid.locator('tfoot tr').first().locator('td').allInnerTexts()).map((t) =>
            t.trim(),
          );
        const totals = await footer();
        const srOfAlpha = (
          await grid.locator('tbody tr', { hasText: 'ZZ ALPHA' }).locator('td').first().innerText()
        ).trim();
        await page.keyboard.type('zz al');
        await page.waitForFunction(
          () =>
            document.querySelectorAll('[data-testid="ledger-summary-grid"] tbody tr').length === 1,
        );
        assert.deepEqual(await nameCells(), ['ZZ ALPHA']);
        assert.equal(
          (await grid.locator('tbody tr td').first().innerText()).trim(),
          srOfAlpha,
          'the row keeps its Sr number',
        );
        assert.deepEqual(await footer(), totals, 'the totals stay global');
        assert.equal(requests.length, 1, 'typing makes no request');
        // The Search box takes the name only, from its first letter (:5715): a mobile number or a mid-name fragment finds
        // nothing in it; the Ac Or Mobile box finds the text anywhere in the name or the mobile (:5812).
        await search.fill('98111');
        await page.waitForFunction(
          () =>
            !document.querySelector('[data-testid="ledger-summary-grid"] tbody tr[data-account]'),
        );
        await search.fill('BRAVO');
        await page.waitForFunction(
          () =>
            !document.querySelector('[data-testid="ledger-summary-grid"] tbody tr[data-account]'),
        );
        await search.fill('');
        const anyBox = page.getByLabel('Ac Or Mobile', { exact: true });
        await anyBox.fill('11100');
        assert.deepEqual(await nameCells(), ['ZZ BRAVO']);
        await anyBox.fill('bravo');
        assert.deepEqual(await nameCells(), ['ZZ BRAVO']);
        await anyBox.fill('');
        await search.fill('');
        assert.deepEqual(await nameCells(), all, 'an empty box shows every account again');
        // Enter in the Search box opens nothing (tSearch has no KeyDown, :5998-6095): the grid stays, no request is made.
        await search.fill('ZZ AL');
        await page.keyboard.press('Enter');
        assert.equal(requests.length, 1, 'Enter in Search makes no request');
        assert.equal(await page.locator('#al-view').inputValue(), 'summary');
        // 4. Down moves into the grid, Enter opens the account: Ledger Detail with From = the year opening, To = today.
        await search.fill('ZZ AL');
        await page.keyboard.press('ArrowDown');
        assert.equal(
          await page.evaluate(
            () => document.activeElement?.closest('tr')?.getAttribute('data-account') ?? null,
          ),
          'Z100',
          'Down puts the cursor on the first row',
        );
        const { opening } = await sessionYearOpening(ctx, page);
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('#al-view')?.value === 'detail');
        await page.getByTestId('ledger-detail-grid').waitFor();
        const detail = requests.at(-1);
        assert.equal(detail.searchParams.get('view'), 'detail');
        assert.equal(detail.searchParams.get('acCode'), 'Z100');
        assert.equal(detail.searchParams.get('fromDate'), opening);
        assert.ok(
          [before, businessToday()].includes(detail.searchParams.get('toDate')),
          `To is today: ${detail.searchParams.get('toDate')}`,
        );
        assert.equal(await page.locator('#al-from').inputValue(), desk(opening));
        assert.match(await page.locator('.panel strong').first().innerText(), /ZZ ALPHA/);
        // 5. Esc brings the summary back with the cursor in the Search box, ready for the next name.
        await page.getByRole('heading', { name: 'Ledger Report', exact: true }).click();
        await page.keyboard.press('Escape');
        await grid.waitFor();
        await page.waitForFunction(() => document.activeElement?.id === 'al-search');
        assert.equal(await search.inputValue(), 'ZZ AL', 'the typed text is still in the box');
        assert.deepEqual(await nameCells(), ['ZZ ALPHA'], 'and the grid is still narrowed by it');
        return {
          observation: `the summary opened by itself (${all.length} accounts), the cursor in Search; "zz al" left ZZ ALPHA (Sr ${srOfAlpha}); Down, Enter opened its detail from ${opening}`,
          expected: { requestsBeforeTyping: 1, focus: 'al-search', from: opening },
        };
      }),
  ),
  C(
    'entry.cancel-returns-to-ready-summary',
    'T01',
    'read-only',
    'RP_LEDR.cs:4601-4650 CLEAR_DATA (Cancel): the search boxes and dates are cleared, the account summary is filled again (AcSumm) and the cursor goes back to tSearch (G203)',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAlpha(ctx);
        // A second account with a balance, so that "the whole summary" is more than the one the search left.
        await seedAccount(ctx, 'Z200', 'ZZ BRAVO', { mobile: '9811100002' });
        await seedLeg(ctx, 'Z200', { vchNo: 'Z0050', date: '2024-04-02', cr: 25 });
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        const { opening } = await sessionYearOpening(ctx, page);
        const grid = page.getByTestId('ledger-summary-grid');
        const requests = [];
        page.on('request', (r) => {
          const url = new URL(r.url());
          if (url.pathname === '/api/reports/account-ledger') requests.push(url);
        });
        // Narrow the summary, drill into an account and change the dates; then Cancel.
        await page.getByLabel('Search', { exact: true }).fill('ZZ AL');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await page.getByTestId('ledger-detail-grid').waitFor();
        await setDates(page, FROM_2024, TO_2024);
        await button(page, 'Cancel').click();
        await grid.waitFor();
        await page.waitForFunction(
          (o) => document.querySelector('#al-from')?.value === o,
          desk(opening),
        );
        assert.equal(await page.locator('#al-view').inputValue(), 'summary');
        assert.equal(await page.getByLabel('Search', { exact: true }).inputValue(), '');
        const names = (await grid.locator('tbody tr td:nth-child(2)').allInnerTexts()).map((t) =>
          t.trim(),
        );
        assert.ok(names.includes('ZZ ALPHA') && names.length > 1, 'the whole summary is back');
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'al-search');
        assert.equal(
          requests.at(-1).searchParams.get('view'),
          'summary',
          'Cancel filled the summary again',
        );
        return {
          observation:
            'Cancel cleared the search and the dates, showed the whole summary and put the cursor in Search',
          expected: { view: 'summary', search: '', from: opening },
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
          // WP-A1 (U142): a row's Bal is the signed Cr - Dr (RP_LEDR.cs:7036 {{[8, R].Value = num2 - num}}, :7131);
          // only the Total row prints its size (:7210 Math.Abs).
          '-40.00',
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
          // The Voucher Summary hides the Party Name column (U234), so every cell after Date sits one place earlier.
          const shift = view === 'voucher-summary' ? 1 : 0;
          const op = await rowCells(page, 0);
          assert.equal(op[1], 'Op Balance', `${view}: opening row`);
          assert.equal(op[5 - shift], '1,234.00', `${view}: opening Cr`);
          assert.equal(op[9 - shift], '8.370', `${view}: opening gold Cr`);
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
        // Vch No, Dr Amt and Remark of each row: two vouchers, never one merged row with the later year's remark. The
        // Voucher Summary has no Party Name column (U234): Sr, Book, Vch No, Date, Cr Amt, Dr Amt, ..., Remark.
        assert.deepEqual(
          [first[2], first[5], first[16]],
          ['Z0099', '10.00', 'ZZ note of the previous year'],
        );
        assert.deepEqual(
          [second[2], second[5], second[16]],
          ['Z0099', '20.00', 'ZZ note of this year'],
        );
        return {
          observation: 'two years of SL/Z0099 are two rows, each with the remark of its own year',
          expected: { rows: 2, remarks: ['previous year', 'this year'] },
        };
      }),
  ),
  C(
    'drill.voucher-summary-hides-party-name',
    'T05',
    'read-only',
    'RP_LEDR.cs:7759-7760 {{((DataGridView)DGV_VCH).Columns.Add("", "Party Name");}} then {{Columns[5].Visible = false;}}: the Voucher Summary shows no Party Name column, while Ledger Detail keeps it, width 200 (:6932-6933) (U234)',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAlpha(ctx);
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const grid = page.getByTestId('ledger-detail-grid');
        const heads = async () =>
          (await grid.locator('thead th').allInnerTexts()).map((t) => t.trim());
        // Ledger Detail: Sr, Book, Vch No, Date, Party Name, Cr Amt, Dr Amt, Bal Amt, Cr/Dr, gold, silver, Remark.
        await openDrill(page, 'detail', 'Z100');
        const detail = await heads();
        // Captions of DGV_DETL (RP_LEDR.cs:6916-6960): VchNo, CrDr (U145).
        assert.deepEqual(detail.slice(0, 9), [
          'Sr',
          'Book',
          'VchNo',
          'Date',
          'Party Name',
          'Cr Amt',
          'Dr Amt',
          'Bal Amt',
          'CrDr',
        ]);
        // Voucher Summary of the same account (with an Op Balance row: Z100 is Dr 40.00 before 03/04/2024).
        await openDrill(page, 'voucher-summary', 'Z100', '2024-04-03', TO_2024);
        const summary = await heads();
        assert.deepEqual(summary.slice(0, 8), [
          'Sr',
          'Book',
          'VchNo',
          'Date',
          'Cr Amt',
          'Dr Amt',
          'Bal Amt',
          'CrDr',
        ]);
        assert.ok(!summary.includes('Party Name'), `no Party Name column: ${summary}`);
        assert.equal(summary.at(-1), 'Remark');
        assert.equal(summary.length, detail.length - 1, 'the Voucher Summary has one column fewer');
        // Every body row has one cell per heading, the Op Balance row included: Sr, Book, Vch No, Date, Cr, Dr, Bal, Cr/Dr.
        for (const n of [0, 1, 2]) assert.equal((await rowCells(page, n)).length, summary.length);
        assert.deepEqual((await rowCells(page, 0)).slice(0, 8), [
          '1',
          'Op Balance',
          '',
          '',
          '',
          '40.00',
          // The Op Balance row's balance keeps its sign (RP_LEDR.cs:7853 {{[8, R].Value = num2 - num}}; U142); the voucher
          // rows below have none (:7926 Math.Abs; RLD-040).
          '-40.00',
          'Dr',
        ]);
        // The footer is as wide as the heading: the Cr Amt total sits under the Cr Amt heading, not a column to its right.
        const crHead = await grid.locator('thead th', { hasText: /^Cr Amt$/ }).boundingBox();
        const crTotal = await grid.locator('tfoot td').nth(1).boundingBox();
        assert.ok(
          crHead && crTotal && Math.abs(crHead.x - crTotal.x) < 2,
          `the Cr Amt total is under its heading: ${JSON.stringify([crHead, crTotal])}`,
        );
        // The same view with nothing to list (and nothing before it) still spans the columns it has.
        await setDates(page, '2000-01-01', '2000-01-31');
        await button(page, 'Run').click();
        const empty = grid.locator('tbody td.muted');
        await empty.waitFor();
        assert.equal(await empty.getAttribute('colspan'), String(summary.length));
        // Ledger Detail still has the column afterwards.
        await openDrill(page, 'detail', 'Z100');
        assert.ok((await heads()).includes('Party Name'), 'Ledger Detail keeps Party Name');
        return {
          observation: `Voucher Summary heads: ${summary.slice(0, 8).join(' | ')} ...; Ledger Detail keeps Party Name`,
          expected: { summaryColumns: summary.length, detailColumns: detail.length },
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
          gr: '20',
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
        await datesIn(page);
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
        // City, Area, State: typed (upper-cased) and applied on Enter. A whole City or Area of the list runs at once
        // (cboCity_DropDownClosed, RP_LEDR.cs:10614-10622; RLD-017).
        for (const [id, value, param, runs] of [
          ['#al-city', 'surat', 'city', true],
          ['#al-area', 'ward2', 'area', true],
          ['#al-state', 'mh', 'state', false],
        ]) {
          const box = page.locator(id);
          const answer = await runSummary(page, async () => {
            await box.fill(value);
            if (!runs) await box.press('Enter');
          });
          assert.equal(answer.url.searchParams.get(param), value.toUpperCase(), `${id} sent`);
          only(answer, id);
          if (runs) await runSummary(page, () => box.fill(''));
          else await box.fill('');
        }
        // Ac Group, Khata and Ref by: a pick of the help or list runs the summary, and so does Enter in the emptied box
        // (RP_LEDR.cs:8139-8226, :9277-9317, :9509-9550; RLD-018 to RLD-020).
        for (const [label, value, param] of [
          ['Ac Group', '20', 'accountGroup'],
          ['Khata', '20', 'khataNo'],
          ['Ref by', 'Z100', 'refAccount'],
        ]) {
          const box = page.getByLabel(label, { exact: true });
          const help = page.getByRole('dialog');
          await box.fill('ZZNONE');
          await box.press('Enter');
          await help.waitFor();
          const answer = await runSummary(page, async () => {
            await pickHelpRow(page, value);
            // Ref by is only filled by its help; the next Enter runs (:9533-9543).
            if (label === 'Ref by') await box.press('Enter');
          });
          assert.equal(answer.url.searchParams.get(param), value, `${label} sent`);
          only(answer, label);
          await box.fill('');
          const back = await runSummary(page, () => box.press('Enter'));
          assert.equal(back.url.searchParams.get(param), null, `${label} emptied`);
          assert.ok(back.names.includes('ZZ ALPHA'), `${label} emptied: every account`);
        }
        // A selector that matches nothing leaves an empty answer.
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
        await datesIn(page);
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
        await datesIn(page);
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
    'zoom.exit-returns-to-the-party',
    'T05',
    'read-only',
    'U342: RP_LEDR.cs:6381-6401 RP_LEDR_Activated: Exit of a voucher opened from a drill-down shows the party’s ledger again, and Esc from there the summary with its search; a Ledger Report opened from the menu starts afresh',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAlpha(ctx);
        const { page } = await ctx.session();
        const grid = page.getByTestId('ledger-detail-grid');
        const shown = {};
        for (const [view, vchNo] of [
          ['detail', 'Z0003'],
          ['voucher-summary', 'Z0004'],
        ]) {
          await openScreen(page);
          await page.getByTestId('ledger-summary-grid').waitFor();
          const search = page.getByLabel('Search', { exact: true });
          await search.fill('zz');
          const names = await page
            .getByTestId('ledger-summary-grid')
            .locator('tbody tr[data-account]')
            .count();
          const box = page.getByLabel('Vch Summ', { exact: true });
          await box.setChecked(view === 'voucher-summary');
          await page.locator('tr[data-account="Z100"]').dblclick();
          await grid.waitFor();
          await setDates(page, '2024-04-03', TO_2024);
          await button(page, 'Run').click();
          await grid.locator('tbody tr', { hasText: vchNo }).first().waitFor();
          const before = await grid.innerText();
          await grid.locator('tbody tr', { hasText: vchNo }).first().dblclick();
          await page.waitForURL(/\/txn\/sales\?/);
          await page.getByRole('button', { name: 'Exit', exact: true }).first().click();
          await page.waitForURL(/\/reports\/account-ledger/);
          await grid.waitFor();
          assert.equal(await page.locator('#al-view').inputValue(), view);
          assert.equal(await grid.innerText(), before, 'the same rows of the same party and dates');
          await ctx.shot(page, `ledger-return-${view}`);
          await page.keyboard.press('Escape');
          await page.getByTestId('ledger-summary-grid').waitFor();
          assert.equal(await search.inputValue(), 'zz');
          const again = page.getByTestId('ledger-summary-grid').locator('tbody tr[data-account]');
          assert.equal(await again.count(), names, 'the summary is still narrowed');
          shown[view] = names;
        }
        // From the voucher through the menu: a new Ledger Report.
        await page.locator('tr[data-account="Z100"]').dblclick();
        await grid.waitFor();
        // The drill moved From to the year's opening (B149).
        await setDates(page, '2024-04-03', TO_2024);
        await button(page, 'Run').click();
        await grid.locator('tbody tr', { hasText: 'Z0003' }).first().dblclick();
        await page.waitForURL(/\/txn\/sales\?/);
        await page.evaluate(() => {
          const link = document.querySelector('a[href="/reports/account-ledger"]');
          if (!link) throw new Error('no menu link to the Ledger Report');
          link.click();
        });
        await page.waitForURL(/\/reports\/account-ledger/);
        await page.getByTestId('ledger-summary-grid').waitFor();
        assert.equal(await page.getByLabel('Search', { exact: true }).inputValue(), '');
        return {
          observation: `back on the ledger of Z100 in both drill-downs, search kept (${JSON.stringify(shown)} accounts); from the menu it starts afresh`,
          expected: { view: ['detail', 'voucher-summary'], search: 'zz' },
        };
      }),
  ),
  C(
    'zoom.fine-jv-bank-rec-and-no-target',
    'T05',
    'read-only',
    'RP_LEDR.cs:10788 FINE JV -> TR_CONTRA (the screen reads ?vch=&book=); :10760 BANK REC -> TR_CASH, which the web opens as Bank Received, the receipt screen with ?mode=BANK (G110); Sales Order, :10667, opens the order screen on ?vchNo=&coBook= (G51)',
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
        // Sales Order opens TR_SALE_ORD on the row's book and number (RP_LEDR.cs:10667, G51).
        await openDrill(page, 'detail', 'Z100');
        await row('Z0023').dblclick();
        await page.waitForURL(/\/txn\/sales-order\?/);
        const order = new URL(page.url());
        assert.deepEqual(
          [order.searchParams.get('vchNo'), order.searchParams.get('coBook')],
          ['Z0023', bookOf('SALES ORDER')],
        );
        return {
          observation: `Sales Order opens ${order.pathname}${order.search}; Fine Jv opens ${fine.pathname}${fine.search}; Bank Rec opens ${bank.pathname}${bank.search}`,
          expected: {
            fineJv: '/txn/fine-jv?vch=Z0021',
            bankRec: '/txn/receipt?mode=BANK&vchNo=Z0022',
            salesOrder: '/txn/sales-order?vchNo=Z0023',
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
        await datesIn(page);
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
    'drill.ledger-date-bill-column-header-and-cancel',
    'T05',
    'read-only',
    'B149 RP_LEDR.cs:6691-6724 (From = AC_MAST.LAST_DATE when after MOp_dt); G118 :6916-6925, :7098-7104 (Bill column when CO_SET.LEDR_BILL_COL = Y); U145 :6660-6690 (Ref By / address / mobile), :5717-5770 (SrNo, DrAmt ... captions), :6934-7000 (VchNo, CrDr), CLEAR_DATA :4601-4650 keeps Khata (PnlAcSumm :2648-2665)',
    async (ctx) =>
      withCase(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        const { coYear, opening } = await sessionYearOpening(ctx, page);
        const plus = (days) => {
          const d = new Date(`${opening}T00:00:00Z`);
          d.setUTCDate(d.getUTCDate() + days);
          return d.toISOString().slice(0, 10);
        };
        const ledgerDate = plus(10);
        const [y, m, d] = ledgerDate.split('-');
        await seedAccount(ctx, 'Z800', 'ZZ LEDGERDATE', { khata: 'Z8' });
        await exec(
          ctx,
          `UPDATE "AC_MAST" SET "LAST_DATE"=$2,"AC_REF_NAME"='ZZ REFERRER',"AC_ADD1"='ZZ ROAD'
            WHERE tenant_id=$1 AND "AC_CODE"='Z800'`,
          `${d}/${m}/${y}`,
        );
        await seedLeg(ctx, 'Z800', { vchNo: 'Z0800', date: plus(2), dr: 100, year: coYear });
        await seedLeg(ctx, 'Z800', { vchNo: 'Z0801', date: plus(15), cr: 30, year: coYear });
        const [setting] = await ctx.rows(
          `SELECT "LEDR_BILL_COL" v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        await exec(
          ctx,
          `UPDATE "CO_SET" SET "LEDR_BILL_COL"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        await exec(
          ctx,
          `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","BILL_NO")
           VALUES($1,'01','01',$2,'SL','Z0801','ZB-801')`,
          coYear,
        );
        try {
          await openScreen(page);
          const heads = async (id) =>
            (await page.getByTestId(id).locator('thead th').allInnerTexts()).map((t) => t.trim());
          assert.deepEqual(await heads('ledger-summary-grid'), [
            'SrNo',
            'Party Name',
            'Mobile',
            'DrAmt',
            'CrAmt',
            'DrGold',
            'CrGold',
            'DrSilver',
            'CrSilver',
          ]);
          // The From box holds the year opening; a double click on the row moves it to the Ledger Date.
          assert.equal(await page.locator('#al-from').inputValue(), desk(opening));
          await page
            .locator('[data-testid="ledger-summary-grid"] tr[data-account="Z800"]')
            .dblclick();
          await page.getByTestId('ledger-detail-grid').waitFor();
          await page.waitForFunction(
            (want) => document.querySelector('#al-from')?.value === want,
            desk(ledgerDate),
          );
          const detail = await heads('ledger-detail-grid');
          assert.deepEqual(detail.slice(0, 10), [
            'Sr',
            'Book',
            'VchNo',
            'Date',
            'Bill',
            'Party Name',
            'Cr Amt',
            'Dr Amt',
            'Bal Amt',
            'CrDr',
          ]);
          // Dr 100 before the Ledger Date is the Op Balance; SL/Z0801 carries its SL_DATA bill.
          const op = await rowCells(page, 0);
          assert.deepEqual([op[1], op[4], op[7]], ['Op Balance', '', '100.00']);
          const sale = await rowCells(page, 1);
          assert.deepEqual(
            [sale[2], sale[4], sale[6], sale[8], sale[9]],
            ['Z0801', 'ZB-801', '30.00', '-70.00', 'Dr'],
          );
          assert.equal(
            (await page.getByTestId('ledger-drill-refby').innerText()).trim(),
            'Ref By : ZZ REFERRER',
          );
          assert.equal(
            (await page.getByTestId('ledger-drill-address').innerText()).trim(),
            'ZZ ROAD - RAJKOT',
          );
          assert.equal(
            (await page.getByTestId('ledger-drill-mobile').innerText()).trim(),
            '9000000009',
          );
          // Back to the summary: Cancel keeps Khata, clears City.
          await page.keyboard.press('Escape');
          await page.getByTestId('ledger-summary-grid').waitFor();
          await page.locator('#al-khata').fill('Z8');
          await page.locator('#al-city').fill('SURAT');
          await button(page, 'Cancel').click();
          await page.getByTestId('ledger-summary-grid').waitFor();
          assert.equal(await page.locator('#al-khata').inputValue(), 'Z8');
          assert.equal(await page.locator('#al-city').inputValue(), '');
          return {
            observation: `From ${opening} -> ${ledgerDate} on the double click; heads ${detail.slice(0, 10).join(' | ')}; bill ZB-801; Cancel kept Khata`,
            expected: { from: ledgerDate, bill: 'ZB-801', khata: 'Z8' },
          };
        } finally {
          await exec(ctx, `DELETE FROM "SL_DATA" WHERE tenant_id=$1 AND "VCH_NO"='Z0801'`);
          await exec(
            ctx,
            `UPDATE "CO_SET" SET "LEDR_BILL_COL"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            setting?.v ?? null,
          );
        }
      }),
  ),
  C(
    'keyboard.run-while-loading',
    'T17',
    'read-only',
    'RP_LEDR.cs:6403-6436 AcSumm runs in the key handler (no background worker, no button switched off): a second run is kept and the last one is shown',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAlpha(ctx);
        await seedAccount(ctx, 'Z800', 'ZZ THETA', { state: 'MH' });
        await seedLeg(ctx, 'Z800', { vchNo: 'Z8001', date: '2024-04-20', dr: 10 });
        const { page } = await ctx.session();
        await openScreen(page);
        await datesIn(page);
        const { body } = await pressWhileLoading(
          page,
          '/reports/account-ledger',
          () => page.locator('button.primary').click(),
          async () => {
            await page.locator('#al-state').fill('MH');
            await page.locator('button.primary').click();
          },
        );
        const names = await page
          .locator('[data-testid="ledger-summary-grid"] tbody tr[data-account] td:nth-child(2)')
          .allInnerTexts();
        assert.deepEqual(
          names.map((n) => n.trim()),
          body.rows.map((r) => r.acName),
        );
        assert.ok(!names.some((n) => n.includes('ZZ ALPHA')), 'the held answer did not land');
        return {
          observation: `Run held, State MH and Run again: ${names.join(', ')}`,
          expected: { shown: 'State MH' },
        };
      }),
  ),
  C(
    'entry.cursor-line-main-party',
    'T05',
    'read-only',
    'DGV_RowEnter (RP_LEDR.cs:9322-9430) address - city and mobile KhataNo of the row under the cursor (RLD-012); the box typed last decides the rows (RLD-014); Voucher Summary shows Abs balances (:7926, RLD-040); Main (:11648-11718, RLD-053); F1 opens the party (:9451-9458, RLD-052)',
    async (ctx) =>
      withCase(ctx, async () => {
        await seedAlpha(ctx);
        await seedAccount(ctx, 'Z200', 'ZZ BRAVO', { mobile: '9811100002', khata: '77' });
        await seedLeg(ctx, 'Z200', { vchNo: 'Z0050', date: '2024-04-02', dr: 25 });
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openScreen(page);
        await datesIn(page);
        const names = async () =>
          (
            await page
              .locator('[data-testid="ledger-summary-grid"] tbody tr[data-account] td:nth-child(2)')
              .allInnerTexts()
          ).map((t) => t.trim());
        await page.getByLabel('Search', { exact: true }).fill('ZZ AL');
        assert.deepEqual(await names(), ['ZZ ALPHA']);
        // Ac Or Mobile typed last: it alone decides, the Search text stays in its box.
        await page.getByLabel('Ac Or Mobile', { exact: true }).fill('BRAVO');
        assert.deepEqual(await names(), ['ZZ BRAVO']);
        const line = (await page.getByTestId('ledger-cursor').innerText()).trim();
        assert.match(line, /9811100002\s+KhataNo - 77$/);
        // Voucher Summary: Dr 25 is written 25.00 Dr, no minus.
        await openDrill(page, 'voucher-summary', 'Z200');
        const cells = await rowCells(page, 0);
        assert.ok(cells.includes('25.00') && cells.includes('Dr'), cells.join('|'));
        assert.ok(!cells.some((c) => /^-/.test(c)), `no minus sign: ${cells.join('|')}`);
        // Main without a main account of the party tells so and opens no print.
        await page.getByTestId('ledger-main').click();
        await page.getByText('Thair is no Main Account code Set...').waitFor();
        await ctx.shot(page, 'ledger-main-1366');
        await page.getByTestId('ledger-party').click();
        await page.waitForURL(/\/masters\/party\?code=Z200/);
        await page.waitForFunction(() =>
          [...document.querySelectorAll('input')].some((i) => i.value === 'ZZ BRAVO'),
        );
        return {
          observation: `cursor line "${line}"; Voucher Summary ${cells.join(' | ')}; F1 opened the party`,
          expected: { rows: ['ZZ BRAVO'], balance: '25.00 Dr' },
        };
      }),
  ),
];
