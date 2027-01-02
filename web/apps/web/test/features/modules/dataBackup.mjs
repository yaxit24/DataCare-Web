import assert from 'node:assert/strict';
import { backupC3Cases } from './mastersC3.mjs';
import { businessTimeZone, businessToday, dmy } from '../fixtures/businessClock.mjs';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';
import { SECOND_TENANT } from '../harness.mjs';
import {
  C,
  archiveText,
  as,
  assertRecoveryBoundary,
  backupRuns,
  bytesOf,
  countRequests,
  download,
  normalize,
  notApplicable,
  open,
  seedScopeSentinels,
  select,
  verifyArchive,
} from './dataBackupSupport.mjs';
import { menuRefused } from './menuRefused.mjs';
import { restoreJourneyCases, restoreRefusalCases } from './dataBackupRestore.mjs';

/**
 * Feature: Company → Data Backup (desktop UT_BKP, web /backup).
 *
 * Desktop authority: MDI_FORM.cs:7471-7480 dispatches Data Backup. UT_BKP.cs:630-918 shows Backup Path,
 * Select, progress and Backup while Restore is hidden and Dattach is normally hidden; :925-936 selects a
 * folder; :942-965 loads rights; :1099-1135 loads/cancels/exits; :1198-1251 checks Print right and path,
 * replaces the same-hour Next<YY>[_<type>]_ddMMyy_HH.BAK, backs up company+NextMain and reports completion;
 * :1275-1285 advances cosmetic progress. The browser Save dialog is the accepted D-BKP-2 path adaptation.
 *
 * Restore (B12, WP-C3): the desktop's Restore button is never shown (UT_BKP.cs:859). The web's Restore Data panel for
 * administrators is driven by the cases of dataBackupRestore.mjs, which this list spreads in; the helpers both files
 * use are in dataBackupSupport.mjs.
 */
export const dataBackup = {
  feature: 'data-backup',
  title: 'Company → Data Backup (UT_BKP)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/backup/page.tsx',
    'web/apps/web/app/(app)/utilities/page.tsx',
    'web/apps/web/lib/nav.ts',
    'web/apps/web/lib/api.ts',
    'web/apps/api/src/app.ts',
    'web/apps/api/src/modules/ops/backup.ts',
    'web/apps/api/src/modules/ops/backupSql.ts',
    'web/apps/api/src/modules/ops/backupManifest.ts',
    'web/apps/api/src/modules/ops/backupDownload.ts',
    'web/apps/api/src/modules/ops/backupFilename.ts',
    'web/apps/api/src/modules/ops/backupLimits.ts',
    'web/apps/api/src/modules/ops/backupArchiveFormat.ts',
    'web/apps/api/src/modules/ops/backupSource.ts',
    'web/apps/api/src/modules/ops/backupUploads.ts',
    'web/apps/api/src/modules/ops/backupRestoreEngine.ts',
    'web/apps/api/src/modules/ops/backupRestoreSecrets.ts',
    'web/apps/api/src/modules/ops/backupRestoreOps.ts',
    'web/apps/api/src/modules/rbac/routePolicyBackup.ts',
    'web/apps/api/src/routes/backupDownload.ts',
    'web/apps/api/src/routes/backupRestore.ts',
    'web/apps/web/components/BackupRestorePanel.tsx',
    'web/apps/web/lib/backupUpload.ts',
    'web/apps/web/test/features/modules/dataBackup.mjs',
    'web/apps/web/test/features/modules/dataBackupSupport.mjs',
    'web/apps/web/test/features/modules/dataBackupRestore.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    archive: 'company-backup-v3; 160 company-scoped tables; tenant-shared excluded',
  },
  cases: [
    C(
      'entry.visible-backup-only',
      'T01',
      'read-only',
      'MDI_FORM.cs:7471-7480; UT_BKP.cs:630-918; KB_master.md:225-253',
      async (ctx) => {
        const { page } = await ctx.session();
        await open(page, true);
        const controls = await page
          .locator('main input,main button,main progress')
          .allTextContents();
        const body = await page.locator('main').innerText();
        assert.match(body, /Backup Data/);
        assert.equal(await page.getByLabel('Backup Path', { exact: true }).isVisible(), true);
        assert.match(body, /Select/);
        assert.match(body, /Backup/);
        await assertRecoveryBoundary(page);
        return {
          observation:
            'opened through Data Backup menu with the recovery limitation and Select/Backup only',
          expected: { controls },
        };
      },
    ),
    C(
      'field.select-is-memory-only',
      'T02',
      'read-only',
      'UT_BKP.cs:925-936 selects a folder; D-BKP-2 maps this to the browser Save dialog without a server path',
      async (ctx) => {
        const { page, requests } = await ctx.session();
        await open(page);
        const before = requests.length;
        await select(page);
        assert.equal(countRequests(requests.slice(before), 'GET', '/api/backup'), 0);
        return {
          observation: 'Select acknowledged the Save dialog without any backup request',
          expected: { requests: 0 },
        };
      },
    ),
    notApplicable(
      'formula',
      'T03',
      'UT_BKP.cs:1198-1251 performs no business arithmetic',
      'Backup serializes rows and hashes bytes; it has no desktop calculation or rounding formula.',
    ),
    C(
      'lookup.select-focus',
      'T04',
      'read-only',
      'UT_BKP.cs:925-936 gives Select the destination-picker action; browser Save dialog is D-BKP-2',
      async (ctx) => {
        const { page } = await ctx.session();
        await open(page);
        assert.equal(
          await page
            .getByRole('button', { name: 'Select', exact: true })
            .evaluate((e) => e === document.activeElement),
          true,
        );
        await page.keyboard.press('Enter');
        assert.equal(
          await page.getByLabel('Backup Path', { exact: true }).inputValue(),
          'Browser Save dialog',
        );
        return {
          observation: 'Select starts focused and Enter records the in-memory acknowledgement',
          expected: { destination: 'Browser Save dialog' },
        };
      },
    ),
    notApplicable(
      'children',
      'T05',
      'UT_BKP.cs:630-918 has no editable child grid',
      'The backup screen has no child-row workflow.',
    ),
    C(
      'required.missing-destination',
      'T06',
      'refusal',
      'UT_BKP.cs:1205-1210 says exactly "Please Select Path and Try" and returns',
      async (ctx) => {
        const before = await backupRuns(ctx);
        const { page, requests } = await ctx.session();
        await open(page);
        await page.getByRole('button', { name: 'Backup', exact: true }).click();
        await page.getByText('Please Select Path and Try', { exact: true }).waitFor();
        assert.equal(countRequests(requests, 'GET', '/api/backup'), 0);
        assert.equal(
          await page
            .getByRole('button', { name: 'Select', exact: true })
            .evaluate((e) => e === document.activeElement),
          true,
        );
        assert.deepEqual(await backupRuns(ctx), before);
        return {
          observation: 'exact refusal, Select focused, no GET and no audit',
          expected: { message: 'Please Select Path and Try' },
          database: { before, after: before },
        };
      },
    ),
    C(
      'create.download-and-audit',
      'T07',
      'output',
      'UT_BKP.cs:1198-1251 creates the company backup before "Backup Process Complete."; web recordCompanyBackup records generation before response handoff',
      async (ctx) => {
        await seedScopeSentinels(ctx);
        const before = await backupRuns(ctx);
        const { page, requests } = await ctx.session();
        await open(page);
        await select(page);
        const result = await download(page);
        const integrity = verifyArchive(result.document);
        assert.match(
          result.artifact.suggestedFilename(),
          /^HemaCloud\d{2}_R_\d{6}_\d{2}\.json\.gz$/,
        );
        assert.match(result.document.checksum, /^[a-f0-9]{64}$/);
        assert.equal(countRequests(requests, 'GET', '/api/backup'), 1);
        const after = await backupRuns(ctx);
        assert.equal(after.length, before.length + 1);
        assert.equal(after.at(-1).checksum, result.document.checksum);
        assert.equal(after.at(-1).operator, USERS.admin.user);
        return {
          observation: `${result.artifact.suggestedFilename()} downloaded, all hashes verified and one company_backup_run recorded`,
          expected: { message: 'Backup Process Complete.', integrity },
          database: { before: before.length, after: after.at(-1) },
          output: result.bytes,
        };
      },
      { requiredEvidence: ['browser', 'expected', 'database', 'output'] },
    ),
    C(
      'reopen.repeat-normalized-stability',
      'T08',
      'output',
      'UT_BKP.cs:1216-1248 replaces the same generated name; D-BKP-2 preserves the same-hour suggested-name intent',
      async (ctx) => {
        await seedScopeSentinels(ctx);
        const { page } = await ctx.session();
        await open(page);
        await select(page);
        const first = await download(page);
        const second = await download(page);
        assert.equal(first.artifact.suggestedFilename(), second.artifact.suggestedFilename());
        assert.deepEqual(normalize(first.document), normalize(second.document));
        return {
          observation:
            'two same-hour downloads used one suggestion and identical normalized schema/table checksums',
          expected: { filename: first.artifact.suggestedFilename() },
          output: second.bytes,
        };
      },
    ),
    notApplicable(
      'business-edit',
      'T09',
      'UT_BKP.cs:1198-1251 creates an artifact and does not edit business records',
      'Backup has no owned business-edit workflow.',
    ),
    C(
      'cancel.clears-selection',
      'T10',
      'refusal',
      'UT_BKP.cs:1117-1120 CLEAR_DATA clears text boxes; Esc exits at :1147-1154',
      async (ctx) => {
        const before = await backupRuns(ctx);
        const { page, requests } = await ctx.session();
        await open(page);
        await select(page);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        assert.equal(await page.getByLabel('Backup Path', { exact: true }).inputValue(), '');
        await page.getByRole('button', { name: 'Backup', exact: true }).click();
        await page.getByText('Please Select Path and Try', { exact: true }).waitFor();
        await select(page);
        await page.goto('/dashboard');
        await page.goBack();
        await page.getByRole('heading', { name: 'Backup Data', exact: true }).waitFor();
        assert.equal(await page.getByLabel('Backup Path', { exact: true }).inputValue(), '');
        await page.getByRole('button', { name: 'Backup', exact: true }).click();
        await page.getByText('Please Select Path and Try', { exact: true }).waitFor();
        assert.equal(countRequests(requests, 'GET', '/api/backup'), 0);
        assert.deepEqual(await backupRuns(ctx), before);
        return {
          observation:
            'Cancel and a navigation round trip each cleared acknowledgement; Backup refused without request/audit',
          expected: { destination: '' },
          database: { before, after: before },
        };
      },
    ),
    C(
      'keys.exit-and-escape-close',
      'T17',
      'read-only',
      'Win2 U277 / WP-A1: the bar ends with E&xit (UT_BKP.cs:678; BtnExit_Click :1126-1135 closes the form) and Esc closes it (UT_BKP_KeyDown :1162-1168); nothing is backed up',
      async (ctx) => {
        const { page, requests } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/dashboard');
        await open(page);
        await page.getByRole('button', { name: 'Exit', exact: true }).click();
        await page.waitForURL((u) => !u.pathname.startsWith('/backup'));
        await page.goto('/dashboard');
        await open(page);
        await page.getByRole('button', { name: 'Select', exact: true }).focus();
        await page.keyboard.press('Escape');
        await page.waitForURL((u) => !u.pathname.startsWith('/backup'));
        assert.equal(countRequests(requests, 'GET', '/api/backup'), 0);
        return {
          observation: 'Exit and Esc each left Backup Data without a backup request',
          expected: { leaves: true, backups: 0 },
        };
      },
    ),
    C(
      'scope.all-company-years-no-sentinels',
      'T11',
      'output',
      'Current v2 tableScope includes only tenant_id+CO_CODE tables and backupCompany filters the authenticated tenant/company, across locations and years',
      async (ctx) => {
        await seedScopeSentinels(ctx);
        const { page } = await ctx.session();
        await open(page);
        await select(page);
        const result = await download(page);
        const raw = archiveText(result.document);
        const locations = result.document.tables.LOCT_MAST.rows.map((row) => row.LC_CODE);
        const years = result.document.tables.YEAR_MAST.rows.map((row) => row.CO_YEAR);
        assert(locations.includes('01') && locations.includes('02'));
        assert(years.includes('2024-2025') && years.some((year) => year !== '2024-2025'));
        assert(!raw.includes('OTHER COMPANY BACKUP SENTINEL'));
        assert(!raw.includes('OTHER COMPANY ROW SENTINEL'));
        assert(!raw.includes(SECOND_TENANT));
        return {
          observation: `locations ${locations.join(',')}; years ${years.join(',')}; other scopes absent`,
          expected: { tenant: ctx.tenantId, company: '01' },
          output: result.bytes,
        };
      },
    ),
    C(
      'rights.desktop-print-handoff',
      'T11',
      'refusal',
      'UT_BKP.cs:942-965 reads USER_SET FRM_PRINT under the caption Data Backup; :1203-1207 answers "You Have No Print Rights....." and returns before any backup',
      async (ctx) => {
        const before = await backupRuns(ctx);
        const grants = (view, print) =>
          ctx.owner.$executeRawUnsafe(
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES ($1,'01','01',$2,'Company','Data Backup',$3,'N','N',$4)`,
            ctx.tenantId,
            USERS.clerk.user,
            view,
            print,
          );
        const drop = () =>
          ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "SUB_MENU"='Data Backup' AND "USER_NAME"=$2`,
            ctx.tenantId,
            USERS.clerk.user,
          );
        await drop();
        try {
          const { page, requests } = await ctx.session(as(USERS.clerk.user, 'backup-rights'));
          // No Data Backup row at all: refused, with the Print text the form itself uses (:1203-1207).
          const none = await page.request.get('/api/backup');
          assert.equal(none.status(), 403);
          assert.equal((await none.json()).message, 'You Have No Print Rights.....');
          // The menu right without Print: the form opens, Backup answers the Print refusal before it looks at the
          // path or asks for anything (U162, :1203-1212), even with no path selected.
          await grants('Y', 'N');
          // The right shows the menu as well, not only the form (WP-P9).
          await page.goto('/dashboard');
          await page.locator('nav a[href="/backup"]').waitFor();
          await open(page);
          const sent = countRequests(requests, 'GET', '/api/backup');
          await page.getByRole('button', { name: 'Backup', exact: true }).click();
          await page.getByText('You Have No Print Rights.....', { exact: true }).waitFor();
          assert.equal(
            await page.getByText('Please Select Path and Try', { exact: true }).count(),
            0,
            'the Print right is checked before the path',
          );
          await select(page);
          await page.getByRole('button', { name: 'Backup', exact: true }).click();
          await page.getByText('You Have No Print Rights.....', { exact: true }).waitFor();
          assert.equal(countRequests(requests, 'GET', '/api/backup'), sent, 'no backup requested');
          assert.equal(
            await page.getByText('Backup Process Complete.', { exact: true }).count(),
            0,
          );
          assert.deepEqual(await backupRuns(ctx), before);
          // With Print the same user backs up, and the run is recorded under that user.
          await drop();
          await grants('Y', 'Y');
          await open(page);
          await select(page);
          const result = await download(page);
          verifyArchive(result.document);
          const after = await backupRuns(ctx);
          assert.equal(after.length, before.length + 1);
          assert.equal(after.at(-1).operator, USERS.clerk.user);
          return {
            observation:
              'no row: 403 "You Have No Print Rights....."; View only: "You Have No Print Rights....."; View+Print: the archive downloaded and was recorded under the clerk',
            expected: { none: 403, viewOnly: 403, viewPrint: 'downloaded' },
            database: { before: before.length, after: after.at(-1) },
            downstream: { operator: after.at(-1).operator },
          };
        } finally {
          await drop();
        }
      },
    ),
    C(
      'concurrency.busy-suppresses-duplicate',
      'T12',
      'output',
      'UT_BKP.cs:1211-1251 runs one synchronous backup; the web must prevent duplicate dispatch while busy',
      async (ctx) => {
        const { page, requests } = await ctx.session();
        await open(page);
        await select(page);
        const pending = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Backup', exact: true }).evaluate((button) => {
          button.click();
          button.click();
        });
        await page.getByRole('progressbar', { name: 'Backup progress' }).waitFor();
        assert.equal(
          await page.getByRole('button', { name: 'Backup', exact: true }).isDisabled(),
          true,
        );
        const artifact = await pending;
        const bytes = await bytesOf(artifact);
        await page.getByText('Backup Process Complete.', { exact: true }).waitFor();
        assert.equal(countRequests(requests, 'GET', '/api/backup'), 1);
        return {
          observation: 'two same-turn clicks produced one GET and one download',
          expected: { requests: 1 },
          output: bytes,
        };
      },
    ),
    C(
      'retry.failure-has-no-success',
      'T13',
      'refusal',
      'GET /backup needs the Data Backup menu right and its Print right (UT_BKP.cs:942-965, :1198-1204); a user without them is refused before any backup',
      async (ctx) => {
        const before = await backupRuns(ctx);
        const { page, requests } = await ctx.session(as(USERS.clerk.user, 'backup-clerk'));
        // O12: without the View right the menu does not open; the Print check below is for a user who may open it.
        await menuRefused(page, '/backup', '/backup');
        await ctx.owner.$executeRaw`
          INSERT INTO "USER_SET" (tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU",
            "FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
          VALUES (${ctx.tenantId},'01','01',${USERS.clerk.user},'Utilities','Data Backup','Y','N','N','N')`;
        try {
          await open(page);
          await select(page);
          // The form refuses on its Print right before any request (UT_BKP.cs:1203-1207, U162); the route refuses too.
          await page.getByRole('button', { name: 'Backup', exact: true }).click();
          await page.getByText('You Have No Print Rights.....', { exact: true }).waitFor();
          assert.equal(countRequests(requests, 'GET', '/api/backup'), 0);
          const response = await page.request.get('/api/backup');
          assert.equal(response.status(), 403);
          const alert = page
            .locator('.panel')
            .getByRole('alert')
            .filter({ hasText: 'You Have No Print Rights.....' });
          await alert.waitFor();
          assert.equal((await alert.innerText()).trim(), 'You Have No Print Rights.....');
          assert.equal(
            await page.getByText('Backup Process Complete.', { exact: true }).count(),
            0,
          );
          assert.deepEqual(await backupRuns(ctx), before);
          return {
            observation:
              'a user without the Data Backup Print right got 403 and the desktop text, no success, and no audit row',
            expected: { requested: 0, routeStatus: 403, success: false },
            database: { before, after: before },
          };
        } finally {
          await ctx.owner.$executeRaw`
            DELETE FROM "USER_SET" WHERE tenant_id=${ctx.tenantId} AND "USER_NAME"=${USERS.clerk.user}
              AND "SUB_MENU"='Data Backup'`;
        }
      },
    ),
    ...restoreRefusalCases,
    C(
      'config.nextmain-allowlist',
      'T15',
      'output',
      'D-BKP-3 requires a versioned allowlist for selected tenant company/user/rights/menu configuration equivalent to NextMain',
      async (ctx) => {
        const { page } = await ctx.session();
        await open(page);
        await select(page);
        const result = await download(page);
        const tenantConfig = result.document.tenantConfig;
        assert(
          tenantConfig && typeof tenantConfig === 'object' && !Array.isArray(tenantConfig),
          'archive is missing the versioned tenantConfig section',
        );
        assert(
          Number.isInteger(tenantConfig.version) && tenantConfig.version > 0,
          'tenantConfig.version must be a positive integer',
        );
        assert(
          Array.isArray(tenantConfig.allowlist) && tenantConfig.allowlist.length > 0,
          'tenantConfig.allowlist must be a non-empty array',
        );
        return {
          observation: `archive includes tenantConfig v${tenantConfig.version} with ${tenantConfig.allowlist.length} allowlisted entries`,
          expected: { versionedTenantConfig: true, nonEmptyAllowlist: true },
          output: result.bytes,
        };
      },
      {
        expected: { versionedTenantConfig: true, nonEmptyAllowlist: true },
        requiredEvidence: ['browser', 'expected', 'output'],
      },
    ),
    C(
      'output.browser-download-handoff',
      'T16',
      'output',
      "UT_BKP.cs:1216-1250 kills any same-hour Next<YY>[_<type>]_ddMMyy_HH.BAK, writes the new file to the chosen folder and then shows \"Backup Process Complete.\". WEB ADAPTATION (D-BKP-2, offline single-PC mechanic): a hosted server cannot write to the operator's disk, so the web hands the archive to the browser as an attachment download with the same name pattern and records the run on the server; the physical save/overwrite is the browser's and the OS's. This case asserts that handoff in place of the desktop's physical-file confirmation",
      async (ctx) => {
        await seedScopeSentinels(ctx);
        const before = await backupRuns(ctx);
        const { page } = await ctx.session();
        await open(page);
        await select(page);
        const answer = page.waitForResponse(
          (r) => new URL(r.url()).pathname === '/api/backup' && r.request().method() === 'GET',
        );
        const started = new Date();
        const result = await download(page);
        const response = await answer;
        assert.equal(response.status(), 200);
        const headers = response.headers();
        assert.equal(headers['content-type'], 'application/gzip', 'a packed file');
        assert.equal(
          headers['content-encoding'],
          undefined,
          'saved packed, not unpacked on the way',
        );
        const named = /^attachment; filename="([^"]+)"$/.exec(headers['content-disposition'] ?? '');
        assert(named, `offered as an attachment download: ${headers['content-disposition']}`);
        // The desktop name pattern (UT_BKP.cs:1218, 1236) with the web archive extension, for the hour of the run.
        // The hour is the shop's, as on the shop's PC; the server itself runs in UTC (B454).
        const hour = new Intl.DateTimeFormat('en-GB', {
          timeZone: businessTimeZone(),
          hour: '2-digit',
          hourCycle: 'h23',
        });
        const stamp = (at) =>
          `${dmy(businessToday(at)).replace(/\/20|\//g, '')}_${hour.format(at)}`;
        const hours = new Set([stamp(started), stamp(new Date())]);
        const match = /^HemaCloud\d{2}_R_(\d{6}_\d{2})\.json\.gz$/.exec(named[1]);
        assert(
          match && hours.has(match[1]),
          `${named[1]} follows HemaCloud<YY>_R_ddMMyy_HH for this hour`,
        );
        assert.equal(
          result.artifact.suggestedFilename(),
          named[1],
          'the browser saves under the server name',
        );
        // The saved file is the server's archive: it parses, every table and the archive checksum recompute
        // (verifyArchive), and the checksum equals the one the server recorded for this run. (Playwright keeps no
        // body for this fetch, so a byte compare against response.body() is not possible.)
        verifyArchive(result.document);
        const after = await backupRuns(ctx);
        assert.equal(after.length, before.length + 1, 'the server records exactly one backup run');
        assert.equal(after.at(-1).checksum, result.document.checksum);
        assert.equal(after.at(-1).operator, USERS.admin.user);
        return {
          observation: `GET /api/backup → 200 ${headers['content-type']}, attachment "${named[1]}", the saved file verifies and carries the checksum the server recorded, "Backup Process Complete." shown, one company_backup_run recorded`,
          expected: {
            contentType: 'application/gzip',
            disposition: 'attachment; filename="HemaCloud<YY>_R_ddMMyy_HH.json.gz"',
            message: 'Backup Process Complete.',
            serverRecord: 1,
          },
          database: { before: before.length, after: after.at(-1) },
          output: result.bytes,
        };
      },
      { requiredEvidence: ['browser', 'expected', 'database', 'output'] },
    ),
    C(
      'output.tag-photo-in-archive',
      'T16',
      'output',
      'UT_BKP.cs:1216-1250 backs up the whole database, the pictures included: a company with a tag photo gets its backup, and the archive holds every byte of the photo',
      async (ctx) => {
        // A photo's size: the database breaks its base64 into lines, which a picture of a few bytes never shows.
        const photo = Buffer.from(Array.from({ length: 75_001 }, (_, i) => (i * 31) % 256));
        const key = 'BKPHOTO';
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE",
             "MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES","MAIN_USER")
           VALUES ($1,'01','01','TAG',$2,1,'T','image/png',$3,$4,'e2e')`,
          ctx.tenantId,
          key,
          photo.length,
          photo,
        );
        try {
          const { page } = await ctx.session();
          await open(page);
          await select(page);
          const result = await download(page);
          verifyArchive(result.document);
          const row = result.document.tables.ENTITY_IMAGE.rows.find((r) => r.ENTITY_KEY === key);
          assert.ok(row, 'the photo is in the archive');
          assert.ok(Buffer.from(row.IMAGE_BYTES.value, 'base64').equals(photo), 'byte for byte');
          return {
            observation: `a backup with a photo of ${photo.length} bytes completed, and the archive holds the same bytes`,
            expected: { bytes: photo.length },
            output: result.bytes,
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "ENTITY_KEY"=$2`,
            ctx.tenantId,
            key,
          );
        }
      },
      { requiredEvidence: ['browser', 'expected', 'output'] },
    ),
    C(
      'output.full-lite-fixture',
      'T16',
      'output',
      'D-BKP-3 requires proof for every Lite dataset: the archive holds every company table, with a row in each, and every hash verifies',
      async (ctx) => {
        const { page } = await ctx.session();
        await open(page);
        await select(page);
        const included = (await download(page)).document.manifest.tables
          .filter((table) => table.included)
          .map((table) => table.name);
        const added = [];
        const failed = [];
        try {
          for (const name of included) {
            const [{ n }] = await ctx.rows(
              `SELECT count(*)::int n FROM "${name}" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            );
            if (n > 0) continue;
            const columns = await ctx.owner.$queryRawUnsafe(
              `SELECT column_name name,data_type type,udt_name udt,character_maximum_length len,is_nullable nullable,
                      column_default dflt,is_generated gen,is_identity ident
                 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`,
              name,
            );
            const names = [];
            const values = [];
            for (const c of columns) {
              const own =
                c.name === 'tenant_id' ? ctx.tenantId : c.name === 'CO_CODE' ? '01' : undefined;
              if (
                own === undefined &&
                (c.nullable === 'YES' || c.dflt !== null || c.gen === 'ALWAYS' || c.ident === 'YES')
              )
                continue;
              names.push(`"${c.name}"`);
              if (own !== undefined) values.push(`'${own}'`);
              // The one text column that takes only the words of a list (shop_config_kind_known).
              else if (name === 'shop_config' && c.name === 'kind') values.push(`'message'`);
              else if (/char|text/.test(c.type))
                values.push(`'${'E'.repeat(Math.min(c.len ?? 3, 3))}'`);
              else if (/int|numeric|double|real|decimal/.test(c.type)) values.push('0');
              else if (c.type === 'date') values.push(`'2024-04-01'`);
              else if (/timestamp/.test(c.type)) values.push('now()');
              else if (c.type === 'boolean') values.push('false');
              else if (/json/.test(c.type)) values.push(`'{}'`);
              else if (c.type === 'bytea') values.push(`'\\x00'`);
              else if (c.type === 'USER-DEFINED')
                values.push(
                  `(SELECT e.enumlabel::text FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname='${c.udt}' ORDER BY e.enumsortorder LIMIT 1)::${c.udt}`,
                );
              else values.push('NULL');
            }
            try {
              const [row] = await ctx.owner.$queryRawUnsafe(
                `INSERT INTO "${name}"(${names.join(',')}) VALUES (${values.join(',')}) RETURNING ctid::text AS ctid`,
              );
              added.push({ name, ctid: row.ctid });
            } catch (error) {
              failed.push(
                `${name}: ${String(error?.message ?? error)
                  .split('\n')
                  .pop()}`,
              );
            }
          }
          assert.deepEqual(failed, [], 'a row could be added to every empty company table');
          const result = await download(page);
          verifyArchive(result.document);
          const empty = Object.entries(result.document.tables)
            .filter(([, table]) => table.rowCount === 0)
            .map(([name]) => name);
          assert.deepEqual(empty, [], 'every company table carries at least one row');
          assert.equal(result.document.totals.companyTables, included.length);
          return {
            observation: `${included.length} company tables, ${added.length} filled for the case, every one with rows and a verified checksum`,
            expected: { tables: included.length, empty: 0 },
            output: result.bytes,
          };
        } finally {
          for (const { name, ctid } of added)
            await ctx.owner.$executeRawUnsafe(`DELETE FROM "${name}" WHERE ctid=$1::tid`, ctid);
        }
      },
      { requiredEvidence: ['browser', 'expected', 'output'] },
    ),
    C(
      'keyboard.reference-workflow',
      'T17',
      'output',
      'UT_BKP.cs:925-936 Select; :1198-1251 Backup; :1147-1154 Esc; browser D-BKP-2 uses the same source order',
      async (ctx) => {
        const { page } = await ctx.session();
        await open(page);
        assert.equal(
          await page
            .getByRole('button', { name: 'Select', exact: true })
            .evaluate((e) => e === document.activeElement),
          true,
        );
        await page.keyboard.press('Enter');
        await page.keyboard.press('Tab');
        const pending = page.waitForEvent('download');
        await page.keyboard.press('Enter');
        const artifact = await pending;
        const bytes = await bytesOf(artifact);
        await page.getByText('Backup Process Complete.', { exact: true }).waitFor();
        return {
          observation: 'keyboard Select → Backup initiated the named download',
          expected: { filename: artifact.suggestedFilename() },
          output: bytes,
        };
      },
    ),
    C(
      'login.refresh-answer-lost',
      'T13',
      'refusal',
      'docs/handbook/web/web-conditions.md: the answer to a login refresh is lost; the page asks again and the user stays signed in',
      async (ctx) => {
        // Its own login slot: the refresh changes this slot's token.
        const session = await ctx.session(as(USERS.admin.user, 'refresh-answer-lost'));
        const { page, context } = session;
        const attempts = [];
        await page.route('**/api/auth/refresh', async (route) => {
          attempts.push(route.request().headers()['x-refresh-attempt']);
          if (attempts.length > 1) return route.continue();
          // The server exchanges the token; neither its answer nor the new cookies reach the browser.
          const held = await context.cookies();
          assert.equal((await route.fetch()).status(), 200);
          await context.clearCookies();
          await context.addCookies(held.filter((cookie) => cookie.name !== 'access'));
          return route.abort();
        });
        await context.clearCookies({ name: 'access' });
        await page.goto('/backup');
        await page.waitForFunction(() => sessionStorage.getItem('datacare-refresh-attempt'));
        for (let i = 0; i < 50 && attempts.length < 1; i++) await page.waitForTimeout(100);
        await page.waitForTimeout(500);
        await open(page);
        assert.equal(new URL(page.url()).pathname, '/backup');
        assert.equal(attempts.length, 2);
        assert.ok(attempts[0]);
        assert.equal(attempts[1], attempts[0]);
        const database = await ctx.rows(
          `SELECT count(*) FILTER (WHERE revoke_reason='refresh-reuse')::int reused FROM auth_session WHERE tenant_id=$1`,
        );
        assert.deepEqual(database, [{ reused: 0 }]);
        // The browser logs the cut request itself.
        const own = session.consoleErrors.filter((text) => !/ERR_FAILED/.test(text));
        session.consoleErrors.splice(0, session.consoleErrors.length, ...own);
        return {
          observation:
            'the first refresh lost its answer; the second, under the same number, kept the login',
          expected: { requests: 2, reused: 0 },
          database,
        };
      },
    ),
    ...restoreJourneyCases,
    ...backupC3Cases(C),
  ],
};
