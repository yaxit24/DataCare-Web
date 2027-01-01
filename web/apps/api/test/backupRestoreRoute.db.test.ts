import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { shopMoment } from '../src/modules/ops/backupSchemaStamp.js';
import { hashPassword } from '../src/modules/auth/password.js';
import {
  backupCompany,
  recordCompanyBackup,
  restoreSecretPlan,
  type CompanyBackup,
} from '../src/modules/ops/backup.js';
import { schemaFingerprint } from '../src/modules/ops/backupManifest.js';
import { EXPECTED_MIGRATIONS } from '../src/modules/ops/migrationManifest.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { createSaleReturn } from '../src/modules/sales/salesReturn.js';
import {
  archiveText,
  documentBytes,
  independentChecksum,
  packText,
  readArchive,
  rowChecksums,
  sealArchive,
  sendPart,
  uploadFile,
  type ReadArchive,
} from './support/backupArchive.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B12 (WP-C3): Company → Data Backup, Restore. The desktop UT_BKP keeps a Restore button that is never shown
 * (UT_BKP.cs:859) and whose handler checks the Print right, then a chosen file, then runs `RESTORE DATABASE` of the
 * company database from it (UT_BKP.cs:1253-1273). The web restores the file that Backup Data downloads.
 *
 * Expected values come from the archive taken through the real GET /backup before the changes (its per-table
 * checksums), from the rows the test wrote itself, and from the rules in docs/handbook/web/data-backup.md; nothing is
 * read back from the restore's own output to decide what is right.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'wp-c3-restore';
const OTHER_TENANT = 'wp-c3-restore-x';
const CO = '01';
const CO2 = '02';
const ADMIN_PW = 'Restore-Admin!2026-a';
const ADMIN_PW_NEW = 'Restore-Admin!2026-b';
const CLERK_PW = 'Restore-Clerk!2026-a';
const LATE = 'restore-late-user';
const REASON = 'Back to yesterday after a wrong import';
const secret = 'wp-c3-restore-test-signing-secret-over-thirty-two-chars';
const yearStart =
  new Date().getMonth() + 1 >= 4 ? new Date().getFullYear() : new Date().getFullYear() - 1;
const fiscalYear = `${yearStart}-${yearStart + 1}`;

const checksums = (document: CompanyBackup): Record<string, string> =>
  Object.fromEntries(
    Object.entries(document.tables).map(([name, table]) => [name, table.checksum]),
  );
const clone = <T>(value: T): T => structuredClone(value);

(enabled ? describe : describe.skip)('Data Backup restore routes (B12, WP-C3)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  // The login endpoint allows ten attempts a minute per login name; every test arranges its own pair of users.
  let runNumber = 0;
  let ADMIN = '';
  let CLERK = '';
  let adminCookie = '';
  let clerkCookie = '';
  /** The file GET /backup handed out, as bytes and read by the test. */
  let backupFile: Buffer;
  let archive: ReadArchive;
  let adminHashAtBackup = '';

  const wipe = async () => {
    await owner.$executeRawUnsafe(`
      DO $wp_c3_cleanup$
      DECLARE candidate record;
      BEGIN
        PERFORM set_config('app.allow_repair_purge', 'on', true);
        FOR candidate IN
          SELECT DISTINCT table_name FROM information_schema.columns
           WHERE table_schema='public' AND column_name='tenant_id'
        LOOP
          EXECUTE format('DELETE FROM public.%I WHERE tenant_id = ANY ($1)', candidate.table_name)
            USING ARRAY['${TENANT}','${OTHER_TENANT}']::text[];
        END LOOP;
      END
      $wp_c3_cleanup$;
    `);
  };
  const addLogin = async (name: string, password: string, category: string) =>
    owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(
         tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","PASSWORD_RESET_REQUIRED"
       ) VALUES ($1,$2,$3,$4,$5,'N')`,
      TENANT,
      CO,
      name,
      await hashPassword(password),
      category,
    );
  const login = async (
    name: string,
    password: string,
  ): Promise<{ status: number; cookie: string }> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': TENANT },
      payload: { coCode: CO, lcCode: '01', coYear: fiscalYear, loginName: name, password },
    });
    const values = Array.isArray(response.headers['set-cookie'])
      ? response.headers['set-cookie']
      : [response.headers['set-cookie'] ?? ''];
    return {
      status: response.statusCode,
      cookie: values.map((value) => value.split(';', 1)[0]).join('; '),
    };
  };
  const scalar = async <T>(sql: string, ...values: unknown[]): Promise<T> => {
    const [row] = await owner.$queryRawUnsafe<Array<{ v: T }>>(sql, ...values);
    return row!.v;
  };
  const post = (url: string, cookie: string, payload: unknown) =>
    app.inject({ method: 'POST', url, headers: { cookie }, payload: payload as never });
  const send = (file: Buffer, cookie = adminCookie) => uploadFile(app, cookie, file);
  const restoreBody = async (file: Buffer, extra: Record<string, unknown> = {}) => ({
    uploadId: await send(file),
    coCode: CO,
    password: ADMIN_PW_NEW,
    reason: REASON,
    ...extra,
  });
  /**
   * An archive the Backup button of this server made, as far as the restore can tell: it is in the backup ledger
   * (`company_backup_run`). The refusal cases below craft archives (a login left out, a row id changed) and then
   * record them, so that the check under test is the one that refuses them, not the ledger.
   */
  const madeHere = async (rows: ReadArchive['rows']): Promise<Buffer> => {
    const sealed = sealArchive({ header: archive.header, rows });
    await recordCompanyBackup(
      runtime,
      { ...archive.header, checksum: sealed.checksum, totals: sealed.totals },
      'wp-c3-test',
    );
    return sealed.file;
  };
  const ledgerRuns = () =>
    scalar<number>(
      `SELECT count(*)::int v FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id='company-restore'`,
      TENANT,
    );
  const archivedRows = () =>
    scalar<number>(
      `SELECT count(*)::int v FROM "company_reset_archive" WHERE tenant_id=$1`,
      TENANT,
    );
  const liveChecksums = async () => checksums(await backupCompany(runtime, TENANT, CO));

  /** The company as it was when the backup was taken, with a login, secrets and tenant configuration. */
  const arrange = async () => {
    await wipe();
    await seedCompany(runtime, TENANT, CO, { coName: 'Restore Company', lcCode: '01' });
    await seedCompany(runtime, TENANT, CO2, { coName: 'Second Company', lcCode: '01' });
    await seedCompany(runtime, OTHER_TENANT, CO, { coName: 'Other Tenant', lcCode: '01' });
    runNumber += 1;
    ADMIN = `restore-admin-${runNumber}`;
    CLERK = `restore-clerk-${runNumber}`;
    await addLogin(ADMIN, ADMIN_PW, 'ADMIN');
    await addLogin(CLERK, CLERK_PW, 'USER');
    await owner.$executeRawUnsafe(
      `UPDATE "CO_MAST" SET "MAIL_API"='mail-key-at-backup' WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "E_MAST"(tenant_id,"CO_CODE","ASP_ID","ASP_PWD") VALUES ($1,$2,'ASP-1','asp-secret-at-backup')`,
      TENANT,
      CO,
    );
    // This archive's tenant configuration is exactly the two rows below: drop the installer states seedCompany
    // provisions (B226) first, so the restore case keeps its own known STATE_MAST to empty and bring back.
    await owner.$executeRawUnsafe(`DELETE FROM "STATE_MAST" WHERE tenant_id=$1`, TENANT);
    await owner.$executeRawUnsafe(
      `INSERT INTO "STATE_MAST"(tenant_id,"STATE_CODE","STATE_SHORT","STATE_NAME")
       VALUES ($1,'24','GJ','GUJARAT'),($1,'27','MH','MAHARASHTRA')`,
      TENANT,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "COUNTRY_MAST"(tenant_id,"CON_CODE","CON_NAME","MAIN_USER")
       VALUES ($1,'IN','India','wp-c3'),($1,'GB','Britain','wp-c3')`,
      TENANT,
    );
    adminCookie = (await login(ADMIN, ADMIN_PW)).cookie;
    clerkCookie = (await login(CLERK, CLERK_PW)).cookie;
    adminHashAtBackup = await scalar<string>(
      `SELECT "LOGIN_PWD" v FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
      TENANT,
      ADMIN,
    );
    const response = await app.inject({
      method: 'GET',
      url: '/backup',
      headers: { cookie: adminCookie },
    });
    expect(response.statusCode, response.body).toBe(200);
    backupFile = response.rawPayload;
    archive = readArchive(backupFile);
  };

  /** Everything a wrong import or a bad day can do to the company since the backup. */
  const mutate = async () => {
    await owner.$executeRawUnsafe(
      `UPDATE "AC_MAST" SET "AC_NAME"='MUTATED'
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=(
          SELECT min("AC_CODE") FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2)`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM "TAX_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND row_id=(
         SELECT min(row_id) FROM "TAX_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2)`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "DESIGN_MAST"(tenant_id,"CO_CODE","DESIGN_NO","MAIN_USER") VALUES ($1,$2,'EXTRA-AFTER-BACKUP','wp-c3')`,
      TENANT,
      CO,
    );
    await addLogin(LATE, 'Restore-Late!2026-a', 'USER');
    // The administrator changed their password after the backup, the integration key was replaced too.
    await owner.$executeRawUnsafe(
      `UPDATE "LOGIN_MAST" SET "LOGIN_PWD"=$3 WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
      TENANT,
      ADMIN,
      await hashPassword(ADMIN_PW_NEW),
    );
    await owner.$executeRawUnsafe(
      `UPDATE "CO_MAST" SET "MAIL_API"='mail-key-after-backup' WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );
    await owner.$executeRawUnsafe(`DELETE FROM "STATE_MAST" WHERE tenant_id=$1`, TENANT);
    await owner.$executeRawUnsafe(
      `UPDATE "COUNTRY_MAST" SET "CON_NAME"='Bharat' WHERE tenant_id=$1 AND "CON_CODE"='IN'`,
      TENANT,
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    const ownerUrl = process.env.MIGRATE_DATABASE_URL;
    if (!ownerUrl) throw new Error('MIGRATE_DATABASE_URL is required');
    owner = new PrismaClient({ datasources: { db: { url: ownerUrl } } });
    runtime = new PrismaClient();
    app = await buildApp({ prisma: runtime, secret, secureCookies: false });
  }, 60_000);

  beforeEach(arrange, 120_000);

  afterAll(async () => {
    await app?.close();
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('knows, for every company table with an excluded secret, which live row gives it back', () => {
    // A secret added to the policy without a way to find its row again would be wiped by every restore.
    const plan = restoreSecretPlan(archive.header.manifest.tables);
    expect(plan.map((entry) => entry.table).sort()).toEqual([
      'CO_MAST',
      'DG_GOLD_MAST',
      'E_MAST',
      'LOGIN_MAST',
    ]);
    expect(plan.find((entry) => entry.table === 'LOGIN_MAST')).toEqual({
      table: 'LOGIN_MAST',
      key: ['CO_CODE', 'LOGIN_NAME'],
      secrets: ['LOGIN_PWD'],
    });
  });

  it('previews what a restore would replace, without writing anything', async () => {
    await mutate();
    const before = await liveChecksums();
    const response = await post('/backup/restore/preview', adminCookie, {
      uploadId: await send(backupFile),
    });
    expect(response.statusCode, response.body).toBe(200);
    const preview = response.json();
    expect(preview.archive).toMatchObject({
      company: CO,
      companyName: 'Restore Company',
      checksum: archive.footer.checksum,
      generatedAt: archive.header.generatedAt,
      takenAt: shopMoment(archive.header.generatedAt),
      rows: archive.footer.totals.rows,
    });
    expect(preview.current.rows).toBeGreaterThan(0);
    expect(preview.reasonMinLength).toBe(12);
    const changes = Object.fromEntries(
      preview.changes.map((entry: { table: string; now: number; backup: number }) => [
        entry.table,
        entry,
      ]),
    );
    // The backup had every seeded tax row; one was deleted since. The extra design exists only now.
    expect(changes.TAX_MAST.now).toBe(changes.TAX_MAST.backup - 1);
    expect(changes.DESIGN_MAST).toMatchObject({ now: 1, backup: 0 });
    expect(changes.AC_MAST).toBeUndefined(); // renamed, same count
    // One login exists now that the backup does not have; the restore would remove it.
    expect(preview.logins).toEqual({ removed: 1 });
    expect(await liveChecksums()).toEqual(before);
    expect(await ledgerRuns()).toBe(0);
    expect(await archivedRows()).toBe(0);
  }, 120_000);

  it('brings the company back exactly, keeps passwords and keys, and leaves everything else alone', async () => {
    await mutate();
    const companyTwoBefore = checksums(await backupCompany(runtime, TENANT, CO2));
    const otherTenantBefore = checksums(await backupCompany(runtime, OTHER_TENANT, CO));
    const liveAdminHash = await scalar<string>(
      `SELECT "LOGIN_PWD" v FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
      TENANT,
      ADMIN,
    );
    expect(liveAdminHash).not.toBe(adminHashAtBackup);

    const response = await post('/backup/restore', adminCookie, await restoreBody(backupFile));
    expect(response.statusCode, response.body).toBe(200);
    const result = response.json();
    expect(result).toMatchObject({ company: CO, restored: archive.footer.totals.rows });
    expect(result.cleared).toBeGreaterThan(0);
    expect(result.archived).toBe(result.cleared);
    // The restored rows that took a live secret back: both passwords, the mail key and the ASP password.
    expect(result.keptSecrets).toBe(4);

    // Every company table equals the archive again; the other company and tenant did not move.
    expect(await liveChecksums()).toEqual(rowChecksums(archive.rows));
    expect(checksums(await backupCompany(runtime, TENANT, CO2))).toEqual(companyTwoBefore);
    expect(checksums(await backupCompany(runtime, OTHER_TENANT, CO))).toEqual(otherTenantBefore);
    expect(
      await scalar<string>(
        `SELECT min("AC_NAME") v FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_NAME"='MUTATED'`,
        TENANT,
        CO,
      ),
    ).toBeNull();
    expect(
      await scalar<number>(
        `SELECT count(*)::int v FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
        TENANT,
        LATE,
      ),
    ).toBe(0);

    // Secrets are never taken from the archive (it has none) and never lost: the live values stay.
    expect(
      await scalar<string>(
        `SELECT "LOGIN_PWD" v FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
        TENANT,
        ADMIN,
      ),
    ).toBe(liveAdminHash);
    expect(
      await scalar<string>(
        `SELECT "MAIL_API" v FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
        TENANT,
        CO,
      ),
    ).toBe('mail-key-after-backup');
    expect(
      await scalar<string>(
        `SELECT "ASP_PWD" v FROM "E_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
        TENANT,
        CO,
      ),
    ).toBe('asp-secret-at-backup');
    // So the operator is not locked out, and nobody else is either.
    expect((await login(ADMIN, ADMIN_PW_NEW)).status).toBe(200);
    expect((await login(CLERK, CLERK_PW)).status).toBe(200);
    expect((await login(ADMIN, ADMIN_PW)).status).toBe(401);
  }, 240_000);

  it('B367: a backup from before the gold accounts does not take them away', async () => {
    const gold = () =>
      owner.$queryRawUnsafe(
        `SELECT "CO_CODE" co,"AC_CODE" ac,"AC_NAME" name,"AC_MAIN_GR" main FROM "AC_MAST"
          WHERE tenant_id=$1 AND "AC_CODE" IN ('00003','00008') ORDER BY 1,2`,
        TENANT,
      );
    const isGold = (row: Record<string, unknown>) => /^0000[38]$/.test(String(row.AC_CODE));
    const parties = archive.rows.AC_MAST!;
    expect(parties.filter(isGold)).toHaveLength(2);
    // As the Backup button made it before the migration: the same company without the two accounts.
    const old = await madeHere({ ...archive.rows, AC_MAST: parties.filter((row) => !isGold(row)) });
    const before = await gold();
    const response = await post(
      '/backup/restore',
      adminCookie,
      await restoreBody(old, { password: ADMIN_PW }),
    );
    expect(response.statusCode, response.body).toBe(200);
    expect(await gold()).toEqual(before);
  }, 240_000);

  describe('G374: a backup from before the Sales Return kasar slot does not take it away', () => {
    // SR_NO is a float column, which the archive keeps as { $dcType: 'float', value }.
    const cell = (value: unknown) =>
      value && typeof value === 'object' ? (value as { value: unknown }).value : value;
    const isSlot4 = (row: Record<string, unknown>) =>
      ['SRT', '346'].includes(String(cell(row.CO_BOOK)).trim()) && Number(cell(row.SR_NO)) === 4;
    const slot4 = () =>
      owner.$queryRawUnsafe<Array<{ book: string; ac: string }>>(
        `SELECT btrim("CO_BOOK") book,btrim("AC_CODE") ac FROM "BOOK_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("CO_BOOK") IN ('SRT','346') AND "SR_NO"=4 ORDER BY 1`,
        TENANT,
        CO,
      );
    const restore = async (rows: ReadArchive['rows']) => {
      const response = await post(
        '/backup/restore',
        adminCookie,
        await restoreBody(await madeHere(rows), { password: ADMIN_PW }),
      );
      expect(response.statusCode, response.body).toBe(200);
    };

    it('the company had slot 4 just before: the restore adds it back and the exchange with kasar saves; every other row is the backup', async () => {
      const books = archive.rows.BOOK_DETL!;
      expect(books.filter(isSlot4)).toHaveLength(2);
      // As the Backup button made it before migration 20270101063060_return_books_kasar_slot: SRT and 346 with slots 1-3.
      const old = { ...archive.rows, BOOK_DETL: books.filter((row) => !isSlot4(row)) };
      expect(await slot4()).toEqual([
        { book: '346', ac: 'KASAR' },
        { book: 'SRT', ac: 'KASAR' },
      ]);
      await restore(old);
      expect(await slot4()).toEqual([
        { book: '346', ac: 'KASAR' },
        { book: 'SRT', ac: 'KASAR' },
      ]);
      // The added rows are the migration's: the book's slot-1 row with KASAR and its name.
      const [added] = await owner.$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT count(*)::int n FROM "BOOK_DETL" f JOIN "BOOK_DETL" s
            ON s.tenant_id=f.tenant_id AND s."CO_CODE"=f."CO_CODE" AND s."LC_CODE"=f."LC_CODE" AND s."CO_BOOK"=f."CO_BOOK"
           AND s."SR_NO"=1
         JOIN "AC_MAST" a ON a.tenant_id=f.tenant_id AND a."CO_CODE"=f."CO_CODE" AND btrim(a."AC_CODE")='KASAR'
         WHERE f.tenant_id=$1 AND f."CO_CODE"=$2 AND btrim(f."CO_BOOK") IN ('SRT','346') AND f."SR_NO"=4
           AND f."AC_NAME" IS NOT DISTINCT FROM a."AC_NAME"
           AND (f."BOOK_NAME",f."BOOK_SNAME",f."BOOK_TYPE",f."ITM_TYPE",f."MAIN_BOOK",f."BOOK_INOUT",f."RESET_BOOK",f."DATA_TYPE")
               IS NOT DISTINCT FROM
               (s."BOOK_NAME",s."BOOK_SNAME",s."BOOK_TYPE",s."ITM_TYPE",s."MAIN_BOOK",s."BOOK_INOUT",s."RESET_BOOK",s."DATA_TYPE")`,
        TENANT,
        CO,
      );
      expect(added).toEqual({ n: 2 });
      // Every other restored row equals the backup.
      const live = await backupCompany(runtime, TENANT, CO);
      const liveRows = Object.fromEntries(
        Object.entries(live.tables).map(([name, table]) => [
          name,
          name === 'BOOK_DETL' ? table.rows.filter((row) => !isSlot4(row)) : table.rows,
        ]),
      );
      expect(rowChecksums(liveRows)).toEqual(rowChecksums(old));

      // SLOT45 section 4 A: 60,000 taken back, 60,100 given, 50 cash, 50 kasar (saleReturnKasarSlot.db.test.ts).
      await owner.$executeRawUnsafe(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE")
         VALUES ($1,$2,'01','G374C','G374 CUSTOMER','10','L')`,
        TENANT,
        CO,
      );
      const back = { itCode: '999', tagNo: 'N', pcs: 1, grossWt: 10, netWt: 10, rate: 6000 };
      for (const coBook of ['SRT', '346']) {
        const saved = await createSaleReturn(
          runtime,
          {
            scope: { tenantId: TENANT, coCode: CO, lcCode: '01', coYear: fiscalYear, coBook },
            mainUser: 'counter',
            acCode: 'G374C',
            acName: 'G374 CUSTOMER',
            vchDate: `${yearStart}-12-20`,
            taxRatePct: 0,
            interState: false,
            issuedLines: [{ ...back, rate: 6010 }],
            cashAmt: 50,
            kasar: 50,
          },
          [back],
        );
        expect(saved.totals).toMatchObject({ side: 'received', net: 100 });
      }
    }, 240_000);

    it('a backup with its own slot 4 keeps that one, and the company is exactly the backup', async () => {
      const own = {
        ...archive.rows,
        BOOK_DETL: archive.rows.BOOK_DETL!.map((row) =>
          isSlot4(row) && String(row.CO_BOOK).trim() === 'SRT'
            ? { ...row, AC_CODE: 'OWNKSR' }
            : row,
        ),
      };
      await restore(own);
      expect(await slot4()).toEqual([
        { book: '346', ac: 'KASAR' },
        { book: 'SRT', ac: 'OWNKSR' },
      ]);
      expect(await liveChecksums()).toEqual(rowChecksums(own));
    }, 240_000);
  });

  /**
   * G375 (decided by the Mac, 1 Jan 2027). A new file names the last migration applied where it was made. A file made on
   * another schema is refused in words with its date (`409 backup-schema-mismatch`), "before" only when that is certain.
   * A file without the stamp (every file made before G375) and a header field this build does not know restore as today;
   * the fingerprint and checksum rules are as before, so an edited stamp gains nothing.
   */
  describe('G375: a file made on another schema, and the migration stamp', () => {
    const names = EXPECTED_MIGRATIONS.map((entry) => entry.name);
    const words = (when: string) =>
      `This backup was made on 20/12/2026, ${when} a change to HemaCloud's database, so it cannot be restored here. Nothing was changed. Keep the file and ask support.`;
    /** The backup's header with other fields; the file is recorded in the ledger as the Backup button records one. */
    const recorded = async (header: Record<string, unknown>): Promise<Buffer> => {
      const sealed = sealArchive({ header: header as never, rows: archive.rows });
      await recordCompanyBackup(
        runtime,
        {
          ...(header as never as ReadArchive['header']),
          checksum: sealed.checksum,
          totals: sealed.totals,
        },
        'wp-c3-test',
      );
      return sealed.file;
    };
    /** A header whose schema is not the live one: one column one character wider, fingerprint computed again. */
    const otherSchema = (extra: Record<string, unknown>) => {
      const header = clone(archive.header) as unknown as Record<string, any>;
      const account = header.manifest.tables.find((table: any) => table.name === 'AC_MAST');
      account.columns.find((column: any) => column.name === 'AC_NAME').formattedType =
        'character varying(51)';
      header.manifest.fingerprint = schemaFingerprint(header.manifest.tables);
      delete header.migration;
      return { ...header, generatedAt: '2026-12-20T12:00:00.000Z', ...extra };
    };
    const refusedBoth = async (file: Buffer, when: string) => {
      await mutate();
      const before = await liveChecksums();
      for (const url of ['/backup/restore/preview', '/backup/restore']) {
        const response = await post(
          url,
          adminCookie,
          url.endsWith('preview') ? { uploadId: await send(file) } : await restoreBody(file),
        );
        expect(response.statusCode, `${url} ${response.body}`).toBe(409);
        expect(response.json()).toEqual({
          error: 'backup-restore',
          code: 'backup-schema-mismatch',
          message: words(when),
        });
      }
      expect(await liveChecksums()).toEqual(before);
      expect(await ledgerRuns()).toBe(0);
      expect(await archivedRows()).toBe(0);
    };

    it('a new file carries the name of the last migration applied', async () => {
      const [last] = await owner.$queryRawUnsafe<Array<{ name: string }>>(
        `SELECT migration_name name FROM "_prisma_migrations"
          WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name DESC LIMIT 1`,
      );
      expect(archive.header.migration).toBe(last!.name);
      expect(archive.header.migration).toBe(names.at(-1));
    });

    it('an unstamped file of another schema: refused by the preview and the restore, neither before nor after', async () => {
      await refusedBoth(await recorded(otherSchema({})), 'before or after');
    }, 240_000);

    it('a file stamped with an earlier migration: "before"', async () => {
      await refusedBoth(await recorded(otherSchema({ migration: names.at(-2) })), 'before');
    }, 240_000);

    it('a stamp this version does not know (a later one): neither before nor after', async () => {
      await refusedBoth(
        await recorded(otherSchema({ migration: '29991231000000_a_later_version' })),
        'before or after',
      );
    }, 240_000);

    it('a file without the stamp, as every file made before G375, restores as today', async () => {
      const { migration: _stamp, ...unstamped } = clone(archive.header);
      await owner.$executeRawUnsafe(`UPDATE pg_class SET reltuples=-1 WHERE relname='AC_MAST'`);
      const response = await post(
        '/backup/restore',
        adminCookie,
        await restoreBody(await recorded(unstamped), { password: ADMIN_PW }),
      );
      expect(response.statusCode, response.body).toBe(200);
      expect(await liveChecksums()).toEqual(rowChecksums(archive.rows));
      // B437: PostgreSQL knows the size of what came back.
      const [size] = await owner.$queryRawUnsafe<Array<{ n: number }>>(
        `SELECT reltuples::int n FROM pg_class WHERE relname='AC_MAST'`,
      );
      expect(size!.n).toBeGreaterThan(0);
    }, 240_000);

    it('a header field this version does not know trips no check', async () => {
      const file = await recorded({ ...clone(archive.header), futureField: { kind: 'later' } });
      const preview = await post('/backup/restore/preview', adminCookie, {
        uploadId: await send(file),
      });
      expect(preview.statusCode, preview.body).toBe(200);
      const response = await post(
        '/backup/restore',
        adminCookie,
        await restoreBody(file, { password: ADMIN_PW }),
      );
      expect(response.statusCode, response.body).toBe(200);
    }, 240_000);

    it('an edited stamp gains nothing: the file is not in the ledger and is refused', async () => {
      await mutate();
      const before = await liveChecksums();
      const edited = sealArchive({
        header: { ...clone(archive.header), migration: names[0] },
        rows: archive.rows,
      });
      expect(edited.checksum).not.toBe(archive.footer.checksum);
      for (const url of ['/backup/restore/preview', '/backup/restore']) {
        const response = await post(
          url,
          adminCookie,
          url.endsWith('preview')
            ? { uploadId: await send(edited.file) }
            : await restoreBody(edited.file),
        );
        expect(response.statusCode, `${url} ${response.body}`).toBe(400);
        expect(response.json()).toMatchObject({ code: 'backup-not-recorded' });
      }
      expect(await liveChecksums()).toEqual(before);
      expect(await ledgerRuns()).toBe(0);
    }, 240_000);
  });

  it('keeps a pending forced password change, so a temporary password is still changed at the next sign-in', async () => {
    // The clerk's password was reset after the backup: the live row says it must be changed before it is used again.
    await owner.$executeRawUnsafe(
      `UPDATE "LOGIN_MAST" SET "PASSWORD_RESET_REQUIRED"='Y' WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
      TENANT,
      CLERK,
    );
    const response = await post(
      '/backup/restore',
      adminCookie,
      await restoreBody(backupFile, { password: ADMIN_PW }),
    );
    expect(response.statusCode, response.body).toBe(200);
    const flags = await owner.$queryRawUnsafe<Array<{ name: string; flag: string }>>(
      `SELECT "LOGIN_NAME" name,"PASSWORD_RESET_REQUIRED" flag FROM "LOGIN_MAST" WHERE tenant_id=$1`,
      TENANT,
    );
    expect(Object.fromEntries(flags.map((row) => [row.name, row.flag]))).toEqual({
      [ADMIN]: 'N',
      [CLERK]: 'Y',
    });
    // Everything else is exactly the archive's: only that one flag was kept from the live row.
    const live = await liveChecksums();
    const expected = rowChecksums(archive.rows);
    delete live.LOGIN_MAST;
    delete expected.LOGIN_MAST;
    expect(live).toEqual(expected);
  }, 240_000);

  it('records who restored what and why, and keeps every replaced row in the protected archive', async () => {
    await mutate();
    const response = await post('/backup/restore', adminCookie, await restoreBody(backupFile));
    expect(response.statusCode, response.body).toBe(200);
    const result = response.json();

    const runs = await owner.$queryRawUnsafe<
      Array<{
        row_id: bigint;
        operator: string;
        reason: string;
        state: string;
        co_code: string;
        applied_counts: Array<{ table: string; insert: number; update: number; delete: number }>;
        reauthenticated_at: Date | null;
      }>
    >(
      `SELECT row_id,operator,reason,state,co_code,applied_counts,reauthenticated_at
         FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id='company-restore'`,
      TENANT,
    );
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      operator: ADMIN,
      reason: REASON,
      state: 'applied',
      co_code: CO,
    });
    expect(runs[0]!.reauthenticated_at).not.toBeNull();
    expect(String(runs[0]!.row_id)).toBe(result.runId);
    const counts = Object.fromEntries(runs[0]!.applied_counts.map((entry) => [entry.table, entry]));
    expect(counts.DESIGN_MAST).toMatchObject({ insert: 0, delete: 1 });
    expect(counts.TAX_MAST!.insert).toBe(counts.TAX_MAST!.delete + 1);

    // The rows the restore replaced, as they were: support can read the renamed account and the extra design.
    expect(await archivedRows()).toBe(result.archived);
    const archivedNames = await owner.$queryRawUnsafe<Array<{ name: string }>>(
      `SELECT row_data->>'AC_NAME' name FROM "company_reset_archive"
        WHERE tenant_id=$1 AND run_id=$2 AND table_name='AC_MAST'`,
      TENANT,
      runs[0]!.row_id,
    );
    expect(archivedNames.map((row) => row.name)).toContain('MUTATED');
    expect(
      await scalar<number>(
        `SELECT count(*)::int v FROM "company_reset_archive"
          WHERE tenant_id=$1 AND table_name='DESIGN_MAST' AND row_data->>'DESIGN_NO'='EXTRA-AFTER-BACKUP'`,
        TENANT,
      ),
    ).toBe(1);
  }, 240_000);

  it('loads the tenant configuration of the backup into empty tables only', async () => {
    await mutate();
    const response = await post('/backup/restore', adminCookie, await restoreBody(backupFile));
    expect(response.statusCode, response.body).toBe(200);
    const result = response.json();
    // STATE_MAST was emptied after the backup: its two rows come back. COUNTRY_MAST still has rows (one renamed
    // since) and other companies of the tenant use it: it is left exactly as it is.
    expect(result.tenantConfig.loaded).toEqual({ STATE_MAST: 2 });
    expect(result.tenantConfig.kept).toContain('COUNTRY_MAST');
    const states = await owner.$queryRawUnsafe<Array<{ code: string; name: string }>>(
      `SELECT "STATE_CODE" code,"STATE_NAME" name FROM "STATE_MAST" WHERE tenant_id=$1 ORDER BY 1`,
      TENANT,
    );
    expect(states).toEqual([
      { code: '24', name: 'GUJARAT' },
      { code: '27', name: 'MAHARASHTRA' },
    ]);
    expect(
      await scalar<string>(
        `SELECT "CON_NAME" v FROM "COUNTRY_MAST" WHERE tenant_id=$1 AND "CON_CODE"='IN'`,
        TENANT,
      ),
    ).toBe('Bharat');
    // The second restore finds both tables filled and loads nothing.
    const again = await post('/backup/restore', adminCookie, await restoreBody(backupFile));
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json().tenantConfig.loaded).toEqual({});
    expect(await liveChecksums()).toEqual(rowChecksums(archive.rows));
    expect(await ledgerRuns()).toBe(2);
  }, 240_000);

  describe('refuses without changing anything', () => {
    type Case = {
      name: string;
      status: number;
      code?: string;
      body: (file: Buffer) => Promise<Record<string, unknown>>;
      cookie?: () => string;
      url?: string;
    };
    /** One name changed in the file's text; its counts and checksums are left as they were. */
    const tampered = (file: Buffer): Buffer => {
      const name = String(archive.rows.AC_MAST![0]!.AC_NAME);
      const text = archiveText(file);
      const changed = text.replace(`"AC_NAME":"${name}"`, '"AC_NAME":"TAMPERED"');
      expect(changed).not.toBe(text);
      return packText(changed);
    };
    const without = (mutateRows: (rows: any[]) => any[]): Promise<Buffer> =>
      madeHere({ ...archive.rows, LOGIN_MAST: mutateRows(clone(archive.rows.LOGIN_MAST!)) });
    const cases: Case[] = [
      {
        name: 'the typed company code is not the company',
        status: 400,
        code: 'confirmation-mismatch',
        body: (file) => restoreBody(file, { coCode: '02' }),
      },
      {
        name: 'the reason is too short',
        status: 400,
        code: 'reason-required',
        body: (file) => restoreBody(file, { reason: 'too short' }),
      },
      {
        name: 'the password is blank',
        status: 403,
        code: 'reauthentication-required',
        body: (file) => restoreBody(file, { password: '' }),
      },
      {
        name: 'the password is wrong',
        status: 403,
        code: 'reauthentication-failed',
        body: (file) => restoreBody(file, { password: 'not-my-password' }),
      },
      {
        name: 'the signed-in user is not an administrator',
        status: 403,
        cookie: () => clerkCookie,
        body: (file) => restoreBody(file, { password: CLERK_PW }),
      },
      {
        name: 'the archive was changed after it was sealed',
        status: 400,
        body: (file) => restoreBody(tampered(file)),
      },
      {
        name: 'the archive has no login for the operator (they could not sign in afterwards)',
        status: 409,
        code: 'operator-not-in-backup',
        body: async () =>
          restoreBody(await without((rows) => rows.filter((row) => row.LOGIN_NAME !== ADMIN))),
      },
      {
        name: 'the archive has the operator login switched off',
        status: 409,
        code: 'operator-not-in-backup',
        body: async () =>
          restoreBody(
            await without((rows) =>
              rows.map((row) => (row.LOGIN_NAME === ADMIN ? { ...row, LOGIN_ACTIVE: 'N' } : row)),
            ),
          ),
      },
      {
        name: 'the archive has the operator login without administrator rights',
        status: 409,
        code: 'operator-not-in-backup',
        body: async () =>
          restoreBody(
            await without((rows) =>
              rows.map((row) => (row.LOGIN_NAME === ADMIN ? { ...row, LOGIN_CATG: 'USER' } : row)),
            ),
          ),
      },
    ];
    it.each(cases)(
      '$name',
      async (entry) => {
        await mutate();
        const before = await liveChecksums();
        const hashBefore = await scalar<string>(
          `SELECT "LOGIN_PWD" v FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
          TENANT,
          ADMIN,
        );
        const response = await post(
          entry.url ?? '/backup/restore',
          entry.cookie?.() ?? adminCookie,
          await entry.body(backupFile),
        );
        expect(response.statusCode, response.body).toBe(entry.status);
        if (entry.code) expect(response.json().code).toBe(entry.code);
        expect(await liveChecksums()).toEqual(before);
        expect(
          await scalar<string>(
            `SELECT "LOGIN_PWD" v FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
            TENANT,
            ADMIN,
          ),
        ).toBe(hashBefore);
        expect(await ledgerRuns()).toBe(0);
        expect(await archivedRows()).toBe(0);
      },
      240_000,
    );

    it('a non-administrator gets the desktop Print-right refusal on the preview too (UT_BKP.cs:1258-1261)', async () => {
      const response = await post('/backup/restore/preview', clerkCookie, {
        uploadId: await send(backupFile),
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({
        error: 'forbidden',
        message: 'You Have No Print Rights.....',
      });
    });

    it('an archive of another company, or of another tenant, is refused by the preview and the restore', async () => {
      const second = documentBytes(await backupCompany(runtime, TENANT, CO2));
      for (const url of ['/backup/restore/preview', '/backup/restore']) {
        const response = await post(
          url,
          adminCookie,
          url.endsWith('preview') ? { uploadId: await send(second) } : await restoreBody(second),
        );
        expect(response.statusCode, `${url} ${response.body}`).toBe(400);
        expect(response.json().message).toMatch(/authenticated company/i);
      }
      const other = documentBytes(await backupCompany(runtime, OTHER_TENANT, CO));
      const response = await post('/backup/restore', adminCookie, await restoreBody(other));
      expect(response.statusCode).toBe(400);
      expect(response.json().message).toMatch(/authenticated tenant/i);
      expect(await ledgerRuns()).toBe(0);
    }, 240_000);

    it('a database refusal part-way through rolls back the rows, the archive copy and the ledger row, and tells the caller nothing about the database', async () => {
      await mutate();
      const before = await liveChecksums();
      const companyTwo = await backupCompany(runtime, TENANT, CO2);
      // A sealed, valid archive whose first account takes the row id of the other company's account: the insert
      // fails on the primary key after every row of the company has already been deleted and archived.
      const conflicting = clone(archive.rows);
      conflicting.AC_MAST![0]!.row_id = clone(companyTwo.tables.AC_MAST!.rows[0]!.row_id!);
      const sealed = await madeHere(conflicting);
      const response = await post('/backup/restore', adminCookie, await restoreBody(sealed));
      expect(response.statusCode, response.body).toBe(422);
      const body = response.json();
      // Typed and opaque: a code, a plain sentence and the request id to quote; no constraint, table or value.
      expect(body).toMatchObject({ error: 'backup-restore-failed', code: 'restore-failed' });
      expect(body.correlationId).toBe(response.headers['x-request-id']);
      expect(response.body).not.toMatch(
        /duplicate|violates|constraint|unique|row_id|AC_MAST|Raw query|ERROR:/i,
      );
      expect(await liveChecksums()).toEqual(before);
      expect(await ledgerRuns()).toBe(0);
      expect(await archivedRows()).toBe(0);
    }, 240_000);

    it('refuses a changed archive whose checksums were recomputed, because this server never made it', async () => {
      await mutate();
      const before = await liveChecksums();
      const forged = clone(archive.rows);
      forged.AC_MAST![0]!.AC_NAME = 'FORGED NAME';
      const sealed = sealArchive({ header: archive.header, rows: forged });
      // Valid on its face: every row, table and document checksum agrees. Nothing but the ledger can tell.
      expect(independentChecksum(sealed.file)).toBe(sealed.checksum);
      expect(sealed.checksum).not.toBe(archive.footer.checksum);
      for (const url of ['/backup/restore/preview', '/backup/restore']) {
        const response = await post(
          url,
          adminCookie,
          url.endsWith('preview')
            ? { uploadId: await send(sealed.file) }
            : await restoreBody(sealed.file),
        );
        expect(response.statusCode, `${url} ${response.body}`).toBe(400);
        expect(response.json()).toMatchObject({
          error: 'backup-restore',
          code: 'backup-not-recorded',
        });
      }
      expect(await liveChecksums()).toEqual(before);
      expect(
        await scalar<number>(
          `SELECT count(*)::int v FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_NAME"='FORGED NAME'`,
          TENANT,
        ),
      ).toBe(0);
      expect(await ledgerRuns()).toBe(0);
      expect(await archivedRows()).toBe(0);
    }, 240_000);

    it.each(['/backup/restore/preview', '/backup/restore'])(
      '%s refuses a field it does not know instead of dropping it',
      async (url) => {
        const payload = url.endsWith('preview')
          ? { uploadId: await send(backupFile), bypass: true }
          : { ...(await restoreBody(backupFile, { password: ADMIN_PW })), bypass: true };
        const response = await post(url, adminCookie, payload);
        expect(response.statusCode, response.body).toBe(400);
        expect(response.json().error).toBe('invalid-request');
        expect(await ledgerRuns()).toBe(0);
      },
      240_000,
    );
  });

  describe('the file is sent once, in parts, and belongs to the session that sends it (B275)', () => {
    const preview = (uploadId: string, cookie = adminCookie) =>
      post('/backup/restore/preview', cookie, { uploadId });
    const begin = async (size: number, cookie = adminCookie) =>
      (await post('/backup/restore/uploads', cookie, { size })).json().uploadId as string;

    it('hands out a file whose checksum anyone can compute, and records exactly that one', async () => {
      expect(independentChecksum(backupFile)).toBe(archive.footer.checksum);
      const last = await app.inject({
        method: 'GET',
        url: '/backup/last',
        headers: { cookie: adminCookie },
      });
      expect(last.json().last).toMatchObject({
        checksum: archive.footer.checksum,
        operator: ADMIN,
      });
      // The rows of the file are the rows of the company, compared through the v2 document.
      expect(rowChecksums(archive.rows)).toEqual(await liveChecksums());
    }, 120_000);

    it('one upload serves the check, a refused restore and the restore, and is then gone', async () => {
      await mutate();
      const uploadId = await send(backupFile);
      expect((await preview(uploadId)).statusCode).toBe(200);
      const answers = { uploadId, coCode: CO, reason: REASON };
      const wrong = await post('/backup/restore', adminCookie, { ...answers, password: 'wrong' });
      expect(wrong.statusCode, wrong.body).toBe(403);
      const right = await post('/backup/restore', adminCookie, {
        ...answers,
        password: ADMIN_PW_NEW,
      });
      expect(right.statusCode, right.body).toBe(200);
      expect(await liveChecksums()).toEqual(rowChecksums(archive.rows));
      const again = await preview(uploadId);
      expect(again.statusCode).toBe(404);
      expect(again.json().code).toBe('upload-not-found');
    }, 240_000);

    it('takes a part that comes twice once, and refuses a missing, changed or surplus part', async () => {
      const size = backupFile.length;
      const half = Math.floor(size / 2);
      const uploadId = await begin(size);
      const first = backupFile.subarray(0, half);
      expect((await sendPart(app, adminCookie, uploadId, 0, first)).json()).toEqual({
        received: half,
      });
      // The answer was lost and the browser sends it again.
      expect((await sendPart(app, adminCookie, uploadId, 0, first)).json()).toEqual({
        received: half,
      });
      const refused: Array<[number, Buffer]> = [
        [half + 1, backupFile.subarray(half + 1)], // a gap
        [0, Buffer.alloc(half, 1)], // the same place, other bytes
        [half, Buffer.concat([backupFile.subarray(half), Buffer.from('x')])], // more than was announced
      ];
      for (const [offset, part] of refused) {
        const response = await sendPart(app, adminCookie, uploadId, offset, part);
        expect(response.statusCode, response.body).toBe(409);
        expect(response.json().code).toBe('upload-part');
      }
      // Not complete yet: neither the check nor the restore takes it.
      const early = await preview(uploadId);
      expect(early.statusCode).toBe(409);
      expect(early.json().code).toBe('upload-incomplete');
      expect(
        (await sendPart(app, adminCookie, uploadId, half, backupFile.subarray(half))).statusCode,
      ).toBe(200);
      expect((await preview(uploadId)).statusCode).toBe(200);
    }, 120_000);

    it('is not there for another session, even of the same administrator, and only for administrators', async () => {
      const uploadId = await send(backupFile);
      const other = (await login(ADMIN, ADMIN_PW)).cookie;
      expect((await preview(uploadId, other)).statusCode).toBe(404);
      expect((await sendPart(app, other, uploadId, 0, Buffer.from('x'))).statusCode).toBe(404);
      const restore = await post('/backup/restore', other, {
        uploadId,
        coCode: CO,
        password: ADMIN_PW,
        reason: REASON,
      });
      expect(restore.statusCode).toBe(404);
      for (const [method, url] of [
        ['POST', '/backup/restore/uploads'],
        ['PUT', `/backup/restore/uploads/${uploadId}?offset=0`],
        ['GET', `/backup/restore/uploads/${uploadId}`],
        ['DELETE', `/backup/restore/uploads/${uploadId}`],
      ] as const) {
        const response = await app.inject({ method, url, headers: { cookie: clerkCookie } });
        expect(response.statusCode, `${method} ${url}`).toBe(403);
        expect(response.json().message).toBe('You Have No Print Rights.....');
      }
      expect((await preview(uploadId)).statusCode).toBe(200);
      const cancelled = await app.inject({
        method: 'DELETE',
        url: `/backup/restore/uploads/${uploadId}`,
        headers: { cookie: adminCookie },
      });
      expect(cancelled.statusCode).toBe(200);
      expect((await preview(uploadId)).statusCode).toBe(404);
    }, 120_000);

    it('refuses a file that was cut off, wherever it was cut', async () => {
      await mutate();
      const before = await liveChecksums();
      const text = archiveText(backupFile);
      const lastLine = text.lastIndexOf('\n', text.length - 2) + 1;
      const cuts: Record<string, Buffer> = {
        'the packed file': backupFile.subarray(0, backupFile.length - 40),
        'only the last line': packText(text.slice(0, lastLine)),
        'inside a line': packText(text.slice(0, lastLine - 20)),
      };
      for (const [name, file] of Object.entries(cuts))
        for (const url of ['/backup/restore/preview', '/backup/restore']) {
          const response = await post(
            url,
            adminCookie,
            url.endsWith('preview') ? { uploadId: await send(file) } : await restoreBody(file),
          );
          expect(response.statusCode, `${name} ${response.body}`).toBe(400);
          expect(response.json().message, name).toMatch(/is not complete: its end is missing/);
        }
      expect(await liveChecksums()).toEqual(before);
      expect(await ledgerRuns()).toBe(0);
    }, 240_000);

    it('reads the file again at the restore: one that changed on the server after its check is refused', async () => {
      await mutate();
      const root = await mkdtemp(join(tmpdir(), 'dc-b275-'));
      const previous = process.env.TMPDIR;
      process.env.TMPDIR = root;
      const own = await buildApp({ prisma: runtime, secret, secureCookies: false }).finally(() => {
        if (previous === undefined) delete process.env.TMPDIR;
        else process.env.TMPDIR = previous;
      });
      try {
        const before = await liveChecksums();
        const sent = Buffer.from(archiveText(backupFile), 'utf8');
        const uploadId = await uploadFile(own, adminCookie, sent);
        const inject = (url: string, payload: Record<string, unknown>) =>
          own.inject({ method: 'POST', url, headers: { cookie: adminCookie }, payload });
        const checked = await inject('/backup/restore/preview', { uploadId });
        expect(checked.statusCode, checked.body).toBe(200);
        const [folder] = await readdir(root);
        const path = join(root, folder!, uploadId);
        expect((await stat(path)).mode & 0o777).toBe(0o600);
        // The same length, another name, and checksums that agree with it: only the ledger can tell.
        const forged = clone(archive.rows);
        const row = forged.AC_MAST![0]!;
        row.AC_NAME = 'X'.repeat(String(row.AC_NAME).length);
        const { file } = sealArchive({ header: archive.header, rows: forged });
        const changed = Buffer.from(archiveText(file), 'utf8');
        expect(changed.length).toBe(sent.length);
        await writeFile(path, changed);
        const response = await inject('/backup/restore', {
          uploadId,
          coCode: CO,
          password: ADMIN_PW_NEW,
          reason: REASON,
        });
        expect(response.statusCode, response.body).toBe(400);
        expect(response.json().code).toBe('backup-not-recorded');
        expect(await liveChecksums()).toEqual(before);
        expect(await ledgerRuns()).toBe(0);
        await own.close();
        expect(await readdir(root)).toEqual([]);
      } finally {
        await own.close();
        await rm(root, { recursive: true, force: true });
      }
    }, 240_000);

    it('restores a version 2 file, and one the browser has already unpacked', async () => {
      await mutate();
      const now = await backupCompany(runtime, TENANT, CO);
      await recordCompanyBackup(runtime, now, 'made before B275');
      const first = await post('/backup/restore', adminCookie, await restoreBody(backupFile));
      expect(first.statusCode, first.body).toBe(200);
      expect(await liveChecksums()).toEqual(rowChecksums(archive.rows));

      const v2 = documentBytes(now);
      const checked = await preview(await send(v2));
      expect(checked.statusCode, checked.body).toBe(200);
      expect(checked.json().archive).toMatchObject({ checksum: now.checksum });
      const second = await post('/backup/restore', adminCookie, await restoreBody(v2));
      expect(second.statusCode, second.body).toBe(200);
      expect(await liveChecksums()).toEqual(checksums(now));

      const plain = Buffer.from(archiveText(backupFile), 'utf8');
      const third = await post('/backup/restore', adminCookie, await restoreBody(plain));
      expect(third.statusCode, third.body).toBe(200);
      expect(await liveChecksums()).toEqual(rowChecksums(archive.rows));
    }, 300_000);

    it('has a limit for version 2 files only, which are read in memory', async () => {
      // The smallest limit there is, 1 MiB; both files are larger when unpacked.
      process.env.DATACARE_COMPANY_BACKUP_MAX_BYTES = String(1024 * 1024);
      const small = await buildApp({ prisma: runtime, secret, secureCookies: false }).finally(
        () => delete process.env.DATACARE_COMPANY_BACKUP_MAX_BYTES,
      );
      try {
        const v2 = documentBytes(await backupCompany(runtime, TENANT, CO));
        const plain = Buffer.from(archiveText(backupFile), 'utf8');
        expect(Math.min(v2.length, plain.length)).toBeGreaterThan(1024 * 1024);
        const check = async (file: Buffer) =>
          small.inject({
            method: 'POST',
            url: '/backup/restore/preview',
            headers: { cookie: adminCookie },
            payload: { uploadId: await uploadFile(small, adminCookie, file) },
          });
        const refused = await check(v2);
        expect(refused.statusCode, refused.body).toBe(413);
        expect(refused.json()).toMatchObject({
          error: 'backup-too-large',
          limitBytes: 1024 * 1024,
        });
        expect((await check(plain)).statusCode).toBe(200);
        const out = await small.inject({
          method: 'GET',
          url: '/backup',
          headers: { cookie: adminCookie },
        });
        expect(out.statusCode).toBe(200);
      } finally {
        await small.close();
      }
    }, 240_000);
  });

  describe('a download that breaks (B275)', () => {
    const recorded = () =>
      scalar<number>(
        `SELECT count(*)::int v FROM "company_backup_run" WHERE tenant_id=$1 AND co_code=$2`,
        TENANT,
        CO,
      );

    it('records nothing when the browser goes away, ends its transaction, and the next backup works', async () => {
      // More than the buffers on the way hold, and nothing that packs well.
      for (let n = 0; n < 12; n++)
        await owner.$executeRawUnsafe(
          `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE",
             "MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES","MAIN_USER")
           VALUES ($1,$2,'01','TAG',$3,1,'T','image/jpeg',$4,$5,'b275')`,
          TENANT,
          CO,
          `B275-${n}`,
          3_000_000,
          randomBytes(3_000_000),
        );
      const before = await recorded();
      const address = await app.listen({ port: 0, host: '127.0.0.1' });
      const received = await new Promise<number>((resolve, reject) => {
        const request = httpGet(`${address}/backup`, { headers: { cookie: adminCookie } }, (r) => {
          expect(r.statusCode).toBe(200);
          r.once('data', (chunk: Buffer) => {
            request.destroy();
            resolve(chunk.length);
          });
          r.on('error', () => undefined);
        });
        request.on('error', reject);
      });
      expect(received).toBeGreaterThan(0);
      const snapshots = () =>
        scalar<number>(
          `SELECT count(*)::int v FROM pg_stat_activity
            WHERE datname=current_database() AND usename='app_user' AND xact_start IS NOT NULL`,
        );
      await expect.poll(snapshots, { timeout: 20_000 }).toBe(0);
      expect(await recorded()).toBe(before);
      const again = await app.inject({
        method: 'GET',
        url: '/backup',
        headers: { cookie: adminCookie },
      });
      expect(again.statusCode).toBe(200);
      expect(readArchive(again.rawPayload).rows.ENTITY_IMAGE).toHaveLength(12);
      expect(await recorded()).toBe(before + 1);
    }, 240_000);
  });
});
