import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { businessToday } from '../src/modules/shared/businessClock.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Year Create's opening values (U124, WP-C1F) over HTTP under forced RLS: GET /years/defaults answers what the desktop's
 * form opens with (MS_YEAR_Load → CLEAR_DATA → BtnCancel_Click, MS_YEAR.cs:883, :917-919, :993-1055): the financial year
 * that contains the shop's today, the dates and start month for it, and whether the company counts alternate years
 * (MsAlterYear, MS_OPNCOMP.cs:475). The server answers so that the browser's clock and zone play no part.
 *
 * The expected values are worked out here from the desktop's rule: April to December opens `yyyy-(yyyy+1)` on 01/04
 * and closes 31/03; January to March belongs to the year before. An alternate-year company starts on the 1st of today's
 * month (:1010-1025). The boundary near 1 April in other time zones is held by masterSaveFidelity.db.test.ts, which
 * injects the instant.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'wpc1f-year-opening';
const PASSWORD = 'Year-Opening-Db!2026';
const SECRET = 'wpc1f-year-opening-signing-secret-over-thirty-two-chars';

/** The desktop's rule for a given shop day `yyyy-mm-dd`, written out independently of the kernel. */
function expectedFor(day: string, alternate: boolean) {
  const [y, m] = day.split('-').map(Number) as [number, number];
  const first = m >= 4 ? y : y - 1;
  if (!alternate)
    return {
      alternateYear: false,
      coYear: `${first}-${first + 1}`,
      opDate: `${first}-04-01`,
      clDate: `${first + 1}-03-31`,
      yearMonth: '04',
    };
  const mm = String(m).padStart(2, '0');
  const opYear = m >= 4 ? first : first + 1;
  return {
    alternateYear: true,
    coYear: `${first}-${first + 1}`,
    opDate: `${opYear}-${mm}-01`,
    clDate: `${opYear + 1}-${mm}-01`,
    yearMonth: mm,
  };
}

(enabled ? describe : describe.skip)('GET /years/defaults (Year Create opening values)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, TENANT);
  };
  const login = async (name: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': TENANT },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: (
          await owner.$queryRawUnsafe<any[]>(
            `SELECT "CO_YEAR" y FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
            TENANT,
          )
        )[0].y,
        loginName: name,
        password: PASSWORD,
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const values = response.headers['set-cookie'];
    return (Array.isArray(values) ? values : [values ?? ''])
      .map((value) => value.split(';', 1)[0])
      .join('; ');
  };
  /** The answer and the shop day it was given on (a request that straddles midnight is asked again). */
  const defaults = async (user: string) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const day = businessToday();
      const response = await app.inject({
        method: 'GET',
        url: '/years/defaults',
        headers: { cookie: cookies[user]! },
      });
      if (businessToday() === day) return { response, day };
    }
    throw new Error('the shop day kept changing');
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, TENANT, '01', { coName: 'Year Opening', lcCode: '01' });
    for (const [name, view] of [
      ['maker', 'Y'],
      ['blocked', 'N'],
    ] as const) {
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,'USER','N','N','N','N')`,
        TENANT,
        name,
        await hashPassword(PASSWORD),
      );
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Masters','Year Create',$3,'N','N','N')`,
        TENANT,
        name,
        view,
      );
    }
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const name of ['maker', 'blocked']) cookies[name] = await login(name);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) {
      await wipe();
      await owner.$disconnect();
    }
    if (runtime) await runtime.$disconnect();
  });

  it("answers the financial year that contains the shop's today, and that the company is a standard one", async () => {
    await exec(
      `UPDATE "CO_MAST" SET "ALTER_YEAR"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      TENANT,
    );
    const { response, day } = await defaults('maker');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(expectedFor(day, false));
  });

  it('answers the alternate-year defaults when the company counts alternate years, whatever its year rows', async () => {
    await exec(
      `UPDATE "CO_MAST" SET "ALTER_YEAR"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      TENANT,
    );
    const { response, day } = await defaults('maker');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(expectedFor(day, true));
    // The company's setting is what counts, not its year rows: with none, the answer is the same.
    const years = await owner.$queryRawUnsafe<any[]>(
      `SELECT * FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      TENANT,
    );
    await exec(`DELETE FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`, TENANT);
    try {
      const bare = await defaults('maker');
      expect(bare.response.statusCode, bare.response.body).toBe(200);
      expect(bare.response.json()).toEqual(expectedFor(bare.day, true));
    } finally {
      for (const y of years)
        await exec(
          `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
          TENANT,
          y.CO_YEAR,
          y.OP_DATE,
          y.CL_DATE,
        );
    }
  });

  it('is refused to a user who may not open Year Create', async () => {
    const { response } = await defaults('blocked');
    expect(response.statusCode).toBe(403);
  });
});
