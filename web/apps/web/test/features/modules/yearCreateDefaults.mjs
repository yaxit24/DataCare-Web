import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import {
  BARE,
  base,
  dropBareCompany,
  dropYears,
  exec,
  openBareCompany,
  yearRows,
} from './yearCreateShared.mjs';

/**
 * Year Create's opening values (U124, WP-C1F): the form opens filled, as the desktop's does (MS_YEAR_Load → CLEAR_DATA →
 * BtnCancel_Click, MS_YEAR.cs:883, :917-919, :993-1055), with the financial year that contains the shop's today. The server
 * works the values out (GET /years/defaults), in the business time zone and from the company's own ALTER_YEAR setting, so
 * the browser's clock plays no part: each case sets the browser's clock to another financial year and expects the server's.
 *
 * The expected values are written out here from the desktop source, not read from the web: April to December opens
 * `yyyy-(yyyy+1)` on 01/04 and closes 31/03, January to March belongs to the year before (:1033-1048); an alternate-year
 * company starts on the 1st of today's month (:1010-1025). The branch for every month is held by the kernel vectors
 * (packages/core/test/fiscalYear.test.ts) and, with an injected instant and zone, by masterSaveFidelity.db.test.ts.
 */

/** The shop's today (year, month): the cases' business clock, which is the API's (fixtures/businessClock.mjs). */
export function shopToday() {
  const [year, month] = businessToday().split('-').map(Number);
  return { year, month };
}

/**
 * What the form shows for that day (MS_YEAR.cs:1010-1048), as the boxes read: dd/MM/yyyy. BtnCancel_Click then runs
 * DISPLAY_DATA (:1051-1053, :899-915): a year row of that code and start month replaces the dates with its stored ones.
 */
export function desktopOpening({ year, month }, alternate, rows = []) {
  const first = month >= 4 ? year : year - 1;
  const code = `${first}-${first + 1}`;
  const mm = alternate ? String(month).padStart(2, '0') : '04';
  const opens = alternate && month < 4 ? first + 1 : first;
  let opening = alternate ? `01/${mm}/${opens}` : `01/04/${first}`;
  let closing = alternate ? `01/${mm}/${opens + 1}` : `31/03/${first + 1}`;
  const stored = rows.find(
    (r) => r.CO_YEAR === code && String(r.YEAR_MONTH ?? '').padStart(2, '0') === mm,
  );
  if (stored?.OP_DATE && stored.CL_DATE) {
    const dmy = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/');
    opening = dmy(stored.OP_DATE);
    closing = dmy(stored.CL_DATE);
  }
  return { year: code, month: mm, opening, closing };
}

/** A moment in another financial year, for the browser's clock: February two years back (a past date, as the cookies are). */
const otherYear = (today) => new Date(Date.UTC(today.year - 2, 1, 10, 10));

/** The form, once the server's values have filled it. */
export async function opened(page) {
  const code = page.getByLabel('Create New Year', { exact: true });
  await code.waitFor();
  await page.waitForFunction(
    (id) => /^\d{4}-\d{4}$/.test(document.getElementById(id)?.value ?? ''),
    await code.getAttribute('id'),
  );
  return code;
}

export const yearCreateDefaultCases = [
  base(
    'entry.date-defaults',
    'T01',
    'read-only',
    "MS_YEAR.cs:883, :917-919, :993-1055: the form opens with the financial year that contains the shop's today, 01/04 to 31/03, the Start Month box hidden (:888-892), the focus on the year code; the server answers, so the browser's clock is not read",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const today = shopToday();
      const expected = desktopOpening(today, false, await yearRows(ctx));
      // The browser believes it is another financial year: the form must still show the server's.
      await page.clock.setFixedTime(otherYear(today));
      await page.goto('/masters/year-create');
      const code = await opened(page);
      const shown = {
        year: await code.inputValue(),
        opening: await page.getByLabel('Opening Date', { exact: true }).inputValue(),
        closing: await page.getByLabel('Closing Date', { exact: true }).inputValue(),
      };
      assert.deepEqual(shown, {
        year: expected.year,
        opening: expected.opening,
        closing: expected.closing,
      });
      assert.equal(await page.getByLabel('Start Month', { exact: true }).count(), 0);
      assert.equal(
        await page.evaluate(() => document.activeElement?.id),
        await code.getAttribute('id'),
        'the focus is on the year code',
      );
      await ctx.shot(page, 'year-create-opens-filled');
      return {
        observation: `with the browser's clock set to ${otherYear(today).toISOString().slice(0, 10)}, the form opened on the server's financial year ${shown.year} (${shown.opening} - ${shown.closing}); no Start Month box`,
        expected: { opens: shown },
      };
    },
  ),
  base(
    'field.year-code-capitals',
    'T02',
    'read-only',
    'MS_YEAR.cs:936-949 MS_YEAR_KeyPress: every key becomes a capital and an apostrophe is not taken',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.goto('/masters/year-create');
      const code = await opened(page);
      await code.fill('');
      await code.pressSequentially("20'41-ab");
      const typed = await code.inputValue();
      assert.equal(typed, '2041-AB');
      return { observation: typed, expected: '2041-AB' };
    },
  ),
  base(
    'entry.dates-stay-when-a-code-is-typed',
    'T01',
    'read-only',
    'MS_YEAR.cs:1079-1088 Enter on the code runs DISPLAY_DATA, which writes the date boxes only for a year that exists (:899-915); a new code leaves them (YCR-005)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto('/masters/year-create');
      const code = await opened(page);
      const opening = page.getByLabel('Opening Date', { exact: true });
      const closing = page.getByLabel('Closing Date', { exact: true });
      const dates = async () => [await opening.inputValue(), await closing.inputValue()];
      const start = await dates();
      await code.fill('2043-2044');
      assert.deepEqual(await dates(), start, 'typing the code');
      await code.press('Enter');
      assert.deepEqual(await dates(), start, 'Enter on a code that does not exist');
      await opening.fill('01/05/2043');
      await code.fill('2044-2045');
      await code.press('Enter');
      assert.deepEqual(await dates(), ['01/05/2043', start[1]]);
      return {
        observation: `2043-2044 and 2044-2045 typed: the dates stayed ${start.join(' - ')}, a typed opening date 01/05/2043 too`,
        expected: { first: start, second: ['01/05/2043', start[1]] },
      };
    },
  ),
  base(
    'invalid.dates-of-another-year',
    'T06',
    'refusal',
    'MS_YEAR.cs:1140-1201 compares no dates, each desktop year being a database; on the web Save names the year the dates overlap (B325)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.goto('/masters/year-create');
      const code = await opened(page);
      const open = await code.inputValue();
      const before = await yearRows(ctx);
      try {
        // Only the code is typed: the dates stay those the form opened with (YCR-005).
        await code.fill('2043-2044');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/years' && r.request().method() === 'POST',
          ),
          page.getByRole('button', { name: 'Create Year', exact: true }).click(),
        ]);
        assert.equal(response.status(), 400, await response.text());
        const alert = page.locator('.msg.err');
        await alert.waitFor();
        const said = (await alert.innerText()).trim();
        assert.match(said, /overlaps the year \d{4}-\d{4} .* of the year 2043-2044\./);
        const database = await yearRows(ctx);
        assert.deepEqual(database, before);
        await ctx.shot(page, 'dates-of-another-year');
        return {
          observation: `${open} open, 2043-2044 typed: ${said}`,
          expected: before,
          database,
        };
      } finally {
        await dropYears(ctx, ['2043-2044']);
      }
    },
  ),
  base(
    'entry.existing-year-shows-its-dates',
    'T01',
    'read-only',
    'MS_YEAR.cs:899-915 DISPLAY_DATA fills the stored opening and closing dates of a year code that exists (EntryMode E)',
    async (ctx) => {
      const { page } = await ctx.session();
      await exec(
        ctx,
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE","YEAR_MONTH","OLD_METHOD") VALUES ($1,'01','2046-2047','2046-04-15','2047-04-14'::timestamp,'04','Y')`,
      );
      try {
        await page.goto('/masters/year-create');
        const code = await opened(page);
        await page.getByRole('cell', { name: '2046-2047', exact: true }).waitFor();
        await code.fill('2046-2047');
        await page.keyboard.press('Enter');
        await page.waitForFunction(
          () => document.querySelector('[aria-label="Opening Date"]')?.value === '15/04/2046',
        );
        assert.deepEqual(
          [
            await page.getByLabel('Opening Date', { exact: true }).inputValue(),
            await page.getByLabel('Closing Date', { exact: true }).inputValue(),
          ],
          ['15/04/2046', '14/04/2047'],
        );
        return {
          observation:
            'a year that exists shows its stored dates 15/04/2046 - 14/04/2047, not the 01/04 - 31/03 default',
          expected: { opening: '15/04/2046', closing: '14/04/2047' },
        };
      } finally {
        await dropYears(ctx, ['2046-2047']);
      }
    },
  ),
  base(
    'field.alternate-year-company-month-box',
    'T02',
    'mutation',
    "MS_YEAR.cs:884-893 the Start Month box is shown only when MsAlterYear = Y, filled with today's month; :1010-1025 the defaults; :1111-1112 Enter on the opening date sets the month from it; :1189,:1197-1198 saved as year + month, OLD_METHOD N",
    async (ctx) => {
      const [{ alter }] = await ctx.rows(
        `SELECT "ALTER_YEAR" alter FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND deleted_at IS NULL`,
      );
      await exec(
        ctx,
        `UPDATE "CO_MAST" SET "ALTER_YEAR"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      try {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const today = shopToday();
        const expected = desktopOpening(today, true, await yearRows(ctx));
        await page.clock.setFixedTime(otherYear(today));
        await page.goto('/masters/year-create');
        const month = page.getByLabel('Start Month', { exact: true });
        await month.waitFor();
        const code = await opened(page);
        // The month's own year code and dates (:1010-1025), whatever the browser's clock says.
        const shown = {
          year: await code.inputValue(),
          month: await month.inputValue(),
          opening: await page.getByLabel('Opening Date', { exact: true }).inputValue(),
          closing: await page.getByLabel('Closing Date', { exact: true }).inputValue(),
        };
        assert.deepEqual(shown, expected);
        // The month box takes its place in the tab order, between the year and the opening date.
        await code.fill('2042-2043');
        await code.focus();
        await page.keyboard.press('Enter');
        assert.equal(
          await page.evaluate(() => document.activeElement?.id),
          await month.getAttribute('id'),
        );
        await page.keyboard.press('Enter');
        // Enter on the opening date sets the month from it.
        const opening = page.getByLabel('Opening Date', { exact: true });
        await opening.fill('01/05/2042');
        await page.keyboard.press('Enter');
        assert.equal(await month.inputValue(), '05');
        await page.getByLabel('Closing Date', { exact: true }).fill('15/05/2043');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/years' && r.request().method() === 'POST',
          ),
          page.getByRole('button', { name: 'Create Year', exact: true }).click(),
        ]);
        assert.equal(response.status(), 201, await response.text());
        assert.deepEqual(response.request().postDataJSON(), {
          coYear: '2042-2043',
          opDate: '2042-05-01',
          clDate: '2043-05-15',
          yearMonth: '05',
        });
        const database = (await yearRows(ctx)).filter((r) => r.CO_YEAR === '204205');
        const stored = {
          CO_YEAR: '204205',
          OP_DATE: '2042-05-01',
          CL_DATE: '2043-05-15',
          YEAR_MONTH: '05',
          OLD_METHOD: 'N',
        };
        assert.deepEqual(database, [stored]);
        return {
          observation: `an alternate-year company shows the Start Month box (opened on ${JSON.stringify(shown)}); the month followed the typed opening date and the year was stored as 204205`,
          expected: stored,
          database,
          downstream: { opened: shown },
        };
      } finally {
        await dropYears(ctx, ['204205']);
        await exec(
          ctx,
          `UPDATE "CO_MAST" SET "ALTER_YEAR"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          alter,
        );
      }
    },
  ),
  base(
    'entry.first-year-alternate-company',
    'T18',
    'mutation',
    'MS_YEAR.cs:884-893, :1010-1025, :1189, :1197-1198 the first year of a company that counts alternate years (MsAlterYear = Y, MS_OPNCOMP.cs:475): the Start Month box and the alternate defaults show although the company has no year row yet, and the year is saved as year + month, OLD_METHOD N',
    async (ctx) => {
      try {
        const { page } = await openBareCompany(ctx, 'yc-alternate');
        const before = await ctx.rows(
          `SELECT count(*)::int n FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='${BARE.code}'`,
        );
        assert.equal(before[0].n, 0, 'the company has no year row');
        await exec(
          ctx,
          `UPDATE "CO_MAST" SET "ALTER_YEAR"='Y' WHERE tenant_id=$1 AND "CO_CODE"=$2`,
          BARE.code,
        );
        await page.setViewportSize({ width: 1366, height: 768 });
        const today = shopToday();
        const expected = desktopOpening(today, true);
        await page.clock.setFixedTime(otherYear(today));
        await page.goto('/masters/year-create');
        const month = page.getByLabel('Start Month', { exact: true });
        await month.waitFor();
        const code = await opened(page);
        const shown = {
          year: await code.inputValue(),
          month: await month.inputValue(),
          opening: await page.getByLabel('Opening Date', { exact: true }).inputValue(),
          closing: await page.getByLabel('Closing Date', { exact: true }).inputValue(),
        };
        assert.deepEqual(shown, expected);
        await ctx.shot(page, 'first-year-alternate-company');
        const [response] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/years' && r.request().method() === 'POST',
          ),
          page.getByRole('button', { name: 'Create Year', exact: true }).click(),
        ]);
        assert.equal(response.status(), 201, await response.text());
        const dmy = (text) => text.split('/').reverse().join('-');
        const posted = {
          coYear: shown.year,
          opDate: dmy(shown.opening),
          clDate: dmy(shown.closing),
          yearMonth: shown.month,
        };
        assert.deepEqual(response.request().postDataJSON(), posted);
        // The code is the first four characters of the year plus the month (:1189); OLD_METHOD N (:1197-1198).
        const database = await ctx.rows(
          `SELECT "CO_YEAR","OP_DATE",to_char("CL_DATE",'YYYY-MM-DD') "CL_DATE","YEAR_MONTH","OLD_METHOD"
             FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='${BARE.code}'`,
        );
        const stored = {
          CO_YEAR: shown.year.slice(0, 4) + shown.month,
          OP_DATE: posted.opDate,
          CL_DATE: posted.clDate,
          YEAR_MONTH: shown.month,
          OLD_METHOD: 'N',
        };
        assert.deepEqual(database, [stored]);
        const years = await (await page.request.get('/api/years')).json();
        assert.deepEqual(years, [
          {
            coYear: stored.CO_YEAR,
            opDate: stored.OP_DATE,
            clDate: stored.CL_DATE,
            yearMonth: stored.YEAR_MONTH,
          },
        ]);
        return {
          observation: `a company with no year row and ALTER_YEAR = Y opened on the Start Month box with ${JSON.stringify(shown)} and stored the year as ${stored.CO_YEAR}, OLD_METHOD N`,
          expected: stored,
          database,
          downstream: { years },
        };
      } finally {
        await dropBareCompany(ctx);
      }
    },
  ),
];
