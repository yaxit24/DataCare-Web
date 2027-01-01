import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { countsOf, diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * G201 (WP-C1G) data migration 20261202140000_lite_estimate_credit_note_books, run against companies provisioned the OLD way.
 *
 * seedCompany only seeds an absent book, so a company provisioned before G201 has the web's Sales (SL) and Sales Return
 * (SRT) books and no Estimate (032, type M) or Credit Note (346, type T). The Lite desktop lists both beside them
 * (DC_Main.cs:1490-1545, CurBookHelp). The migration gives every location that has the web-seeded SL (MAIN_BOOK SALES) and
 * SRT (MAIN_BOOK SALES RETURNE) the book of its family, with the installer's settings and the slots of the sibling book (the
 * installer gives 032 the slots of 026 and 346 those of 046), and changes nothing else; a second run changes nothing at all.
 * Where the code or the name of the book is already in use at the location, or the sibling book is not the web's, the
 * company is left as it is.
 *
 * Two runs of the migration's own DML statement:
 *   - through the row-level-security runtime role inside one tenant, as the other backfill migration tests do, for the
 *     behaviour (what is added, what is left, a second run);
 *   - as the owner across every tenant of the isolated database inside a transaction that is rolled back, because that is
 *     how the migration role runs it (complete tenant visibility).
 * The preflight and `row_security=off` are checked separately.
 *
 * What the migration writes is compared with what a company provisioned today gets: the rows are the same.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const A = 'lite-sales-books-mig';
const B = 'lite-sales-books-b'; // tenant_id is varchar(24)
const sql = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261202140000_lite_estimate_credit_note_books/migration.sql',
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
const dml = statements.filter((s) => /^(UPDATE|INSERT|WITH)/.test(s));

class RolledBack extends Error {
  constructor(readonly result: unknown) {
    super('rolled back on purpose');
  }
}

(enabled ? describe : describe.skip)('G201 Estimate and Credit Note books migration', () => {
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
  const booksOf = (tenantId: string, coCode: string) =>
    query<Array<Record<string, unknown>>>(
      `SELECT * FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" IN ('032','346') ORDER BY "CO_BOOK"`,
      tenantId,
      coCode,
    );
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
  /** The BOOK_DATA and BOOK_DETL rows of the two books without the columns that differ by company, tenant or row. */
  const shape = async (tenantId: string, coCode: string) => {
    const strip = (r: Record<string, unknown>) => {
      const { tenant_id: _tenant, row_id: _row, CO_CODE: _co, ...rest } = r;
      return rest;
    };
    return {
      books: (await booksOf(tenantId, coCode)).map(strip),
      slots: (
        await query<Array<Record<string, unknown>>>(
          `SELECT * FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" IN ('032','346')
            ORDER BY "CO_BOOK","SR_NO"`,
          tenantId,
          coCode,
        )
      ).map(strip),
    };
  };
  /** A company as G201 found it: provisioned, without the two books. */
  const provisionOldWay = async (tenantId: string, coCode: string) => {
    await seedCompany(runtime, tenantId, coCode);
    for (const table of ['BOOK_DETL', 'BOOK_DATA'])
      await exec(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" IN ('032','346')`,
        tenantId,
        coCode,
      );
  };
  /** A header-only book the operator made. */
  const operatorBook = (
    tenantId: string,
    coCode: string,
    book: { code: string; name: string; family: string; inout: string; type: string; use?: string },
  ) =>
    exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TYPE","ITM_TYPE","DATA_TYPE")
       VALUES ($1,$2,'01',$3::text,$4,$3::text,$5,$6,$8,$7,'A','A')`,
      tenantId,
      coCode,
      book.code,
      book.name,
      book.family,
      book.inout,
      book.type,
      book.use ?? 'Y',
    );
  const sorted = (rows: string[]) => [...rows].sort();

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(A);
    await wipe(B);
    // Tenant A, company 01: the plain old-way company.
    await provisionOldWay(A, '01');
    // 02: the operator re-pointed the slots of its Sales book to an account of its own. The Estimate follows them: the
    // installer gives 032 the slots of 026, so a bill in either posts to the same sale and cash accounts.
    await provisionOldWay(A, '02');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'02','01','GOLDSAL','SALES GOLD A/C','25')`,
      A,
    );
    await exec(
      `UPDATE "BOOK_DETL" SET "AC_CODE"='GOLDSAL',"AC_NAME"='SALES GOLD A/C' WHERE tenant_id=$1 AND "CO_CODE"='02' AND "CO_BOOK"='SL' AND "SR_NO"=1`,
      A,
    );
    // 03: the operator already has an estimate and a credit note under codes of its own.
    await provisionOldWay(A, '03');
    await operatorBook(A, '03', {
      code: 'EST',
      name: 'Estimate',
      family: 'SALES',
      inout: 'O',
      type: 'M',
    });
    await operatorBook(A, '03', {
      code: 'CNT',
      name: 'credit note',
      family: 'SALES RETURNE',
      inout: 'I',
      type: 'T',
    });
    // 04: code 032 is the operator's own purchase book, and 346 a retired book of its own.
    await provisionOldWay(A, '04');
    await operatorBook(A, '04', {
      code: '032',
      name: 'Gold Purchase',
      family: 'PURCHASE',
      inout: 'I',
      type: 'F',
    });
    await operatorBook(A, '04', {
      code: '346',
      name: 'Old Return',
      family: 'SALES RETURNE',
      inout: 'I',
      type: 'F',
      use: 'N',
    });
    // 05: its Sales book was deleted and the Sales Return code now names a book of another family: neither is the web's
    // sibling, so there is nothing for the migration to complete.
    await provisionOldWay(A, '05');
    for (const table of ['BOOK_DETL', 'BOOK_DATA'])
      await exec(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='05' AND "CO_BOOK"='SL'`,
        A,
      );
    await exec(
      `UPDATE "BOOK_DATA" SET "MAIN_BOOK"='JOURNAL' WHERE tenant_id=$1 AND "CO_CODE"='05' AND "CO_BOOK"='SRT'`,
      A,
    );
    // 06: a company provisioned the current way: it has both books already.
    await seedCompany(runtime, A, '06');
    // 07: a company numbered like the desktop (026 Gold Tax Invoice, 046 Sales Return; no SL, SRT, 032 or 346): not the
    // web's own books, so left alone.
    await seedCompany(runtime, A, '07');
    for (const table of ['BOOK_DETL', 'BOOK_DATA'])
      await exec(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='07' AND "CO_BOOK" IN ('SL','SRT','032','346')`,
        A,
      );
    await operatorBook(A, '07', {
      code: '026',
      name: 'Gold Tax Invoice',
      family: 'SALES',
      inout: 'O',
      type: 'T',
    });
    await operatorBook(A, '07', {
      code: '046',
      name: 'Sales Return',
      family: 'SALES RETURNE',
      inout: 'I',
      type: 'F',
    });
    // 08: the operator keeps its sales on the B side (MS_BOOK stamps the data type on the book and on every slot).
    await provisionOldWay(A, '08');
    for (const table of ['BOOK_DATA', 'BOOK_DETL'])
      await exec(
        `UPDATE "${table}" SET "DATA_TYPE"='B' WHERE tenant_id=$1 AND "CO_CODE"='08' AND "CO_BOOK" IN ('SL','SRT')`,
        A,
      );
    // 10: a shop with a second location (decision D15). Location 01 is the web's own; location 02 has the web's SL and SRT
    // as well (as a branch given the web books would have) and so gets its own pair; location 03 has only a desktop-numbered
    // sales book (026), so it is not completed.
    await provisionOldWay(A, '10');
    await exec(
      `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME","AC_CODE") VALUES ($1,'10','02','Branch Two','BRANCH'),($1,'10','03','Branch Three','BRANCH')`,
      A,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TYPE","ITM_TYPE","DATA_TYPE")
       SELECT tenant_id,"CO_CODE",'02',"CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TYPE","ITM_TYPE","DATA_TYPE"
         FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='10' AND "LC_CODE"='01' AND "CO_BOOK" IN ('SL','SRT')`,
      A,
    );
    await exec(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE")
       SELECT tenant_id,"CO_CODE",'02',"CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE"
         FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='10' AND "LC_CODE"='01' AND "CO_BOOK" IN ('SL','SRT')`,
      A,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TYPE","ITM_TYPE","DATA_TYPE")
       VALUES ($1,'10','03','026','Gold Tax Invoice','TGSL','SALES','O','Y','T','G','A')`,
      A,
    );
    // 11: the web's SL has slot rows the sale writer cannot read: they say direction 'I' where a SALES book is 'O'
    // (resolveBookAccountTx matches family and direction), so the sale book cannot post and an Estimate copied from it would
    // be built on slots nothing can use. Its SRT is fine, so the Credit Note is still added.
    await provisionOldWay(A, '11');
    await exec(
      `UPDATE "BOOK_DETL" SET "BOOK_INOUT"='I' WHERE tenant_id=$1 AND "CO_CODE"='11' AND "CO_BOOK"='SL'`,
      A,
    );
    // 12: a second location whose SL header exists but has no slot rows of its own (a hand-made branch); location 01 has
    // them. There is nothing at location 02 to copy, so location 02 gets no Estimate; location 01 does.
    await provisionOldWay(A, '12');
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TYPE","ITM_TYPE","DATA_TYPE")
       VALUES ($1,'12','02','SL','Sales','SL','SALES','O','Y','T','A','A')`,
      A,
    );
    // 13: the web's SL has all its usable slots plus one stale extra row (slot 6, direction 'I'); the Estimate gets the usable
    // five and not the stale sixth, which no SALES writer could resolve.
    await provisionOldWay(A, '13');
    await exec(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE")
       VALUES ($1,'13','01','SL',6,'Sales','SL','SALES','I','CASH','CASH ON HAND','A')`,
      A,
    );
    // Tenant B: one old-way company, for the owner's run across tenants, and the reference: a company provisioned today.
    await provisionOldWay(B, '01');
    await seedCompany(runtime, B, '09');
  }, 180_000);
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
      'Lite sales books backfill requires a migration role with complete tenant visibility',
    );
    await expect(owner.$executeRawUnsafe(preflight!)).resolves.toBeDefined();
    // One statement adds the books and, from the books it added, their slots.
    expect(dml).toHaveLength(1);
  });

  it('as the migration role sees every tenant: it completes each old-way company and touches no current one', async () => {
    const beforeA = await snapshotTenant(owner, A);
    const beforeB = await snapshotTenant(owner, B);
    // Only these two tenants are measured: other test files provision their own tenants on the same database at the same
    // time, and the migration (run here as the owner, which sees them all) would complete those too.
    const measure = async (tx: any) =>
      (
        (await tx.$queryRawUnsafe(
          `SELECT tenant_id t,"CO_CODE" co,"LC_CODE" lc,"CO_BOOK" b FROM "BOOK_DATA"
            WHERE tenant_id = ANY($1::text[]) AND "CO_BOOK" IN ('032','346')`,
          [A, B],
        )) as Array<{ t: string; co: string; lc: string; b: string }>
      ).map((r) => `${r.t}/${r.co}/${r.lc}/${r.b}`);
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
        if (error instanceof RolledBack) return error.result as { was: string[]; now: string[] };
        throw error;
      });
    // Before: the operator's two books of company 04, company 06 and the reference company B/09 (provisioned today).
    const have = [
      `${A}/04/01/032`,
      `${A}/04/01/346`,
      `${A}/06/01/032`,
      `${A}/06/01/346`,
      `${B}/09/01/032`,
      `${B}/09/01/346`,
    ];
    expect(sorted(outcome.was)).toEqual(sorted(have));
    // After: tenant A's companies 01, 02 and 08, company 10 at both of its locations that have the web's books (01 and 02, not
    // 03), and tenant B's company 01, now have both; nothing else gained one.
    expect(sorted(outcome.now)).toEqual(
      sorted([
        ...have,
        ...['01', '02', '08'].flatMap((co) => [`${A}/${co}/01/032`, `${A}/${co}/01/346`]),
        ...['01', '02'].flatMap((lc) => [`${A}/10/${lc}/032`, `${A}/10/${lc}/346`]),
        `${A}/11/01/346`,
        ...['12', '13'].flatMap((co) => [`${A}/${co}/01/032`, `${A}/${co}/01/346`]),
        `${B}/01/01/032`,
        `${B}/01/01/346`,
      ]),
    );
    // A rolled-back run left both tenants as they were.
    expect(diffTenant(beforeA, await snapshotTenant(owner, A))).toEqual({ added: {}, removed: {} });
    expect(diffTenant(beforeB, await snapshotTenant(owner, B))).toEqual({ added: {}, removed: {} });
  });

  it('adds the Estimate and the Credit Note where they are missing, and a second run adds nothing', async () => {
    const before = await snapshotTenant(owner, A);
    expect(await runScoped(A)).toHaveLength(1);
    const diff = diffTenant(before, await snapshotTenant(owner, A));
    // Nothing the companies already had is removed or changed: the whole difference is rows added.
    expect(diff.removed).toEqual({});
    const added = (rows: Array<Record<string, unknown>> | undefined) =>
      (rows ?? []).map((r) => `${r.CO_CODE}/${r.LC_CODE}/${r.CO_BOOK}`);
    expect(sorted(added(diff.added.BOOK_DATA))).toEqual(
      sorted([
        ...['01', '02', '08'].flatMap((co) => [`${co}/01/032`, `${co}/01/346`]),
        // Company 10 has the web's books at locations 01 and 02: each gets its own pair; location 03 (desktop-numbered) none.
        ...['01', '02'].flatMap((lc) => [`10/${lc}/032`, `10/${lc}/346`]),
        // Company 11's sale slots are unusable, so it gets the Credit Note only.
        '11/01/346',
        // Companies 12 (location 01 only: the SL at 02 has no slots to copy) and 13.
        ...['12', '13'].flatMap((co) => [`${co}/01/032`, `${co}/01/346`]),
      ]),
    );
    // 5 sale slots + 4 return slots (SRT's slot 4 since G370) in each of the pairs: three companies, the two locations of
    // company 10, company 12's and company 13's one, and the 4 return slots of company 11's Credit Note.
    expect(countsOf(diff.added)).toEqual({ BOOK_DATA: 15, BOOK_DETL: 67 });

    // Company 01 is what a company provisioned today is: the same rows, column by column, and so is the one that already
    // had them.
    const today = await shape(B, '09');
    expect(today.books).toHaveLength(2);
    expect(today.slots).toHaveLength(9);
    expect(await shape(A, '01')).toEqual(today);
    expect(await shape(A, '06')).toEqual(today);

    // Company 02: the Estimate follows its re-pointed Sales slots; the Credit Note has its Sales Return book's.
    expect(await slotsOf(A, '02', '032')).toEqual([
      '1 GOLDSAL',
      '2 CASH',
      '3 ROUNDOFF',
      '4 ORDADV',
      '5 DISCOUNT',
    ]);
    expect(await slotsOf(A, '02', '346')).toEqual(['1 00003', '2 CASH', '3 ROUNDOFF', '4 KASAR']);

    // Company 03: the operator's own estimate and credit note stand alone; no second book of the same name.
    expect(await booksOf(A, '03')).toEqual([]);
    // Company 04: the operator's 032 purchase book and its retired 346 are as they were, with no slots added.
    expect((await booksOf(A, '04')).map((r) => [r.CO_BOOK, r.BOOK_NAME, r.CUR_USE])).toEqual([
      ['032', 'Gold Purchase', 'Y'],
      ['346', 'Old Return', 'N'],
    ]);
    expect(await slotsOf(A, '04', '032')).toEqual([]);
    expect(await slotsOf(A, '04', '346')).toEqual([]);
    // Companies 05 and 07 have no web-seeded sibling to complete.
    expect(await booksOf(A, '05')).toEqual([]);
    expect(await booksOf(A, '07')).toEqual([]);
    // Company 08 keeps its sales on the B side, and so do the new books and every slot of them.
    expect((await booksOf(A, '08')).map((r) => [r.CO_BOOK, r.DATA_TYPE])).toEqual([
      ['032', 'B'],
      ['346', 'B'],
    ]);
    expect(
      await query<Array<{ dt: string; n: number }>>(
        `SELECT "DATA_TYPE" dt,count(*)::int n FROM "BOOK_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"='08' AND "CO_BOOK" IN ('032','346') GROUP BY 1`,
        A,
      ),
    ).toEqual([{ dt: 'B', n: 9 }]);
    // Another tenant's old-way company is not seen from this tenant's session.
    expect(await booksOf(B, '01')).toEqual([]);

    // Company 11: no Estimate from unusable sale slots; the Credit Note, from the good return slots, is added.
    expect((await booksOf(A, '11')).map((r) => r.CO_BOOK)).toEqual(['346']);
    expect(await slotsOf(A, '11', '032')).toEqual([]);
    expect(await slotsOf(A, '11', '346')).toEqual(['1 00003', '2 CASH', '3 ROUNDOFF', '4 KASAR']);

    // Company 12: location 02's SL has no slot rows, so nothing there is completed; location 01 is.
    expect(
      (
        await query<Array<{ lc: string; b: string }>>(
          `SELECT "LC_CODE" lc,"CO_BOOK" b FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='12' AND "CO_BOOK" IN ('032','346')
            ORDER BY 1,2`,
          A,
        )
      ).map((r) => `${r.lc}/${r.b}`),
    ).toEqual(['01/032', '01/346']);
    // Company 13: the Estimate has the five usable slots and not the stale sixth.
    expect(await slotsOf(A, '13', '032')).toEqual([
      '1 00003',
      '2 CASH',
      '3 ROUNDOFF',
      '4 ORDADV',
      '5 DISCOUNT',
    ]);

    // Company 10 has a second location: each location with the web's books gets its own pair, with that location's slots, and
    // the desktop-numbered location (026 only) none.
    const byLocation = await query<Array<{ lc: string; b: string; slots: number }>>(
      `SELECT d."LC_CODE" lc, d."CO_BOOK" b,
              (SELECT count(*)::int FROM "BOOK_DETL" x WHERE x.tenant_id=d.tenant_id AND x."CO_CODE"=d."CO_CODE"
                  AND x."LC_CODE"=d."LC_CODE" AND x."CO_BOOK"=d."CO_BOOK") slots
         FROM "BOOK_DATA" d WHERE d.tenant_id=$1 AND d."CO_CODE"='10' AND d."CO_BOOK" IN ('032','346')
        ORDER BY d."LC_CODE", d."CO_BOOK"`,
      A,
    );
    expect(byLocation).toEqual([
      { lc: '01', b: '032', slots: 5 },
      { lc: '01', b: '346', slots: 4 },
      { lc: '02', b: '032', slots: 5 },
      { lc: '02', b: '346', slots: 4 },
    ]);

    // A second run inserts nothing at all.
    const settled = await snapshotTenant(owner, A);
    expect(await runScoped(A)).toEqual([0]);
    expect(diffTenant(settled, await snapshotTenant(owner, A))).toEqual({ added: {}, removed: {} });
  });
});
