import { randomUUID } from 'node:crypto';
import { SHOP_STATE_WORDS } from '@datacare/core';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/** S1: what a shop of the service reaches: its Lite menus, and only reading when its time has run out. */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const SHOP = 's1-shop-state';
const PASSWORD = 'state-of-the-Shop-1';

(enabled ? describe : describe.skip)('what a shop of the service reaches (APP_MODE=saas)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let saas: FastifyInstance;
  let single: FastifyInstance;
  let cookie = '';

  const wipe = async () => {
    const tables = await owner.$queryRawUnsafe<Array<{ table_name: string }>>(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`); // the records of the backups
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, SHOP);
    });
    for (const table of ['login', 'shop'])
      await owner.$executeRawUnsafe(`DELETE FROM platform.${table} WHERE tenant_id=$1`, SHOP);
  };
  const state = (status: string) =>
    owner.$executeRawUnsafe(`UPDATE platform.shop SET status=$2 WHERE tenant_id=$1`, SHOP, status);
  const signIn = async (app: FastifyInstance, more: object = {}) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { loginName: 'STATEBOSS', password: PASSWORD, ...more },
    });
    expect(response.statusCode, response.body).toBe(200);
    return [response.headers['set-cookie']]
      .flat()
      .map((part) => String(part).split(';', 1)[0])
      .join('; ');
  };
  const call = async (
    method: 'GET' | 'POST',
    url: string,
    payload?: object,
    app = saas,
    by = cookie,
  ) => {
    const r = await app.inject({
      method,
      url,
      headers: { cookie: by },
      ...(payload ? { payload } : {}),
    });
    return { status: r.statusCode, body: r.body };
  };
  const restore = { uploadId: randomUUID(), coCode: '01', password: PASSWORD, reason: 'a test' };
  const address = (code: string) => ({ code, name: `SHOP STATE ${code}` });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, SHOP, '01');
    await owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT")
       VALUES($1,'01','STATEBOSS',$2,'A','Y','Y','Y'),($1,'01','STATECLERK',$2,'U','Y','Y','Y')`,
      SHOP,
      await hashPassword(PASSWORD),
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO platform.shop(tenant_id,shop_name) VALUES ($1,'State Jewels')`,
      SHOP,
    );
    const common = { prisma: runtime, secret: 's1-shop-state-test-secret-over-32-characters' };
    saas = await buildApp({ ...common, mode: 'saas', allowTenantHeader: false });
    single = await buildApp({
      ...common,
      edition: { code: 'L', beta: false },
      defaultTenantId: SHOP,
      allowTenantHeader: false,
    });
    cookie = await signIn(saas);
  }, 120_000);
  afterAll(async () => {
    await saas?.close();
    await single?.close();
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('opens what the Lite menus open, and answers the rest as a menu of a higher edition', async () => {
    for (const url of ['/masters/party-master', '/reports/sales-register', '/daily-rate/labels'])
      expect((await call('GET', url)).status, url).not.toBe(403);
    const closed = ['/masters/accounts', '/reports/sales-by-party', '/audit', '/ops/metrics'];
    for (const url of closed) {
      const refused = await call('GET', url);
      expect(refused.status, url).toBe(403);
      expect(JSON.parse(refused.body), url).toMatchObject({
        error: 'edition-unavailable',
        edition: 'L',
      });
    }
    // A shop of its own keeps them.
    const own = await signIn(single, { coCode: '01' });
    for (const url of closed)
      expect((await call('GET', url, undefined, single, own)).status, url).toBe(200);
  });

  it('reads and prints but saves nothing when the time has run out, from the next request on', async () => {
    const save = () => call('POST', '/masters/address-master', address('S1'));
    await state('read_only');
    const refused = await save();
    expect(refused.status).toBe(403);
    expect(JSON.parse(refused.body)).toEqual({
      error: 'shop-read-only',
      message: SHOP_STATE_WORDS.read_only,
    });
    for (const url of ['/masters/address-master', '/masters/party-master/print', '/backup/last'])
      expect((await call('GET', url)).status, url).toBe(200);
    // The rule lets these through; what they answer to an empty request is their own affair.
    for (const url of ['/stock/tag-print-screen/print', '/backup/restore/preview'])
      expect((await call('POST', url, {})).body, url).not.toContain('shop-read-only');
    expect((await call('POST', '/backup/restore', restore)).body).toContain('shop-read-only');

    expect(JSON.parse((await call('GET', '/me')).body).shopState).toBe('read_only');

    await state('active');
    expect((await save()).body).not.toContain('shop-read-only');
    expect(JSON.parse((await call('GET', '/me')).body)).not.toHaveProperty('shopState');
  });

  it.each(['suspended', 'closed'] as const)(
    '%s: an administrator takes the backup, nobody else comes in, and no row is lost',
    async (status) => {
      const count = async () =>
        owner.$queryRawUnsafe(
          `SELECT (SELECT count(*)::int FROM "AC_MAST" WHERE tenant_id=$1) ac,
                  (SELECT count(*)::int FROM "LOGIN_MAST" WHERE tenant_id=$1) logins`,
          SHOP,
        );
      const enter = (loginName: string, password = PASSWORD) =>
        saas.inject({ method: 'POST', url: '/auth/login', payload: { loginName, password } });
      const open = async () =>
        (
          await owner.$queryRawUnsafe<Array<{ n: number }>>(
            `SELECT count(*)::int n FROM auth_session WHERE tenant_id=$1 AND login_name='STATECLERK' AND revoked_at IS NULL`,
            SHOP,
          )
        )[0]!.n;
      await state('active');
      const clerk = await signIn(saas, { loginName: 'STATECLERK' });
      const before = await count();
      const sessions = await open();

      await state(status);
      const words = { error: `shop-${status}`, message: SHOP_STATE_WORDS[status] };
      // The clerk who is signed in is out from the next request on, and does not come in again.
      const out = await call('GET', '/me', undefined, saas, clerk);
      expect([out.status, JSON.parse(out.body)]).toEqual([403, words]);
      const again = await enter('STATECLERK');
      expect([again.statusCode, again.json(), again.headers['set-cookie']]).toEqual([
        403,
        words,
        undefined,
      ]);
      expect(await open()).toBe(sessions);
      // Who does not know the password learns nothing about the shop.
      const wrong = await enter('STATECLERK', 'not-the-Password-1');
      expect([wrong.statusCode, wrong.json()]).toEqual([401, { error: 'invalid-credentials' }]);

      const boss = await signIn(saas);
      const me = await call('GET', '/me', undefined, saas, boss);
      expect(JSON.parse(me.body).shopState).toBe(status);
      for (const url of [
        '/masters/party-master',
        '/reports/sales-register',
        '/daily-rate/labels',
      ]) {
        const refused = await call('GET', url, undefined, saas, boss);
        expect([refused.status, JSON.parse(refused.body)], url).toEqual([403, words]);
      }
      expect((await call('POST', '/backup/restore', restore, saas, boss)).body).toContain(
        words.error,
      );
      const file = await call('GET', '/backup?coCode=01', undefined, saas, boss);
      expect(file.status, file.body.slice(0, 300)).toBe(200);
      expect((await call('GET', '/backup/last', undefined, saas, boss)).status).toBe(200);
      expect(await count()).toEqual(before);

      // Set active again by hand, everything is as it was, for the clerk too.
      await state('active');
      expect((await call('GET', '/me', undefined, saas, clerk)).status).toBe(200);
      expect((await call('GET', '/masters/address-master', undefined, saas, boss)).status).toBe(
        200,
      );
    },
  );
});
