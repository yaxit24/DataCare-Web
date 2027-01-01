import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { backupCompany, restoreCompany } from '../src/modules/ops/backup.js';
import { loadBackupSchemaManifest } from '../src/modules/ops/backupManifest.js';
import { refreshStatistics } from '../src/modules/ops/refreshStatistics.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { withTxBudget } from '../src/modules/shared/txBudget.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Phase B, S1: many shops in one database (APP_MODE=saas). The username alone finds the shop, `platform.login` follows
 * LOGIN_MAST in the same transaction, and a deployment for one shop (APP_MODE=single) works as it did.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const RED = 's1-shop-red';
const BLUE = 's1-shop-blue';
const ALONE = 's1-not-a-shop';
const PASSWORD = 'red-door-Kesar-1';
const SECOND = 'second-company-Kesar-2';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;

(enabled ? describe : describe.skip)('the sign-in by username alone (APP_MODE=saas)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let saas: FastifyInstance;
  let single: FastifyInstance;

  const rows = (sql: string, ...values: unknown[]) => owner.$queryRawUnsafe<any[]>(sql, ...values);
  const wipe = async () => {
    for (const { table_name } of await rows(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    ))
      await owner.$executeRawUnsafe(
        `DELETE FROM "${table_name}" WHERE tenant_id = ANY($1::text[])`,
        [RED, BLUE, ALONE],
      );
    await owner.$executeRawUnsafe(`DELETE FROM platform.login WHERE tenant_id = ANY($1::text[])`, [
      RED,
      BLUE,
    ]);
    await owner.$executeRawUnsafe(`DELETE FROM platform.shop WHERE tenant_id = ANY($1::text[])`, [
      RED,
      BLUE,
    ]);
    await owner.$executeRawUnsafe(`DELETE FROM platform.turn`);
  };
  const addUser = async (
    tenant: string,
    name: string,
    catg = 'A',
    password = PASSWORD,
    coCode = '01',
  ) =>
    owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT")
       VALUES($1,$2,$3,$4,$5,'Y','Y','Y')`,
      tenant,
      coCode,
      name,
      await hashPassword(password),
      catg,
    );
  const names = (tenant: string) =>
    rows(
      `SELECT login,login_name,login_co_code,released_at IS NOT NULL AS released FROM platform.login
        WHERE tenant_id=$1 ORDER BY login`,
      tenant,
    );
  const signIn = (
    loginName: string,
    password = PASSWORD,
    more: Record<string, unknown> = {},
    headers: Record<string, string> = {},
  ) =>
    saas.inject({
      method: 'POST',
      url: '/auth/login',
      headers,
      payload: { loginName, password, ...more },
    });
  const cookie = (response: { headers: Record<string, any> }) =>
    [response.headers['set-cookie']]
      .flat()
      .map((part: string) => part.split(';', 1)[0])
      .join('; ');
  const ask = async (who: Awaited<ReturnType<typeof signIn>>, url: string) =>
    (await saas.inject({ method: 'GET', url, headers: { cookie: cookie(who) } })).json();

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    // RED had its users before it became a shop of the service, BLUE was a shop first.
    for (const tenant of [RED, BLUE, ALONE]) await seedCompany(runtime, tenant, '01');
    await seedCompany(runtime, RED, '02');
    await addUser(RED, 'MEENA');
    await owner.$executeRawUnsafe(
      `INSERT INTO platform.shop(tenant_id,shop_name) VALUES ($1,'Red Jewels'),($2,'Blue Jewels')`,
      RED,
      BLUE,
    );
    await addUser(BLUE, 'BLUEBOSS');
    await addUser(ALONE, 'MEENA');
    const common = { prisma: runtime, secret: 's1-platform-sign-in-test-secret-over-32-chars' };
    saas = await buildApp({ ...common, mode: 'saas', allowTenantHeader: false });
    single = await buildApp({ ...common, defaultTenantId: ALONE, allowTenantHeader: false });
  }, 120_000);
  afterAll(async () => {
    await saas?.close();
    await single?.close();
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('finds the shop from the name, typed in any case, and opens company, location and year', async () => {
    const red = await signIn(' meena ');
    expect(red.statusCode, red.body).toBe(200);
    expect(red.json()).toMatchObject({
      user: 'MEENA',
      scope: { coCode: '01', coYear: YEAR },
    });
    const me = await ask(red, '/me');
    expect(me).toMatchObject({ user: 'MEENA', coCode: '01', edition: { code: 'L' } });
    const blue = await signIn('blueboss');
    expect(blue.statusCode).toBe(200);
    expect((await ask(blue, '/me')).tenantKey).not.toBe(me.tenantKey);
  });

  it('takes no shop from the request: neither the header nor the company code', async () => {
    const response = await signIn(
      'meena',
      PASSWORD,
      { coCode: '02', tenantId: BLUE },
      { 'x-tenant-id': BLUE },
    );
    expect(response.statusCode).toBe(200);
    expect(response.json().scope.coCode).toBe('01');
    expect((await ask(response, '/context/companies')).length).toBe(2); // RED's two; BLUE has one
  });

  it('answers a wrong name, a wrong password, a user of no shop and a user switched off alike', async () => {
    await addUser(BLUE, 'GONEAWAY', 'U');
    await owner.$executeRawUnsafe(
      `UPDATE "LOGIN_MAST" SET "LOGIN_ACTIVE"='N' WHERE tenant_id=$1 AND "LOGIN_NAME"='GONEAWAY'`,
      BLUE,
    );
    const answers = [
      await signIn('nobody-has-this'),
      await signIn('blueboss', 'not-the-password'),
      await signIn('goneaway'),
      await signIn('-'),
      await signIn(`x' OR '1'='1`),
    ];
    for (const answer of answers) {
      expect(answer.statusCode).toBe(401);
      expect(answer.body).toBe(answers[0]!.body);
      expect(answer.headers['set-cookie']).toBeUndefined();
    }
    expect((await signIn('', 'x')).statusCode).toBe(400);
  });

  it('does the same work for a name that does not exist as for a wrong password', async () => {
    const statements = async (name: string) => {
      const seen: string[] = [];
      const watched = new Proxy(runtime, {
        get: (target, key) =>
          key === '$transaction'
            ? (work: any, options: any) =>
                target.$transaction(
                  (tx: any) =>
                    work(
                      new Proxy(tx, {
                        get: (inner, method) =>
                          typeof inner[method] === 'function'
                            ? (...args: any[]) => {
                                if (String(method).startsWith('$')) seen.push(String(args[0]));
                                return inner[method](...args);
                              }
                            : inner[method],
                      }),
                    ),
                  options,
                )
            : (target as any)[key],
      });
      const app = await buildApp({
        prisma: watched,
        secret: 's1-platform-sign-in-test-secret-over-32-chars',
        mode: 'saas',
      });
      const answer = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { loginName: name, password: 'not-the-password' },
      });
      await app.close();
      expect(answer.statusCode).toBe(401);
      return seen;
    };
    const unknown = await statements('nobody-has-this');
    expect(unknown.some((sql) => sql.includes('FAILED_LOGIN_COUNT'))).toBe(true);
    expect(unknown).toEqual(await statements('blueboss'));
  });

  it('refuses a name another shop has, in words with a free one, and saves nothing', async () => {
    const boss = await signIn('blueboss');
    const create = (loginName: string) =>
      saas.inject({
        method: 'POST',
        url: '/admin/users',
        headers: { cookie: cookie(boss) },
        payload: {
          loginName,
          password: 'tulsibag-77',
          confirmPassword: 'tulsibag-77',
          userType: 'User',
        },
      });
    const taken = await create('Meena');
    expect(taken.statusCode, taken.body).toBe(409);
    expect(taken.json()).toMatchObject({
      message: 'This User Name is already taken. MEENA2 is free.',
      field: 'loginName',
    });
    expect(
      await rows(
        `SELECT 1 FROM "LOGIN_MAST" WHERE tenant_id=$1 AND upper("LOGIN_NAME")='MEENA'`,
        BLUE,
      ),
    ).toEqual([]);
    expect((await create('MEENA2')).statusCode).toBe(201);
    expect((await signIn('meena2', 'tulsibag-77')).statusCode).toBe(200);
    // Deleted there, the name stays BLUE's.
    await saas.inject({
      method: 'DELETE',
      url: '/admin/users/MEENA2',
      headers: { cookie: cookie(boss) },
    });
    expect((await signIn('meena2', 'tulsibag-77')).statusCode).toBe(401);
    expect(await names(BLUE)).toContainEqual(
      expect.objectContaining({ login: 'meena2', released: true }),
    );
    await expect(addUser(RED, 'MEENA2')).rejects.toThrow(/login-taken:/);
  });

  it('checks one password, and opens the other company only with the rights held there', async () => {
    await addUser(RED, 'ASHA', 'U');
    await addUser(RED, 'ASHA', 'A', SECOND, '02');
    expect(await names(RED)).toContainEqual(
      expect.objectContaining({ login: 'asha', login_co_code: '01' }),
    );
    expect((await signIn('asha', SECOND)).statusCode).toBe(401);
    const first = await signIn('asha');
    expect(first.json().scope.coCode).toBe('01');
    const before = (await ask(first, '/me')).context;
    const moved = await saas.inject({
      method: 'POST',
      url: '/context/select',
      headers: { cookie: cookie(first) },
      payload: {
        coCode: '02',
        selectionId: '5f0c1a2e-8a53-4b0b-9a06-0c5a6f0d1e11',
        expectedContextEpoch: before.contextEpoch,
      },
    });
    expect(moved.statusCode, moved.body).toBe(200);
    // The next sign-in opens company 02 as last used. The password is still 01's, and so is the right level.
    const again = await signIn('asha');
    expect(again.json().scope.coCode).toBe('02');
    expect(await ask(again, '/me')).toMatchObject({ coCode: '02', isAdmin: false });
    expect((await signIn('asha', SECOND)).statusCode).toBe(401);
    // No longer a user there: the sign-in opens their own company.
    await owner.$executeRawUnsafe(
      `DELETE FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "CO_CODE"='02' AND "LOGIN_NAME"='ASHA'`,
      RED,
    );
    expect((await signIn('asha')).json().scope.coCode).toBe('01');

    // There again, but deleted on User Create or paused: the company does not open either.
    await addUser(RED, 'ASHA', 'U', SECOND, '02');
    const open = async (state: string) => {
      await owner.$executeRawUnsafe(
        `UPDATE "LOGIN_MAST" SET ${state} WHERE tenant_id=$1 AND "CO_CODE"='02' AND "LOGIN_NAME"='ASHA'`,
        RED,
      );
      const who = await signIn('asha');
      const answer = await saas.inject({
        method: 'POST',
        url: '/context/select',
        headers: { cookie: cookie(who) },
        payload: {
          coCode: '02',
          selectionId: randomUUID(),
          expectedContextEpoch: (await ask(who, '/me')).context.contextEpoch,
        },
      });
      return answer.statusCode;
    };
    expect(await open(`"LOGIN_ACTIVE"='N'`)).toBeGreaterThanOrEqual(400);
    expect(
      await open(`"LOGIN_ACTIVE"='Y',"LOGIN_BLOCKED_UNTIL"='9999-12-31T00:00:00Z'`),
    ).toBeGreaterThanOrEqual(400);
    expect(await open(`"LOGIN_BLOCKED_UNTIL"=NULL`)).toBe(200);
  });

  it('locks the day before when the sign-in opens the company, as Open Company does', async () => {
    await owner.$executeRawUnsafe(
      `UPDATE "CO_SET" SET "LAST_DAY_LOCK"='Y',"LOCK_DATE"=NULL WHERE tenant_id=$1`,
      BLUE,
    );
    await signIn('blueboss');
    const [set] = await rows(
      `SELECT "LOCK_DATE"::text AS day FROM "CO_SET" WHERE tenant_id=$1`,
      BLUE,
    );
    expect(set.day).toMatch(/^\d{4}-\d\d-\d\d/);
  });

  it('keeps the names over a restore, and gives a free one where another shop took the name', async () => {
    await addUser(RED, 'KEEPER', 'A', SECOND, '02');
    await addUser(RED, 'KEEPER', 'A');
    const archive = await backupCompany(runtime, RED, '01');
    const before = await names(RED);
    const target = { tenantId: RED, companyCode: '01' };
    await restoreCompany(runtime, target, archive);
    expect(await names(RED)).toEqual(before);
    expect(before).toContainEqual(
      expect.objectContaining({ login: 'keeper', login_co_code: '02' }),
    );
    // As when the file comes from a single installation: here the name was never RED's.
    await owner.$executeRawUnsafe(
      `DELETE FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"='KEEPER'`,
      RED,
    );
    await owner.$executeRawUnsafe(`DELETE FROM platform.login WHERE login='keeper'`);
    await addUser(BLUE, 'KEEPER');
    await restoreCompany(runtime, target, archive);
    expect(await names(RED)).toContainEqual(
      expect.objectContaining({ login: 'keeper2', login_name: 'KEEPER', login_co_code: '01' }),
    );
    const users = await ask(await signIn('meena'), '/admin/users');
    expect(users.find((u: any) => u.loginName === 'KEEPER').signInName).toBe('keeper2');
    expect(users.find((u: any) => u.loginName === 'MEENA').signInName).toBeUndefined();
  }, 120_000);

  it('leaves the schema of a backup as it was, so that an older file still restores', async () => {
    const text = JSON.stringify(await withTxBudget(runtime, RED, 'read', loadBackupSchemaManifest));
    expect(text).not.toContain('platform');
  });

  it('gives app_user these functions and no table', async () => {
    const [{ tables, functions }] = await rows(
      `SELECT (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                WHERE n.nspname='platform' AND c.relkind IN ('r','v','S')
                  AND (CASE WHEN c.relkind='S' THEN has_sequence_privilege('app_user',c.oid,'USAGE')
                       ELSE has_table_privilege('app_user',c.oid,'SELECT,INSERT,UPDATE,DELETE') END)) AS tables,
              (SELECT array_agg(p.proname::text ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='platform' AND has_function_privilege('app_user',p.oid,'EXECUTE')) AS functions`,
    );
    expect(tables).toBe(0);
    expect(functions).toEqual([
      'browser_failed',
      'browser_signed_in',
      'find_login',
      'known_browser',
      'sign_up_shop',
      'take_turn',
      'this_shop',
      'this_shop_logins',
    ]);
    const [unsafe] = await rows(
      `SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='platform' AND NOT coalesce(array_to_string(p.proconfig,','),'') LIKE '%search_path=pg_catalog, pg_temp%'`,
    );
    expect(unsafe.n).toBe(0);
    // The console's role: the shops, and nothing of their books.
    const [console] = await rows(
      `SELECT has_table_privilege('platform_user','platform.shop','UPDATE') AS shops,
              has_table_privilege('platform_user','platform.event','UPDATE,DELETE') AS history,
              (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                WHERE n.nspname='public' AND c.relkind='r'
                  AND has_table_privilege('platform_user',c.oid,'SELECT,INSERT,UPDATE,DELETE')) AS books`,
    );
    expect(console).toEqual({ shops: true, history: false, books: 0 });
    await owner.$executeRawUnsafe(
      `INSERT INTO platform.event(actor,action) VALUES ('test','test')`,
    );
    await expect(owner.$executeRawUnsafe(`DELETE FROM platform.event`)).rejects.toThrow(
      /append-only/,
    );
  });

  it('counts the tables for many shops at most once in ten minutes, and always for a shop alone', async () => {
    expect(await refreshStatistics(runtime, RED)).toBeGreaterThan(100);
    expect(await refreshStatistics(runtime, BLUE)).toBe(0);
    expect(await refreshStatistics(runtime, ALONE)).toBeGreaterThan(100);
    expect(await refreshStatistics(runtime, ALONE)).toBeGreaterThan(100);
  }, 120_000);

  it('leaves a deployment for one shop as it was', async () => {
    expect(await rows(`SELECT 1 FROM platform.login WHERE tenant_id=$1`, ALONE)).toEqual([]);
    const login = (payload: Record<string, unknown>) =>
      single.inject({ method: 'POST', url: '/auth/login', payload });
    expect((await login({ loginName: 'MEENA', password: PASSWORD })).statusCode).toBe(400);
    const response = await login({ coCode: '01', loginName: 'MEENA', password: PASSWORD });
    expect(response.statusCode, response.body).toBe(200);
    // One shop's session is nothing in the other mode: that tenant is no shop of the service.
    expect(await ask(response as any, '/me')).toMatchObject({ error: 'session-invalid' });
  });
});
