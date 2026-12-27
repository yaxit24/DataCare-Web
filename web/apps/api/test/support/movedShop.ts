/**
 * A shop that was moved over from the desktop (WP-53 S8): the desktop's own template company 01, with its number codes and
 * location 00, written as an extraction and brought in with the move's own `loadTrial` and `openTrial`.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@datacare/db';
import { expect, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { openImportedCompany } from '../../src/modules/rbac/userMaster.js';
import { loadKnowledge } from '../../../../tools/cutover/inventory.mjs';
import { clearTrial, loadTrial, openTrial } from '../../../../tools/cutover/load.mjs';
import { openExtract, prepare } from '../../../../tools/cutover/transform.mjs';
import { writeExtraction } from '../../../../tools/cutover/test/extraction.mjs';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

type Row = Record<string, unknown>;
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

const TEMPLATE = [
  ...[
    'AC_GROUP',
    'AC_MAST',
    'BAL_GR',
    'BOOK_DATA',
    'BOOK_DETL',
    'BOOK_IDTL',
    'CO_SET',
    'CO_SET_NEW',
    'COL_MAST',
  ],
  ...[
    'CONV_MAST',
    'COUNTRY_MAST',
    'EMP_MAST',
    'GROUP_MAST',
    'ITEM_MAST',
    'LOCT_MAST',
    'MFG_MAST',
    'PRINT_MAST',
  ],
  ...['PRODUCT_MAST', 'STATE_MAST', 'TABLE_MAST', 'TAX_MAST', 'WEIGHT_MAST'],
];
const fixture = (table: string): Row[] =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/desktop-template/${table}.json`, import.meta.url), 'utf8'),
  ) as Row[];

/** Values as the extractor writes them: text, except that a float is written with 17 digits and a date without a zone. */
function asExtracted(value: unknown, type: string): string | null {
  if (value == null) return null;
  if (type === 'float' || type === 'real') return Number(value).toExponential(16);
  if (type === 'date') return String(value).slice(0, 10);
  if (type.includes('datetime')) return String(value).replace(/Z$/, '').padEnd(23, '0');
  return String(value);
}
const knowledge = loadKnowledge();
const { baseline } = knowledge as unknown as {
  baseline: Record<string, { columns: Record<string, { type: string | null }> }>;
};
function tableOf(name: string, rows: Row[]) {
  const names = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const type = (column: string) => baseline[name]?.columns[column]?.type ?? 'varchar';
  return {
    columns: Object.fromEntries(names.map((column) => [column, type(column)])),
    rows: rows.map((row) => names.map((column) => asExtracted(row[column], type(column)))),
    secret: names.filter((column) => /PWD|PASSWORD/.test(column)),
  };
}

export async function openMovedShop(tenantId: string, day: string, extra: Record<string, Row[]>) {
  assertIsolatedTestDatabase();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${day}T12:00:00+05:30`));
  const owner = new PrismaClient({ datasourceUrl: process.env.MIGRATE_DATABASE_URL! });
  const runtime = new PrismaClient();
  const folder = mkdtempSync(join(tmpdir(), 'moved-shop-'));
  const start = Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < 4 ? 1 : 0);
  const year = `${start}-${start + 1}`;
  const own = (rows: Row[]) => rows.filter((row) => (row.CO_CODE ?? '01') === '01');
  const all: Record<string, Row[]> = Object.fromEntries(
    TEMPLATE.map((name) => [name, own(fixture(name))]),
  );
  all.YEAR_MAST = [
    {
      ...fixture('YEAR_MAST')[0],
      CO_YEAR: year,
      OP_DATE: `${start}-04-01T00:00:00.000`,
      CL_DATE: `${start + 1}-03-31T00:00:00.000`,
    },
  ];
  all.CO_MAST = [{ CO_CODE: '01', CO_NAME: 'MOVED SHOP', LC_CODE: '00', CO_SNAME: 'MS' }];
  all.LOGIN_MAST = [{ CO_CODE: '01', LOGIN_NAME: 'OWNER', LOGIN_PWD: null, LOGIN_CATG: 'A' }];
  for (const [name, rows] of Object.entries(extra)) all[name] = [...(all[name] ?? []), ...rows];
  await clearTrial({ owner, app: runtime, tenant: tenantId });
  const from = writeExtraction(
    folder,
    Object.fromEntries(Object.entries(all).map(([name, rows]) => [name, tableOf(name, rows)])),
  );
  const { report } = prepare(openExtract(from), knowledge);
  expect(report.stops, JSON.stringify(report)).toEqual([]);
  await loadTrial({ owner, app: runtime, tenant: tenantId, from });
  const passwordFile = join(folder, 'owner.txt');
  await openTrial({
    ...{ app: runtime, tenant: tenantId, co: '01', login: 'OWNER', passwordFile },
    openCompany: openImportedCompany,
  });
  const app = await buildApp({
    prisma: runtime,
    secret: 'moved-shop-route-test-signing-secret-over-32-chars',
    secureCookies: false,
    edition: { code: 'L', beta: false },
  });
  // The one-time password must be changed at the first login; that has its own test (userMaster).
  await owner.$executeRawUnsafe(
    `UPDATE "LOGIN_MAST" SET "PASSWORD_RESET_REQUIRED"='N' WHERE tenant_id=$1`,
    tenantId,
  );
  const login = await app.inject({
    method: 'POST',
    url: '/auth/login',
    headers: { 'x-tenant-id': tenantId },
    payload: {
      ...{ coCode: '01', lcCode: '00', coYear: year, loginName: 'OWNER' },
      password: readFileSync(passwordFile, 'utf8').trim(),
    },
  });
  expect(login.statusCode, login.body).toBe(200);
  const cookie = [login.headers['set-cookie'] ?? []]
    .flat()
    .map((part) => part.split(';', 1)[0])
    .join('; ');
  const call = async (method: Method, url: string, payload?: unknown) => {
    const r = await app.inject({
      ...{ method, url, headers: { cookie } },
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
    return { status: r.statusCode, body: r.body };
  };
  return {
    year,
    call,
    ok: async (method: Method, url: string, payload?: unknown) => {
      const r = await call(method, url, payload);
      expect([200, 201], `${method} ${url}: ${r.body}`).toContain(r.status);
      return JSON.parse(r.body || '{}') as Record<string, any>;
    },
    rows: <T = Row>(sql: string, ...params: unknown[]) =>
      owner.$queryRawUnsafe(sql, tenantId, ...params) as Promise<T[]>,
    close: async () => {
      vi.useRealTimers(); // clearTrial keeps its own time in the run log
      await app.close();
      await clearTrial({ owner, app: runtime, tenant: tenantId });
      await runtime.$disconnect();
      await owner.$disconnect();
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
export type MovedShop = Awaited<ReturnType<typeof openMovedShop>>;
