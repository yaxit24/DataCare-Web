import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { LITE_PURCHASE_BOOKS } from '../src/modules/ops/seedLitePurchaseBooks.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { countsOf, diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * WP-FX15: the Purchase and Purchase Rtn books of the desktop's Lite template (fixtures/desktop-template, the installer's
 * company 01), in a company provisioned today and, by migration 20261222170000_lite_purchase_books, in an older one.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const A = 'lite-purchase-books';
type Row = Record<string, unknown>;
const template = (name: string): Row[] =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/desktop-template/${name}.json`, import.meta.url), 'utf8'),
  );
const sql = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261222170000_lite_purchase_books/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
/** The migration's own statement: everything between the row_security setting and COMMIT. */
const dml = sql.slice(sql.indexOf('WITH wanted'), sql.lastIndexOf(';\n\nCOMMIT'));
const NEW = LITE_PURCHASE_BOOKS.map((b) => b.book);
const TAX = ['041', '042', '043', '044'];
const text = (value: unknown) => String(value ?? '').trim();

/** The main books behind the voucher menus of the 49 Lite menus (MDI_FORM.cs:7686-8840). */
const LITE_FAMILIES = [
  ...[
    'SALES',
    'SALES RETURNE',
    'SALES ORDER',
    'ORDER CANCEL',
    'WH SALES',
    'PURCHASE',
    'PURC RETURN',
  ],
  ...['RECEIPT', 'PAYMENT', 'BANK REC', 'BANK PAY', 'CONTRA', 'FINE JV', 'APR ISU', 'APR RTN'],
  ...['TAG OPENING', 'TAG GEN', 'TAG CANCEL', 'STOCK ADJUST'],
];

(enabled ? describe : describe.skip)('Lite purchase books', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const query = <T = Row>(statement: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(statement, A, ...params) as Promise<T[]>;
  const exec = (statement: string, ...params: unknown[]) =>
    owner.$executeRawUnsafe(statement, A, ...params);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await exec(`DELETE FROM "${table_name}" WHERE tenant_id=$1`);
  };
  const migrate = () =>
    withTenant(runtime, A, async (tx: any) => Number(await tx.$executeRawUnsafe(dml)));
  const booksOf = (co: string) =>
    query(
      `SELECT * FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" = ANY($3) ORDER BY "CO_BOOK"`,
      co,
      [...NEW, ...TAX],
    );
  const slotsOf = async (co: string, book: string) =>
    (
      await query(
        `SELECT "SR_NO"::int s,"AC_CODE" a FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=$3 ORDER BY 1`,
        co,
        book,
      )
    ).map((r) => `${text(r.s)} ${text(r.a)}`);
  const plain = (rows: Row[]) =>
    rows.map(({ tenant_id: _t, row_id: _r, CO_CODE: _c, ...rest }) => rest);
  /** A company as it was before: without the books. */
  const older = async (co: string) => {
    await seedCompany(runtime, A, co);
    for (const table of ['BOOK_DETL', 'BOOK_DATA'])
      await exec(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK" = ANY($3)`,
        co,
        [...NEW, ...TAX],
      );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, A, '01');
    await older('02');
    // 03: the operator has a debit note under its own code, a retired 035 and a purchase account of its own in PR.
    await older('03');
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE")
       VALUES ($1,'03','01','DN','debit note','DN','PURC RETURN','O','Y'),($1,'03','01','035','Shop Old','SO','PURCHASE','I','N')`,
    );
    await exec(
      `UPDATE "BOOK_DETL" SET "AC_CODE"='SHOPPUR' WHERE tenant_id=$1 AND "CO_CODE"='03' AND "CO_BOOK"='PR' AND "SR_NO"=1`,
    );
    await exec(
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='03' AND "AC_CODE"='OTHPURC'`,
    );
    // 04: numbered like the desktop, without the web's PR and PRT.
    await older('04');
    for (const table of ['BOOK_DETL', 'BOOK_DATA'])
      await exec(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='04' AND "CO_BOOK" IN ('PR','PRT')`,
      );
  }, 60_000);
  afterAll(async () => {
    await wipe();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  it('has every kind of book the template has in use for the Lite menus, and its Debit Note out of use', async () => {
    const kind = (r: Row) =>
      ['MAIN_BOOK', 'BOOK_INOUT', 'BOOK_TYPE', 'ITM_TYPE'].map((c) => text(r[c])).join('|');
    const seeded = await query(`SELECT * FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01'`);
    const rows = template('BOOK_DATA').filter((r) => LITE_FAMILIES.includes(text(r.MAIN_BOOK)));
    for (const family of LITE_FAMILIES)
      expect(
        seeded.filter((r) => text(r.MAIN_BOOK) === family && text(r.CUR_USE) === 'Y').length,
        family,
      ).toBeGreaterThan(0);
    // The purchase families kind by kind. PR and PRT stand for the template's 'A' books where they differ in item type.
    const purchase = (r: Row) => ['PURCHASE', 'PURC RETURN'].includes(text(r.MAIN_BOOK));
    const have = new Set(seeded.filter(purchase).map(kind));
    const missing = rows
      .filter((r) => purchase(r) && text(r.CUR_USE) === 'Y' && !have.has(kind(r)))
      .map((r) => text(r.CO_BOOK));
    expect(missing).toEqual(['048']); // Purchase Return Gold: the web's PRT, over every metal
  });

  it('writes the new books as the template has them, with slots', async () => {
    const seeded = await booksOf('01');
    const columns = [
      ...['BOOK_NAME', 'BOOK_SNAME', 'CUR_USE', 'BOOK_INOUT', 'MAIN_BOOK', 'ITM_TYPE', 'BOOK_TYPE'],
      ...['BOOK_SR_NAME', 'RESET_BOOK', 'DATA_TYPE', 'MENU_NAME', 'BOOK_TBL_NAME'],
    ];
    const cells = (r: Row) => Object.fromEntries(columns.map((c) => [c, text(r[c])]));
    const wanted = template('BOOK_DATA');
    for (const code of NEW)
      expect(cells(seeded.find((r) => r.CO_BOOK === code)!), code).toEqual(
        cells(wanted.find((r) => r.CO_BOOK === code)!),
      );
    expect(await slotsOf('01', '037')).toEqual([
      '1 OLDGOLD',
      '2 CASH',
      '3 ROUNDOFF',
      '4 LBREXP',
      '5 DISCOUNT',
    ]);
    expect(await slotsOf('01', '049')).toEqual(['1 OLDSLVPR', '2 CASH', '3 ROUNDOFF']);
    // O7: the purchase return books take the installer's 00008, as 048 does (BOOK_DETL.json 048 SR_NO 1).
    expect(await slotsOf('01', '348')).toEqual(['1 00008', '2 CASH', '3 ROUNDOFF']);
    const again = await seedCompany(runtime, A, '01');
    expect(again.created.books).toBe(0);
  });

  it('the migration adds what is missing, touches no book that is there, and adds nothing the second time', async () => {
    const before = await snapshotTenant(owner, A);
    await migrate();
    const after = await snapshotTenant(owner, A);
    const diff = diffTenant(before, after);
    expect(diff.removed).toEqual({});
    const added = (co: string) =>
      (diff.added.BOOK_DATA ?? [])
        .filter((r) => r.CO_CODE === co)
        .map((r) => r.CO_BOOK)
        .sort();
    expect(added('01')).toEqual([]);
    expect(added('02')).toEqual([...NEW, ...TAX].sort());
    expect(added('03')).toEqual(['036', '037', '038', '039', '041', '042', '043', '044', '049']);
    expect(added('04')).toEqual([]);
    // An older company now has the rows of a new one.
    const only = (rows: Row[]) => plain(rows.filter((r) => NEW.includes(text(r.CO_BOOK))));
    expect(only(await booksOf('02'))).toEqual(only(await booksOf('01')));
    for (const book of [...NEW, ...TAX])
      expect(await slotsOf('02', book), book).toEqual(await slotsOf('01', book));
    // The company's own purchase account, and in place of an account it does not have.
    expect((await slotsOf('03', '041'))[0]).toBe('1 SHOPPUR');
    expect((await slotsOf('03', '039'))[0]).toBe('1 SHOPPUR');
    expect((await slotsOf('03', '036'))[0]).toBe('1 SLVPURC');
    expect(await slotsOf('03', '035')).toEqual([]);

    expect(await migrate()).toBe(0);
    expect(countsOf(diffTenant(after, await snapshotTenant(owner, A)).added)).toEqual({});
  });

  it('runs only with complete tenant visibility and in one transaction', () => {
    expect(sql).toContain('rolsuper OR rolbypassrls');
    expect(sql).toContain('SET LOCAL row_security=off');
    expect(sql.match(/^(BEGIN|COMMIT);$/gm)).toEqual(['BEGIN;', 'COMMIT;']);
    expect(dml).not.toMatch(/\b(UPDATE|DELETE)\b/);
  });
});
