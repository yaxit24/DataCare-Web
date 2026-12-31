import { OUTSIDE_SERVICE_SETTING_IDS, SCREEN_SETTING_IDS } from '@datacare/core';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { SETTING_FIELDS } from '../src/modules/settings/settings.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B407: `GET /settings` through the real routes on a forced-RLS database. The desktop loads CO_SET and CO_SET_NEW for
 * every user when a company opens, without a right (`MS_OPNCOMP.cs:657-684`), so a user without the `Utilities/Settings`
 * row (which Lite's rights table does not show) must read the values Sales, Sales Return and Purchase use, the same as
 * the administrator. The company and location of the session are still checked; saving still needs the Edit right.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'settings-read-b407';
const PASSWORD = 'Settings-Read-B407!2026';
const SECRET = 'settings-read-b407-test-signing-secret-over-thirty';
const ADMIN = 'srbadmin';
const CLERK = 'srbclerk'; // no Utilities/Settings row
const KEEPER = 'srbkeeper'; // View of Utilities/Settings, no Edit
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;

/** Away from their blank defaults: LBR_WITH_GHT blank is Y, EMP_CODE_MANDATORY and SL_NWT_LOCK blank are N. */
const CHANGED = {
  'CO_SET_NEW.LBR_WITH_GHT': 'N',
  'CO_SET.EMP_CODE_MANDATORY': 'Y',
  'CO_SET_NEW.SL_NWT_LOCK': 'Y',
  'CO_SET.SMS_LINK': '012',
};

(enabled ? describe : describe.skip)('B407 every signed-in user reads the settings', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};

  const request = (user: string, method: 'GET' | 'POST', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie: cookies[user]! },
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const login = async (user: string): Promise<string> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const setCookie = response.headers['set-cookie'];
    return (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };
  const read = async (user: string) => {
    const response = await request(user, 'GET', '/settings');
    expect(response.statusCode, response.body).toBe(200);
    return response.json() as {
      fields: Array<{ id: string }>;
      values: Record<string, unknown>;
    };
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    const hash = await hashPassword(PASSWORD);
    await owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$5,'ADMIN','Y','Y','Y','N'),($1,'01',$3,$5,'USER','Y','N','N','N'),($1,'01',$4,$5,'USER','Y','N','N','N')`,
      tenantId,
      ADMIN,
      CLERK,
      KEEPER,
      hash,
    );
    // The clerk may sell, return and buy, as a user made for the counter; neither has a row of Utilities/Settings but
    // the keeper, who may open the Settings page.
    for (const [user, menu, sub] of [
      [CLERK, 'Transaction', 'Sales'],
      [CLERK, 'Transaction', 'Sales Return'],
      [CLERK, 'Transaction', 'Purchase'],
      [KEEPER, 'Utilities', 'Setting Main'],
    ])
      await owner.$executeRawUnsafe(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,$3,$4,'Y','N','N','N')`,
        tenantId,
        user,
        menu,
        sub,
      );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const user of [ADMIN, CLERK, KEEPER]) cookies[user] = await login(user);
    const saved = await request(ADMIN, 'POST', '/settings', CHANGED);
    expect(saved.statusCode, saved.body).toBe(200);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('a user without the row reads the screen settings, the same values as the administrator', async () => {
    const admin = await read(ADMIN);
    const clerk = await read(CLERK);
    expect(Object.keys(clerk.values).sort()).toEqual([...SCREEN_SETTING_IDS].sort());
    expect(clerk.fields.map((field) => field.id).sort()).toEqual([...SCREEN_SETTING_IDS].sort());
    for (const id of SCREEN_SETTING_IDS) expect(clerk.values[id], id).toEqual(admin.values[id]);
    expect(clerk.values).toMatchObject({
      'CO_SET_NEW.LBR_WITH_GHT': 'N',
      'CO_SET.EMP_CODE_MANDATORY': 'Y',
      'CO_SET_NEW.SL_NWT_LOCK': 'Y',
    });
  });

  it('the administrator reads every setting, the outside services among them', async () => {
    const admin = await read(ADMIN);
    expect(admin.fields).toHaveLength(SETTING_FIELDS.length);
    expect(Object.keys(admin.values)).toHaveLength(SETTING_FIELDS.length);
    expect(admin.values['CO_SET.SMS_LINK']).toBe('012');
  });

  it('who may open the Settings page reads every setting but those of an outside service', async () => {
    const keeper = await read(KEEPER);
    const expected = SETTING_FIELDS.map((field) => field.id).filter(
      (id) => !(OUTSIDE_SERVICE_SETTING_IDS as readonly string[]).includes(id),
    );
    expect(Object.keys(keeper.values).sort()).toEqual([...expected].sort());
    expect(keeper.values).not.toHaveProperty('CO_SET.SMS_LINK');
    expect(keeper.values['CO_SET_NEW.SL_NWT_LOCK']).toBe('Y');
  });

  it('still checks the company and location of the session', async () => {
    for (const url of ['/settings?coCode=02', '/settings?lcCode=02', '/settings?CO_CODE=02']) {
      const response = await request(CLERK, 'GET', url);
      expect(response.statusCode, url).toBe(409);
      expect(response.json(), url).toEqual({ error: 'scope-mismatch' });
    }
    expect((await app.inject({ method: 'GET', url: '/settings' })).statusCode).toBe(401);
  });

  it('saving stays with the Edit right of Utilities/Settings', async () => {
    for (const user of [CLERK, KEEPER]) {
      const response = await request(user, 'POST', '/settings', { 'CO_SET_NEW.SL_NWT_LOCK': 'N' });
      expect(response.statusCode, user).toBe(403);
      expect(response.json(), user).toMatchObject({
        error: 'forbidden',
        form: 'Utilities/Settings',
      });
    }
    expect((await read(ADMIN)).values['CO_SET_NEW.SL_NWT_LOCK']).toBe('Y');
  });

  it('a user without the row reads the scale settings of the sale too', async () => {
    const response = await request(CLERK, 'GET', '/integrations/device-settings');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ companyCode: '01', locationCode: '01' });
  });
});
