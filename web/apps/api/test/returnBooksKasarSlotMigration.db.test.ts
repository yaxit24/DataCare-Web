import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { countsOf, diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * G370 / G371 data migration 20270101063060_return_books_kasar_slot, against companies provisioned as the seed stood
 * before it (e05a5fd17: SRT and 346 with slots 1-3 only).
 *
 * The migration gives the web's Sales Return SRT and the Credit Note 346 (MAIN_BOOK SALES RETURNE) slot 4 = KASAR where
 * the book has no slot 4; the row copies the book's slot 1 (name, short name, type, item type, family, direction, reset,
 * data type). A book with a slot 4 of its own, a book of another family under the same code, and every other row stay as
 * they are; a second run adds nothing. Its DML runs through the row-level-security runtime role inside one tenant, as
 * the other backfill migration tests do; the preflight and `row_security=off` are checked separately.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'g370-kasar-slot-mig';
const sql = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20270101063060_return_books_kasar_slot/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const statements: string[] = [];
{
  let current: string[] = [];
  let quoted = false;
  for (const line of sql.split('\n')) {
    if (/^\s*--/.test(line)) continue;
    current.push(line);
    if ((line.match(/\$preflight\$/g) ?? []).length % 2 === 1) quoted = !quoted;
    if (!quoted && /;\s*$/.test(line)) {
      statements.push(current.join('\n').trim().replace(/;\s*$/, ''));
      current = [];
    }
  }
}
const dml = statements.filter((s) => /^(UPDATE|INSERT)/.test(s));

(enabled ? describe : describe.skip)('G370 return books kasar slot migration', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const exec = (text: string, ...params: unknown[]) => owner.$executeRawUnsafe(text, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, TENANT);
  };
  const runScoped = () =>
    withTenant(runtime, TENANT, async (tx: any) => {
      const counts: number[] = [];
      for (const statement of dml) counts.push(Number(await tx.$executeRawUnsafe(statement)));
      return counts;
    });
  const slotsOf = async (coCode: string, coBook: string) =>
    (
      (await owner.$queryRawUnsafe(
        `SELECT "SR_NO"::int s,btrim("AC_CODE") a FROM "BOOK_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=$3 ORDER BY "SR_NO"`,
        TENANT,
        coCode,
        coBook,
      )) as Array<{ s: number; a: string }>
    ).map((row) => `${row.s} ${row.a}`);
  /** A company as the seed made it before G370: SRT and 346 without slot 4. */
  const provisionOldWay = async (coCode: string) => {
    await seedCompany(runtime, TENANT, coCode);
    await exec(
      `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" IN ('SRT','346') AND "SR_NO"=4`,
      TENANT,
      coCode,
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    // 71: the old shop, both books without slot 4; its operator re-pointed SRT's slot 1.
    await provisionOldWay('71');
    await exec(
      `UPDATE "BOOK_DETL" SET "AC_CODE"='SALES',"AC_NAME"='SALES A/C'
        WHERE tenant_id=$1 AND "CO_CODE"='71' AND "CO_BOOK"='SRT' AND "SR_NO"=1`,
      TENANT,
    );
    // 72: SRT has a slot 4 of its own (the operator's account), 346 has none.
    await provisionOldWay('72');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'72','01','OWNKSR','OWN KASAR AVAK','41')`,
      TENANT,
    );
    await exec(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE")
       VALUES ($1,'72','01','SRT',4,'Sales Return','SRT','SALES RETURNE','I','OWNKSR','OWN KASAR AVAK','A')`,
      TENANT,
    );
    // 73: its SRT is a book of another family under the same code; its 346 was retired by the operator (kept, CUR_USE N).
    await provisionOldWay('73');
    await exec(
      `UPDATE "BOOK_DATA" SET "MAIN_BOOK"='JOURNAL' WHERE tenant_id=$1 AND "CO_CODE"='73' AND "CO_BOOK"='SRT'`,
      TENANT,
    );
    await exec(
      `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_CODE"='73' AND "CO_BOOK"='346'`,
      TENANT,
    );
    // 74: provisioned now, with slot 4 already.
    await seedCompany(runtime, TENANT, '74');
  }, 180_000);
  afterAll(async () => {
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('is one guarded transaction: complete tenant visibility, or it refuses to run', async () => {
    expect(statements[0]).toBe('BEGIN');
    expect(statements[statements.length - 1]).toBe('COMMIT');
    expect(statements).toContain('SET LOCAL row_security=off');
    const preflight = statements.find((s) => s.startsWith('DO $preflight$'));
    await expect(runtime.$executeRawUnsafe(preflight!)).rejects.toThrow(
      'return books kasar slot backfill requires a migration role with complete tenant visibility',
    );
    await expect(owner.$executeRawUnsafe(preflight!)).resolves.toBeDefined();
    expect(dml).toHaveLength(1);
  });

  it('adds only the missing slot-4 rows, keeps a slot 4 of its own and every other row, and a second run adds nothing', async () => {
    const before = await snapshotTenant(owner, TENANT);
    // 71 SRT and 346, 72 346, 73 346 (retired, but the book is there).
    expect(await runScoped()).toEqual([4]);
    const diff = diffTenant(before, await snapshotTenant(owner, TENANT));
    expect(diff.removed).toEqual({});
    expect(countsOf(diff.added)).toEqual({ BOOK_DETL: 4 });
    const cols = [
      'CO_CODE',
      'LC_CODE',
      'CO_BOOK',
      'SR_NO',
      'BOOK_NAME',
      'BOOK_SNAME',
      'BOOK_TYPE',
      'ITM_TYPE',
      'MAIN_BOOK',
      'BOOK_INOUT',
      'AC_CODE',
      'AC_NAME',
      'DATA_TYPE',
    ];
    const added = diff.added
      .BOOK_DETL!.map((r) => cols.map((c) => r[c]))
      .sort((a, b) => String(a.slice(0, 3)).localeCompare(String(b.slice(0, 3))));
    const srt = [
      'Sales Return',
      'SRT',
      null,
      null,
      'SALES RETURNE',
      'I',
      'KASAR',
      'KASAR / WRITE-OFF',
      'A',
    ];
    const crn = [
      'Credit Note',
      'CRNOT',
      'T',
      'A',
      'SALES RETURNE',
      'I',
      'KASAR',
      'KASAR / WRITE-OFF',
      'A',
    ];
    expect(added).toEqual([
      ['71', '01', '346', 4, ...crn],
      ['71', '01', 'SRT', 4, ...srt],
      ['72', '01', '346', 4, ...crn],
      ['73', '01', '346', 4, ...crn],
    ]);
    expect(await slotsOf('71', 'SRT')).toEqual(['1 SALES', '2 CASH', '3 ROUNDOFF', '4 KASAR']);
    expect(await slotsOf('72', 'SRT')).toEqual(['1 00003', '2 CASH', '3 ROUNDOFF', '4 OWNKSR']);
    expect(await slotsOf('73', 'SRT')).toEqual(['1 00003', '2 CASH', '3 ROUNDOFF']);
    expect(await slotsOf('74', 'SRT')).toEqual(['1 00003', '2 CASH', '3 ROUNDOFF', '4 KASAR']);
    // The rows the migration wrote are the rows a company provisioned now has.
    const settled = await snapshotTenant(owner, TENANT);
    const columnsOf = async (co: string) =>
      (await owner.$queryRawUnsafe(
        `SELECT "CO_BOOK" b,"BOOK_NAME","BOOK_SNAME","BOOK_TYPE","ITM_TYPE","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE"
             FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" IN ('SRT','346') AND "SR_NO"=4 ORDER BY 1`,
        TENANT,
        co,
      )) as unknown[];
    expect(await columnsOf('71')).toEqual(await columnsOf('74'));

    expect(await runScoped()).toEqual([0]);
    expect(diffTenant(settled, await snapshotTenant(owner, TENANT))).toEqual({
      added: {},
      removed: {},
    });
  });
});
