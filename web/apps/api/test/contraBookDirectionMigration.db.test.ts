import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { postContra } from '../src/modules/finance/contra.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * CON-066, migration 20261222110000_contra_book_outward, run against a company provisioned the OLD way (CON inward).
 *
 * Contra_Ledr (Ac_Ledr.cs:842, :844) posts AC_DATA only for BOOK_INOUT 'O'. The installer's contra book in use, 017
 * Contra Entry, is 'O' (desktop-template/BOOK_DATA.json); CON was seeded 'I' as the unused 214. The migration must leave
 * every imported book's direction alone, give the saved CON vouchers exactly the legs a save on an outward book writes
 * (compared with the same vouchers entered in a second company whose book is outward), and change nothing on a second run.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'contra-direction-mig';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const sql = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261222110000_contra_book_outward/migration.sql',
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

(enabled ? describe : describe.skip)('CON-066 contra book direction migration', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const exec = (text: string, ...params: unknown[]) => owner.$executeRawUnsafe(text, ...params);
  const query = <T = Array<Record<string, any>>>(text: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(text, ...params) as Promise<T>;
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const run = () =>
    withTenant(runtime, tenantId, async (tx: any) => {
      const counts: number[] = [];
      for (const statement of dml) counts.push(Number(await tx.$executeRawUnsafe(statement)));
      return counts;
    });
  const directions = () =>
    query(
      `SELECT "CO_CODE" co,"CO_BOOK" book,"BOOK_INOUT" inout FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "MAIN_BOOK"='CONTRA' ORDER BY 1,2`,
      tenantId,
    );
  /** Every ledger column of a company's contra vouchers but the surrogate id and the company in the key. */
  const legsOf = async (coCode: string) =>
    (
      await query(
        `SELECT to_jsonb(a) - 'row_id' - 'CO_CODE' j FROM "AC_DATA" a WHERE tenant_id=$1 AND "CO_CODE"=$2
          ORDER BY "LEDR_KEY"`,
        tenantId,
        coCode,
      )
    ).map(({ j }) => ({ ...j, LEDR_KEY: String(j.LEDR_KEY).slice(2) }));
  const enter = async (coCode: string) => {
    const scope = { tenantId, coCode, lcCode: '01', coYear: YEAR, coBook: 'CON' };
    const save = (lines: any[]) =>
      postContra(runtime, {
        scope,
        lines,
        vchDate: DAY,
        vchTime: '11:22:33',
        mainUser: 'MIGR',
      });
    await save([
      { crdr: 'DR', acCode: 'BANK', amount: 5000, itDesc: 'DEPOSIT' },
      { crdr: 'CR', acCode: 'CASH', amount: 5000 },
    ]);
    await save([
      { crdr: 'CR', acCode: 'CASH', amount: 1250.75 },
      { crdr: 'DR', acCode: 'BANK', amount: 1000.5, itDesc: 'TO BANK' },
      { crdr: 'DR', acCode: 'KASAR', amount: 250.25 },
    ]);
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    for (const coCode of ['01', '02']) await seedCompany(runtime, tenantId, coCode);
    // Company 01: provisioned the old way, with an imported inward contra book beside it.
    await exec(
      `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='I' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='CON'`,
      tenantId,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE")
       VALUES ($1,'01','01','214','Contra Entry 1','JV1','CONTRA','I','Y')`,
      tenantId,
    );
    await enter('01');
    await enter('02');
    const imported = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR, coBook: '214' };
    await postContra(runtime, {
      scope: imported,
      lines: [
        { crdr: 'DR', acCode: 'BANK', amount: 9 },
        { crdr: 'CR', acCode: 'CASH', amount: 9 },
      ],
      vchDate: DAY,
    });
  });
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
      'contra book direction backfill requires a migration role with complete tenant visibility',
    );
    await expect(owner.$executeRawUnsafe(preflight!)).resolves.toBeDefined();
    expect(dml).toHaveLength(3);
  });

  it('turns only CON outward and posts the legs a save on an outward book writes', async () => {
    expect(await directions()).toEqual([
      { co: '01', book: '214', inout: 'I' },
      { co: '01', book: 'CON', inout: 'I' },
      { co: '02', book: 'CON', inout: 'O' },
    ]);
    expect(await legsOf('01')).toEqual([]);
    const outward = await legsOf('02');
    // Two records for the two-row voucher, four for the three-row one (TR_CONTRA.cs:2760-2866).
    expect(outward).toHaveLength(6);

    // One book, the six CON source records, six legs. The 214 voucher keeps no leg.
    expect(await run()).toEqual([1, 6, 6]);
    expect(await directions()).toEqual([
      { co: '01', book: '214', inout: 'I' },
      { co: '01', book: 'CON', inout: 'O' },
      { co: '02', book: 'CON', inout: 'O' },
    ]);
    // The migration, already run, wrote 00000 and no user; a save writes the voucher's own since B293, and Data Refresh
    // puts them right on these legs.
    expect(await legsOf('01')).toEqual(
      outward.map((leg: any) => ({ ...leg, HD_VCH_NO: '00000', MAIN_USER: '' })),
    );
    expect(
      await query(
        `SELECT "AC_CODE" ac,sum("DR_AMT")::float dr,sum("CR_AMT")::float cr FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_CODE"='01' GROUP BY 1 ORDER BY 1`,
        tenantId,
      ),
    ).toEqual([
      { ac: 'BANK', dr: 6000.5, cr: 0 },
      { ac: 'CASH', dr: 0, cr: 6250.75 },
      { ac: 'KASAR', dr: 250.25, cr: 0 },
    ]);
    expect(
      await query(
        `SELECT "CO_BOOK" book,"INOUT_TYPE" inout,count(*)::int n FROM "CONTRA_DATA"
          WHERE tenant_id=$1 AND "CO_CODE"='01' GROUP BY 1,2 ORDER BY 1`,
        tenantId,
      ),
    ).toEqual([
      { book: '214', inout: 'I', n: 2 },
      { book: 'CON', inout: 'O', n: 6 },
    ]);
  });

  it('changes nothing on a second run', async () => {
    const before = [await legsOf('01'), await legsOf('02')];
    expect(await run()).toEqual([0, 0, 0]);
    expect([await legsOf('01'), await legsOf('02')]).toEqual(before);
  });
});
