import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { businessToday } from '../src/modules/shared/businessClock.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B249 (final QA Q2-03): an Approval Isu tag pick takes its ItRate from the rate master, as TR_APR_ISU.cs:5073-5111
 * does (approvalTagRate.ts):
 * - on the APR ISU book, a tag with ITM_MRP 0, a row whose Mrp is 0, work type R (CO_MAST.WORK_TYPE, blank is R,
 *   MS_OPNCOMP.cs:476-479), and a rate view loaded at login (RATE_MAST rows of the login date, MS_OPNCOMP.cs:1373-1392);
 * - GR_RATE of the tag item's group on the voucher date (:5075), else the rate view's (:5082-5089);
 * - by the row's RATE_TYPE before the pick: blank or G / 10 at 2, K x 10 at 0, 1 as is at 0 (:5090-5106); none: blank.
 *
 * Hand-derived values: RATE_MAST GO 70420 on the voucher date → 70420 / 10 = 7042.00 (the QA's ItRate); ItAmt =
 * Math.Round(net 5 x 7042, 0) = 35,210 and NetAmt = 35,210 + labour 500 = 35,710 follow on the screen (approvalRow.ts).
 * GO 65005 only on the login date → 6500.50; K → 650,050; 1 → 65,005.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'apr-tag-rate-db';
const PASSWORD = 'Approval-Rate!2026';
const SECRET = 'approval-tag-rate-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const TODAY = businessToday();

(enabled ? describe : describe.skip)('Approval Isu tag rate from the rate master (B249)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const found: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of found)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const inject = (method: 'POST' | 'PUT' | 'GET' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });
  const rate = async (day: string, gr: string, value: number, sr = 1) =>
    exec(
      `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
       VALUES ($1,'01','01',$2::date,$3,$4,$5)`,
      tenantId,
      day,
      sr,
      gr,
      value,
    );
  const tagRate = async (query: Record<string, string>) => {
    const answer = await inject(
      'GET',
      `/tour/tag-rate?${new URLSearchParams({ coBook: 'TUR', vchDate: DAY, ...query }).toString()}`,
    );
    expect(answer.statusCode, answer.body).toBe(200);
    return answer.json() as { fill: boolean; rate: number | null };
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE","GR_CODE")
       VALUES ($1,'01','APRT1','APR GOLD ORNAMENT','G','OR','G','GO')`,
      tenantId,
    );
    await exec(`DELETE FROM "RATE_MAST" WHERE tenant_id=$1`, tenantId);
    // TAGR0001: 5 g net 5, labour G 100 (the QA tag ORG00009); TAGR0002: the same with an MRP of 9999.
    for (const [tag, serial, mrp] of [
      ['TAGR0001', 1, 0],
      ['TAGR0002', 2, 9999],
    ] as const) {
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME",
           "INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","LBR_TYPE","LBR_RATE",
           "LBR_AMT","ITM_MRP","TBL_CODE")
         VALUES ($1,'01','01',$2,'PR','00001',$5,$3::date,'PURCHASE','I',$4,$6,'APRT1',1,5,5,5,'G',100,500,$7,'001')`,
        tenantId,
        YEAR,
        DAY,
        tag,
        serial,
        991200000 + serial,
        mrp,
      );
    }
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','wholesaler',$2,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: YEAR,
        loginName: 'wholesaler',
        password: PASSWORD,
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  });

  beforeEach(async () => {
    await exec(`DELETE FROM "RATE_MAST" WHERE tenant_id=$1`, tenantId);
    await exec(`UPDATE "CO_MAST" SET "WORK_TYPE"=NULL WHERE tenant_id=$1`, tenantId);
  });

  it('GO 70420 on the voucher date prices the QA tag at 7042.00 (GR_RATE / 10, TR_APR_ISU.cs:5075, :5104-5106)', async () => {
    await rate(DAY, 'GO', 70420);
    if (TODAY !== DAY) await rate(TODAY, 'GO', 71000);
    expect(await tagRate({ tagNo: 'TAGR0001', vchSrno: '991200001' })).toEqual({
      fill: true,
      rate: 7042,
    });
    expect(await tagRate({ tagNo: 'tagr0001' })).toEqual({ fill: true, rate: 7042 });
  });

  it("without a voucher-date row the login date's rate view prices it, by the row's prior RATE_TYPE (:5082-5106)", async () => {
    await rate(TODAY, 'SL', 900);
    await rate(TODAY, 'GO', 65005, 2);
    const vchDate = TODAY === DAY ? `${startYear}-06-16` : DAY;
    const at = (rateType: string) => tagRate({ tagNo: 'TAGR0001', vchDate, rateType });
    expect(await at('')).toEqual({ fill: true, rate: 6500.5 });
    expect(await at('G')).toEqual({ fill: true, rate: 6500.5 });
    expect(await at('K')).toEqual({ fill: true, rate: 650050 });
    expect(await at('1')).toEqual({ fill: true, rate: 65005 });
    expect(await at('P')).toEqual({ fill: true, rate: 6500.5 });
  });

  it('a group with no rate blanks the cell; no rates at all leave it alone (:5073, :5108-5111)', async () => {
    await rate(TODAY, 'SL', 900);
    expect(await tagRate({ tagNo: 'TAGR0001' })).toEqual({ fill: true, rate: null });
    await exec(`DELETE FROM "RATE_MAST" WHERE tenant_id=$1`, tenantId);
    expect(await tagRate({ tagNo: 'TAGR0001' })).toEqual({ fill: false, rate: null });
    // B285: only the voucher date has rates. Saving them loaded the desktop's rate view (MS_RATE.cs:2005), so they price.
    await rate(DAY, 'GO', 70420);
    expect(await tagRate({ tagNo: 'TAGR0001' })).toEqual({ fill: true, rate: 7042 });
  });

  it('an MRP tag, a row with an Mrp, or a work type other than R keeps the tag rate (:5073)', async () => {
    await rate(DAY, 'GO', 70420);
    if (TODAY !== DAY) await rate(TODAY, 'GO', 71000);
    expect(await tagRate({ tagNo: 'TAGR0002' })).toEqual({ fill: false, rate: null });
    expect(await tagRate({ tagNo: 'TAGR0001', rowMrp: '1200' })).toEqual({
      fill: false,
      rate: null,
    });
    await exec(`UPDATE "CO_MAST" SET "WORK_TYPE"='W' WHERE tenant_id=$1`, tenantId);
    expect(await tagRate({ tagNo: 'TAGR0001' })).toEqual({ fill: false, rate: null });
    await exec(`UPDATE "CO_MAST" SET "WORK_TYPE"='R' WHERE tenant_id=$1`, tenantId);
    expect(await tagRate({ tagNo: 'TAGR0001' })).toEqual({ fill: true, rate: 7042 });
    expect(await tagRate({ tagNo: 'NOSUCH01' })).toEqual({ fill: false, rate: null });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });
});
