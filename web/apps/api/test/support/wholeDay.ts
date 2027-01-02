import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { expect, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import {
  parseDataRefreshArgs,
  runDataRefreshCommand,
} from '../../src/modules/utilities/dataRefreshCommand.js';
import { refreshFindings } from '../../src/modules/utilities/refreshFindings.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

export type Json = Record<string, any>;
export const no5 = (value: unknown) => String(value).padStart(5, '0');

export const PASSWORD = 'Whole-Day-Shop!2026';
const SECRET = 'whole-day-shop-route-test-signing-secret-over-32-chars';
export const LOGIN = 'dayshop';

export interface Shop {
  tenantId: string;
  owner: PrismaClient;
  year: string;
  exec: (sql: string, ...params: unknown[]) => Promise<number>;
  rows: <T = Json>(sql: string, ...params: unknown[]) => Promise<T[]>;
  call: (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
    headers?: Record<string, string>,
  ) => Promise<Json>;
  /** Signs a login in and gives its cookie, for a second user beside the shop's own. */
  signIn: (loginName: string) => Promise<string>;
  ok: (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => Promise<Json>;
  /** Opens a voucher for its version and deletes it, as the screens' Delete button does. */
  remove: (url: string, query: string) => Promise<Json>;
  setClock: (iso: string) => void;
  openYear: (year: string) => Promise<void>;
  /**
   * The Data Refresh server command (src/data-refresh.ts) for this shop's company 01 and location 01 in the open year
   * unless the words name another, as the shop's own login with its password from the environment; `json` is its
   * output, `code` its exit code (2: a check found something).
   */
  command: (words: string[]) => Promise<{ code: number; json: Json }>;
  /** What Data Refresh would still put right in company 01, location 01 of a year (refreshFindings.ts). */
  refreshFindings: (year: string) => ReturnType<typeof refreshFindings>;
  close: () => Promise<void>;
}

export async function openShop(
  tenantId: string,
  clock: string,
  edition: 'L' | 'E' = 'L',
): Promise<Shop> {
  assertIsolatedTestDatabase();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(clock));
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const runtime = new PrismaClient();
  const exec = (sql: string, ...params: unknown[]) =>
    owner.$executeRawUnsafe(sql, tenantId, ...params);
  const rows = <T = Json>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, tenantId, ...params) as Promise<T[]>;
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    // An applied repair's run record is immutable; the purge switch lets a test shop be wiped (the server command's
    // applies leave such records).
    await owner.$transaction(
      async (tx: any) => {
        await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
        for (const { table_name } of tables)
          await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
      },
      { timeout: 300_000 },
    );
  };
  await wipe();
  await seedCompany(runtime, tenantId, '01', { coName: 'Whole Day', lcCode: '01' });
  await exec(
    `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
     VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
    LOGIN,
    await hashPassword(PASSWORD),
  );
  const app: FastifyInstance = await buildApp({
    prisma: runtime,
    secret: SECRET,
    secureCookies: false,
    edition: { code: edition, beta: false },
  });
  let cookie = '';
  const shop: Shop = {
    tenantId,
    owner,
    year: '',
    exec,
    rows,
    signIn: async (loginName) => {
      const r = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: shop.year, loginName, password: PASSWORD },
      });
      expect(r.statusCode, r.body).toBe(200);
      const set = r.headers['set-cookie'];
      return (Array.isArray(set) ? set : [set ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    },
    call: async (method, url, payload, headers = {}) => {
      const r = await app.inject({
        method,
        url,
        headers: { cookie, ...headers },
        ...(payload === undefined ? {} : { payload: payload as never }),
      });
      return { status: r.statusCode, body: r.body, json: r.json.bind(r), headers: r.headers };
    },
    ok: async (method, url, payload) => {
      const r = await shop.call(method, url, payload);
      expect([200, 201], `${method} ${url}: ${r.body}`).toContain(r.status);
      return JSON.parse(r.body || '{}') as Json;
    },
    remove: async (url, query) => {
      const view = await shop.ok('GET', `${url}?${query}`);
      const expectedVersion = view.version as string | undefined;
      const book = new URLSearchParams(query).get('coBook') ?? undefined;
      const r = await shop.call(
        'DELETE',
        `${url}?${query}${expectedVersion ? `&expectedVersion=${expectedVersion}` : ''}`,
        { expectedVersion, book },
      );
      return { status: r.status, ...(JSON.parse(r.body || '{}') as Json) };
    },
    setClock: (iso) => void vi.setSystemTime(new Date(iso)),
    command: async (words) => {
      const out: string[] = [];
      const [command, ...rest] = words;
      const code = await runDataRefreshCommand(
        runtime,
        parseDataRefreshArgs([
          command!,
          ...['--tenant', tenantId, '--company', '01', '--location', '01', '--year', shop.year],
          ...rest,
          '--json',
        ]),
        { DATACARE_OPERATOR_PASSWORD: PASSWORD },
        (line) => out.push(line),
      );
      return { code, json: JSON.parse(out.at(-1) ?? 'null') as Json };
    },
    refreshFindings: (year) =>
      refreshFindings(runtime, { tenantId, coCode: '01', lcCode: '01', coYear: year }),
    openYear: async (year) => {
      shop.year = year;
      cookie = await shop.signIn(LOGIN);
    },
    close: async () => {
      await app.close();
      await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
      vi.useRealTimers();
    },
  };
  return shop;
}

/**
 * The proof that a day of normal use needs no Data Refresh (owner decision, 2 Jan 2027): at the end of the day nothing of
 * the former screen finds anything to put right, in each year given (refreshFindings.ts). A finding names a screen to mend.
 */
export async function expectNothingToRefresh(shop: Shop, years: string[]): Promise<void> {
  const found: string[] = [];
  for (const year of years)
    for (const finding of await shop.refreshFindings(year))
      found.push(
        `${year} ${finding.id}: ${JSON.stringify(finding.diffs)} ${finding.samples.join(' | ')}`,
      );
  expect(found).toEqual([]);
}
