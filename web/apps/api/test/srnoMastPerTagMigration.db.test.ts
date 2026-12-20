import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { nextTagNoTx, type VoucherScope } from '../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B235 migration 20261220110000_srno_mast_per_tag_rows: SRNO_MAST keeps the web's tag-serial counter (the row with a
 * blank TAG_NO, unique per tenant, company and location) and takes the desktop's per-tag rows beside it (NextDm
 * TR_PURC.cs:13052-13055, TR_TAG_OPBL.cs:10941-10953).
 *
 * The migration statements are run, as written, against a scratch schema holding a copy of SRNO_MAST with the OLD full
 * unique index, so the shared test database's own index is never dropped. The working database must already carry the
 * new partial index (the chain was applied to it).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'b235-srno-mast-mig';
const SCRATCH = 'b235_srno_mast_scratch';
const migration = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261220110000_srno_mast_per_tag_rows/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
/** The statements between BEGIN and COMMIT, dollar-quoted DO blocks kept whole. */
const statements: string[] = (() => {
  const out: string[] = [];
  let current: string[] = [];
  let quoted = false;
  for (const line of migration.split('\n')) {
    if (!quoted && /^\s*--/.test(line)) continue;
    current.push(line);
    if ((line.match(/\$[a-z]+\$/g) ?? []).length % 2 === 1) quoted = !quoted;
    if (!quoted && /;\s*$/.test(line)) {
      out.push(current.join('\n').trim().replace(/;\s*$/, ''));
      current = [];
    }
  }
  return out.filter((s) => s && !/^(BEGIN|COMMIT)$/i.test(s));
})();

(enabled ? describe : describe.skip)('B235 SRNO_MAST per-tag rows migration', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const scope = { tenantId: TENANT, coCode: '01', lcCode: '01' } as VoucherScope;
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, TENANT, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, TENANT);
    });
  };
  const serials = () =>
    owner.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT "LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE" FROM "SRNO_MAST"
        WHERE tenant_id=$1 ORDER BY "LC_CODE", coalesce("TAG_NO",''), "TAG_SRNO"`,
      TENANT,
    );
  const runScratch = () =>
    owner.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO ${SCRATCH}`);
      for (const statement of statements) await tx.$executeRawUnsafe(statement);
    });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
  });
  afterAll(async () => {
    if (owner) {
      await owner.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCRATCH} CASCADE`);
      await wipe();
    }
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('splits into the role check, row security off, the counter fix, the index swap and the tag index', () => {
    expect(statements).toHaveLength(6);
    expect(statements[0]).toContain('rolsuper OR rolbypassrls');
    expect(statements[1]).toBe('SET LOCAL row_security=off');
    expect(statements[3]).toBe('DROP INDEX IF EXISTS "uq_srno_mast_tenant_company_location"');
  });

  it('the applied chain keeps one counter index, partial on a blank TAG_NO, and no full one', async () => {
    const indexes = await owner.$queryRawUnsafe<Array<{ indexname: string; indexdef: string }>>(
      `SELECT indexname, indexdef FROM pg_indexes
        WHERE schemaname='public' AND tablename='SRNO_MAST' AND indexname LIKE '%srno_mast%' ORDER BY indexname`,
    );
    expect(indexes.map((i) => i.indexname)).toEqual(['idx_srno_mast_tag', 'uq_srno_mast_counter']);
    const counter = indexes.find((i) => i.indexname === 'uq_srno_mast_counter')!.indexdef;
    expect(counter).toContain('CREATE UNIQUE INDEX');
    expect(counter).toContain('(tenant_id, "CO_CODE", "LC_CODE")');
    expect(counter).toContain(
      `WHERE ((COALESCE("TAG_NO", ''::character varying))::text = ''::text)`,
    );
  });

  it('an existing company: the old index goes, the counter keeps its serial, tag rows fit beside it; a second run changes nothing', async () => {
    await owner.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCRATCH} CASCADE`);
    await owner.$executeRawUnsafe(`CREATE SCHEMA ${SCRATCH}`);
    await owner.$executeRawUnsafe(
      `CREATE TABLE ${SCRATCH}."SRNO_MAST" (LIKE public."SRNO_MAST" INCLUDING DEFAULTS)`,
    );
    // The schema before B235 (20260715040000_transaction_integrity).
    await owner.$executeRawUnsafe(
      `CREATE UNIQUE INDEX "uq_srno_mast_tenant_company_location"
         ON ${SCRATCH}."SRNO_MAST" (tenant_id, "CO_CODE", "LC_CODE")`,
    );
    // Location 01: the seeded counter (TAG_NO NULL) at serial 57. Location 02: a lone counter that carries a TAG_NO.
    await owner.$executeRawUnsafe(
      `INSERT INTO ${SCRATCH}."SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
       VALUES ($1,'01','01','57','0',NULL,NULL),($1,'01','02','9','0','ABC1234','ABCDE')`,
      TENANT,
    );
    const scratch = () =>
      owner.$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT "LC_CODE","TAG_SRNO","TAG_NO" FROM ${SCRATCH}."SRNO_MAST"
          WHERE tenant_id=$1 ORDER BY "LC_CODE", coalesce("TAG_NO",'')`,
        TENANT,
      );
    await runScratch();
    expect(await scratch()).toEqual([
      { LC_CODE: '01', TAG_SRNO: '57', TAG_NO: null },
      { LC_CODE: '02', TAG_SRNO: '9', TAG_NO: '' },
    ]);
    const names = await owner.$queryRawUnsafe<Array<{ indexname: string }>>(
      `SELECT indexname FROM pg_indexes WHERE schemaname=$1 ORDER BY indexname`,
      SCRATCH,
    );
    expect(names.map((n) => n.indexname)).toEqual(['idx_srno_mast_tag', 'uq_srno_mast_counter']);
    // Per-tag rows now fit beside the counter.
    await owner.$executeRawUnsafe(
      `INSERT INTO ${SCRATCH}."SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
       VALUES ($1,'01','01','000058','58','ORG100001','ORG'),($1,'01','01','000059','59','ORG100002','ORG')`,
      TENANT,
    );
    // A second counter-shaped row for a location is still refused, blank or NULL.
    for (const tagNo of ["''", 'NULL'])
      await expect(
        owner.$executeRawUnsafe(
          `INSERT INTO ${SCRATCH}."SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO")
           VALUES ($1,'01','01','1','0',${tagNo})`,
          TENANT,
        ),
      ).rejects.toThrow(/uq_srno_mast_counter|unique/i);
    // Idempotent: the counter fix runs only while the old full index exists, so the tag rows keep their TAG_NO.
    await runScratch();
    expect(await scratch()).toEqual([
      { LC_CODE: '01', TAG_SRNO: '57', TAG_NO: null },
      { LC_CODE: '01', TAG_SRNO: '000058', TAG_NO: 'ORG100001' },
      { LC_CODE: '01', TAG_SRNO: '000059', TAG_NO: 'ORG100002' },
      { LC_CODE: '02', TAG_SRNO: '9', TAG_NO: '' },
    ]);
  });

  it('numbering and provisioning read only the counter row; the tag rows are never advanced', async () => {
    await seedCompany(runtime, TENANT, '01', { lcCode: '01' });
    await owner.$executeRawUnsafe(
      `UPDATE "SRNO_MAST" SET "TAG_SRNO"='57' WHERE tenant_id=$1 AND coalesce("TAG_NO",'')=''`,
      TENANT,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
       VALUES ($1,'01','01','000900','900','ORG100009','ORG')`,
      TENANT,
    );
    const next = await withTenant(runtime, TENANT, (tx: any) => nextTagNoTx(tx, scope));
    expect(next.srno).toBe(58);
    expect(await serials()).toEqual([
      { LC_CODE: '01', TAG_SRNO: '58', VCH_SRNO: '0', TAG_NO: null, IT_CODE: null },
      { LC_CODE: '01', TAG_SRNO: '000900', VCH_SRNO: '900', TAG_NO: 'ORG100009', IT_CODE: 'ORG' },
    ]);
    // Provisioning again finds the counter and adds none.
    await seedCompany(runtime, TENANT, '01', { lcCode: '01' });
    expect(await serials()).toHaveLength(2);
    // A location holding only tag rows has no counter: provisioning seeds one, and the first allocation numbers 1.
    await owner.$executeRawUnsafe(
      `DELETE FROM "SRNO_MAST" WHERE tenant_id=$1 AND coalesce("TAG_NO",'')=''`,
      TENANT,
    );
    await seedCompany(runtime, TENANT, '01', { lcCode: '01' });
    expect((await serials()).map((r) => [r.TAG_SRNO, r.TAG_NO])).toEqual([
      ['0', null],
      ['000900', 'ORG100009'],
    ]);
    expect((await withTenant(runtime, TENANT, (tx: any) => nextTagNoTx(tx, scope))).srno).toBe(1);
  });
});
