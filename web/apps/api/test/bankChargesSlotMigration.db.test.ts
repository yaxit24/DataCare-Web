import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { countsOf, diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * B117 (WP-V1F) data migration 20261202090000_bank_charges_slot, run against companies provisioned the OLD way.
 *
 * seedCompany only seeds an absent book, so a company provisioned before B117 kept the BANK REC / BANK PAY books it was
 * given: slots 1 (the bank) and 2 (kasar), no slot 3. Bank_Ledr posts the bank charges of a row as the pair 05/06 (BKR) or
 * 11/12 (BKP) against the book's BOOK_DETL SR_NO 3 (Ac_Ledr.cs:595-609), the installer's 00048 BANK CHARGES A/C, so such a
 * company's Bank Received with Charges is refused ("bank-charges account is not configured: book BKR slot 3 is
 * missing"). The migration gives every company that has the web-seeded BKR (BANK REC) or BKP (BANK PAY) book the account
 * BANKCHRG and the slot where they are missing, and changes nothing else; a second run changes nothing at all.
 *
 * Two runs of the migration's own DML statements:
 *   - through the row-level-security runtime role inside one tenant, as the other backfill migration tests do, for the
 *     behaviour (what is added, what is left, a second run);
 *   - as the owner across every tenant of the isolated database inside a transaction that is rolled back, because that is
 *     how the migration role runs it (complete tenant visibility): it proves a second tenant is fixed too and a tenant that
 *     is already current is not touched, which a tenant-scoped run cannot show.
 * The preflight and `row_security=off` are checked separately.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const A = 'bank-charges-slot-mig';
const B = 'bank-charges-mig-b'; // tenant_id is varchar(24)
const sql = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261202090000_bank_charges_slot/migration.sql',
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

class RolledBack extends Error {
  constructor(readonly result: unknown) {
    super('rolled back on purpose');
  }
}

(enabled ? describe : describe.skip)('B117 bank charges slot migration', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const exec = (text: string, ...params: unknown[]) => owner.$executeRawUnsafe(text, ...params);
  const query = <T>(text: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(text, ...params) as Promise<T>;
  const wipe = async (tenantId: string) => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  /** Runs the migration's DML in one tenant through the runtime role; returns the rows each statement added. */
  const runScoped = (tenantId: string) =>
    withTenant(runtime, tenantId, async (tx: any) => {
      const counts: number[] = [];
      for (const statement of dml) counts.push(Number(await tx.$executeRawUnsafe(statement)));
      return counts;
    });
  const slotsOf = async (tenantId: string, coCode: string, coBook: string) =>
    (
      await query<Array<{ s: number; a: string }>>(
        `SELECT "SR_NO"::int s,"AC_CODE" a FROM "BOOK_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=$3 ORDER BY "SR_NO"`,
        tenantId,
        coCode,
        coBook,
      )
    ).map((row) => `${row.s} ${row.a}`);
  const accountOf = (tenantId: string, coCode: string) =>
    query<Array<{ c: string; n: string; g: string; lc: string }>>(
      `SELECT btrim("AC_CODE") c,"AC_NAME" n,"AC_GR" g,"LC_CODE" lc FROM "AC_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE")='BANKCHRG'`,
      tenantId,
      coCode,
    );
  /** A company as the first release of the bank books left it: slots 1 and 2 only, and no BANKCHRG account. */
  const provisionOldWay = async (tenantId: string, coCode: string) => {
    await seedCompany(runtime, tenantId, coCode);
    await exec(
      `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" IN ('BKR','BKP') AND "SR_NO"=3`,
      tenantId,
      coCode,
    );
    await exec(
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE")='BANKCHRG'`,
      tenantId,
      coCode,
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(A);
    await wipe(B);
    // Tenant A, company 01: old way; the operator re-pointed BKR's slot 1 to a bank of its own.
    await provisionOldWay(A, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','HDFC01','HDFC BANK','09')`,
      A,
    );
    await exec(
      `UPDATE "BOOK_DETL" SET "AC_CODE"='HDFC01',"AC_NAME"='HDFC BANK' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='BKR' AND "SR_NO"=1`,
      A,
    );
    // Company 02: old way, but its BKR is a book of another family the operator reused the code for, and it keeps a book of its
    // own making of the bank family: neither is a web-seeded bank book, so neither is touched. Its BKP is.
    await provisionOldWay(A, '02');
    await exec(
      `UPDATE "BOOK_DATA" SET "MAIN_BOOK"='JOURNAL' WHERE tenant_id=$1 AND "CO_CODE"='02' AND "CO_BOOK"='BKR'`,
      A,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE")
       VALUES ($1,'02','01','013','Own Bank Received','OWNBR','BANK REC','I','Y')`,
      A,
    );
    for (const [sr, ac] of [
      [1, 'BANK'],
      [2, 'KASAR'],
    ] as const)
      await exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","MAIN_BOOK","BOOK_SNAME","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE")
         VALUES ($1,'02','01','013',$2,'BANK REC','OWNBR','I',$3,$3,'A')`,
        A,
        sr,
        ac,
      );
    // Company 03: provisioned the current way, and the operator pointed its BKR slot 3 at an account of its own.
    await seedCompany(runtime, A, '03');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'03','01','BKCH03','OWN BANK CHARGES','45')`,
      A,
    );
    await exec(
      `UPDATE "BOOK_DETL" SET "AC_CODE"='BKCH03',"AC_NAME"='OWN BANK CHARGES' WHERE tenant_id=$1 AND "CO_CODE"='03' AND "CO_BOOK"='BKR' AND "SR_NO"=3`,
      A,
    );
    // Tenant B: one old-way company, for the owner's run across tenants.
    await provisionOldWay(B, '01');
  }, 120_000);
  afterAll(async () => {
    if (owner) {
      await wipe(A);
      await wipe(B);
    }
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('is one guarded transaction: complete tenant visibility, or it refuses to run', async () => {
    expect(statements[0]).toBe('BEGIN');
    expect(statements[statements.length - 1]).toBe('COMMIT');
    expect(statements).toContain('SET LOCAL row_security=off');
    const preflight = statements.find((s) => s.startsWith('DO $preflight$'));
    await expect(runtime.$executeRawUnsafe(preflight!)).rejects.toThrow(
      'bank charges slot backfill requires a migration role with complete tenant visibility',
    );
    await expect(owner.$executeRawUnsafe(preflight!)).resolves.toBeDefined();
    // The account, then the slots that name it.
    expect(dml).toHaveLength(2);
  });

  it('as the migration role sees every tenant: it fixes each old-way company and touches no current one', async () => {
    const beforeA = await snapshotTenant(owner, A);
    const beforeB = await snapshotTenant(owner, B);
    // Counts and slots of these two tenants only: other test files provision their own tenants on the same database at the
    // same time, and the migration (run here as the owner, which sees them all) would fix those too.
    const measure = async (tx: any) => ({
      accounts: Number(
        (
          (await tx.$queryRawUnsafe(
            `SELECT count(*)::int n FROM "AC_MAST" WHERE tenant_id = ANY($1::text[]) AND btrim("AC_CODE")='BANKCHRG'`,
            [A, B],
          )) as Array<{ n: number }>
        )[0]!.n,
      ),
      slots: (
        (await tx.$queryRawUnsafe(
          `SELECT tenant_id t,"CO_CODE" co,"CO_BOOK" b,"AC_CODE" a FROM "BOOK_DETL"
            WHERE tenant_id = ANY($1::text[]) AND "SR_NO"=3 AND "CO_BOOK" IN ('BKR','BKP') ORDER BY 1,2,3`,
          [A, B],
        )) as Array<{ t: string; co: string; b: string; a: string }>
      ).map((r) => `${r.t}/${r.co}/${r.b}=${r.a}`),
    });
    const outcome = await owner
      .$transaction(
        async (tx: any) => {
          await tx.$executeRawUnsafe('SET LOCAL row_security=off');
          const was = await measure(tx);
          for (const statement of dml) await tx.$executeRawUnsafe(statement);
          throw new RolledBack({ was, now: await measure(tx) });
        },
        { timeout: 60_000 },
      )
      .catch((error) => {
        if (error instanceof RolledBack)
          return error.result as {
            was: Awaited<ReturnType<typeof measure>>;
            now: Awaited<ReturnType<typeof measure>>;
          };
        throw error;
      });
    // Tenant A: company 01 (BKR and BKP) and company 02 (its BKP) have a seeded bank book without slot 3; tenant B: company 01.
    expect(outcome.now.accounts - outcome.was.accounts).toBe(3); // A01, A02, B01 (company 03 had its own already)
    expect([...outcome.was.slots].sort()).toEqual(
      [
        `${A}/03/BKP=BANKCHRG`,
        `${A}/03/BKR=BKCH03`, // company 03 was current; its own slot 3 account is the operator's
      ].sort(),
    );
    expect([...outcome.now.slots].sort()).toEqual(
      [
        `${A}/01/BKP=BANKCHRG`,
        `${A}/01/BKR=BANKCHRG`,
        `${A}/02/BKP=BANKCHRG`,
        `${A}/03/BKP=BANKCHRG`,
        `${A}/03/BKR=BKCH03`, // still the operator's own
        `${B}/01/BKP=BANKCHRG`,
        `${B}/01/BKR=BANKCHRG`,
      ].sort(),
    );
    // A rolled-back run left both tenants as they were.
    expect(diffTenant(beforeA, await snapshotTenant(owner, A))).toEqual({ added: {}, removed: {} });
    expect(diffTenant(beforeB, await snapshotTenant(owner, B))).toEqual({ added: {}, removed: {} });
  });

  it('gives an old-way company the account and slot 3 of BKR and BKP, keeps what the operator did, and a second run adds nothing', async () => {
    const before = await snapshotTenant(owner, A);
    // Two accounts (companies 01 and 02) and three slots (01's BKR and BKP, 02's BKP) in this tenant.
    expect(await runScoped(A)).toEqual([2, 3]);
    const diff = diffTenant(before, await snapshotTenant(owner, A));
    // Nothing the companies already had is removed or changed: the whole difference is rows added.
    expect(diff.removed).toEqual({});
    expect(countsOf(diff.added)).toEqual({ AC_MAST: 2, BOOK_DETL: 3 });
    const rowOf = (row: Record<string, unknown>, ...cols: string[]) => cols.map((c) => row[c]);
    expect(
      diff.added
        .AC_MAST!.map((r) => rowOf(r, 'CO_CODE', 'LC_CODE', 'AC_CODE', 'AC_NAME', 'AC_GR'))
        .sort(),
    ).toEqual([
      ['01', '01', 'BANKCHRG', 'BANK CHARGES A/C', '45'],
      ['02', '01', 'BANKCHRG', 'BANK CHARGES A/C', '45'],
    ]);
    // The slot copies its book's slot 1 (name, family, direction, data type) and names the account.
    expect(
      diff.added
        .BOOK_DETL!.map((r) =>
          rowOf(
            r,
            'CO_CODE',
            'CO_BOOK',
            'SR_NO',
            'BOOK_NAME',
            'BOOK_SNAME',
            'MAIN_BOOK',
            'BOOK_INOUT',
            'AC_CODE',
            'AC_NAME',
            'DATA_TYPE',
          ),
        )
        .sort(),
    ).toEqual([
      ['01', 'BKP', 3, 'Bank Payment', 'BKP', 'BANK PAY', 'O', 'BANKCHRG', 'BANK CHARGES A/C', 'A'],
      [
        '01',
        'BKR',
        3,
        'Bank Received',
        'BKR',
        'BANK REC',
        'I',
        'BANKCHRG',
        'BANK CHARGES A/C',
        'A',
      ],
      ['02', 'BKP', 3, 'Bank Payment', 'BKP', 'BANK PAY', 'O', 'BANKCHRG', 'BANK CHARGES A/C', 'A'],
    ]);
    // Company 01: BKR still settles to the bank the operator chose; slot 3 is added after it.
    expect(await slotsOf(A, '01', 'BKR')).toEqual(['1 HDFC01', '2 KASAR', '3 BANKCHRG']);
    expect(await slotsOf(A, '01', 'BKP')).toEqual(['1 BANK', '2 KASAR', '3 BANKCHRG']);
    // Company 02: the BKR that is a journal book and the book the operator made are left without slot 3.
    expect(await slotsOf(A, '02', 'BKR')).toEqual(['1 BANK', '2 KASAR']);
    expect(await slotsOf(A, '02', '013')).toEqual(['1 BANK', '2 KASAR']);
    expect(await slotsOf(A, '02', 'BKP')).toEqual(['1 BANK', '2 KASAR', '3 BANKCHRG']);
    // Company 03 was current: its own slot 3 account stays, and it gains no second BANKCHRG.
    expect(await slotsOf(A, '03', 'BKR')).toEqual(['1 BANK', '2 KASAR', '3 BKCH03']);
    expect(await accountOf(A, '03')).toHaveLength(1);
    // Another tenant's old-way company is not seen from this tenant's session.
    expect(await accountOf(B, '01')).toEqual([]);
    expect(await slotsOf(B, '01', 'BKR')).toEqual(['1 BANK', '2 KASAR']);

    // A second run inserts nothing at all.
    const settled = await snapshotTenant(owner, A);
    expect(await runScoped(A)).toEqual([0, 0]);
    expect(diffTenant(settled, await snapshotTenant(owner, A))).toEqual({ added: {}, removed: {} });
  });
});
