import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { readArchive } from './support/backupArchive.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * O5 (owner decision, 31 Dec): a Lite shop may keep more than one company. The desktop refuses any code but 01 in Lite
 * (MS_COMPANY.cs:5911-5915 of the unified NextDm copy); the web allows more than one, for now without a limit, and keeps each
 * one's data, numbering, rights and backup apart. Walked through the routes the screens call: create a second company
 * on the Company screen, open it, save a sale and read a report in it, take its backup, delete it.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'o5-lite-second-company';
const PASSWORD = 'O5-Second-Company!2026';
const SECRET = 'o5-lite-second-company-route-test-signing-secret';
const LOGIN = 'owner';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const RANGE = `fromDate=${startYear}-04-01&toDate=${startYear + 1}-03-31`;

interface Context {
  contextEpoch: string;
}

(enabled ? describe : describe.skip)('A second company in Lite (O5)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  let context: Context;
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const rows = async (sql: string, ...params: unknown[]) =>
    (await owner.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
  // The backup audit rows are immutable except under the repair purge switch (as backupRoute.db.test.ts wipes).
  const wipe = () =>
    owner.$executeRawUnsafe(`
      DO $o5_cleanup$
      DECLARE candidate record;
      BEGIN
        PERFORM set_config('app.allow_repair_purge', 'on', true);
        FOR candidate IN
          SELECT DISTINCT table_name FROM information_schema.columns
           WHERE table_schema='public' AND column_name='tenant_id'
        LOOP
          EXECUTE format('DELETE FROM public.%I WHERE tenant_id=$1', candidate.table_name)
            USING '${tenantId}'::text;
        END LOOP;
      END
      $o5_cleanup$;
    `);
  const cookieOf = (response: { headers: Record<string, unknown> }) => {
    const value = response.headers['set-cookie'] as string | string[] | undefined;
    const fresh = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0]!)
      .filter(Boolean);
    const jar = new Map(
      cookie
        .split('; ')
        .filter(Boolean)
        .map((c) => [c.split('=')[0], c]),
    );
    for (const c of fresh) jar.set(c.split('=')[0], c);
    return [...jar.values()].join('; ');
  };
  const inject = (method: 'POST' | 'GET' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });
  const open = async (coCode: string) => {
    const response = await inject('POST', '/context/select', {
      coCode,
      expectedContextEpoch: context.contextEpoch,
      selectionId: randomUUID(),
    });
    expect(response.statusCode, response.body).toBe(200);
    cookie = cookieOf(response);
    context = response.json().context;
    return response.json() as { coCode: string; lcCode: string; coYear: string };
  };
  /** One sale on the SL book of the open company, to the party CUST01 of that company. */
  const sell = async () => {
    const saved = await inject('POST', '/sales', {
      coBook: 'SL',
      acCode: 'CUST01',
      vchDate: DAY,
      taxRatePct: 3,
      interState: false,
      lines: [{ itCode: 'GOLD', pcs: 1, grossWt: 10, netWt: 10, rate: 6000 }],
    });
    expect(saved.statusCode, saved.body).toBe(201);
    return Number((saved.json() as { vchNo: number }).vchNo);
  };
  /** The masters a sale needs, typed in company `coCode` (the Group, Item and Party screens write these rows). */
  const masters = async (coCode: string, lcCode: string, party: string) => {
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,$2,'01','GOLD JEWELLERY','SALES','PURCHASE')`,
      tenantId,
      coCode,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,$2,'GOLD','GOLD ORNAMENT','G','01')`,
      tenantId,
      coCode,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR") VALUES ($1,$2,$3,'CUST01',$4,'L','30')`,
      tenantId,
      coCode,
      lcCode,
      party,
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    // A shop made on the web: company 01 as provisioning makes it.
    await seedCompany(runtime, tenantId, '01');
    await masters('01', '01', 'FIRST SHOP PARTY');
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      edition: { code: 'L', beta: false },
    });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    cookie = cookieOf(response);
    context = response.json().context;
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('the Company screen saves company 02 in Lite, with its own location and year', async () => {
    const saved = await inject('POST', '/company-identity', {
      CO_CODE: '02',
      CO_NAME: 'SECOND SHOP',
      CO_STATE_CODE: '24',
      CO_STATE: 'GUJARAT',
      sourceCoCode: '',
      importAllParties: true,
      firstYear: { coYear: YEAR },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toMatchObject({ CO_CODE: '02', CO_NAME: 'SECOND SHOP' });
    const companies = await inject('GET', '/context/companies');
    expect((companies.json() as Array<{ CO_CODE: string }>).map((c) => c.CO_CODE)).toEqual([
      '01',
      '02',
    ]);
  });

  it('opens company 02, saves a sale numbered on its own and reads it back only there', async () => {
    const scope = await open('02');
    expect(scope).toMatchObject({ coCode: '02', coYear: YEAR });
    await masters('02', scope.lcCode, 'SECOND SHOP PARTY');
    const first = await sell();
    expect(first).toBe(1);
    expect(
      await rows(
        `SELECT "CO_CODE","VCH_NO" FROM "SL_DATA" WHERE tenant_id=$1 ORDER BY "CO_CODE"`,
        tenantId,
      ),
    ).toEqual([{ CO_CODE: '02', VCH_NO: '00001' }]);
  });
  it('company 01 numbers its own bills from 1 and its report shows only its own party', async () => {
    await open('01');
    expect(await sell()).toBe(1);
    expect(await sell()).toBe(2);
    expect(
      await rows(
        `SELECT "CO_CODE","VCH_NO" FROM "SL_DATA" WHERE tenant_id=$1 ORDER BY "CO_CODE","VCH_NO"`,
        tenantId,
      ),
    ).toEqual([
      { CO_CODE: '01', VCH_NO: '00001' },
      { CO_CODE: '01', VCH_NO: '00002' },
      { CO_CODE: '02', VCH_NO: '00001' },
    ]);
    const report = await inject('GET', `/reports/sales-report?mode=register&${RANGE}`);
    expect(report.statusCode, report.body).toBe(200);
    expect(report.body).toContain('FIRST SHOP PARTY');
    expect(report.body).not.toContain('SECOND SHOP PARTY');
  });

  it('the Sales Report of company 02 reads its one bill', async () => {
    await open('02');
    const report = await inject('GET', `/reports/sales-report?mode=register&${RANGE}`);
    expect(report.statusCode, report.body).toBe(200);
    expect(report.body).toContain('SECOND SHOP PARTY');
    expect(report.body).not.toContain('FIRST SHOP PARTY');
  });

  it('the backup of company 02 holds company 02 only', async () => {
    const response = await inject('GET', '/backup');
    expect(response.statusCode, response.body).toBe(200);
    const { header, rows: archived } = readArchive(response.rawPayload);
    expect(header).toMatchObject({ company: '02', source: { tenantId, companyCode: '02' } });
    expect(archived.SL_DATA).toHaveLength(1);
    expect(archived.CO_MAST).toHaveLength(1);
  }, 180_000);

  it('a third company copies the parties, books and location of the chosen one, without balances (MS_YEAR.cs:1508-1553)', async () => {
    const parties = (coCode: string) =>
      rows(
        `SELECT "AC_CODE","AC_NAME","LC_CODE" FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY "AC_CODE"`,
        tenantId,
        coCode,
      );
    const books = (coCode: string) =>
      rows(
        `SELECT "CO_BOOK","LC_CODE" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY "CO_BOOK"`,
        tenantId,
        coCode,
      );
    // A book of the shop's own, which provisioning alone would not know.
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","CUR_USE","DATA_TYPE")
       VALUES ($1,'01','01','OWN','OWN SALES BOOK','SALES','Y','A')`,
      tenantId,
    );
    const before = [await parties('01'), await books('01')];
    const create = (code: string, importAllParties: boolean) =>
      inject('POST', '/company-identity', {
        CO_CODE: code,
        CO_NAME: `SHOP ${code}`,
        sourceCoCode: '01',
        importAllParties,
        firstYear: { coYear: YEAR },
      });
    const third = await create('03', true);
    expect(third.statusCode, third.body).toBe(200);
    expect(await parties('03')).toEqual(before[0]);
    expect(await parties('03')).toContainEqual({
      AC_CODE: 'CUST01',
      AC_NAME: 'FIRST SHOP PARTY',
      LC_CODE: '01',
    });
    expect(await books('03')).toEqual(before[1]);
    expect(
      await rows(
        `SELECT (SELECT count(*)::int FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"='03') legs,
                (SELECT count(*)::int FROM "OP_DATA" WHERE tenant_id=$1 AND "CO_CODE"='03') openings`,
        tenantId,
      ),
    ).toEqual([{ legs: 0, openings: 0 }]);
    // Import All Party answered No: the program's accounts, not the parties.
    const fourth = await create('04', false);
    expect(fourth.statusCode, fourth.body).toBe(200);
    const codes = (await parties('04')).map((a) => a.AC_CODE);
    expect(codes).toContain('CASH');
    expect(codes).not.toContain('CUST01');
    expect([await parties('01'), await books('01')]).toEqual(before);
    // The third company works: its first bill, on the copied party and item, is number 1.
    await open('03');
    expect(await sell()).toBe(1);
    await open('02');
  });

  it('company 02 is not deleted while it is open, and is deleted from company 01', async () => {
    const shown = await inject('GET', '/company-identity/02');
    const version = shown.json().version as string;
    const refused = await inject('DELETE', `/company-identity/02?expectedVersion=${version}`);
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json().message).toBe(
      'You cant Delete the company that is open. Open another company first.',
    );
    await open('01');
    const deleted = await inject('DELETE', `/company-identity/02?expectedVersion=${version}`);
    expect(deleted.statusCode, deleted.body).toBe(200);
    expect(deleted.json()).toEqual({ message: 'Delete Success.' });
    const companies = await inject('GET', '/context/companies');
    expect((companies.json() as Array<{ CO_CODE: string }>).map((c) => c.CO_CODE)).toEqual([
      '01',
      '03',
      '04',
    ]);
    // Company 01's bills are untouched.
    expect(
      await rows(
        `SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      ),
    ).toEqual([{ n: 2 }]);
  });

  it('the next new company takes code 05: a deleted 04 keeps its code until the purge (D38)', async () => {
    const shown = await inject('GET', '/company-identity/04');
    const deleted = await inject(
      'DELETE',
      `/company-identity/04?expectedVersion=${shown.json().version as string}`,
    );
    expect(deleted.statusCode, deleted.body).toBe(200);
    const next = await inject('GET', '/company-identity/next-code');
    expect(next.statusCode, next.body).toBe(200);
    expect(next.json()).toEqual({ code: '05' });
    const saved = await inject('POST', '/company-identity', {
      CO_CODE: '05',
      CO_NAME: 'SECOND SHOP AGAIN',
      firstYear: { coYear: YEAR },
    });
    expect(saved.statusCode, saved.body).toBe(200);
  });
});
