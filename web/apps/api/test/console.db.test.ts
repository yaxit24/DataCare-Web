import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { assertConsoleRole, buildConsole } from '../src/modules/console/app.js';
import { setOperator } from '../src/modules/console/operators.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/** Phase B, S5: our own console, under its own database role, against two shops. */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const [RED, BLUE] = ['s5-red', 's5-blue'];
const OPERATOR = 'Console Tester';
const OPERATOR_PASSWORD = 'a-long-console-password';
const PASSWORD = 'shop-Password-77';
const HOST = 'console.test';

(enabled ? describe : describe.skip)('our own console (S5)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let asConsole: PrismaClient;
  let console: FastifyInstance;
  let saas: FastifyInstance;
  let cookie = '';

  const rows = (sql: string, ...values: unknown[]) => owner.$queryRawUnsafe<any[]>(sql, ...values);
  const wipe = async () => {
    const tables = await rows(
      `SELECT DISTINCT c.table_name t FROM information_schema.columns c JOIN information_schema.tables b USING (table_schema,table_name)
        WHERE c.table_schema='public' AND b.table_type='BASE TABLE' AND c.column_name='tenant_id'`,
    );
    await owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { t } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id IN ($1,$2)`, RED, BLUE);
      for (const t of ['contact', 'login', 'shop'])
        await tx.$executeRawUnsafe(
          `DELETE FROM platform.${t} WHERE tenant_id IN ($1,$2)`,
          RED,
          BLUE,
        );
      await tx.$executeRawUnsafe(`DELETE FROM platform.operator_session`);
      await tx.$executeRawUnsafe(`DELETE FROM platform.operator WHERE name=$1`, OPERATOR);
    });
  };
  const get = (url: string, by = cookie) =>
    console.inject({ url, headers: { host: HOST, cookie: by } });
  const send = (
    url: string,
    form: Record<string, string>,
    by = cookie,
    origin = `http://${HOST}`,
  ) =>
    console.inject({
      method: 'POST',
      url,
      headers: {
        host: HOST,
        origin,
        cookie: by,
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: new URLSearchParams(form).toString(),
    });
  const enter = (loginName: string, password = PASSWORD) =>
    saas.inject({ method: 'POST', url: '/auth/login', payload: { loginName, password } });
  const cookieOf = (r: { headers: Record<string, unknown> }) =>
    [r.headers['set-cookie']]
      .flat()
      .map((part) => String(part).split(';', 1)[0])
      .join('; ');
  const statusOf = async (tenant: string) =>
    (await rows(`SELECT status FROM platform.shop WHERE tenant_id=$1`, tenant))[0].status;
  const history = async (tenant: string) =>
    rows(
      `SELECT actor,action,detail FROM platform.event WHERE tenant_id=$1 AND event_id>$2 ORDER BY event_id`,
      tenant,
      from,
    );
  let from = 0n;

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    const url = new URL(process.env.MIGRATE_DATABASE_URL!);
    url.searchParams.set('options', '-c role=platform_user');
    asConsole = new PrismaClient({ datasources: { db: { url: url.href } } });
    await wipe();
    from = (await rows(`SELECT coalesce(max(event_id),0) AS n FROM platform.event`))[0].n;
    const hash = await hashPassword(PASSWORD);
    for (const [tenant, name, boss] of [
      [RED, 'Red <b>Jewels</b>', 'redboss'],
      [BLUE, 'Blue Jewels', 'blueboss'],
    ] as const) {
      await seedCompany(runtime, tenant, '01');
      await seedCompany(runtime, tenant, '02');
      await owner.$executeRawUnsafe(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG")
         VALUES ($1,'01',upper($2),$3,'A'),($1,'02',upper($2),$3,'U'),($1,'01',upper($2)||'2',$3,'U')`,
        tenant,
        boss,
        hash,
      );
      await owner.$executeRawUnsafe(
        `INSERT INTO platform.shop(tenant_id,shop_name,status) VALUES ($1,$2,'active')`,
        tenant,
        name,
      );
      await owner.$executeRawUnsafe(
        `INSERT INTO platform.contact(tenant_id,kind,value) VALUES ($1,'mobile',$2)`,
        tenant,
        tenant === RED ? '9800000001' : '9800000002',
      );
    }
    console = await buildConsole({ db: asConsole, secureCookies: true });
    saas = await buildApp({
      prisma: runtime,
      secret: 's5-console-test-secret-over-32-characters',
      mode: 'saas',
      allowTenantHeader: false,
    });
    await setOperator(asConsole, OPERATOR, OPERATOR_PASSWORD);
  }, 120_000);
  afterAll(async () => {
    await console?.close();
    await saas?.close();
    if (owner) await wipe();
    for (const db of [asConsole, runtime, owner]) await db?.$disconnect();
  });

  it('does not run under a role that can reach the books, and its own role cannot', async () => {
    for (const db of [owner, runtime])
      await expect(assertConsoleRole(db)).rejects.toThrow(/platform_user/);
    await expect(asConsole.$queryRawUnsafe(`SELECT 1 FROM "LOGIN_MAST"`)).rejects.toThrow(
      /permission denied/,
    );
    for (const call of [
      `SELECT * FROM platform.shop_use(ARRAY['${RED}'])`,
      `SELECT * FROM platform.shop_administrators('${RED}')`,
      `SELECT platform.new_password('${RED}','redboss','$argon2id$x','x','y')`,
    ])
      await expect(runtime.$queryRawUnsafe(call), call).rejects.toThrow(/permission denied/);
  });

  it('shows nothing and does nothing without a sign-in, and takes no form of another site', async () => {
    for (const url of ['/', `/shops/${RED}`]) {
      const r = await get(url, '');
      expect([r.statusCode, r.headers.location]).toEqual([303, '/sign-in']);
    }
    for (const step of ['suspend', 'reopen', 'password']) {
      const r = await send(
        `/shops/${RED}/${step}`,
        { seen: 'active', reason: 'x', login: 'redboss' },
        '',
      );
      expect([r.statusCode, r.headers.location]).toEqual([303, '/sign-in']);
    }
    for (const [name, password] of [
      [OPERATOR, 'not-the-right-password'],
      ['nobody', OPERATOR_PASSWORD],
      ['redboss', PASSWORD],
    ]) {
      const r = await send('/sign-in', { name: name!, password: password! }, '');
      expect([r.statusCode, r.headers['set-cookie']]).toEqual([401, undefined]);
      expect(r.body).toContain('Wrong name or password.');
    }
    const signed = await send(
      '/sign-in',
      { name: OPERATOR.toLowerCase(), password: OPERATOR_PASSWORD },
      '',
    );
    expect([signed.statusCode, signed.headers.location]).toEqual([303, '/']);
    expect(String(signed.headers['set-cookie'])).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    cookie = cookieOf(signed);
    for (const origin of ['https://elsewhere.test', 'null', '']) {
      const r = await send(
        `/shops/${RED}/suspend`,
        { seen: 'active', reason: 'x' },
        cookie,
        origin,
      );
      expect(r.statusCode, origin).toBe(403);
    }
    expect(await statusOf(RED)).toBe('active');
    // A cookie of a shop is no cookie of the console.
    const shopCookie = cookieOf(await enter('redboss'));
    expect((await get('/', shopCookie)).statusCode).toBe(303);
  });

  it('lists the shops with their use, and finds one by name, user or mobile; what a shop typed is text', async () => {
    const all = await get('/');
    expect(all.statusCode).toBe(200);
    expect(all.body).toContain('Red &lt;b&gt;Jewels&lt;/b&gt;');
    expect(all.body).not.toContain('<b>Jewels');
    const line = (body: string, name: string) =>
      body
        .split('<tr>')
        .find((row) => row.includes(name))!
        .replace(/<[^>]+>/g, '|');
    // Two companies, two users (the boss stands in both), one day with a sign-in.
    expect(line(all.body, 'Red ')).toMatch(/\|Open\|.*\|\|2\|\|2\|\|\d.*\|\|1\|/);
    expect(line(all.body, 'Blue ')).toMatch(/\|\|2\|\|2\|\|never\|\|0\|/);
    for (const search of ['blue jew', 'BLUEBOSS', '9800000002']) {
      const { body } = await get(`/?${new URLSearchParams({ search })}`);
      expect([body.includes(`/shops/${BLUE}`), body.includes(`/shops/${RED}`)], search).toEqual([
        true,
        false,
      ]);
    }
    expect((await get('/?search=%25')).body).toContain('<p>0 shops</p>');
  });

  it('suspends a shop and opens it again; its users meet it at once and the history says who and why', async () => {
    const clerk = { cookie: cookieOf(await enter('redboss2')) };
    const me = async () => (await saas.inject({ url: '/me', headers: clerk })).statusCode;
    expect(await me()).toBe(200);
    expect((await send(`/shops/${RED}/suspend`, { seen: 'active', reason: ' ' })).body).toContain(
      'Please give the reason.',
    );
    expect(
      (await send(`/shops/${RED}/suspend`, { seen: 'active', reason: 'asked by the owner' }))
        .statusCode,
    ).toBe(303);
    expect([await statusOf(RED), await statusOf(BLUE), await me()]).toEqual([
      'suspended',
      'active',
      403,
    ]);
    // A page that is no longer true changes nothing.
    const late = await send(`/shops/${RED}/suspend`, { seen: 'active', reason: 'again' });
    expect([late.statusCode, late.body.includes('changed meanwhile')]).toEqual([409, true]);
    expect((await send(`/shops/${RED}/reopen`, { seen: 'suspended' })).statusCode).toBe(303);
    expect([await statusOf(RED), await me()]).toEqual(['active', 200]);
    expect(await history(RED)).toEqual([
      {
        actor: OPERATOR,
        action: 'shop-suspended',
        detail: { from: 'active', reason: 'asked by the owner' },
      },
      { actor: OPERATOR, action: 'shop-reopened', detail: { from: 'suspended' } },
    ]);
    expect(await history(BLUE)).toEqual([]);
  });

  it('gives an administrator a new password, shown once, in every company, to be changed at the sign-in', async () => {
    const before = await enter('redboss');
    expect(before.statusCode).toBe(200);
    // No clerk, no administrator of another shop, nobody who is not there.
    for (const login of ['redboss2', 'blueboss', 'nobody', '']) {
      const r = await send(`/shops/${RED}/password`, { login, reason: 'a test' });
      expect([r.statusCode, r.body.includes('no such administrator')], login).toEqual([409, true]);
    }
    // Not by one click: who asked has to be said.
    const unsaid = await send(`/shops/${RED}/password`, { login: 'redboss', reason: '  ' });
    expect([unsaid.statusCode, unsaid.body.includes('who asked')]).toEqual([409, true]);
    expect((await enter('redboss')).statusCode).toBe(200);
    const asked = 'the owner, called back on the mobile';
    const r = await send(`/shops/${RED}/password`, { login: 'redboss', reason: asked });
    expect([r.statusCode, r.headers['cache-control']]).toEqual([200, 'no-store']);
    const password = /data-testid="new-password">([^<]+)</.exec(r.body)![1]!;
    expect(password).toMatch(/^[a-hjkmnp-z2-9]{5}(-[a-hjkmnp-z2-9]{5}){2}$/);
    expect((await get(`/shops/${RED}`)).body).not.toContain(password);

    expect((await enter('redboss')).statusCode).toBe(401);
    const old = await saas.inject({ url: '/me', headers: { cookie: cookieOf(before) } });
    expect(old.statusCode).toBe(401);
    const fresh = await enter('redboss', password);
    expect([fresh.statusCode, fresh.json().forcedReset]).toEqual([200, true]);
    const stored = await rows(
      `SELECT "LOGIN_NAME" n,"CO_CODE" co,"PASSWORD_RESET_REQUIRED" must FROM "LOGIN_MAST"
        WHERE tenant_id IN ($1,$2) ORDER BY 1,2`,
      RED,
      BLUE,
    );
    expect(stored.filter((row) => row.must === 'Y').map((row) => `${row.n}/${row.co}`)).toEqual([
      'REDBOSS/01',
      'REDBOSS/02',
    ]);
    expect((await enter('blueboss')).statusCode).toBe(200);
    const last = (await history(RED)).at(-1);
    expect(last).toEqual({
      actor: OPERATOR,
      action: 'password-reset',
      detail: { login: 'redboss', reason: asked },
    });
    const kept = await rows(
      `SELECT count(*)::int n FROM platform.event WHERE detail::text LIKE $1`,
      `%${password}%`,
    );
    expect(kept[0].n).toBe(0);
  });

  it('gives the new password to a shop that is suspended, too, and leaves a pause inside the shop', async () => {
    await send(`/shops/${BLUE}/suspend`, { seen: 'active', reason: 'a test' });
    await owner.$executeRawUnsafe(
      `UPDATE "LOGIN_MAST" SET "LOGIN_BLOCKED_UNTIL"='9999-12-31T00:00:00Z' WHERE tenant_id=$1 AND "LOGIN_NAME"='BLUEBOSS'`,
      BLUE,
    );
    expect((await get(`/shops/${BLUE}`)).body).toContain('paused in the shop');
    const r = await send(`/shops/${BLUE}/password`, { login: 'blueboss', reason: 'a test' });
    const password = /data-testid="new-password">([^<]+)</.exec(r.body)![1]!;
    expect((await enter('blueboss', password)).statusCode).toBe(401);
    await owner.$executeRawUnsafe(
      `UPDATE "LOGIN_MAST" SET "LOGIN_BLOCKED_UNTIL"=NULL WHERE tenant_id=$1`,
      BLUE,
    );
    expect((await enter('blueboss', password)).statusCode).toBe(200);
  });

  it('keeps what is searched for out of the log', async () => {
    const log: string[] = [];
    const logStream = { write: (line: string) => void log.push(line) };
    const logged = await buildConsole({
      ...{ db: asConsole, secureCookies: false, logger: true, logStream },
    });
    await logged.inject({ url: '/?search=9800000001', headers: { host: HOST, cookie } });
    await logged.close();
    expect(log.join('')).toContain('"path":"/"');
    expect(log.join('')).not.toContain('9800000001');
  });

  it('ends with the sign-out, and with an operator who is switched off', async () => {
    const other = cookieOf(
      await send('/sign-in', { name: OPERATOR, password: OPERATOR_PASSWORD }, ''),
    );
    await send('/sign-out', {});
    expect((await get('/')).statusCode).toBe(303);
    expect((await get('/', other)).statusCode).toBe(200);
    await setOperator(asConsole, OPERATOR, null);
    expect((await get('/', other)).statusCode).toBe(303);
    expect(
      (await send('/sign-in', { name: OPERATOR, password: OPERATOR_PASSWORD }, '')).statusCode,
    ).toBe(401);
    await expect(setOperator(asConsole, 'nobody here', null)).rejects.toThrow(/no operator/);
    await expect(setOperator(asConsole, OPERATOR, 'too short')).rejects.toThrow(/14/);
  });

  it('lets one address try only so often', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i += 1)
      codes.push((await send('/sign-in', { name: 'nobody', password: 'x' }, '')).statusCode);
    expect(codes.at(-1)).toBe(429);
  });
});
