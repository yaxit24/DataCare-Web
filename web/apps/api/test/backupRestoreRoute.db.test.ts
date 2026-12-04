import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import {
  assertCompanyBackupIntegrity,
  backupCompany,
  recordCompanyBackup,
  resealCompanyBackupDocument,
  restoreSecretPlan,
  type CompanyBackup,
} from '../src/modules/ops/backup.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B12 (WP-C3): Company → Data Backup, Restore. The desktop UT_BKP keeps a Restore button that is never shown
 * (UT_BKP.cs:859) and whose handler checks the Print right, then a chosen file, then runs `RESTORE DATABASE` of the
 * company database from it (UT_BKP.cs:1253-1273). The web restores the JSON archive that Backup Data downloads.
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
  let archive: CompanyBackup;
  let adminHashAtBackup = '';
  let archiveBytes = 0;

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
  const restoreBody = (doc: unknown, extra: Record<string, unknown> = {}) => ({
    doc,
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
  const madeHere = async (document: CompanyBackup): Promise<CompanyBackup> => {
    assertCompanyBackupIntegrity(document);
    await recordCompanyBackup(runtime, document, 'wp-c3-test');
    return document;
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
    archive = response.json() as CompanyBackup;
    archiveBytes = Buffer.byteLength(response.body, 'utf8');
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
    const plan = restoreSecretPlan(archive.manifest.tables);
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
    const response = await post('/backup/restore/preview', adminCookie, { doc: archive });
    expect(response.statusCode, response.body).toBe(200);
    const preview = response.json();
    expect(preview.archive).toMatchObject({
      company: CO,
      companyName: 'Restore Company',
      checksum: archive.checksum,
      generatedAt: archive.generatedAt,
      rows: archive.totals.rows,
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

    const response = await post('/backup/restore', adminCookie, restoreBody(archive));
    expect(response.statusCode, response.body).toBe(200);
    const result = response.json();
    expect(result).toMatchObject({ company: CO, restored: archive.totals.rows });
    expect(result.cleared).toBeGreaterThan(0);
    expect(result.archived).toBe(result.cleared);
    // The restored rows that took a live secret back: both passwords, the mail key and the ASP password.
    expect(result.keptSecrets).toBe(4);

    // Every company table equals the archive again; the other company and tenant did not move.
    expect(await liveChecksums()).toEqual(checksums(archive));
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
      restoreBody(archive, { password: ADMIN_PW }),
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
    const expected = checksums(archive);
    delete live.LOGIN_MAST;
    delete expected.LOGIN_MAST;
    expect(live).toEqual(expected);
  }, 240_000);

  it('records who restored what and why, and keeps every replaced row in the protected archive', async () => {
    await mutate();
    const response = await post('/backup/restore', adminCookie, restoreBody(archive));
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
    const response = await post('/backup/restore', adminCookie, restoreBody(archive));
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
    const again = await post('/backup/restore', adminCookie, restoreBody(archive));
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json().tenantConfig.loaded).toEqual({});
    expect(await liveChecksums()).toEqual(checksums(archive));
    expect(await ledgerRuns()).toBe(2);
  }, 240_000);

  describe('refuses without changing anything', () => {
    type Case = {
      name: string;
      status: number;
      code?: string;
      body: (stale: CompanyBackup) => Record<string, unknown> | Promise<Record<string, unknown>>;
      cookie?: () => string;
      url?: string;
    };
    const tampered = (document: CompanyBackup): CompanyBackup => {
      const copy = clone(document);
      copy.tables.AC_MAST!.rows[0]!.AC_NAME = 'TAMPERED';
      return copy;
    };
    const without = (
      document: CompanyBackup,
      mutateRows: (rows: any[]) => any[],
    ): Promise<CompanyBackup> => {
      const copy = clone(document);
      copy.tables.LOGIN_MAST!.rows = mutateRows(copy.tables.LOGIN_MAST!.rows);
      return madeHere(resealCompanyBackupDocument(copy));
    };
    const cases: Case[] = [
      {
        name: 'the typed company code is not the company',
        status: 400,
        code: 'confirmation-mismatch',
        body: (doc) => restoreBody(doc, { coCode: '02' }),
      },
      {
        name: 'the reason is too short',
        status: 400,
        code: 'reason-required',
        body: (doc) => restoreBody(doc, { reason: 'too short' }),
      },
      {
        name: 'the password is blank',
        status: 403,
        code: 'reauthentication-required',
        body: (doc) => restoreBody(doc, { password: '' }),
      },
      {
        name: 'the password is wrong',
        status: 403,
        code: 'reauthentication-failed',
        body: (doc) => restoreBody(doc, { password: 'not-my-password' }),
      },
      {
        name: 'the signed-in user is not an administrator',
        status: 403,
        cookie: () => clerkCookie,
        body: (doc) => restoreBody(doc, { password: CLERK_PW }),
      },
      {
        name: 'the archive was changed after it was sealed',
        status: 400,
        body: (doc) => restoreBody(tampered(doc)),
      },
      {
        name: 'the archive has no login for the operator (they could not sign in afterwards)',
        status: 409,
        code: 'operator-not-in-backup',
        body: async (doc) =>
          restoreBody(await without(doc, (rows) => rows.filter((row) => row.LOGIN_NAME !== ADMIN))),
      },
      {
        name: 'the archive has the operator login switched off',
        status: 409,
        code: 'operator-not-in-backup',
        body: async (doc) =>
          restoreBody(
            await without(doc, (rows) =>
              rows.map((row) => (row.LOGIN_NAME === ADMIN ? { ...row, LOGIN_ACTIVE: 'N' } : row)),
            ),
          ),
      },
      {
        name: 'the archive has the operator login without administrator rights',
        status: 409,
        code: 'operator-not-in-backup',
        body: async (doc) =>
          restoreBody(
            await without(doc, (rows) =>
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
          await entry.body(archive),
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
      const response = await post('/backup/restore/preview', clerkCookie, { doc: archive });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({
        error: 'forbidden',
        message: 'You Have No Print Rights.....',
      });
    });

    it('an archive of another company, or of another tenant, is refused by the preview and the restore', async () => {
      const second = await backupCompany(runtime, TENANT, CO2);
      for (const url of ['/backup/restore/preview', '/backup/restore']) {
        const response = await post(
          url,
          adminCookie,
          url.endsWith('preview') ? { doc: second } : restoreBody(second),
        );
        expect(response.statusCode, `${url} ${response.body}`).toBe(400);
        expect(response.json().message).toMatch(/authenticated company/i);
      }
      const other = await backupCompany(runtime, OTHER_TENANT, CO);
      const response = await post('/backup/restore', adminCookie, restoreBody(other));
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
      const conflicting = clone(archive);
      conflicting.tables.AC_MAST!.rows[0]!.row_id = clone(
        companyTwo.tables.AC_MAST!.rows[0]!.row_id!,
      );
      const sealed = await madeHere(resealCompanyBackupDocument(conflicting));
      const response = await post('/backup/restore', adminCookie, restoreBody(sealed));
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
      const forged = clone(archive);
      forged.tables.AC_MAST!.rows[0]!.AC_NAME = 'FORGED NAME';
      const sealed = resealCompanyBackupDocument(forged);
      // Valid on its face: every row, table and document checksum agrees. Nothing but the ledger can tell.
      expect(() => assertCompanyBackupIntegrity(sealed)).not.toThrow();
      expect(sealed.checksum).not.toBe(archive.checksum);
      for (const url of ['/backup/restore/preview', '/backup/restore']) {
        const response = await post(
          url,
          adminCookie,
          url.endsWith('preview') ? { doc: sealed } : restoreBody(sealed),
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
          ? { doc: archive, bypass: true }
          : { ...restoreBody(archive, { password: ADMIN_PW }), bypass: true };
        const response = await post(url, adminCookie, payload);
        expect(response.statusCode, response.body).toBe(400);
        expect(response.json().error).toBe('invalid-request');
        expect(await ledgerRuns()).toBe(0);
      },
      240_000,
    );
  });

  describe('the size limit is one limit, for the download and for the restore', () => {
    const appWithLimit = async (bytes: number): Promise<FastifyInstance> => {
      // The limit is read once, when the app is built.
      process.env.DATACARE_COMPANY_BACKUP_MAX_BYTES = String(bytes);
      try {
        return await buildApp({ prisma: runtime, secret, secureCookies: false });
      } finally {
        delete process.env.DATACARE_COMPANY_BACKUP_MAX_BYTES;
      }
    };
    const backupRuns = () =>
      scalar<number>(
        `SELECT count(*)::int v FROM "company_backup_run" WHERE tenant_id=$1 AND co_code=$2`,
        TENANT,
        CO,
      );

    it('hands out a file of exactly the limit, and restores it; one byte more is refused and nothing is recorded', async () => {
      expect(archiveBytes).toBeGreaterThan(1024 * 1024); // the limit's own minimum
      const exact = await appWithLimit(archiveBytes);
      const tooSmall = await appWithLimit(archiveBytes - 1);
      try {
        const recorded = await backupRuns();
        const out = await exact.inject({
          method: 'GET',
          url: '/backup',
          headers: { cookie: adminCookie },
        });
        expect(out.statusCode, out.body.slice(0, 200)).toBe(200);
        expect(Buffer.byteLength(out.body, 'utf8')).toBe(archiveBytes);
        expect(await backupRuns()).toBe(recorded + 1);
        const handedOut = out.json() as CompanyBackup;
        // What the download hands out at the limit, the restore accepts at the same limit.
        const back = await exact.inject({
          method: 'POST',
          url: '/backup/restore',
          headers: { cookie: adminCookie },
          payload: restoreBody(handedOut, { password: ADMIN_PW }) as never,
        });
        expect(back.statusCode, back.body.slice(0, 300)).toBe(200);

        const refused = await tooSmall.inject({
          method: 'GET',
          url: '/backup',
          headers: { cookie: adminCookie },
        });
        expect(refused.statusCode, refused.body.slice(0, 200)).toBe(413);
        expect(refused.json()).toMatchObject({
          error: 'backup-too-large',
          limitBytes: archiveBytes - 1,
        });
        expect(await backupRuns()).toBe(recorded + 1);
      } finally {
        await exact.close();
        await tooSmall.close();
      }
    }, 240_000);

    it('turns a restore larger than the limit away with 413 before reading it, and writes nothing', async () => {
      // The smallest limit there is, 1 MiB; a request has 64 KiB of room around the archive for the company code,
      // the password, the reason and the JSON that carries them. The archive is larger than both together.
      const smallest = 1024 * 1024;
      expect(archiveBytes).toBeGreaterThan(smallest + 64 * 1024);
      const small = await appWithLimit(smallest);
      try {
        await mutate();
        const before = await liveChecksums();
        for (const [url, payload] of [
          ['/backup/restore/preview', { doc: archive }],
          ['/backup/restore', restoreBody(archive)],
        ] as const) {
          const response = await small.inject({
            method: 'POST',
            url,
            headers: { cookie: adminCookie },
            payload: payload as never,
          });
          expect(response.statusCode, `${url} ${response.body.slice(0, 200)}`).toBe(413);
        }
        expect(await liveChecksums()).toEqual(before);
        expect(await ledgerRuns()).toBe(0);
        expect(await archivedRows()).toBe(0);
      } finally {
        await small.close();
      }
    }, 240_000);
  });
});
