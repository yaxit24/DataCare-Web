import { yearCreateRowCases } from './smallScreenRows.mjs';
import assert from 'node:assert/strict';
import { TENANT } from '../harness.mjs';
import { changedTables, tenantFingerprint } from '../faults.mjs';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';
import {
  BARE,
  FIRST_YEAR,
  base,
  dropBareCompany,
  dropYears,
  exec,
  openBareCompany,
  submitYear,
  yearRows,
} from './yearCreateShared.mjs';
import { yearCreateDefaultCases } from './yearCreateDefaults.mjs';
import { yearCreateBarCases } from './yearCreateBar.mjs'; // Cancel and Exit (U245)
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const notApplicable = (id, group, source, reason) => ({
  ...base(`${id}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});
async function apiPost(page, data, path = '/years') {
  const me = await (await page.request.get('/api/me')).json();
  const response = await page.request.fetch(`/api${path}`, {
    method: 'POST',
    headers: {
      'x-session-context-id': me.context.sessionId,
      'x-session-context-epoch': me.context.contextEpoch,
    },
    data,
  });
  return { status: response.status(), body: await response.json().catch(() => ({})) };
}

/** Rows per table of the company, for every table that has tenant_id and CO_CODE. */
async function companyCounts(ctx, coCode) {
  const tables = await ctx.owner.$queryRawUnsafe(
    `SELECT c.table_name FROM information_schema.columns c
      WHERE c.table_schema='public' AND c.column_name='CO_CODE'
        AND EXISTS (SELECT 1 FROM information_schema.columns t
                     WHERE t.table_schema='public' AND t.table_name=c.table_name AND t.column_name='tenant_id')
      GROUP BY c.table_name ORDER BY c.table_name`,
  );
  const out = {};
  for (const { table_name } of tables) {
    const [{ n }] = await ctx.rows(
      `SELECT count(*)::int n FROM "${table_name}" WHERE tenant_id=$1 AND "CO_CODE"='${coCode}'`,
    );
    out[table_name] = n;
  }
  return out;
}

const firstYearCases = [
  base(
    'keyboard',
    'T17',
    'read-only',
    'MS_YEAR.cs:681-734 tab order Year Code 0, Start Month 1 (hidden for a standard company, :888-892), Opening Date 2, Closing Date 3; :1079-1087 Enter on a non-blank year code moves on; :1096-1137 Enter on a date moves on; :951-957 Esc closes',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.goto('/dashboard');
      await page.goto('/masters/year-create');
      const year = page.getByLabel('Create New Year', { exact: true });
      await year.waitFor();
      const active = () => page.evaluate(() => document.activeElement?.id ?? '');
      const idOf = (label) => page.getByLabel(label, { exact: true }).getAttribute('id');
      const ids = {
        year: await idOf('Create New Year'),
        op: await idOf('Opening Date'),
        cl: await idOf('Closing Date'),
      };
      try {
        // The Start Month box is hidden for a standard company, so it is no stop of the order (:888-892).
        assert.equal(await page.getByLabel('Start Month', { exact: true }).count(), 0);
        // A blank year code does not move on (:1083).
        await year.fill('');
        await year.focus();
        await page.keyboard.press('Enter');
        assert.equal(await active(), ids.year);
        // Tab order of the fields: each masked date box is one stop.
        await year.fill('2043-2044');
        const tabbed = [];
        for (let i = 0; i < 2; i += 1) {
          await page.keyboard.press('Tab');
          tabbed.push(await active());
        }
        assert.deepEqual(tabbed, [ids.op, ids.cl]);
        // Enter walks the same way: SetDate accepts each date, then the focus moves on.
        await year.focus();
        const entered = [];
        for (let i = 0; i < 3; i += 1) {
          await page.keyboard.press('Enter');
          entered.push(await active());
        }
        assert.deepEqual(entered.slice(0, 2), [ids.op, ids.cl]);
        assert.equal(
          await page.evaluate(() => document.activeElement?.textContent?.trim()),
          'Create Year',
        );
        // Enter on the button saves, as the desktop's Save does.
        const [saved] = await Promise.all([
          page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/years' && r.request().method() === 'POST',
          ),
          page.keyboard.press('Enter'),
        ]);
        assert.equal(saved.status(), 201, await saved.text());
        await page
          .getByText('New Year are Created...Now ReOpen Sofware...', { exact: true })
          .waitFor();
        // Esc closes the form from a field.
        await year.focus();
        await Promise.all([
          page.waitForURL((url) => !url.pathname.startsWith('/masters/year-create'), {
            timeout: 10_000,
          }),
          page.keyboard.press('Escape'),
        ]);
        const database = (await yearRows(ctx)).filter((r) => r.CO_YEAR === '2043-2044');
        assert.equal(database.length, 1);
        return {
          observation:
            'blank year stays; Tab and Enter go year → opening → closing → Create Year (no Start Month box); Enter saves; Esc leaves',
          expected: {
            order: ['Year', 'Opening Date', 'Closing Date', 'Create Year'],
          },
        };
      } finally {
        await dropYears(ctx, ['2043-2044']);
      }
    },
  ),
  base(
    'rollback',
    'T14',
    'refusal',
    'MS_YEAR.cs:1357 first-year provisioning runs after the YEAR_MAST insert; the web writes both in one transaction (year.ts createYear)',
    async (ctx) => {
      try {
        const { page } = await openBareCompany(ctx, 'yc-rollback');
        // Learn the write set of a real first year: the tables that gain rows for the company.
        const empty = await companyCounts(ctx, BARE.code);
        const probe = await submitYear(page, FIRST_YEAR);
        assert.equal(probe.status(), 201, await probe.text());
        const full = await companyCounts(ctx, BARE.code);
        const written = Object.keys(full).filter((t) => full[t] > empty[t]);
        assert.ok(written.includes('YEAR_MAST'));
        const cloned = written.filter((t) => t !== 'YEAR_MAST');
        assert.ok(cloned.length >= 2, `the first year provisions masters (${cloned.join(', ')})`);
        // Undo the probe through the owner connection: the company is empty again (the company and its location
        // were not written by the year, so they stay).
        for (const table of written)
          await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='${BARE.code}'`);
        const attempts = [];
        for (const table of cloned) {
          await ctx.owner.$executeRawUnsafe(
            `CREATE OR REPLACE FUNCTION e2e_year_fault() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $f$
             BEGIN
               IF NEW.tenant_id = '${ctx.tenantId}' AND NEW."CO_CODE" = '${BARE.code}' THEN
                 RAISE EXCEPTION 'e2e fault on ${table}';
               END IF;
               RETURN NEW;
             END $f$`,
          );
          await ctx.owner.$executeRawUnsafe(
            `CREATE TRIGGER e2e_year_fault BEFORE INSERT ON "${table}" FOR EACH ROW EXECUTE FUNCTION e2e_year_fault()`,
          );
          try {
            const before = await tenantFingerprint(ctx);
            const refused = await submitYear(page, FIRST_YEAR);
            assert.ok(refused.status() >= 400, `${table}: answered ${refused.status()}`);
            await page.locator('.msg[role="alert"]').first().waitFor();
            const after = await tenantFingerprint(ctx);
            assert.deepEqual(changedTables(before, after), [], `${table}: nothing is left behind`);
            assert.equal((await companyCounts(ctx, BARE.code)).YEAR_MAST, 0);
            attempts.push({ table, status: refused.status() });
          } finally {
            await ctx.owner.$executeRawUnsafe(
              `DROP TRIGGER IF EXISTS e2e_year_fault ON "${table}"`,
            );
            await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS e2e_year_fault()`);
          }
        }
        // The faults are gone: the same screen creates the year and provisions every table of the probe.
        const done = await submitYear(page, FIRST_YEAR);
        assert.equal(done.status(), 201, await done.text());
        const final = await companyCounts(ctx, BARE.code);
        assert.deepEqual(
          Object.keys(final).filter((t) => final[t] > empty[t]),
          written,
        );
        return {
          observation: `a fault on each of ${cloned.length} provisioned tables left the company exactly as before; the retry wrote the whole first year`,
          expected: { faulted: cloned, afterRetry: written },
          database: { attempts, final },
        };
      } finally {
        await dropBareCompany(ctx);
      }
    },
  ),
  base(
    'full-journey',
    'T18',
    'mutation',
    'MS_YEAR.cs:1357-1363 first-year provisioning copies the default masters when a new company gets its first year; MS_YEAR.cs:1394 refuses a repeat',
    async (ctx) => {
      try {
        const { page } = await openBareCompany(ctx, 'yc-journey');
        const before = await companyCounts(ctx, BARE.code);
        assert.equal(before.YEAR_MAST, 0);
        const created = await submitYear(page, FIRST_YEAR);
        assert.equal(created.status(), 201, await created.text());
        await page
          .getByText('New Year are Created...Now ReOpen Sofware...', { exact: true })
          .waitFor();
        const after = await companyCounts(ctx, BARE.code);
        const provisioned = Object.keys(after).filter((t) => after[t] > before[t]);
        assert.ok(provisioned.includes('YEAR_MAST') && provisioned.length >= 3, provisioned.join());
        // The same year again (U160): the admin's Edit right rewrites the year's row (MS_YEAR.cs:1170-1201) and answers
        // "Year Is Already Exist..." (:1391-1395); it provisions nothing more and adds no row.
        const repeat = await submitYear(page, FIRST_YEAR);
        assert.equal(repeat.status(), 201, await repeat.text());
        assert.equal((await repeat.json()).existed, true);
        await page
          .getByText('Year Is Already Exist...Now ReOpen Sofware...', { exact: true })
          .waitFor();
        assert.deepEqual(await companyCounts(ctx, BARE.code), after);
        // "Now ReOpen Software" (MS_YEAR.cs:1361-1397): the web offers a switch button (Q11 default) and the session
        // moves into the new year without a second login.
        await page.setViewportSize({ width: 1366, height: 768 });
        const switchButton = page.getByRole('button', {
          name: `Switch to ${FIRST_YEAR}`,
          exact: true,
        });
        await switchButton.waitFor();
        await ctx.shot(page, 'switch-button');
        await Promise.all([
          page.waitForResponse(
            (r) =>
              r.request().method() === 'POST' &&
              new URL(r.url()).pathname === '/api/context/select',
          ),
          page.waitForEvent('load'),
          switchButton.click(),
        ]);
        await page.getByRole('heading', { name: /Year Create/ }).waitFor();
        await page.waitForFunction(() => !document.body.innerText.includes('Switch to 2030'));
        const me = await (await page.request.get('/api/me')).json();
        assert.deepEqual([me.coCode, me.coYear], [BARE.code, FIRST_YEAR]);
        const years = await (await page.request.get('/api/years')).json();
        assert.deepEqual(
          years.map((y) => [y.coYear, y.opDate, y.clDate]),
          [[FIRST_YEAR, '2030-04-01', '2031-03-31']],
        );
        return {
          observation: `the first year of company ${BARE.code} provisioned ${provisioned.join(', ')}; the repeat was refused; the company reopened on ${FIRST_YEAR}`,
          expected: { year: FIRST_YEAR, provisioned: 'masters copied once' },
          database: { before, after, provisioned },
          downstream: { session: [me.coCode, me.coYear], years },
        };
      } finally {
        await dropBareCompany(ctx);
      }
    },
  ),
];

export const yearCreate = {
  feature: 'year-create',
  title: 'Year Create (MS_YEAR; shared bar case in voucher-shell)',
  defaultUser: {
    user: USERS.admin.user,
    get password() {
      return process.env.FEATURE_E2E_PASSWORD;
    },
  },
  inputs: [
    'web/apps/web/app/(app)/masters/year-create/page.tsx',
    'web/apps/api/src/modules/masters/year.ts',
    'web/apps/api/src/routes/yearCreate.ts',
    'web/packages/core/src/fiscalYear.ts',
    'web/apps/web/test/features/modules/yearCreate.mjs',
    'web/apps/web/test/features/modules/smallScreenRows.mjs',
    'web/apps/web/test/features/modules/yearCreateShared.mjs',
    'web/apps/web/test/features/modules/yearCreateDefaults.mjs',
    'web/apps/web/test/features/modules/yearCreateBar.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    year: 'Standard year; the alternate-year company is set up by its own cases',
  },
  cases: [
    {
      id: 'year-create.print-right-no-output',
      group: 'T16',
      kind: 'read-only',
      applicable: true,
      source: 'MS_YEAR.cs:961-968 checks print rights but produces no report',
      requiredEvidence: ['browser', 'expected', 'database'],
      async run(ctx) {
        const { page } = await ctx.session();
        await page.goto('/masters/year-create');
        const before = await ctx.rows(
          `SELECT to_jsonb(y) row FROM "YEAR_MAST" y WHERE tenant_id=$1 ORDER BY row_id`,
        );
        const response = page.waitForResponse(
          (r) => new URL(r.url()).pathname === '/api/years/print',
        );
        await page.getByRole('button', { name: 'Print', exact: true }).click();
        assert.equal((await response).status(), 200);
        const database = await ctx.rows(
          `SELECT to_jsonb(y) row FROM "YEAR_MAST" y WHERE tenant_id=$1 ORDER BY row_id`,
        );
        assert.deepEqual(database, before);
        return {
          observation: 'Print authorized without creating a report or changing year rows',
          expected: before,
          database,
        };
      },
    },
    {
      id: 'year-create.create-reopen-duplicate',
      group: 'T07',
      kind: 'mutation',
      applicable: true,
      source: 'MS_YEAR.cs:1035-1043,1153-1228,1394',
      requiredEvidence: ['browser', 'expected', 'database', 'downstream'],
      async run(ctx) {
        const { page } = await ctx.session();
        try {
          await page.goto('/masters/year-create');
          await page.getByLabel('Create New Year', { exact: true }).fill('2040-2041');
          await page.getByRole('button', { name: 'Create Year', exact: true }).click();
          await page
            .getByText('New Year are Created...Now ReOpen Sofware...', { exact: true })
            .waitFor();
          await page.reload();
          await page.getByRole('cell', { name: '2040-2041', exact: true }).waitFor();
          const database = await ctx.rows(
            `SELECT "CO_YEAR","OP_DATE",to_char("CL_DATE",'YYYY-MM-DD') "CL_DATE","YEAR_MONTH","OLD_METHOD" FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_YEAR"='2040-2041'`,
          );
          assert.deepEqual(database, [
            {
              CO_YEAR: '2040-2041',
              OP_DATE: '2040-04-01',
              CL_DATE: '2041-03-31',
              YEAR_MONTH: '04',
              OLD_METHOD: 'Y',
            },
          ]);
          await page.getByLabel('Create New Year', { exact: true }).fill('2040-2041');
          await page.getByRole('button', { name: 'Create Year', exact: true }).click();
          await page
            .getByText('Year Is Already Exist...Now ReOpen Sofware...', { exact: true })
            .waitFor();
          assert.equal(await page.getByRole('button', { name: 'Delete', exact: true }).count(), 0);
          return {
            observation:
              'Created year persisted; duplicate refused; no destructive desktop user-delete action exposed',
            expected: database[0],
            database,
            downstream: { availableYear: '2040-2041' },
          };
        } finally {
          await dropYears(ctx, ['2040-2041']);
        }
      },
      observe: (ctx) =>
        ctx.rows(`SELECT "CO_YEAR" FROM "YEAR_MAST" WHERE tenant_id=$1 ORDER BY "CO_YEAR"`),
    },
    ...yearCreateDefaultCases,
    ...yearCreateRowCases(base),
    base(
      'field.explicit-dates-route',
      'T02',
      'mutation',
      'MS_YEAR.cs:1195-1198,1223-1226 save the typed opening and closing dates and the start month (hidden "04" for a standard company, :892)',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await page.goto('/masters/year-create');
          await page.getByLabel('Create New Year', { exact: true }).fill('2042-2043');
          await page.getByLabel('Opening Date', { exact: true }).fill('01/05/2042');
          await page.getByLabel('Closing Date', { exact: true }).fill('15/05/2043');
          await page.getByRole('button', { name: 'Create Year', exact: true }).click();
          await page
            .getByText('New Year are Created...Now ReOpen Sofware...', { exact: true })
            .waitFor();
          const database = (await yearRows(ctx)).filter((r) => r.CO_YEAR === '2042-2043');
          const expected = {
            CO_YEAR: '2042-2043',
            OP_DATE: '2042-05-01',
            CL_DATE: '2043-05-15',
            YEAR_MONTH: '04',
            OLD_METHOD: 'Y',
          };
          assert.deepEqual(database, [expected]);
          return {
            observation:
              'Typed non-default dates reached YEAR_MAST unchanged; the hidden start month stayed 04',
            expected,
            database,
            downstream: { availableYear: '2042-2043' },
          };
        } finally {
          await dropYears(ctx, ['2042-2043']);
        }
      },
    ),
    notApplicable(
      'formula',
      'T03',
      'MS_YEAR.cs:1035-1043',
      'Year creation has no arithmetic or rounding; the only derivation is the date default covered by T01.',
    ),
    notApplicable(
      'lookup',
      'T04',
      'MS_YEAR.cs:1035-1228',
      'MS_YEAR has no lookup, search or selection control; every field is typed.',
    ),
    notApplicable(
      'children',
      'T05',
      'MS_YEAR.cs:1035-1228',
      'MS_YEAR has no child grid; first-year master copy is the provisioning write set (see T18).',
    ),
    base(
      'invalid.blank-and-overlong-code',
      'T06',
      'refusal',
      'MS_YEAR.cs:1153-1228 requires a year code; YEAR_MAST.CO_YEAR is nine characters',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.goto('/masters/year-create');
        const before = await yearRows(ctx);
        // The form opens filled with the current year (MS_YEAR.cs:1035-1048); a cleared code leaves Create Year disabled.
        await page.getByLabel('Create New Year', { exact: true }).fill('');
        assert.equal(
          await page.getByRole('button', { name: 'Create Year', exact: true }).isDisabled(),
          true,
        );
        const result = await apiPost(page, { coYear: '2050-20511' });
        assert.ok(result.status >= 400 && result.status < 500, JSON.stringify(result));
        const database = await yearRows(ctx);
        assert.deepEqual(database, before);
        return {
          observation:
            'Blank code leaves Create Year disabled; a ten character code is refused and no year row is written',
          expected: { blankDisabled: true, overlongStatus: result.status },
          database,
        };
      },
    ),
    notApplicable(
      'reopen-no-op',
      'T08',
      'MS_YEAR.cs:1035-1228',
      'MS_YEAR has no reopen mode; Save on an existing year rewrites its dates (U160, asserted by T09 edit.existing-year-rewrites-dates). The created row surviving reload is asserted by T07.',
    ),
    base(
      'edit.existing-year-rewrites-dates',
      'T09',
      'mutation',
      'MS_YEAR.cs:899-915 DISPLAY_DATA (an existing year puts the form in edit mode); :1146-1150 {{Interaction.MsgBox((object)"You Have No Rights.....", (MsgBoxStyle)0, (object)null);}}; :1170-1201 DELETE + INSERT of the year row with mOpDate / mClDate; :1394 {{Interaction.MsgBox((object)"Year Is Already Exist...Now ReOpen Sofware...", (MsgBoxStyle)0, (object)null);}} (U160)',
      async (ctx) => {
        const YEAR = '2047-2048';
        await dropYears(ctx, [YEAR]);
        await exec(
          ctx,
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01',$2,'Master','Year Create','Y','N','N','N')`,
          USERS.clerk.user,
        );
        try {
          const admin = (await ctx.session()).page;
          await admin.setViewportSize({ width: 1366, height: 768 });
          await admin.goto('/masters/year-create');
          const first = await apiPost(admin, { coYear: YEAR });
          assert.equal(first.status, 201, JSON.stringify(first));
          // A user with the view right but not the Edit right: refused with the desktop text, nothing written.
          const clerk = (await ctx.session(as(USERS.clerk.user, 'year-create-edit-clerk'))).page;
          await clerk.setViewportSize({ width: 1366, height: 768 });
          await clerk.goto('/masters/year-create');
          const refused = await submitYear(clerk, YEAR);
          assert.equal(refused.status(), 400, await refused.text());
          await clerk.getByText('You Have No Rights.....', { exact: true }).waitFor();
          const untouched = (await yearRows(ctx)).filter((r) => r.CO_YEAR === YEAR);
          assert.deepEqual(untouched, [
            {
              CO_YEAR: YEAR,
              OP_DATE: '2047-04-01',
              CL_DATE: '2048-03-31',
              YEAR_MONTH: '04',
              OLD_METHOD: 'Y',
            },
          ]);
          // The admin types new dates on the existing year and saves: the row is written again, no second row.
          await admin.reload();
          const code = admin.getByLabel('Create New Year', { exact: true });
          await code.fill(YEAR);
          await code.press('Enter');
          await admin.getByLabel('Opening Date', { exact: true }).fill('02/04/2047');
          await admin.getByLabel('Closing Date', { exact: true }).fill('30/03/2048');
          const [saved] = await Promise.all([
            admin.waitForResponse(
              (r) => new URL(r.url()).pathname === '/api/years' && r.request().method() === 'POST',
            ),
            admin.getByRole('button', { name: 'Create Year', exact: true }).click(),
          ]);
          assert.equal(saved.status(), 201, await saved.text());
          await admin
            .getByText('Year Is Already Exist...Now ReOpen Sofware...', { exact: true })
            .waitFor();
          const database = (await yearRows(ctx)).filter((r) => r.CO_YEAR === YEAR);
          assert.deepEqual(database, [
            {
              CO_YEAR: YEAR,
              OP_DATE: '2047-04-02',
              CL_DATE: '2048-03-30',
              YEAR_MONTH: '04',
              OLD_METHOD: 'Y',
            },
          ]);
          await ctx.shot(admin, 'year-create-existing-year-rewritten');
          return {
            observation:
              'Clerk without Edit refused with "You Have No Rights....."; admin rewrote OP_DATE / CL_DATE and saw "Year Is Already Exist..."',
            expected: { refused: 'You Have No Rights.....', rewritten: database[0] },
            database,
            downstream: { request: await saved.json() },
          };
        } finally {
          await exec(
            ctx,
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Year Create'`,
            USERS.clerk.user,
          );
          await dropYears(ctx, [YEAR]);
        }
      },
    ),
    notApplicable(
      'delete',
      'T10',
      'MS_YEAR.cs:1035-1228',
      'MS_YEAR exposes no delete, cancel or reverse action; T07 asserts the web exposes no Delete button.',
    ),
    base(
      'rights.restricted-clerk-denied',
      'T11',
      'refusal',
      'MDI_FORM.cs:7032-7049 requires FRM_VIEW on the Year Create menu; the web route policy enforces it on the server',
      async (ctx) => {
        const before = await yearRows(ctx);
        const { page } = await ctx.session(as(USERS.clerk.user, 'year-create-clerk'));
        const read = await page.request.get('/api/years');
        const write = await apiPost(page, { coYear: '2060-2061' });
        assert.equal(read.status(), 403, await read.text());
        assert.equal(write.status, 403, JSON.stringify(write));
        const database = await yearRows(ctx);
        assert.deepEqual(database, before);
        return {
          observation:
            'A clerk without Year Create rights was refused on read and create; no row written',
          expected: { read: 403, create: 403 },
          database,
        };
      },
    ),
    base(
      'refusal.carry-needs-real-years',
      'T06',
      'refusal',
      'MS_YEAR.cs:1141-1400 carries no balance; BtmSchm.cs:2085-2105 takes the next YEAR_MAST year only. The web carry routes have no Lite menu and refuse a year the company does not have (WP-P9)',
      async (ctx) => {
        const lite = process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() === 'L';
        const { page } = await ctx.session();
        await page.goto('/masters/year-create');
        const count = async () =>
          (await ctx.rows(`SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1`))[0].n;
        const before = await count();
        const answers = [];
        for (const path of ['/years/carry-forward', '/year-end/close'])
          answers.push(await apiPost(page, { fromYear: '1999-2000', toYear: '2000-2001' }, path));
        assert.deepEqual(
          answers.map((a) => a.status),
          lite ? [403, 403] : [400, 400],
          JSON.stringify(answers),
        );
        for (const { body } of answers)
          assert.match(
            JSON.stringify(body),
            lite ? /edition-unavailable/ : /1999-2000 is not a year of this company/,
          );
        const after = await count();
        assert.equal(after, before);
        return {
          observation: `carry-forward and close answered ${answers.map((a) => a.status).join(', ')}; no ledger row written`,
          expected: lite ? 'edition refusal' : 'year refusal',
          database: { before, after },
        };
      },
    ),
    base(
      'concurrency.double-create',
      'T12',
      'mutation',
      'MS_YEAR.cs:1394 duplicate-year refusal; web serialises creation per company with an advisory lock',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await page.goto('/masters/year-create');
          const results = await Promise.all([
            apiPost(page, { coYear: '2043-2044' }),
            apiPost(page, { coYear: '2043-2044' }),
          ]);
          // U160: both answer 201 under the per-company lock; one inserts, the other finds the year and rewrites it
          // with the same dates (MS_YEAR.cs:1170-1201, :1391-1395).
          assert.deepEqual(
            results.map((r) => r.status),
            [201, 201],
            JSON.stringify(results),
          );
          const refused = results.find((r) => r.body.existed === true);
          assert.ok(refused, JSON.stringify(results));
          assert.equal(results.filter((r) => r.body.existed === true).length, 1);
          assert.match(
            JSON.stringify(refused.body),
            /Year Is Already Exist\.\.\.Now ReOpen Sofware\.\.\./,
          );
          const database = (await yearRows(ctx)).filter((r) => r.CO_YEAR === '2043-2044');
          assert.equal(database.length, 1);
          return {
            observation:
              'Two simultaneous creates of one year produced one row; the second found the year (Year Is Already Exist)',
            expected: { created: 1, refused: 'Year Is Already Exist...Now ReOpen Sofware...' },
            database,
            downstream: { availableYear: '2043-2044' },
          };
        } finally {
          await dropYears(ctx, ['2043-2044']);
        }
      },
    ),
    base(
      'retry.repeat-create',
      'T13',
      'refusal',
      'MS_YEAR.cs:1394 refuses a repeated year with "Year Is Already Exist...Now ReOpen Sofware..."',
      async (ctx) => {
        const { page } = await ctx.session();
        try {
          await page.goto('/masters/year-create');
          const first = await apiPost(page, { coYear: '2045-2046' });
          assert.equal(first.status, 201, JSON.stringify(first));
          const repeat = await apiPost(page, { coYear: '2045-2046' });
          // U160: a retry finds the year and writes the same dates again (MS_YEAR.cs:1170-1201, :1391-1395).
          assert.equal(repeat.status, 201, JSON.stringify(repeat));
          assert.equal(repeat.body.existed, true);
          assert.match(JSON.stringify(repeat.body), /Year Is Already Exist/);
          const database = (await yearRows(ctx)).filter((r) => r.CO_YEAR === '2045-2046');
          assert.equal(database.length, 1);
          return {
            observation:
              'A retried create after success wrote no second row (Year Is Already Exist)',
            expected: { rows: 1 },
            database,
          };
        } finally {
          await dropYears(ctx, ['2045-2046']);
        }
      },
    ),
    base(
      'config.alternate-year-code',
      'T15',
      'mutation',
      'MS_YEAR.cs:1153 alternate-year mode keys the year as first four characters plus the start month; the standard save writes OLD_METHOD Y (:1197)',
      async (ctx) => {
        const set = (value) =>
          ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_MAST" SET "ALTER_YEAR"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            TENANT,
            value,
          );
        const [{ v } = {}] = await ctx.rows(
          `SELECT "ALTER_YEAR" v FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        const { page } = await ctx.session();
        try {
          await set('Y');
          await page.goto('/masters/year-create');
          await page.getByLabel('Create New Year', { exact: true }).fill('2044-2045');
          // The Start Month box shows for an alternate-year company, filled with today's month (MS_YEAR.cs:1010-1012);
          // the stored code is the first four characters plus whatever it holds.
          await page.getByLabel('Start Month', { exact: true }).fill('04');
          await page.getByRole('button', { name: 'Create Year', exact: true }).click();
          await page
            .getByText('New Year are Created...Now ReOpen Sofware...', { exact: true })
            .waitFor();
          const database = (await yearRows(ctx)).filter((r) => r.CO_YEAR === '204404');
          assert.deepEqual(database, [
            {
              CO_YEAR: '204404',
              OP_DATE: '2044-04-01',
              CL_DATE: '2045-03-31',
              YEAR_MONTH: '04',
              OLD_METHOD: 'N',
            },
          ]);
          return {
            observation:
              'With the company on alternate years the stored code is 204404 and OLD_METHOD is N',
            expected: database[0],
            database,
            downstream: { availableYear: '204404' },
          };
        } finally {
          await dropYears(ctx, ['204404', '2044-2045']);
          await set(v ?? null);
        }
      },
    ),
    ...firstYearCases,
    ...yearCreateBarCases,
  ],
};
