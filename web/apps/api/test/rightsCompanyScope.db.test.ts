import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Form rights belong to one company. The desktop reads USER_SET by location and user only (MDI_FORM.cs:7041) and always
 * writes it with the literal company '01' (MS_USER.cs:2012-2036, :2431), one menu database serving the operator; the web
 * keeps every company in one table and writes the session company, so each read and delete names the company as well.
 * Rows brought from a desktop database carry '01' (or a blank company) for every company's users: the migration gives a
 * login of another company its own copy of the rights it was using, so nobody loses a menu.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'rights-company-scope';
const PASSWORD = 'Rights-Company-Scope!2026';
const SECRET = 'rights-company-scope-test-signing-secret-thirty';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;

(enabled ? describe : describe.skip)('form rights are kept per company', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const exec = (sql: string, ...params: unknown[]) =>
    owner.$executeRawUnsafe(sql, tenantId, ...params);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const right = (co: string | null, user: string, menu: string, flags = 'YYYY', lc = '01') =>
    exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","MAIN_SRNO","SUB_SRNO","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES ($1,$2,$3,1,'1',$4,'Master',$5,$6,$7,$8,$9)`,
      co,
      lc,
      user,
      menu,
      ...flags.split(''),
    );
  const rights = (user: string) =>
    owner.$queryRawUnsafe(
      `SELECT "CO_CODE" co,"LC_CODE" lc,"SUB_MENU" menu,"FRM_VIEW"||"FRM_EDIT"||"FRM_DELETE"||"FRM_PRINT" f
         FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 ORDER BY row_id`,
      tenantId,
      user,
    ) as Promise<Array<{ co: string | null; lc: string; menu: string; f: string }>>;
  const cookiesOf = (response: { headers: Record<string, unknown> }) =>
    [response.headers['set-cookie'] ?? '']
      .flat()
      .map((part) => String(part).split(';', 1)[0])
      .join('; ');
  const login = async (user: string, coCode: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode, lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const send =
      (cookie: string) => (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
        app.inject({ method, url, headers: { cookie }, payload: payload as never });
    const first = send(cookiesOf(response));
    /** The same sign-in in another company (Company → Open), without its password. */
    const open = async (to: string) => {
      const selected = await first('POST', '/context/select', {
        coCode: to,
        lcCode: '01',
        coYear: YEAR,
        expectedContextEpoch: response.json().context.contextEpoch,
        selectionId: randomUUID(),
      });
      expect(selected.statusCode, selected.body).toBe(200);
      return send(cookiesOf(selected));
    };
    return Object.assign(first, { open });
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    for (const co of ['01', '02', '03']) await seedCompany(runtime, tenantId, co, { lcCode: '01' });
    const hash = await hashPassword(PASSWORD);
    for (const [co, name, type] of [
      ['01', 'boss', 'ADMIN'],
      ['02', 'boss', 'ADMIN'],
      ['01', 'ram', 'USER'],
      ['02', 'ram', 'USER'],
      ['03', 'ram', 'USER'],
      ['01', 'sita', 'USER'],
      ['02', 'sita', 'ADMIN'],
      ['01', 'old', 'ADMIN'],
      ['02', 'old', 'ADMIN'],
    ])
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES ($1,$2,$3,$4,$5,'Y','Y','Y','N')`,
        co,
        name,
        hash,
        type,
      );
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      rendererProbe: async () => ({ available: true, engine: 'playwright-chromium' }),
    });
  });
  beforeEach(async () => {
    await exec(`DELETE FROM "USER_SET" WHERE tenant_id=$1`);
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it("the same user name uses each company's own rights", async () => {
    await right('01', 'ram', 'Product');
    await right('02', 'ram', 'Product', 'YNNN');
    await right('01', 'ram', 'Tax');
    const first = await login('ram', '01');
    const second = await login('ram', '02');
    expect((await first('GET', '/masters/taxes')).statusCode).toBe(200);
    expect((await second('GET', '/masters/taxes')).statusCode).toBe(403);
    expect((await second('GET', '/masters/products')).statusCode).toBe(200);
    const product = { PR_CODE: 'ZZ', PR_NAME: 'ZED' };
    expect((await first('POST', '/masters/products', product)).statusCode).toBe(201);
    expect((await second('POST', '/masters/products', product)).statusCode).toBe(201);
    expect((await first('PUT', '/masters/products', product)).statusCode).toBe(200);
    expect((await second('PUT', '/masters/products', product)).statusCode).toBe(403);

    const me = async (as: typeof first) => (await as('GET', '/me')).json();
    const [a, b] = [await me(first), await me(second)];
    expect(a.allowedForms).toEqual(expect.arrayContaining(['Masters/Products', 'Masters/Taxes']));
    expect(b.allowedForms).toContain('Masters/Products');
    expect(b.allowedForms).not.toContain('Masters/Taxes');
    expect(a.formActions['Masters/Products']).toEqual({ canDelete: true, canPrint: true });
    expect(b.formActions['Masters/Products']).toEqual({ canDelete: false, canPrint: false });
  });

  it('a user of the sign-in company stays a user in the company it opens', async () => {
    const staff = await login('sita', '01');
    const opened = await staff.open('02');
    const me = (await opened('GET', '/me')).json();
    expect(me).toMatchObject({ coCode: '02', isAdmin: false });
    expect((await opened('GET', '/admin/users')).statusCode).toBe(403);
    // Signing in to that company itself checks that company's own login.
    const direct = await login('sita', '02');
    expect((await direct('GET', '/me')).json()).toMatchObject({ coCode: '02', isAdmin: true });
    expect((await direct('GET', '/admin/users')).statusCode).toBe(200);
  });

  it('an administrator of both companies is one after opening the other, while the sign-in login is active', async () => {
    const admin = await login('old', '01');
    const opened = await admin.open('02');
    expect((await opened('GET', '/me')).json()).toMatchObject({ coCode: '02', isAdmin: true });
    await exec(
      `UPDATE "LOGIN_MAST" SET "LOGIN_ACTIVE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LOGIN_NAME"='old'`,
    );
    expect((await opened('GET', '/admin/users')).statusCode).toBeGreaterThanOrEqual(401);
  });

  it('only an administrator reads the parts of the readiness check', async () => {
    const parts = await (await login('boss', '01'))('GET', '/ops/invariants');
    expect(parts.json().readiness).toMatchObject({ ready: true, db: 'up', role: { safe: true } });
    expect((await (await login('ram', '01'))('GET', '/ops/invariants')).statusCode).toBe(403);
  });

  it('Balance Transfer runs with View on its own menu only, as the desktop opens it (MDI_FORM.cs:7034-7046)', async () => {
    const staff = await login('ram', '01');
    const run = () => staff('POST', '/balance-transfer/ac-balance', { toYear: '1999-2000' });
    expect((await run()).statusCode).toBe(403);
    await right('01', 'ram', 'Balance TrFr', 'NYYY');
    expect((await run()).statusCode).toBe(403);
    await exec(`DELETE FROM "USER_SET" WHERE tenant_id=$1`);
    await right('01', 'ram', 'Balance TrFr', 'YNNN');
    expect((await run()).statusCode).not.toBe(403);
  });

  it("reading and saving the rights grid touches only the session company's rows", async () => {
    await right('01', 'ram', 'Product');
    await right('01', 'ram', 'Tax');
    await right('02', 'ram', 'Group');
    const admin = await login('boss', '02');
    const grid = '/admin/users/ram/form-rights';
    const read = (await admin('GET', grid)).json();
    expect(read.map((r: any) => r.subMenu)).toEqual(['Group']);
    const saved = await admin('POST', grid, {
      rows: [{ mainMenu: 'Masters', subMenu: 'Items', view: true }],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(await rights('ram')).toEqual([
      { co: '01', lc: '01', menu: 'Product', f: 'YYYY' },
      { co: '01', lc: '01', menu: 'Tax', f: 'YYYY' },
      { co: '02', lc: '01', menu: 'Items', f: 'YNNN' },
    ]);
  });

  it('a desktop database’s rights reach every company the user works in, once', async () => {
    const sql = readFileSync(
      new URL(
        '../../../packages/db/prisma/migrations/20261222100000_user_rights_per_company/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    const body = sql
      .split('\n')
      .filter((line) => !/^\s*--/.test(line))
      .join('\n');
    const start = body.indexOf('INSERT INTO "USER_SET"');
    const statement = body.slice(start, body.indexOf(';', start));
    const run = async () =>
      Number(await withTenant(runtime, tenantId, (tx: any) => tx.$executeRawUnsafe(statement)));
    expect(sql).toContain('rolsuper OR rolbypassrls');
    expect(sql).toContain('SET LOCAL row_security=off;');

    // The desktop's rows: company '01' for everyone; one imported row has no company; company 03 has its own set.
    await right('01', 'ram', 'Product', 'YYNN');
    await right('', 'ram', 'Tax');
    await right(null, 'ram', 'Tax', 'NNNN');
    await right('03', 'ram', 'Group', 'YNNN');
    await right('01', 'ghost', 'Product');
    await exec(
      `UPDATE "LOGIN_MAST" SET "LOGIN_ACTIVE"='N' WHERE tenant_id=$1 AND "LOGIN_NAME"='boss' AND "CO_CODE"='02'`,
    );
    await right('01', 'boss', 'Product');
    try {
      // Company 02 had none of its own: it keeps every menu that was open there, first row first.
      expect(await run()).toBe(3);
      const all = await rights('ram');
      expect(all.filter((r) => r.co === '02')).toEqual([
        { co: '02', lc: '01', menu: 'Product', f: 'YYNN' },
        { co: '02', lc: '01', menu: 'Tax', f: 'YYYY' },
        { co: '02', lc: '01', menu: 'Group', f: 'YNNN' },
      ]);
      expect(all.filter((r) => r.co === '03')).toEqual([
        { co: '03', lc: '01', menu: 'Group', f: 'YNNN' },
      ]);
      expect(all).toHaveLength(7);
      expect(await rights('ghost')).toHaveLength(1);
      expect(await rights('boss')).toHaveLength(1);
      expect(await run()).toBe(0);
      const second = await login('ram', '02');
      expect((await second('GET', '/masters/products')).statusCode).toBe(200);
      expect((await second('GET', '/masters/taxes')).statusCode).toBe(200);
      expect((await second('GET', '/masters/groups')).statusCode).toBe(200);
      expect((await second('GET', '/masters/addresses')).statusCode).toBe(403);
    } finally {
      await exec(`UPDATE "LOGIN_MAST" SET "LOGIN_ACTIVE"='Y' WHERE tenant_id=$1`);
    }
  });
});
