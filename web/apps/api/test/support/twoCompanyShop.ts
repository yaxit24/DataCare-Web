import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { expect } from 'vitest';
import { buildApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * One shop with companies 01 and 02 set up alike (same codes, own names), signed in to each, for the tests that prove
 * work in one never touches the other. Row level security keeps tenants apart, not companies, so a statement that
 * forgets CO_CODE is caught only by looking at the other company's rows.
 */
export const PASSWORD = 'Two-Companies!2026';
const SECRET = 'two-companies-route-test-signing-secret-over-thirty-two-chars';
export const LOGIN = 'boss';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
export const YEAR = `${startYear}-${startYear + 1}`;
export const NEXT_YEAR = `${startYear + 1}-${startYear + 2}`;
export const DAY = `${startYear}-06-15`;
export const YEAR_RANGE = `fromDate=${startYear}-04-01&toDate=${startYear + 1}-03-31`;

export type Co = '01' | '02';
/** [the company that works, the company that must not change], both ways round. */
export const BOTH_WAYS: Array<[Co, Co]> = [
  ['02', '01'],
  ['01', '02'],
];
export const FACTS: Record<
  Co,
  { name: string; address: string; gstin: string; party: string; phone: string }
> = {
  '01': {
    name: 'FIRST SHOP JEWELS',
    address: 'FIRST SHOP ROAD',
    gstin: '24AAAAA0000A1Z5',
    party: 'FIRST SHOP PARTY',
    phone: '1111111111',
  },
  '02': {
    name: 'SECOND SHOP JEWELS',
    address: 'SECOND SHOP ROAD',
    gstin: '24BBBBB0000B1Z5',
    party: 'SECOND SHOP PARTY',
    phone: '2222222222',
  },
};

/** Table name to its rows (each as JSON text, row id included), for one company. */
export type CompanyRows = Record<string, string[]>;

interface Reply {
  statusCode: number;
  body: string;
  rawPayload: Buffer;
  headers: Record<string, unknown>;
  json: () => any;
}

export interface TwoCompanyShop {
  owner: PrismaClient;
  runtime: PrismaClient;
  app: FastifyInstance;
  tenantId: string;
  /** Tables besides the ones provisioning fills that hold a row for both companies. */
  sentinels: string[];
  exec: (sql: string, ...params: unknown[]) => Promise<number>;
  rows: (sql: string, ...params: unknown[]) => Promise<Array<Record<string, any>>>;
  signIn: (co: Co) => Promise<void>;
  cookie: (co: Co) => string;
  call: (
    co: Co,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
    headers?: Record<string, string>,
  ) => Promise<Reply>;
  snapshot: (co: Co) => Promise<CompanyRows>;
  /** Runs `act` and requires that no row of any of `companies` was added, changed or removed. */
  unchanged: (companies: Co[], act: () => Promise<unknown>) => Promise<void>;
  /** Runs `act` as work of `co`: `co` changes in every table of `writes`, the other company in none at all. */
  apart: (co: Co, writes: string[], act: () => Promise<unknown>) => Promise<void>;
  /** One sale to CUST01 on the SL book of `co`; answers its voucher number. */
  sell: (co: Co) => Promise<number>;
  close: () => Promise<void>;
}

export const changedTables = (before: CompanyRows, after: CompanyRows): string[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((table) => JSON.stringify(before[table] ?? []) !== JSON.stringify(after[table] ?? []))
    .sort();

export async function openTwoCompanyShop(tenantId: string): Promise<TwoCompanyShop> {
  assertIsolatedTestDatabase();
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } },
  });
  const runtime = new PrismaClient();
  const cookies: Partial<Record<Co, string>> = {};
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const rows: TwoCompanyShop['rows'] = (sql, ...params) =>
    owner.$queryRawUnsafe(sql, ...params) as Promise<Array<Record<string, any>>>;

  const tablesWith = async (column: string): Promise<string[]> =>
    (
      await rows(
        `SELECT c.table_name AS name FROM information_schema.columns c
           JOIN information_schema.tables t USING (table_schema,table_name)
          WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name IN ('tenant_id',$1)
          GROUP BY c.table_name HAVING count(*)=2 ORDER BY c.table_name`,
        column,
      )
    ).map((row) => String(row.name));
  // Every request writes its own audit row and touches its own session row; the tests look at those two by name.
  const NOT_COMPARED = new Set(['audit_log', 'auth_session']);
  const upper = await tablesWith('CO_CODE');
  const lower = (await tablesWith('co_code')).filter((table) => !NOT_COMPARED.has(table));
  const everyRow = [
    ...upper.map((table) => ({ table, column: 'CO_CODE' })),
    ...lower.map((table) => ({ table, column: 'co_code' })),
  ]
    .map(
      ({ table, column }) =>
        `SELECT '${table}' AS name, to_jsonb(t)::text AS row FROM "${table}" t WHERE tenant_id=$1 AND "${column}"::text=$2`,
    )
    .join(' UNION ALL ');

  const snapshot = async (co: Co): Promise<CompanyRows> => {
    const out: CompanyRows = {};
    for (const { name, row } of await rows(everyRow, tenantId, co)) (out[name] ??= []).push(row);
    for (const list of Object.values(out)) list.sort();
    return out;
  };

  const wipe = async () => {
    const all = await rows(
      `SELECT DISTINCT c.table_name AS name FROM information_schema.columns c
         JOIN information_schema.tables t USING (table_schema,table_name)
        WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name='tenant_id'`,
    );
    await owner.$transaction(
      async (tx: any) => {
        await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge" = 'on'`);
        for (const { name } of all)
          await tx.$executeRawUnsafe(`DELETE FROM "${name}" WHERE tenant_id=$1`, tenantId);
      },
      { timeout: 60_000 },
    );
  };

  /** One generic row, for both companies, in each company table that is still empty: a wipe without CO_CODE shows. */
  const seedSentinels = async (): Promise<string[]> => {
    const done: string[] = [];
    const filled = await snapshot('01');
    for (const table of upper) {
      if (filled[table]) continue;
      const columns = await rows(
        `SELECT column_name AS name, data_type AS type FROM information_schema.columns
          WHERE table_schema='public' AND table_name=$1 AND is_nullable='NO' AND column_default IS NULL
            AND is_generated='NEVER' AND identity_generation IS NULL AND column_name NOT IN ('tenant_id','CO_CODE')`,
        table,
      );
      const value = (type: string): string => {
        if (/char|text/.test(type)) return `'9'`;
        if (/int|numeric|double|real/.test(type)) return '9';
        if (/timestamp|date/.test(type)) return 'now()';
        if (type === 'boolean') return 'false';
        if (/json/.test(type)) return `'{}'`;
        return type === 'uuid' ? 'gen_random_uuid()' : 'NULL';
      };
      const names = ['tenant_id', 'CO_CODE', ...columns.map((c) => String(c.name))]
        .map((name) => `"${name}"`)
        .join(',');
      const values = columns.map((c) => `,${value(String(c.type))}`).join('');
      try {
        await exec(
          `INSERT INTO "${table}"(${names}) VALUES ($1,'01'${values}),($1,'02'${values})`,
          tenantId,
        );
        done.push(table);
      } catch {
        // A table whose constraints a generic row cannot meet is covered by the rows the tests write, or not at all.
      }
    }
    return done;
  };

  const seedShop = async (co: Co) => {
    const facts = FACTS[co];
    await seedCompany(runtime, tenantId, co, { coName: facts.name, lcCode: '01' });
    await exec(
      `UPDATE "CO_MAST" SET "CO_NAME"=$3,"CO_ADD1"=$4,"CO_GST_NO"=$5,"CO_PHONE"=$6
        WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenantId,
      co,
      facts.name,
      facts.address,
      facts.gstin,
      facts.phone,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,$2,'01','GOLD JEWELLERY','SALES','PURCHASE')`,
      tenantId,
      co,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,$2,'GOLD','GOLD ORNAMENT','G','01')`,
      tenantId,
      co,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,$2,'01','CUST01',$3,'L','30')`,
      tenantId,
      co,
      facts.party,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,$2,$3,$4,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      co,
      LOGIN,
      await hashPassword(PASSWORD),
    );
  };

  await wipe();
  await seedShop('01');
  await seedShop('02');
  const sentinels = await seedSentinels();
  const app = await buildApp({
    prisma: runtime,
    secret: SECRET,
    secureCookies: false,
    rendererProbe: async () => ({ available: true, engine: 'playwright-chromium' }),
  });
  const send = (options: Record<string, unknown>): Promise<Reply> =>
    app.inject(options as any) as any;
  const signIn = async (co: Co) => {
    const response = await send({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: co, lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'] as string | string[] | undefined;
    cookies[co] = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };
  const call: TwoCompanyShop['call'] = (co, method, url, payload, headers = {}) =>
    send({
      method,
      url,
      headers: { cookie: cookies[co] ?? '', ...headers },
      ...(payload === undefined ? {} : { payload }),
    });
  const unchanged: TwoCompanyShop['unchanged'] = async (companies, act) => {
    const before = await Promise.all(companies.map(snapshot));
    await act();
    const after = await Promise.all(companies.map(snapshot));
    companies.forEach((co, i) => {
      const tables = changedTables(before[i]!, after[i]!);
      expect(tables, `company ${co} was touched in ${tables.join(', ')}`).toEqual([]);
    });
  };
  const apart: TwoCompanyShop['apart'] = async (co, writes, act) => {
    const own = await snapshot(co);
    await unchanged([co === '01' ? '02' : '01'], act);
    // The work did happen, so the other company's silence says something.
    expect(changedTables(own, await snapshot(co))).toEqual(expect.arrayContaining(writes));
  };
  const sell = async (co: Co) => {
    const saved = await call(co, 'POST', '/sales', {
      coBook: 'SL',
      acCode: 'CUST01',
      vchDate: DAY,
      taxRatePct: 3,
      interState: false,
      lines: [{ itCode: 'GOLD', pcs: 1, grossWt: 10, netWt: 10, rate: 6000 }],
    });
    expect(saved.statusCode, saved.body).toBe(201);
    return Number(saved.json().vchNo);
  };
  await signIn('01');
  await signIn('02');
  return {
    ...{ owner, runtime, app, tenantId, sentinels, exec, rows, signIn, call, snapshot },
    ...{ unchanged, apart, sell },
    cookie: (co) => cookies[co] ?? '',
    close: async () => {
      await app.close();
      await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    },
  };
}
