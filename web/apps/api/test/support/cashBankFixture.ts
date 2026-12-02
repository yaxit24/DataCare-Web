import { readFileSync } from 'node:fs';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import { buildApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';
import type { TenantDiff } from './tenantSnapshot.js';

/**
 * The company, users and readers the Cash/Bank write-set tests of WP-V1F share (cashBankBankBooks.routes.db.test.ts and
 * cashBankDeleteFacts.routes.db.test.ts): a company created by web provisioning, with no hand-made BOOK_DETL rows, a
 * cashier with every right, a clerk who may not delete, and readers of the rows a voucher writes.
 *
 * Nothing here reads the clock (testing.md §8, rule 5): the fiscal year is an explicit row and every day is a literal, so the
 * tests give the same answers in any year. seedCompany opens a year around "today"; the year used here is added beside it.
 */
export const YEAR = '2026-2027';
export const DAY = '2026-06-15';
export const CLEARING = '2026-06-20';
export const PASSWORD = 'Cash-Bank-Books!2026';
export const SECRET = 'cash-bank-bank-books-test-signing-secret-over-thirty-two-chars';
export const CASHIER = 'cashier';
export const CLERK = 'clerk';
export const dmy = (iso: string) => iso.split('-').reverse().join('/');

/** The installer's BOOK_IDTL rows of a family, by slot: [SR_NO, AC_CODE, AC_NAME]. */
export const installerSlots = (mainBook: string) =>
  (
    JSON.parse(
      readFileSync(new URL('../fixtures/desktop-template/BOOK_IDTL.json', import.meta.url), 'utf8'),
    ) as Array<{ MAIN_BOOK: string; SR_NO: number; AC_CODE: string; AC_NAME: string }>
  )
    .filter((row) => row.MAIN_BOOK.trim() === mainBook)
    .sort((a, b) => a.SR_NO - b.SR_NO)
    .map((row) => [row.SR_NO, row.AC_CODE, row.AC_NAME] as const);

export interface CashBankFixture {
  owner: PrismaClient;
  runtime: PrismaClient;
  app: FastifyInstance;
  tenantId: string;
  exec: (sql: string, ...params: unknown[]) => Promise<number>;
  query: <T>(sql: string, ...params: unknown[]) => Promise<T>;
  wipe: (tenant?: string) => Promise<void>;
  /** A request as the cashier (every right) unless `as` names another user. */
  request: (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
    as?: string,
  ) => Promise<LightMyRequestResponse>;
  slots: (book: string) => Promise<Array<{ sr: number; ac: string; name: string }>>;
  /** [leg, account, counter account, Dr, Cr, cheque no]: the leg is the key suffix `<SR_NO><leg>` (Ac_Ledr.cs:587-609). */
  ledger: (
    book: string,
    vchNo: string,
  ) => Promise<Array<readonly [string, string, string, number, number, string]>>;
  dayBook: (
    book: string,
    vchNo: string,
  ) => Promise<Array<readonly [string, string, string, number, number]>>;
  cashRow: (book: string, vchNo: string) => Promise<Array<Record<string, unknown>>>;
  setLockDate: (value: string | null) => Promise<number>;
  close: () => Promise<void>;
}

/**
 * Provisions company 01 of `tenantId`, a customer pair, the users and their rights, and a session for each user. The clerk
 * may open the Cash/Bank menus and edit, never delete (FRM_DELETE 'N', the desktop's `UserDelete`, TR_CASH.cs:2384).
 */
export async function openCashBankFixture(tenantId: string): Promise<CashBankFixture> {
  assertIsolatedTestDatabase();
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } },
  });
  const runtime = new PrismaClient();
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const query = <T>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
  const wipe = async (tenant = tenantId) => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenant);
  };
  await wipe();
  await seedCompany(runtime, tenantId, '01');
  // The fixed fiscal year the vouchers are dated in, beside the one seedCompany opened around "today".
  await exec(
    `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
     SELECT $1::text,'01',$2::text,'2026-04-01'::timestamp,'2027-03-31'::timestamp
      WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "CO_YEAR"=$2::text)`,
    tenantId,
    YEAR,
  );
  for (const [code, name] of [
    ['CUST01', 'First Customer'],
    ['CUST02', 'Second Customer'],
  ])
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,'10')`,
      tenantId,
      code,
      name,
    );
  const rights: Array<[string, string, string]> = [
    // [user, FRM_DELETE, the USER_SET sub menus the user may open]
    [CASHIER, 'Y', 'Cash Received|Cash Payment|Multi-Party Receipt|Bank Received|Bank Payment'],
    [CLERK, 'N', 'Cash Received|Cash Payment|Bank Received|Bank Payment'],
  ];
  for (const [login, deleteRight, subMenus] of rights) {
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
      tenantId,
      login,
      await hashPassword(PASSWORD),
    );
    for (const subMenu of subMenus.split('|'))
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Transaction',$3,'Y','Y',$4,'Y')`,
        tenantId,
        login,
        subMenu,
        deleteRight,
      );
  }
  const app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
  const cookies = new Map<string, string>();
  for (const [login] of rights) {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: login, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookies.set(
      login,
      (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; '),
    );
  }
  return {
    owner,
    runtime,
    app,
    tenantId,
    exec,
    query,
    wipe,
    request: (method, url, payload, as = CASHIER) =>
      app.inject({
        method,
        url,
        headers: { cookie: cookies.get(as) ?? '' },
        ...(payload === undefined ? {} : { payload: payload as any }),
      }),
    slots: (book) =>
      query(
        `SELECT "SR_NO"::int sr,"AC_CODE" ac,"AC_NAME" name FROM "BOOK_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"=$2 ORDER BY "SR_NO"`,
        tenantId,
        book,
      ),
    ledger: async (book, vchNo) =>
      (
        await query<
          Array<{ k: string; ac: string; ld: string; dr: number; cr: number; chq: string }>
        >(
          `SELECT trim(substring("LEDR_KEY" from 22)) k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr,
                  coalesce("CHQ_NO",'') chq
             FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$4 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
          tenantId,
          book,
          vchNo,
          YEAR,
        )
      ).map((r) => [r.k, r.ac, r.ld, r.dr, r.cr, r.chq] as const),
    dayBook: async (book, vchNo) =>
      (
        await query<Array<{ k: string; ac: string; ld: string; dr: number; cr: number }>>(
          `SELECT regexp_replace(substring("LEDR_KEY" from 22),'\\s+','','g') k,"AC_CODE" ac,"LD_CODE" ld,
                  "DR_AMT"::float dr,"CR_AMT"::float cr
             FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$4 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "LEDR_KEY"`,
          tenantId,
          book,
          vchNo,
          YEAR,
        )
      ).map((r) => [r.k, r.ac, r.ld, r.dr, r.cr] as const),
    cashRow: async (book, vchNo) =>
      (
        await query<Array<Record<string, unknown>>>(
          `SELECT "SR_NO"::int sr,"AC_CODE" ac,"REC_AMT"::float rec,"BANK_CHARGES"::float charges,"CHQ_NO" chq,
                  "CLR_DATE"::text clr,"CHQ_PRINT_NAME" payee,"BANK_NAME" bank,"VCH_DATE"::text vd
             FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$4 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
          tenantId,
          book,
          vchNo,
          YEAR,
        )
      ).map((r) => ({ ...r, clr: String(r.clr).slice(0, 10), vd: String(r.vd).slice(0, 10) })),
    setLockDate: (value) =>
      exec(
        `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
        value,
      ),
    close: async () => {
      await app.close();
      await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    },
  };
}

type Row = Record<string, unknown>;
const VOLATILE = ['row_id', 'id', 'ts'] as const;
const withoutVolatile = (row: Row): Row =>
  Object.fromEntries(
    Object.entries(row)
      .filter(([column]) => !(VOLATILE as readonly string[]).includes(column))
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/**
 * A diff by what the rows say. An edit deletes and writes its rows again, which renews their row ids, and the request log
 * stamps its own id and clock; those are set aside, and an added row that has an identical removed twin cancels with it.
 * What is left is what the save changed.
 */
export function valueDiff(diff: TenantDiff): TenantDiff {
  const out: TenantDiff = { added: {}, removed: {} };
  for (const table of new Set([...Object.keys(diff.added), ...Object.keys(diff.removed)])) {
    const gone = new Map<string, number>();
    for (const row of diff.removed[table] ?? []) {
      const key = JSON.stringify(withoutVolatile(row));
      gone.set(key, (gone.get(key) ?? 0) + 1);
    }
    const plus: Row[] = [];
    for (const row of diff.added[table] ?? []) {
      const clean = withoutVolatile(row);
      const key = JSON.stringify(clean);
      const left = gone.get(key) ?? 0;
      if (left > 0) gone.set(key, left - 1);
      else plus.push(clean);
    }
    const minus: Row[] = [];
    for (const row of diff.removed[table] ?? []) {
      const clean = withoutVolatile(row);
      const key = JSON.stringify(clean);
      const left = gone.get(key) ?? 0;
      if (left > 0) {
        gone.set(key, left - 1);
        minus.push(clean);
      }
    }
    if (plus.length) out.added[table] = plus;
    if (minus.length) out.removed[table] = minus;
  }
  return out;
}

/**
 * The rows of a diff that sit outside the scope a save was made in (company 01, location 01, `YEAR`): empty when the
 * save touched nothing of another company, location or year. Rows of tables with no scope columns are not judged.
 */
export function outsideScope(
  diff: TenantDiff,
  scope = { coCode: '01', lcCode: '01', coYear: YEAR },
): Row[] {
  const outside: Row[] = [];
  for (const side of [diff.added, diff.removed])
    for (const [table, rows] of Object.entries(side))
      for (const row of rows)
        if (
          'CO_CODE' in row &&
          (row.CO_CODE !== scope.coCode ||
            ('LC_CODE' in row && row.LC_CODE !== scope.lcCode) ||
            ('CO_YEAR' in row && row.CO_YEAR !== scope.coYear))
        )
          outside.push({ table, ...withoutVolatile(row) });
  return outside;
}

/**
 * What an edit changed, row by row: the removed rows of a table paired with the added ones in the order the writer writes
 * them, each pair as the columns whose value differs `{ column: [was, now] }` (a pair with no difference is not listed).
 */
export function changedColumns(
  diff: TenantDiff,
  table: string,
  keyColumn: string,
): Array<{ key: unknown; changes: Record<string, [unknown, unknown]> }> {
  const byKey = (rows: Row[] | undefined) =>
    [...(rows ?? [])].sort((a, b) => String(a[keyColumn]).localeCompare(String(b[keyColumn])));
  const was = byKey(diff.removed[table]);
  const now = byKey(diff.added[table]);
  expect(
    now.map((r) => r[keyColumn]),
    `${table} rows written again`,
  ).toEqual(was.map((r) => r[keyColumn]));
  return was.map((before, i) => ({
    key: before[keyColumn],
    changes: Object.fromEntries(
      Object.keys({ ...before, ...now[i] })
        .filter((column) => !(VOLATILE as readonly string[]).includes(column))
        .filter((column) => JSON.stringify(before[column]) !== JSON.stringify(now[i]![column]))
        .map((column) => [column, [before[column], now[i]![column]] as [unknown, unknown]]),
    ),
  }));
}
