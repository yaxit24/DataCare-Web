import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant, tenantTables } from './support/tenantSnapshot.js';

/**
 * Company milestone 1 containment. The desktop saves company identity and then opens Year Create
 * (MS_COMPANY.cs:6042-6224); Year Create copies the 17-family master set
 * (MS_YEAR.cs:1504-1595). Generic CO_MAST-only writes cannot preserve that atomic workflow.
 * The desktop delete is an unsafe unscoped cascade (MS_COMPANY.cs:6254-6418), so it is not ported.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'company-master-ct';
const PASSWORD = 'Company-Containment!2026';
const SECRET = 'company-containment-test-secret-over-thirty-two';
const ADMIN = 'companyadmin';
const MESSAGE =
  'Company uses a dedicated workflow for identity and provisioning; generic create, update, delete, and CSV import are unavailable.';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;

type Cookie = string;

(enabled ? describe : describe.skip)('Company generic-write containment through HTTP', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie: Cookie;
  let tables: string[];

  const wipe = async () => {
    for (const table of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
  };
  const snapshot = () => snapshotTenant(owner, TENANT, tables);
  const request = (method: string, url: string, payload?: unknown) =>
    app.inject({
      method: method as never,
      url,
      headers: { cookie },
      ...(payload === undefined ? {} : { payload: payload as never }),
    });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    tables = await tenantTables(owner);
    await wipe();
    await seedCompany(runtime, TENANT, '01', { coName: 'CONTAINMENT COMPANY' });
    const passwordHash = await hashPassword(PASSWORD);
    await owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      TENANT,
      ADMIN,
      passwordHash,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': TENANT },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: ADMIN, password: PASSWORD },
    });
    expect(login.statusCode, login.body).toBe(200);
    const setCookie = login.headers['set-cookie'];
    cookie = (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner && tables) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('round trips the dedicated identity route and refuses malformed, stale and default-delete commands', async () => {
    const opened = await request('GET', '/company-identity/01');
    expect(opened.statusCode, opened.body).toBe(200);
    const { version, ...identity } = opened.json();
    const malformed = await request('PUT', '/company-identity', { ...identity, CO_NAME: 'BAD' });
    expect(malformed.statusCode).toBe(400);
    const changed = await request('PUT', '/company-identity', {
      ...identity,
      CO_ADD1: 'IDENTITY ROAD',
      expectedVersion: version,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(changed.json().CO_ADD1).toBe('IDENTITY ROAD');
    const stale = await request('PUT', '/company-identity', {
      ...identity,
      CO_ADD1: 'LOST UPDATE',
      expectedVersion: version,
    });
    expect(stale.statusCode, stale.body).toBe(409);
    const reopened = await request('GET', '/company-identity/01');
    expect(reopened.json().CO_ADD1).toBe('IDENTITY ROAD');
    const removed = await request(
      'DELETE',
      `/company-identity/01?expectedVersion=${reopened.json().version}`,
    );
    expect(removed.statusCode, removed.body).toBe(400);
    expect(removed.json().message).toBe('You cant Delete Defoult company...');
  });

  it('rejects all generic mutations, changes no non-audit tenant table, and records exact rejection audits', async () => {
    const before = await snapshot();
    const created = await request('POST', '/masters/companies', {
      CO_CODE: '02',
      CO_NAME: 'UNSAFE CREATE',
    });
    expect(created.statusCode, created.body).toBe(409);
    expect(created.json()).toEqual({ error: 'scope-mismatch' });

    for (const [method, payload] of [
      ['PUT', { CO_CODE: '01', CO_NAME: 'UNSAFE UPDATE' }],
      ['DELETE', { CO_CODE: '01' }],
    ] as const) {
      const response = await request(method, '/masters/companies', payload);
      expect(response.statusCode, response.body).toBe(400);
      expect(response.json()).toEqual({ error: 'dedicated-writer', message: MESSAGE });
    }

    const imported = await request('POST', '/masters/companies/import', {
      rows: [{ CO_CODE: '02', CO_NAME: 'UNSAFE IMPORT' }],
    });
    expect(imported.statusCode, imported.body).toBe(200);
    expect(imported.json()).toEqual({
      created: 0,
      failed: 1,
      errors: [{ row: 1, error: 'error' }],
    });

    // The audit row is written in the onResponse hook, after the reply reaches the client: wait for all four.
    let diff = diffTenant(before, await snapshot());
    for (let i = 0; i < 40 && (diff.added.audit_log ?? []).length < 4; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      diff = diffTenant(before, await snapshot());
    }
    const { audit_log: audits = [], ...nonAuditAdded } = diff.added;
    expect({ added: nonAuditAdded, removed: diff.removed }).toEqual({ added: {}, removed: {} });
    expect(audits).toHaveLength(4);
    expect(
      audits
        .map(({ action, path, status, login_name }) => ({ action, path, status, login_name }))
        .sort((left, right) =>
          `${left.action}:${left.path}`.localeCompare(`${right.action}:${right.path}`),
        ),
    ).toEqual([
      { action: 'DELETE', path: '/masters/:name', status: 400, login_name: ADMIN },
      { action: 'POST', path: '/masters/:name', status: 409, login_name: ADMIN },
      { action: 'POST', path: '/masters/:name/import', status: 200, login_name: ADMIN },
      { action: 'PUT', path: '/masters/:name', status: 400, login_name: ADMIN },
    ]);
  });
});
