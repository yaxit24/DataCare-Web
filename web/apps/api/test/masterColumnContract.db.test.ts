import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { MASTERS } from '../src/modules/masters/configs.js';
import {
  BACKUP_EXCLUDED_SECRETS,
  looksSecret,
} from '../src/modules/ops/backupTenantConfigPolicy.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The generic master routes work on explicit columns: a list never carries an integration credential, only whether one is
 * saved (`<COLUMN>_IS_SET`); a save accepts the master's own columns by their exact names and answers 400 to any other key;
 * a save without a new credential keeps the stored one.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'master-column-contract';
const PASSWORD = 'Master-Column-Contract!2026';
const SECRET = 'master-column-contract-test-signing-secret-thirty';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const MARK = 'STORED-CREDENTIAL';

(enabled ? describe : describe.skip)('generic master column contract', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) =>
    owner.$executeRawUnsafe(sql, tenantId, ...params);
  const rows = (sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(sql, tenantId, ...params) as Promise<Array<Record<string, any>>>;
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as never });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01', { lcCode: '01' });
    await seedCompany(runtime, tenantId, '02', { lcCode: '01' });
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01','boss',$2,'ADMIN','Y','Y','Y','N')`,
      await hashPassword(PASSWORD),
    );
    await exec(
      `UPDATE "CO_MAST" SET "URL_PWD"=$2,"MAIL_API"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      MARK,
    );
    await exec(
      `INSERT INTO "DG_GOLD_MAST"(tenant_id,"CO_CODE","COUNTRY_CODE","API_KEY") VALUES ($1,'01','IN',$2)`,
      MARK,
    );
    await exec(
      `INSERT INTO "E_MAST"(tenant_id,"CO_CODE","ASP_ID","ASP_PWD","E_LOGIN_PWD") VALUES ($1,'01','ASP',$2,$2)`,
      MARK,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: 'boss', password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const setCookie = response.headers['set-cookie'];
    cookie = (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it.each(Object.keys(MASTERS))('GET /masters/%s carries no credential column', async (name) => {
    const response = await call('GET', `/masters/${name}`);
    expect(response.statusCode, response.body.slice(0, 200)).toBe(200);
    expect(response.body.includes(MARK)).toBe(false);
    const table = MASTERS[name]!.table;
    for (const row of response.json() as Array<Record<string, unknown>>)
      expect(
        Object.entries(row).filter(
          ([column, value]) =>
            looksSecret(table, column) &&
            !(column.endsWith('_IS_SET') && typeof value === 'boolean'),
        ),
      ).toEqual([]);
  });

  it('the list says whether a credential is saved', async () => {
    const list = async (name: string) => (await call('GET', `/masters/${name}`)).json();
    const company = (await list('companies'))[0];
    expect(company).toMatchObject({ CO_CODE: '01', URL_PWD_IS_SET: true, MAIL_API_IS_SET: true });
    expect((await list('gold-rate'))[0]).toMatchObject({
      COUNTRY_CODE: 'IN',
      API_KEY_IS_SET: true,
    });
    expect((await list('einvoice-gsp'))[0]).toMatchObject({
      ASP_ID: 'ASP',
      ASP_PWD_IS_SET: true,
      E_LOGIN_PWD_IS_SET: true,
    });
    const meta = (await call('GET', '/masters/gold-rate/meta')).json();
    expect(meta.formFields.find((f: any) => f.col === 'API_KEY')).toMatchObject({ secret: true });
  });

  it('every reviewed credential of a master table is a credential field of that master', () => {
    const tables = new Set(Object.values(MASTERS).map((config) => config.table));
    for (const { table, column } of BACKUP_EXCLUDED_SECRETS)
      if (tables.has(table)) expect(looksSecret(table, column), `${table}.${column}`).toBe(true);
  });

  it('a save without a new credential keeps the stored one; a new one replaces it', async () => {
    const stored = async () =>
      (
        await rows(`SELECT "API_KEY" k,"GOLD_CONV"::float g FROM "DG_GOLD_MAST" WHERE tenant_id=$1`)
      )[0];
    for (const payload of [
      { COUNTRY_CODE: 'IN', GOLD_CONV: '11' },
      { COUNTRY_CODE: 'IN', GOLD_CONV: '12', API_KEY: '' },
      { COUNTRY_CODE: 'IN', GOLD_CONV: '13', API_KEY: null },
    ]) {
      const response = await call('PUT', '/masters/gold-rate', payload);
      expect(response.statusCode, response.body).toBe(200);
      expect(await stored()).toEqual({ k: MARK, g: Number(payload.GOLD_CONV) });
    }
    const replaced = await call('PUT', '/masters/gold-rate', {
      COUNTRY_CODE: 'IN',
      API_KEY: 'REPLACEMENT',
    });
    expect(replaced.statusCode, replaced.body).toBe(200);
    expect((await stored())!.k).toBe('REPLACEMENT');
    await exec(`UPDATE "DG_GOLD_MAST" SET "API_KEY"=$2 WHERE tenant_id=$1`, MARK);
  });

  it('the Company screen reads no credential and its save keeps the stored ones', async () => {
    const read = await call('GET', '/company-identity/01');
    expect(read.statusCode, read.body).toBe(200);
    expect(read.body.includes(MARK)).toBe(false);
    const { version, lockDate: _lockDate, ...identity } = read.json();
    const fields = Object.fromEntries(
      Object.entries(identity)
        .filter(([key]) => /^[A-Z0-9_]+$/.test(key))
        .map(([key, value]) => [key, String(value ?? '')]),
    );
    const saved = await call('PUT', '/company-identity', {
      ...fields,
      CO_CITY: 'RAJKOT',
      expectedVersion: version,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.body.includes(MARK)).toBe(false);
    expect(
      await rows(
        `SELECT "CO_CITY","URL_PWD","MAIL_API" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      ),
    ).toEqual([{ CO_CITY: 'RAJKOT', URL_PWD: MARK, MAIL_API: MARK }]);
    for (const url of ['/company-identity/print', '/context/companies'])
      expect((await call('GET', url)).body.includes(MARK)).toBe(false);
  });

  const snapshot = () =>
    rows(
      `SELECT "CO_CODE","LC_CODE","AC_CODE","AC_NAME" FROM "AC_MAST"
        WHERE tenant_id=$1 AND "AC_CODE" IN ('WALKIN','MOVED') ORDER BY 1,2,3`,
    );
  const OTHER_KEYS = [
    'CO_CODE ',
    ' CO_CODE',
    'CO-CODE',
    '\tCO_CODE',
    'CO_CODE\u00a0',
    'co_code',
    'LC_CODE ',
    'LC-CODE',
    'AC_CODE ',
    'AC-CODE',
    'AC"CODE',
    'row_id',
    'AC_UNKNOWN',
    '',
  ];
  it.each(OTHER_KEYS)('an account update answers 400 to the key %j', async (key) => {
    const before = await snapshot();
    const value = key.trim().toUpperCase().startsWith('AC') ? 'MOVED' : '02';
    const response = await call('PUT', '/masters/accounts', {
      AC_CODE: 'WALKIN',
      AC_NAME: 'RENAMED',
      [key]: value,
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json()).toMatchObject({ error: 'unknown-columns', columns: [key] });
    expect(await snapshot()).toEqual(before);
  });
  it.each(OTHER_KEYS)('an account create answers 400 to the key %j', async (key) => {
    const response = await call('POST', '/masters/accounts', {
      AC_CODE: 'NEWKEY',
      AC_NAME: 'NEW',
      [key]: '02',
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json()).toMatchObject({ error: 'unknown-columns' });
    expect(await rows(`SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"='NEWKEY'`)).toEqual(
      [],
    );
  });

  it('items and groups refuse a second spelling of their own code', async () => {
    const saved = await call('POST', '/masters/groups', { GR_CODE: 'Z1', GR_NAME: 'ZED' });
    expect(saved.statusCode, saved.body).toBe(201);
    const item = await call('POST', '/masters/items', { IT_CODE: 'ZIT', IT_NAME: 'ZED ITEM' });
    expect(item.statusCode, item.body).toBe(201);
    for (const [name, payload] of [
      ['groups', { GR_CODE: 'Z1', 'GR_CODE ': 'Z9', GR_NAME: 'ZED' }],
      ['groups', { GR_CODE: 'Z1', 'GR-CODE': 'Z9', GR_NAME: 'ZED' }],
      ['items', { IT_CODE: 'ZIT', 'IT_CODE ': 'Z9', IT_NAME: 'ZED ITEM' }],
      ['items', { IT_CODE: 'ZIT', 'IT-CODE': 'Z9', IT_NAME: 'ZED ITEM' }],
    ] as const) {
      const response = await call('PUT', `/masters/${name}`, payload);
      expect(response.statusCode, response.body).toBe(400);
    }
    expect(
      await rows(`SELECT "GR_CODE" FROM "GROUP_MAST" WHERE tenant_id=$1 AND "GR_NAME"='ZED'`),
    ).toEqual([{ GR_CODE: 'Z1' }]);
    expect(
      await rows(`SELECT "IT_CODE" FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_NAME"='ZED ITEM'`),
    ).toEqual([{ IT_CODE: 'ZIT' }]);
  });

  it('a CSV import row ignores the read-only columns an export carries and refuses an unknown heading', async () => {
    const exported = { row_id: '1', tenant_id: 'x', MAIN_USER: 'x', DATA_TRFR: '' };
    const response = await call('POST', '/masters/groups/import', {
      rows: [
        { ...exported, CO_CODE: '01', GR_CODE: 'Z2', GR_NAME: 'ZED TWO' },
        { GR_CODE: 'Z3', GR_NAME: 'ZED THREE', 'GR-CODE': 'Z4' },
      ],
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      created: 1,
      failed: 1,
      errors: [{ row: 2, error: 'unknown columns: GR-CODE' }],
      ignoredColumns: ['MAIN_USER', 'DATA_TRFR'],
    });
  });

  // What the master screen itself sends: New posts every form field, Edit the form fields and the keys.
  const WRITABLE = Object.entries(MASTERS).filter(
    ([, config]) => !config.dedicatedWriter && config.table !== 'COL_MAST',
  );
  it.each(WRITABLE)('the %s screen creates and edits a record', async (name, config) => {
    const meta = (await call('GET', `/masters/${name}/meta`)).json();
    const fields: Array<{ col: string; type?: string }> =
      meta.formFields ?? meta.requiredColumns.map((col: string) => ({ col }));
    const form: Record<string, string> = Object.fromEntries(
      fields.map(({ col }) => [col, col === 'CO_CODE' || col === 'LC_CODE' ? '01' : '']),
    );
    for (const col of [...config.keyColumns, ...config.requiredColumns])
      if (!['CO_CODE', 'LC_CODE'].includes(col))
        form[col] =
          col === 'VCH_DATE'
            ? `${startYear}-06-15`
            : col === 'CO_YEAR'
              ? YEAR
              : col === 'SR_NO'
                ? '7'
                : config.table === 'MSG_MAST'
                  ? 'Z'
                  : name === 'customers'
                    ? 'Z8'
                    : 'Z7';
    // An edition above Lite and a location master keyed by the session's own location: replace the seeded row.
    if (name === 'locations')
      await exec(`DELETE FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`);
    if (name === 'years')
      await exec(`DELETE FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`);
    if (name === 'einvoice-gsp') await exec(`DELETE FROM "E_MAST" WHERE tenant_id=$1`);
    const created = await call('POST', `/masters/${name}`, form);
    expect(created.statusCode, `${name}: ${created.body}`).toBe(201);
    const list = (await call('GET', `/masters/${name}`)).json() as Array<Record<string, any>>;
    const row = list.find((r) =>
      config.keyColumns.every(
        (k) =>
          k === 'VCH_DATE' ||
          k === 'CO_CODE' ||
          k === 'LC_CODE' ||
          String(r[k]) === String(form[k]),
      ),
    );
    expect(row, name).toBeTruthy();
    const edited = Object.fromEntries(
      [...new Set([...meta.keyColumns, ...fields.map((f) => f.col)])]
        .filter((col) => col in row!)
        // The list answers a date key as a timestamp; the record is identified by its day.
        .map((col) => [col, col === 'VCH_DATE' ? String(row![col]).slice(0, 10) : row![col]]),
    );
    // Item City has no column an operator edits besides its key.
    if (Object.keys(edited).every((c) => c === 'MAIN_USER' || config.keyColumns.includes(c)))
      return;
    const updated = await call('PUT', `/masters/${name}`, edited);
    expect(updated.statusCode, `${name}: ${updated.body}`).toBe(200);
  });
});
