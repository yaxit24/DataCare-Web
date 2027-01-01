import { createHash, randomUUID } from 'node:crypto';
import { TERMS_DATE, type SignUpInput, type SignUpMode } from '@datacare/core';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { signUpYears } from '../src/modules/platform/signUp.js';
import { businessToday } from '../src/modules/shared/businessClock.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/** Phase B, S2: a shop made on the sign-up page (APP_MODE=saas) is whole, its own, and can bill at once. */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const PASSWORD = 'lotus-Ring-42';
const run = randomUUID().replace(/-/g, '').slice(0, 6);
const YEAR = signUpYears()[0]!;
const GSTIN = '27AAPFU0939F1ZV';

describe('signUpYears', () => {
  it('offers the running financial year and the one before', () => {
    expect(signUpYears('2027-03-31')).toEqual(['2026-2027', '2025-2026']);
    expect(signUpYears('2027-04-01')).toEqual(['2027-2028', '2026-2027']);
  });
});

(enabled ? describe : describe.skip)('the sign-up of a shop (APP_MODE=saas)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const apps: Partial<Record<SignUpMode | 'single' | 'few' | 'full', FastifyInstance>> = {};
  const rows = (sql: string, ...values: unknown[]) => owner.$queryRawUnsafe<any[]>(sql, ...values);

  const input = (loginName: string, more: Partial<SignUpInput> = {}): SignUpInput => ({
    shopName: `Lotus ${loginName}`,
    stateCode: '27',
    gstin: '',
    coYear: YEAR,
    metal: 'G',
    loginName,
    password: PASSWORD,
    mobile: '98250 12345',
    email: '',
    terms: true,
    inviteCode: '',
    ...more,
  });
  const signUp = (mode: keyof typeof apps, payload: SignUpInput) =>
    apps[mode]!.inject({
      method: 'POST',
      url: '/signup',
      payload: payload as never,
      // An address of its own: the limit per address has a case of its own.
      remoteAddress: `10.${Math.ceil(Math.random() * 250)}.${Math.ceil(Math.random() * 250)}.7`,
    });
  let common: Pick<Parameters<typeof buildApp>[0], 'prisma' | 'secret' | 'allowTenantHeader'>;
  const signIn = async (loginName: string) => {
    const answer = await apps.open!.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { loginName, password: PASSWORD },
    });
    expect(answer.statusCode, answer.body).toBe(200);
    const cookie = [answer.headers['set-cookie']]
      .flat()
      .map((part) => part!.split(';', 1)[0])
      .join('; ');
    return { scope: answer.json().scope, headers: { cookie } };
  };
  const tenantOf = async (login: string) =>
    (await rows(`SELECT tenant_id FROM platform.login WHERE login=$1`, login))[0]?.tenant_id;
  /** Every table that holds a row of a tenant made here which is no shop: what a refused sign-up left behind. */
  const shops = async () =>
    Number((await rows(`SELECT count(*)::int n FROM platform.shop`))[0].n) +
    Number((await rows(`SELECT count(*)::int n FROM "CO_MAST"`))[0].n) +
    Number((await rows(`SELECT count(*)::int n FROM "LOGIN_MAST"`))[0].n) +
    Number((await rows(`SELECT count(*)::int n FROM platform.contact`))[0].n);
  const invite = async (code: string, until = '1 day') =>
    owner.$executeRawUnsafe(
      `INSERT INTO platform.invite(code_hash,expires_at) VALUES($1,clock_timestamp()+$2::interval)`,
      createHash('sha256').update(code).digest('hex'),
      until,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    vi.stubEnv('APP_MODE', 'saas'); // the password rule reads it
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    common = {
      prisma: runtime,
      secret: 's2-platform-sign-up-test-secret-over-32-chars',
      allowTenantHeader: false,
    };
    for (const mode of ['closed', 'invite', 'open'] as const)
      apps[mode] = await buildApp({ ...common, mode: 'saas', signUp: mode });
    apps.few = await buildApp({
      ...common,
      mode: 'saas',
      signUp: 'open',
      signUpLimits: { perAddress: 1, perDay: 1000 },
    });
    apps.single = await buildApp({ ...common, signUp: 'open' });
  }, 120_000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    for (const app of Object.values(apps)) await app?.close();
    // The shops made here go again: a later file reads the same database.
    const made = `tenant_id ~ '^s[0-9a-f]{23}$'`;
    for (const { t } of await rows(
      `SELECT DISTINCT c.table_name t FROM information_schema.columns c JOIN information_schema.tables b USING (table_schema,table_name)
        WHERE c.table_schema='public' AND b.table_type='BASE TABLE' AND c.column_name='tenant_id'`,
    ))
      await owner.$executeRawUnsafe(`DELETE FROM "${t}" WHERE ${made}`);
    for (const table of ['invite', 'contact', 'login', 'shop'])
      await owner.$executeRawUnsafe(`DELETE FROM platform.${table} WHERE ${made}`);
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('makes a shop that saves and shows its first bill, and no other shop sees it', async () => {
    const name = `red${run}`;
    const made = await signUp(
      'open',
      input(name, { gstin: GSTIN.toLowerCase(), metal: 'S', email: 'red@example.test' }),
    );
    expect(made.statusCode, made.body).toBe(201);
    expect(made.json()).toEqual({ loginName: name });
    const tenant = await tenantOf(name);
    expect(tenant).toMatch(/^s[0-9a-f]{23}$/);
    expect(
      await rows(
        `SELECT shop_name,status,trial_ends_at,paid_until FROM platform.shop WHERE tenant_id=$1`,
        tenant,
      ),
    ).toEqual([
      { shop_name: `Lotus ${name}`, status: 'active', trial_ends_at: null, paid_until: null },
    ]);
    // Which text of the terms was accepted stays known after the text has changed.
    expect(
      await rows(
        `SELECT detail FROM platform.event WHERE tenant_id=$1 AND action='shop-signed-up'`,
        tenant,
      ),
    ).toEqual([{ detail: { invited: false, terms: TERMS_DATE } }]);
    expect(
      await rows(
        `SELECT kind,value FROM platform.contact WHERE tenant_id=$1 ORDER BY kind`,
        tenant,
      ),
    ).toEqual([
      { kind: 'email', value: 'red@example.test' },
      { kind: 'mobile', value: '9825012345' },
    ]);
    expect(
      await rows(
        `SELECT "CO_NAME","CO_STATE_CODE","CO_STATE","CO_GST_NO","METAL_TYPE" FROM "CO_MAST" WHERE tenant_id=$1`,
        tenant,
      ),
    ).toEqual([
      {
        CO_NAME: `LOTUS ${name}`.toUpperCase(),
        CO_STATE_CODE: '27',
        CO_STATE: 'MAHARASHTRA',
        CO_GST_NO: GSTIN,
        METAL_TYPE: 'S',
      },
    ]);

    const me = await signIn(name.toUpperCase());
    expect(me.scope).toEqual({ coCode: '01', lcCode: '01', coYear: YEAR });
    const sale = await apps.open!.inject({
      method: 'POST',
      url: '/sales',
      headers: { ...me.headers, 'idempotency-key': randomUUID() },
      payload: {
        coBook: 'SL',
        coYear: YEAR,
        vchDate: businessToday(),
        acCode: 'WALKIN',
        acName: 'FIRST CUSTOMER',
        taxCode: '10',
        taxRatePct: 3,
        interState: false,
        lines: [{ itCode: '999', pcs: 1, grossWt: 2, netWt: 2, rate: 6000 }],
        cashAmt: 12360,
      },
    });
    expect(sale.statusCode, sale.body).toBeLessThan(300);
    const [posted] = await rows(
      `SELECT round(sum(coalesce("DR_AMT",0)-coalesce("CR_AMT",0)),2)::text AS even,count(*)::int AS legs
         FROM "AC_DATA" WHERE tenant_id=$1`,
      tenant,
    );
    expect(Number(posted.even)).toBe(0);
    expect(posted.legs).toBeGreaterThan(3);

    const other = `blue${run}`;
    expect((await signUp('open', input(other))).statusCode).toBe(201);
    const blue = await signIn(other);
    const seen = await apps.open!.inject({
      method: 'GET',
      url: `/reports/sales-report?report=SalesSumm&from=${businessToday()}&to=${businessToday()}`,
      headers: blue.headers,
    });
    expect(seen.body).not.toContain('FIRST CUSTOMER');
    expect(await tenantOf(other)).not.toBe(tenant);
  }, 120_000);

  it('refuses a name another shop has, offers a free one, and leaves nothing behind', async () => {
    const name = `green${run}`;
    expect((await signUp('open', input(name))).statusCode).toBe(201);
    const before = await shops();
    const again = await signUp('open', input(name.toUpperCase()));
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ error: 'sign-up', field: 'loginName' });
    expect(again.json().message).toMatch(/is already taken\. [A-Z0-9]+ is free\./);
    expect(await shops()).toBe(before);
  }, 60_000);

  it.each([
    ['gstin', { gstin: GSTIN, stateCode: '24' }],
    ['stateCode', { stateCode: '99' }],
    ['coYear', { coYear: '2001-2002' }],
    ['metal', { metal: 'X' }],
    ['terms', { terms: false }],
    ['password', { password: 'password123' }],
    ['password', { password: `bad${run}-1` }],
  ] as Array<[string, Partial<SignUpInput>]>)(
    'names the box that is wrong: %s %j',
    async (field, wrong) => {
      const before = await shops();
      const answer = await signUp('open', input(`bad${run}`, wrong));
      expect(answer.statusCode, answer.body).toBe(400);
      expect(answer.json()).toMatchObject({ error: 'sign-up', field });
      expect(await shops()).toBe(before);
    },
  );

  it('is closed unless it was opened, and is not there in a shop of its own', async () => {
    const before = await shops();
    expect((await signUp('closed', input(`shut${run}`))).statusCode).toBe(403);
    expect((await signUp('single', input(`shut${run}`))).statusCode).toBe(404);
    expect((await apps.single!.inject({ method: 'GET', url: '/signup' })).statusCode).toBe(404);
    expect((await apps.closed!.inject({ method: 'GET', url: '/signup' })).json().mode).toBe(
      'closed',
    );
    expect(await shops()).toBe(before);
  });

  it('takes an invitation once, and neither an unknown nor an old one', async () => {
    const code = `INV-${run}`.toUpperCase();
    await invite(code);
    await invite(`${code}-OLD`, '-1 day');
    const before = await shops();
    for (const inviteCode of ['', 'NOT-A-CODE', `${code}-OLD`]) {
      const answer = await signUp('invite', input(`inv${run}`, { inviteCode }));
      expect(answer.json()).toMatchObject({ error: 'sign-up', field: 'inviteCode' });
    }
    expect(await shops()).toBe(before);
    // A refusal for another reason does not use the code up.
    const taken = await signUp('invite', input(`green${run}`, { inviteCode: code }));
    expect(taken.statusCode).toBe(409);
    const made = await signUp(
      'invite',
      input(`inv${run}`, { inviteCode: ` ${code.toLowerCase()} ` }),
    );
    expect(made.statusCode, made.body).toBe(201);
    expect((await signUp('invite', input(`inv2${run}`, { inviteCode: code }))).statusCode).toBe(
      403,
    );
  }, 60_000);

  it('slows an address down', async () => {
    const ask = () =>
      apps.closed!.inject({
        method: 'POST',
        url: '/signup',
        payload: input(`many${run}`) as never,
        remoteAddress: '10.9.9.9',
      });
    for (let i = 0; i < 20; i += 1) expect((await ask()).statusCode).toBe(403);
    expect((await ask()).statusCode).toBe(429);
  });

  it('lets the API make no shop out of a tenant that is there, and read no invitation', async () => {
    const as = (tenant: string, sql: string) =>
      runtime.$transaction([
        runtime.$executeRawUnsafe(`SELECT set_config('app.tenant_id',$1,true)`, tenant),
        runtime.$queryRawUnsafe(sql),
      ]);
    const make = `SELECT platform.sign_up_shop('X','9825012345','',NULL,repeat('a',64),1000,1000,'2027-01-02')`;
    await expect(as('default', make)).rejects.toThrow('not a tenant of the sign-up');
    await expect(as(await tenantOf(`green${run}`), make)).rejects.toThrow();
    await expect(as('default', 'SELECT * FROM platform.invite')).rejects.toThrow(
      /permission denied/,
    );
  });

  it('makes only so many shops in a day from one address, and keeps no address', async () => {
    const from = (remoteAddress: string, name: string) =>
      apps.few!.inject({
        method: 'POST',
        url: '/signup',
        payload: input(name) as never,
        remoteAddress,
      });
    expect((await from('10.8.8.8', `one${run}`)).statusCode).toBe(201);
    const second = await from('10.8.8.8', `two${run}`);
    expect(second.statusCode).toBe(429);
    expect(second.json().message).toBe(
      'Too many shops were created today. Please try again tomorrow.',
    );
    expect(await tenantOf(`two${run}`)).toBeUndefined();
    expect((await from('10.8.8.9', `two${run}`)).statusCode).toBe(201);
    const kept = await rows(`SELECT address_hash FROM platform.sign_up_address`);
    expect(JSON.stringify(kept)).not.toContain('10.8.8');
    // A day later the address is free again, and its row is gone.
    await owner.$executeRawUnsafe(`UPDATE platform.sign_up_address SET at=at-interval '25 hours'`);
    expect((await from('10.8.8.8', `three${run}`)).statusCode).toBe(201);
    expect(await rows(`SELECT 1 FROM platform.sign_up_address`)).toHaveLength(1);
  }, 60_000);

  it('makes only so many shops in a day over all; an invited one is not held up', async () => {
    const [{ n }] = await rows(
      `SELECT count(*)::int n FROM platform.event WHERE action='shop-signed-up' AND detail->>'invited'='false'`,
    );
    apps.full = await buildApp({
      ...common,
      mode: 'saas',
      signUp: 'open',
      signUpLimits: { perAddress: 1000, perDay: n + 1 },
    });
    expect((await signUp('full', input(`last${run}`))).statusCode).toBe(201);
    expect((await signUp('full', input(`late${run}`))).statusCode).toBe(429);
    expect(await tenantOf(`late${run}`)).toBeUndefined();
    await invite(`DAY-${run}`.toUpperCase());
    const asked = await signUp('invite', input(`late${run}`, { inviteCode: `day-${run}` }));
    expect(asked.statusCode, asked.body).toBe(201);
  }, 60_000);
});
