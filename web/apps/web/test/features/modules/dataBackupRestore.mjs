import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { businessToday, dmy } from '../fixtures/businessClock.mjs';
import { USERS } from '../fixtures/catalogue.mjs';
import {
  C,
  DESKTOP_SCREEN,
  archivedRows,
  as,
  assertRecoveryBoundary,
  backupFile,
  backupRuns,
  checkFile,
  companyName,
  confirmRestore,
  download,
  normalize,
  open,
  overflowsAcross,
  resealed,
  restoreRuns,
  seedScopeSentinels,
  select,
  verifyArchive,
} from './dataBackupSupport.mjs';

/**
 * Company → Data Backup, Restore (B12, WP-C3): the browser cases of the Restore Data panel, kept apart from the
 * Backup cases of dataBackup.mjs, which spreads them into its own list (the refusals where they used to stand, the
 * journeys at the end).
 *
 * The desktop's Restore button is never shown (UT_BKP.cs:859). Its handler answers "You Have No Print Rights....."
 * (:1258-1261) and "Please Select Path and Try" (:1264-1267), then restores the company database from the chosen file
 * (:1271). The web restores the downloaded file for an administrator, behind a file check and a typed confirmation
 * (docs/handbook/web/desktop-adaptations.md "Data Backup restore"); the cases drive it at 1366x768 through the real
 * screen.
 */
const STEPS = ['/api/backup/restore/preview', '/api/backup/restore'];
const UPLOADS = '/api/backup/restore/uploads';
const PART_BYTES = 8 * 1024 * 1024;
const uploadCalls = (requests, method) =>
  requests.filter(
    (request) => request.path.startsWith(UPLOADS) && (!method || request.method === method),
  );
/** The browser logs a request that was cut by itself. */
const dropCutRequests = (session) => {
  const own = session.consoleErrors.filter((text) => !/ERR_|Failed to load resource/.test(text));
  session.consoleErrors.splice(0, session.consoleErrors.length, ...own);
};
/** The copies the page keeps in the browser's own storage: the size of each. */
const copiesInBrowser = (page) =>
  page.evaluate(async () => {
    const sizes = [];
    for await (const [name, handle] of (await navigator.storage.getDirectory()).entries())
      if (name.startsWith('datacare-backup-')) sizes.push((await handle.getFile()).size);
    return sizes;
  });
/** Camera photos on tags for the run: the backup file of a shop with photos, larger than 10 MB. */
async function withTagPhotos(ctx, run, photos = 3) {
  const drop = () =>
    ctx.owner.$executeRawUnsafe(
      `DELETE FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "ENTITY_KEY" LIKE 'RSPHOTO%'`,
      ctx.tenantId,
    );
  await drop();
  try {
    for (let n = 1; n <= photos; n++) {
      const photo = randomBytes(3_500_000);
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE",
           "MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES","MAIN_USER")
         VALUES ($1,'01','01','TAG',$2,1,'T','image/jpeg',$3,$4,'e2e')`,
        ctx.tenantId,
        `RSPHOTO${n}`,
        photo.length,
        photo,
      );
    }
    return await run();
  } finally {
    await drop();
  }
}

export const restoreRefusalCases = [
  C(
    'rollback.restore-refusals-change-nothing',
    'T14',
    'refusal',
    'UT_BKP.cs:1264-1267 answers "Please Select Path and Try" before it restores; web B12: a file that is not a backup, a changed backup (also one sealed again) and a wrong password are each refused and nothing is restored',
    async (ctx) => {
      await seedScopeSentinels(ctx);
      const { page, requests } = await ctx.session();
      await page.setViewportSize(DESKTOP_SCREEN);
      await open(page);
      await select(page);
      const artifact = await download(page);
      const before = {
        name: await companyName(ctx),
        runs: (await restoreRuns(ctx)).length,
        archived: await archivedRows(ctx),
      };
      const restoreCalls = () => requests.filter((request) => STEPS.includes(request.path));
      // 1. No file chosen: the desktop's text, no request.
      await page.getByRole('button', { name: 'Check File', exact: true }).click();
      await page.getByText('Please Select Path and Try', { exact: true }).waitFor();
      assert.equal(restoreCalls().length + uploadCalls(requests).length, 0);
      // 2. A file that is not a backup is refused in the browser, before any request.
      await checkFile(page, {
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('x'),
      });
      await page.getByText(/is not a HemaCloud company backup/).waitFor();
      assert.equal(restoreCalls().length + uploadCalls(requests).length, 0);
      // 3. A backup changed after it was made: the server refuses its checksum; no preview, no Restore button.
      const changed = structuredClone(artifact.document);
      changed.tables.AC_MAST.rows[0].AC_NAME = 'CHANGED AFTER BACKUP';
      await checkFile(page, backupFile('changed.json', changed));
      await page.getByText(/checksum is invalid/).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Restore…', exact: true }).count(), 0);
      assert.deepEqual(
        restoreCalls().map((request) => [request.path, request.status]),
        [['/api/backup/restore/preview', 400]],
      );
      // 3b. The same change with the checksums computed again: the file is consistent in itself (they are plain
      // SHA-256, not a signature), but this system did not hand it out, so it is refused as well.
      const forged = resealed(artifact.document, (document) => {
        document.tables.AC_MAST.rows[0].AC_NAME = 'CHANGED AND SEALED AGAIN';
      });
      verifyArchive(forged);
      await checkFile(page, backupFile('forged.json', forged));
      await page.getByText(/not made by Backup Data on this system/).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Restore…', exact: true }).count(), 0);
      assert.deepEqual(
        restoreCalls().map((request) => [request.path, request.status]),
        [
          ['/api/backup/restore/preview', 400],
          ['/api/backup/restore/preview', 400],
        ],
      );
      // 3c. A file that was cut off has no last line; the server says so instead of restoring a part of the company.
      await checkFile(page, backupFile('cut.json.gz', artifact.bytes.subarray(0, -2000)));
      await page.getByText(/is not complete: its end is missing/).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Restore…', exact: true }).count(), 0);
      // 4. The right file, the wrong password: the server refuses, the dialog says so, nothing is restored.
      await checkFile(page, backupFile('backup.json', artifact.bytes));
      await page.getByTestId('backup-restore-preview').waitFor();
      const dialog = await confirmRestore(page, {
        code: '01',
        password: 'not-the-password',
        reason: 'E2E: wrong password must restore nothing',
      });
      await dialog.getByRole('button', { name: 'Restore company 01', exact: true }).click();
      await dialog.getByText('The password is not correct.', { exact: true }).waitFor();
      assert.deepEqual(restoreCalls().at(-1), {
        method: 'POST',
        path: '/api/backup/restore',
        query: '',
        status: 403,
      });
      // 5. The code of another company, or a short reason, leaves the Restore button disabled.
      const go = dialog.getByRole('button', { name: 'Restore company 01', exact: true });
      await dialog.getByLabel('Company code (01)', { exact: true }).fill('02');
      await dialog.getByLabel('Your password', { exact: true }).fill('anything');
      await dialog.getByLabel(/^Reason/).fill('E2E: a long enough reason');
      assert.equal(await go.isDisabled(), true);
      await dialog.getByLabel('Company code (01)', { exact: true }).fill('01');
      await dialog.getByLabel(/^Reason/).fill('too short');
      assert.equal(await go.isDisabled(), true);
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      const after = {
        name: await companyName(ctx),
        runs: (await restoreRuns(ctx)).length,
        archived: await archivedRows(ctx),
      };
      assert.deepEqual(after, before);
      assert.equal(await overflowsAcross(page), false);
      return {
        observation:
          'no file: the desktop text; not a backup: refused in the browser; a changed backup: 400 checksum and no Restore button; a changed backup with its checksums computed again: 400 "not made by Backup Data on this system" and no Restore button; a cut-off file: "its end is missing"; wrong password: 403 and "The password is not correct."; wrong code or short reason keep Restore disabled; company, ledger and archive unchanged',
        expected: {
          restoreCalls: ['preview 400', 'preview 400', 'preview 400', 'preview 200', 'restore 403'],
          changed: false,
        },
        database: { before, after },
      };
    },
  ),
  C(
    'rights.restore-admin-only',
    'T14',
    'refusal',
    'UT_BKP.cs:1258-1261 answers "You Have No Print Rights....." and restores nothing; the web restore and its file check are administrator-only (B12)',
    async (ctx) => {
      const before = { name: await companyName(ctx), runs: (await restoreRuns(ctx)).length };
      const grants = () =>
        ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES ($1,'01','01',$2,'Company','Data Backup','Y','Y','Y','Y')`,
          ctx.tenantId,
          USERS.clerk.user,
        );
      const drop = () =>
        ctx.owner.$executeRawUnsafe(
          `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "SUB_MENU"='Data Backup' AND "USER_NAME"=$2`,
          ctx.tenantId,
          USERS.clerk.user,
        );
      await drop();
      await grants();
      try {
        // Every Data Backup right, Print included, and still no Restore: it is for administrators only.
        const { page } = await ctx.session(as(USERS.clerk.user, 'backup-restore-rights'));
        await page.setViewportSize(DESKTOP_SCREEN);
        await open(page);
        assert.equal(await page.getByRole('heading', { name: 'Restore Data' }).count(), 0);
        assert.equal(await page.getByLabel('Backup File', { exact: true }).count(), 0);
        const body = {
          uploadId: '00000000-0000-4000-8000-000000000000',
          coCode: '01',
          password: 'x',
          reason: 'E2E: not an administrator',
        };
        const answers = [];
        for (const path of [...STEPS, UPLOADS]) {
          const response = await page.request.post(path, { data: body });
          assert.equal(response.status(), 403, path);
          assert.equal((await response.json()).message, 'You Have No Print Rights.....', path);
          answers.push([path, response.status()]);
        }
        const after = { name: await companyName(ctx), runs: (await restoreRuns(ctx)).length };
        assert.deepEqual(after, before);
        return {
          observation:
            'a user with every Data Backup right sees no Restore Data panel, and all three routes answer 403 "You Have No Print Rights....."',
          expected: { status: 403, message: 'You Have No Print Rights.....' },
          database: { before, after, answers },
        };
      } finally {
        await drop();
      }
    },
  ),
  C(
    'preview.earlier-version-says-what-is-empty',
    'T14',
    'refusal',
    'UT_BKP.cs:1271 restores the chosen database with no question; web S7b: a backup from an earlier version is bridged, and the check says in one plain line what will be empty after the restore before the password is asked for',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize(DESKTOP_SCREEN);
      await open(page);
      await select(page);
      const artifact = await download(page);
      const before = { runs: (await restoreRuns(ctx)).length, archived: await archivedRows(ctx) };
      // This version's bridge list has no table change yet, so no real file is from an earlier version: the server's
      // answer to the check is given the line and the count the server writes for such a file (backupRestoreOps.ts
      // previewBackupRestore, proved with a real older file by backupSchemaBridge.db.test.ts).
      const notice =
        'This backup is from an earlier version of HemaCloud. After the restore these will be empty: DESIGN_MAST (2 rows).';
      const widen = async (route) => {
        const response = await route.fetch();
        const body = await response.json().catch(() => null);
        if (!body?.archive) return route.fulfill({ response });
        body.notice = notice;
        body.changes = [...body.changes, { table: 'DESIGN_MAST', now: 2, backup: 0 }];
        return route.fulfill({ response, json: body });
      };
      const previewStep = (url) =>
        url.pathname === STEPS[0] ||
        (url.pathname.startsWith(`${UPLOADS}/`) && url.searchParams.get('step') === 'preview');
      await page.route(previewStep, widen);
      try {
        await checkFile(page, backupFile('backup.json.gz', artifact.bytes));
        const preview = page.getByTestId('backup-restore-preview');
        await preview.waitFor();
        const line = preview.getByTestId('backup-restore-notice');
        const text = async (locator) => (await locator.innerText()).replace(/\s+/g, ' ').trim();
        assert.equal(await text(line), notice);
        const row = preview.getByRole('row', { name: /DESIGN_MAST/ });
        assert.equal(await text(row), 'DESIGN_MAST 2 0');
        assert.equal(await overflowsAcross(page), false);
        await ctx.shot(page, 'earlier-version');
      } finally {
        await page.unroute(previewStep);
      }
      return {
        observation:
          'a backup from an earlier version: the check shows the one plain line naming the table that will be empty and its rows, and that table in the list of differences (Now 2, Backup 0)',
        expected: { notice, row: 'DESIGN_MAST 2 0' },
        // Only the check ran: no restore, nothing archived.
        database: {
          before,
          after: { runs: (await restoreRuns(ctx)).length, archived: await archivedRows(ctx) },
        },
      };
    },
  ),
];

export const restoreJourneyCases = [
  C(
    'download.broken-has-no-success',
    'T13',
    'refusal',
    'UT_BKP.cs:1240-1250 says "Backup Process Complete." only after both backups ended without an error; web B275: a download that breaks half-way is not saved, not called complete and not recorded',
    async (ctx) =>
      withTagPhotos(
        ctx,
        async () => {
          const before = await backupRuns(ctx);
          const session = await ctx.session();
          const { page } = session;
          await open(page);
          await select(page);
          // A slow line, so that the download is still going on when the server loses its database.
          const line = await page.context().newCDPSession(page);
          await line.send('Network.enable');
          await line.send('Network.emulateNetworkConditions', {
            offline: false,
            latency: 0,
            downloadThroughput: 1024 * 1024,
            uploadThroughput: -1,
          });
          let downloads = 0;
          page.on('download', () => (downloads += 1));
          const answered = page.waitForResponse(
            (response) => new URL(response.url()).pathname === '/api/backup',
          );
          await page.getByRole('button', { name: 'Backup', exact: true }).click();
          assert.equal((await answered).status(), 200, 'the download had begun');
          // Between two reads its connection is idle for a moment only, so look until it is found.
          let ended = [];
          for (let look = 0; look < 100 && !ended.length; look += 1) {
            await page.waitForTimeout(50);
            ended = await ctx.owner.$queryRawUnsafe(
              `SELECT pg_terminate_backend(pid) ok FROM pg_stat_activity
                WHERE datname=current_database() AND usename='app_user' AND state IN ('idle in transaction','active')
                  AND query LIKE '%dc_row_address%' AND pid<>pg_backend_pid()`,
            );
          }
          assert.equal(ended.length, 1, 'the backup was reading');
          await page.getByText(/The backup did not finish/).waitFor();
          assert.equal(
            await page.getByText('Backup Process Complete.', { exact: true }).count(),
            0,
          );
          assert.equal(downloads, 0);
          assert.deepEqual(await copiesInBrowser(page), [], 'the part that arrived is gone');
          assert.deepEqual(await backupRuns(ctx), before);
          await line.send('Network.disable');
          dropCutRequests(session);
          // The next one works.
          await download(page);
          const after = await backupRuns(ctx);
          assert.equal(after.length, before.length + 1);
          return {
            observation:
              'the database connection was ended half-way: "The backup did not finish", no file, no "Backup Process Complete.", nothing recorded; the next Backup completed and was recorded',
            expected: { downloads: 0, recorded: 0 },
            database: { before: before.length, after: after.length },
          };
        },
        8,
      ),
  ),
  C(
    'restore.file-sent-once-in-parts',
    'T13',
    'refusal',
    'UT_BKP.cs:1253-1273 reads a file of any size from the disk; web B275: the file goes to the server once, in parts, a lost answer sends its part again, and Stop Sending or another file deletes it',
    async (ctx) =>
      withTagPhotos(ctx, async () => {
        const session = await ctx.session();
        const { page, requests } = session;
        await page.setViewportSize(DESKTOP_SCREEN);
        await open(page);
        await select(page);
        const artifact = await download(page);
        const parts = Math.ceil(artifact.bytes.length / PART_BYTES);
        assert.ok(parts > 1, `${artifact.bytes.length} bytes`);
        const before = { name: await companyName(ctx), runs: (await restoreRuns(ctx)).length };

        // Stop Sending: the part on the way is dropped, the server deletes the file, no error is shown.
        let release;
        const held = new Promise((resolve) => (release = resolve));
        await page.route(`**${UPLOADS}/*`, async (route) => {
          if (route.request().method() !== 'PUT') return route.fallback();
          await held;
          return route.abort().catch(() => undefined);
        });
        await checkFile(page, backupFile(artifact.artifact.suggestedFilename(), artifact.bytes));
        const progress = page.getByRole('progressbar', { name: 'Restore progress' });
        await page.getByText('Sending the file… 0%', { exact: true }).waitFor();
        assert.equal(await progress.getAttribute('aria-valuetext'), 'Sending the file: 0%');
        assert.equal(await overflowsAcross(page), false);
        await ctx.shot(page, 'sending');
        const deleted = page.waitForResponse(
          (response) =>
            response.request().method() === 'DELETE' && response.url().includes(UPLOADS),
        );
        await page.getByRole('button', { name: 'Stop Sending', exact: true }).click();
        assert.equal((await deleted).status(), 200);
        await progress.waitFor({ state: 'detached' });
        assert.equal(await page.locator('section').getByRole('alert').count(), 0);
        release();
        await page.unroute(`**${UPLOADS}/*`);

        // The first part arrives and its answer is lost: the browser sends it again, the server takes it once.
        let lost = 0;
        await page.route(`**${UPLOADS}/*`, async (route) => {
          if (route.request().method() !== 'PUT' || lost) return route.fallback();
          lost += 1;
          assert.equal((await route.fetch()).status(), 200);
          return route.abort();
        });
        await page.getByRole('button', { name: 'Check File', exact: true }).click();
        await page.getByTestId('backup-restore-preview').waitFor();
        assert.equal(lost, 1);
        await page.unroute(`**${UPLOADS}/*`);
        const puts = uploadCalls(requests, 'PUT').filter((request) => request.status === 200);
        assert.equal(puts.length, parts, 'every part was answered once');

        // Checked again, the file is not sent again; choosing another file deletes it.
        await page.getByRole('button', { name: 'Check File', exact: true }).click();
        await page.getByTestId('backup-restore-preview').waitFor();
        assert.equal(
          uploadCalls(requests, 'PUT').filter((request) => request.status === 200).length,
          parts,
        );
        const replaced = page.waitForResponse(
          (response) =>
            response.request().method() === 'DELETE' && response.url().includes(UPLOADS),
        );
        await page.getByLabel('Backup File', { exact: true }).setInputFiles({
          name: 'x.json',
          mimeType: 'application/json',
          buffer: Buffer.from('{}'),
        });
        assert.equal((await replaced).status(), 200);
        dropCutRequests(session);
        const after = { name: await companyName(ctx), runs: (await restoreRuns(ctx)).length };
        assert.deepEqual(after, before);
        return {
          observation: `${artifact.bytes.length} bytes went in ${parts} parts of 8 MB: Stop Sending deleted the first try, a lost answer sent its part again, a second Check File sent nothing, another file deleted the upload`,
          expected: { parts, sentAgain: 1, changed: false },
          database: { before, after },
        };
      }),
  ),
  C(
    'download.over-the-disk-and-leaving',
    'T13',
    'refusal',
    'UT_BKP.cs:1216-1250 writes straight to the disk; web B3-01 to B3-04: the page writes the download to the disk as it arrives, a lost answer to its last question does not throw the file away, and closing the page deletes a file sent for a restore',
    async (ctx) =>
      withTagPhotos(ctx, async () => {
        const session = await ctx.session();
        const { page } = session;
        await page.setViewportSize(DESKTOP_SCREEN);
        await open(page);
        await select(page);
        const before = await backupRuns(ctx);
        let asked = 0;
        await page.route('**/api/backup/last', (route) =>
          ++asked === 2 ? route.abort() : route.fallback(),
        );
        const artifact = await download(page);
        assert.equal(asked, 3, 'before the backup, after it without an answer, and again');
        // While a route is set the browser hands every request to the test first, and a request sent as the page closes is
        // then lost now and again (7 of 150 tries; 0 of 300 without a route). An operator's browser has none.
        await page.unroute('**/api/backup/last');
        assert.deepEqual(await copiesInBrowser(page), [artifact.bytes.length]);
        const after = await backupRuns(ctx);
        assert.equal(after.length, before.length + 1);

        const started = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' && new URL(response.url()).pathname === UPLOADS,
        );
        await checkFile(page, backupFile('backup.json.gz', artifact.bytes));
        const { uploadId } = await (await started).json();
        await page.getByTestId('backup-restore-preview').waitFor();
        const ask = async () =>
          (await page.request.get(`${UPLOADS}/${uploadId}?step=preview`)).status();
        assert.equal(await ask(), 200, 'the file is on the server');
        await page.goto('about:blank');
        let status = 200;
        for (let look = 0; look < 50 && status === 200; look += 1) {
          await page.waitForTimeout(100);
          status = await ask();
        }
        assert.equal(status, 404, 'the server deleted the file');
        dropCutRequests(session);
        return {
          observation: `${artifact.bytes.length} bytes went over the browser's own storage; the lost last answer was asked for again and the file was saved; after the page was left the uploaded file was gone from the server`,
          expected: { asked: 3, uploadAfterLeaving: 404 },
          database: { before: before.length, after: after.length },
        };
      }),
  ),
  C(
    'journey.restore-panel-states',
    'T18',
    'read-only',
    'UT_BKP.cs:859 keeps Restore hidden and :899-901 keeps Dattach hidden in the ordinary operator screen; web B12: an administrator gets Restore Data, whose Restore button appears only for a checked file',
    async (ctx) => {
      const { page, requests } = await ctx.session();
      await page.setViewportSize(DESKTOP_SCREEN);
      await open(page);
      await assertRecoveryBoundary(page);
      await page.getByRole('heading', { name: 'Restore Data', exact: true }).waitFor();
      assert.equal(await page.getByLabel('Backup File', { exact: true }).isVisible(), true);
      assert.equal(
        await page.getByRole('button', { name: 'Check File', exact: true }).isVisible(),
        true,
      );
      // Both panels fit the desktop reference size without sideways scrolling, and Check File is on screen.
      assert.equal(await overflowsAcross(page), false);
      await ctx.shot(page, 'initial');
      const box = await page.getByRole('button', { name: 'Check File', exact: true }).boundingBox();
      assert(
        box &&
          box.x + box.width <= DESKTOP_SCREEN.width &&
          box.y + box.height <= DESKTOP_SCREEN.height,
      );
      assert.equal(
        requests.some((request) => request.path.startsWith('/api/backup/restore')),
        false,
      );
      return {
        observation:
          'Dattach and the Restore button are absent; Restore Data offers Backup File and Check File, on screen at 1366x768, with no restore request until a file is checked',
        expected: { restoreVisible: false, checkFileVisible: true },
      };
    },
  ),
  C(
    'journey.scratch-zero-diff',
    'T18',
    'mutation',
    'UT_BKP.cs:1253-1273 restores the company database from the chosen file; web B12: the browser artifact is checked, then restored by an administrator, and the company reads back exactly as the artifact',
    async (ctx) =>
      withTagPhotos(
        ctx,
        async () => {
          await seedScopeSentinels(ctx);
          const { backupCompany } = await import('../../../../api/dist/modules/ops/backup.js');
          const { page, requests } = await ctx.session();
          await page.setViewportSize(DESKTOP_SCREEN);
          await open(page);
          await select(page);
          const artifact = await download(page);
          const backupRows = artifact.document.tables;
          // B1-01: the web server in front of the API cut every request at 10 MB, so this file could not be checked.
          assert.ok(artifact.bytes.length > 12 * 1024 * 1024, `${artifact.bytes.length} bytes`);
          // The company changes after the backup was taken: renamed, a stray account, a late login.
          const name = await companyName(ctx);
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "CO_MAST" SET "CO_NAME"='PERTURBED AFTER BACKUP' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            ctx.tenantId,
          );
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") VALUES ($1,'01','01','E2EPERT','STRAY AFTER BACKUP')`,
            ctx.tenantId,
          );
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","PASSWORD_RESET_REQUIRED")
           VALUES ($1,'01','E2ELATE','late-user-not-in-the-backup','U','N')`,
            ctx.tenantId,
          );
          const runsBefore = (await restoreRuns(ctx)).length;
          const archivedBefore = await archivedRows(ctx);

          // Check the file: what it is, and what it would replace.
          // A backup made before the web app had its own name (O11): the mark inside the file counts, not its name.
          const oldName = artifact.artifact.suggestedFilename().replace(/^HemaCloud/, 'Next');
          assert.match(oldName, /^Next\d{2}_/);
          await checkFile(page, backupFile(oldName, artifact.bytes));
          const preview = page.getByTestId('backup-restore-preview');
          await preview.waitFor();
          const shown = (await preview.innerText()).replace(/\s+/g, ' ');
          assert.match(
            shown,
            new RegExp(
              `Backup of company 01 — ${name}, taken ${dmy(businessToday())} \\d\\d:\\d\\d: `,
            ),
          );
          assert.match(
            shown,
            /1 login\(s\) that exist now are not in this backup and will be removed/,
          );
          assert.match(
            shown,
            new RegExp(
              `AC_MAST ${backupRows.AC_MAST.rowCount + 1} ${backupRows.AC_MAST.rowCount}\\b`,
            ),
          );
          assert.match(shown, /Passwords and integration keys are not kept in a backup/);
          assert.equal(
            await page
              .getByRole('button', { name: 'Restore…', exact: true })
              .evaluate((button) => button === document.activeElement),
            true,
            'focus moves to Restore once the file is checked',
          );
          assert.equal(await overflowsAcross(page), false);
          await ctx.shot(page, 'preview');

          // Confirm with the company code, the operator's own password and a reason.
          const dialog = await confirmRestore(page, {
            code: '01',
            password: process.env.FEATURE_E2E_PASSWORD,
            reason: 'E2E: back to the backup taken at the start of the case',
          });
          await ctx.shot(page, 'confirm');
          await dialog.getByRole('button', { name: 'Restore company 01', exact: true }).click();
          await page.getByText('Restore Process Complete.', { exact: true }).waitFor();
          await ctx.shot(page, 'complete');
          const summary = (await page.getByTestId('backup-restore-result').innerText()).replace(
            /\s+/g,
            ' ',
          );
          assert.match(summary, /Company 01: [\d,]+ rows restored in place of [\d,]+\./);

          // The company reads back exactly as the artifact: the same schema and every table's checksum.
          const after = await backupCompany(ctx.stack.runtime, ctx.tenantId, '01');
          assert.deepEqual(normalize(after), normalize(artifact.document));
          const [back] = await ctx.rows(
            `SELECT "CO_NAME" name,
                  (SELECT count(*)::int FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"='E2EPERT') stray,
                  (SELECT count(*)::int FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"='E2ELATE') late,
                  (SELECT count(*)::int FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='02' AND "AC_CODE"='BKSENT') sentinel
             FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          );
          assert.deepEqual(back, { name, stray: 0, late: 0, sentinel: 1 });
          // Who restored what and why, and the rows it replaced kept in the protected archive.
          const runs = await restoreRuns(ctx);
          assert.equal(runs.length, runsBefore + 1);
          assert.deepEqual(
            { operator: runs.at(-1).operator, state: runs.at(-1).state, co: runs.at(-1).co_code },
            { operator: USERS.admin.user, state: 'applied', co: '01' },
          );
          assert.match(runs.at(-1).reason, /^E2E: back to the backup/);
          assert(
            (await archivedRows(ctx)) > archivedBefore,
            'the replaced rows were kept in the protected archive',
          );
          const [stray] = await ctx.rows(
            `SELECT count(*)::int n FROM "company_reset_archive"
            WHERE tenant_id=$1 AND table_name='AC_MAST' AND row_data->>'AC_CODE'='E2EPERT'`,
          );
          assert.equal(stray.n, 1, 'the stray account was archived before it was removed');
          assert.equal(
            requests.filter(
              (request) => request.path === '/api/backup/restore' && request.status === 200,
            ).length,
            1,
          );
          // The file went to the server once, in parts, for the check and the restore together (B275).
          assert.equal(
            uploadCalls(requests, 'PUT').length,
            Math.ceil(artifact.bytes.length / PART_BYTES),
          );
          assert.equal(uploadCalls(requests, 'POST').length, 1);

          // Nobody is locked out: passwords were not in the backup, and the live ones are still the ones in use.
          const again = await ctx.session(as(USERS.admin.user, 'backup-restore-after-admin'));
          assert.equal((await again.page.request.get('/api/me')).status(), 200);
          const clerk = await ctx.session(as(USERS.clerk.user, 'backup-restore-after-clerk'));
          assert.equal((await clerk.page.request.get('/api/me')).status(), 200);
          return {
            observation: `the artifact was checked and restored through the screen (${runs.at(-1).id}); the company reads back with the same schema fingerprint and ${Object.keys(artifact.document.tables).length} identical table checksums, the later changes are gone, the other company is untouched, the run and the replaced rows are recorded, and both users sign in with their own passwords`,
            expected: {
              zeroDiff: true,
              ledgerRows: 1,
              archived: 'rows',
              signIn: 'admin and clerk',
            },
            database: {
              before: { name: 'PERTURBED AFTER BACKUP', stray: 1, late: 1 },
              after: back,
            },
            downstream: {
              run: runs.at(-1),
              archivedRows: (await archivedRows(ctx)) - archivedBefore,
            },
          };
        },
        4,
      ),
  ),
];
