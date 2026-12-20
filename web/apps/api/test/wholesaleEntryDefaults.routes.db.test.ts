import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B219: the Employee and Conv % a NEW Wh Sales opens with, and what a save with them writes.
 *
 * Desktop authority (TR_WH_SALE):
 * - CLEAR_DATA sets Conv % "99.50" and Employee "001", blank when `MsEmpCodeMendetry = 'Y'`
 *   (CO_SET.EMP_CODE_MANDATORY, MS_OPNCOMP.cs:710) — TR_WH_SALE.cs:12013-12020; the user's employee replaces it
 *   when `MsEmpAsUser = 'Y'` (CO_SET_NEW.EMP_AS_USER, MS_OPNCOMP.cs:999; the EMP_MAST row whose USER_NAME is the
 *   logged-in user, MS_OPNCOMP.cs:1438-1446) — TR_WH_SALE.cs:12146-12150.
 * - The save writes `CONV_PRC` (:12973) and `EMP_CODE` (:13027) into RATE_CUT_DATA, `EMP_CODE` onto every
 *   RATE_CUT_ISU line (:13154), and MAIN_STOCK carries the line's EMP_CODE (`Ac_Stock.Wh_Sale_Stk`,
 *   Ac_Stock.cs:146, TR_WH_SALE.cs:13355).
 *
 * The Conv % default itself is screen state, so it is tested in apps/web (wholesaleVoucher.test.ts,
 * blankVoucher); this file pins the employee the API proposes through GET /wholesale-sales/entry-helps and the
 * rows a save with the opened defaults stores.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-entry-defaults-db';
const PASSWORD = 'Wholesale-Defaults!2026';
const SECRET = 'wholesale-entry-defaults-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('Wh Sales new-voucher defaults (B219)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const rows = async (sql: string, ...params: unknown[]) =>
    (await owner.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
  const wipe = async () => {
    const found: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of found)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const inject = (method: 'POST' | 'PUT' | 'GET' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','WHCUST','Wholesale Customer','10')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME",
         "INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE","TBL_CODE","EMP_ISU")
       VALUES ($1,'01','01',$2,'PR','00001',1,$3::date,'PURCHASE','I','CHK00001',100312000101,'LR916',1,10,10,91.6,9.16,'001','N')`,
      tenantId,
      YEAR,
      DAY,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
         "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','00001',2,1,$3::date,'LR916','CHK00001',100312000101,'P','+',1,1,10,10)`,
      tenantId,
      YEAR,
      DAY,
    );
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
    await exec(`UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"=NULL WHERE tenant_id=$1`, tenantId);
    await exec(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"=NULL WHERE tenant_id=$1`, tenantId);
    await exec(`DELETE FROM "EMP_MAST" WHERE tenant_id=$1`, tenantId);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const employeeProposed = async (): Promise<{ empCode: string; empName: string } | null> => {
    const response = await inject('GET', '/wholesale-sales/entry-helps');
    expect(response.statusCode, response.body).toBe(200);
    return (response.json() as { employee: { empCode: string; empName: string } | null }).employee;
  };

  it('proposes employee 001, with no name, when no flag is set (TR_WH_SALE.cs:12013-12020)', async () => {
    expect(await employeeProposed()).toEqual({ empCode: '001', empName: '' });
  });

  it('proposes nothing when CO_SET.EMP_CODE_MANDATORY is Y (TR_WH_SALE.cs:12017-12019)', async () => {
    await exec(`UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1`, tenantId);
    expect(await employeeProposed()).toBeNull();
  });

  it("proposes the logged-in user's employee when CO_SET_NEW.EMP_AS_USER is Y (TR_WH_SALE.cs:12146-12150)", async () => {
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01','E17','The User','wholesaler')`,
      tenantId,
    );
    await exec(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`, tenantId);
    expect(await employeeProposed()).toEqual({ empCode: 'E17', empName: 'The User' });
  });

  it('proposes nothing when EMP_AS_USER is Y but the user has no employee row (MsUserEmpCode stays blank)', async () => {
    await exec(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`, tenantId);
    expect(await employeeProposed()).toBeNull();
  });

  // WP-W1: Rate Cut and Wh Quotation open TR_WH_SALE on their own books (MDI_FORM.cs:8112-8118, :8238-8246), so the
  // same CLEAR_DATA runs; Tour Sales' CLEAR_DATA (TR_TOUR_SALE.cs:9926-9934) has "001" / mandatory blank and never
  // reads MsEmpAsUser.
  const proposedAt = async (url: string) => {
    const response = await inject('GET', url);
    expect(response.statusCode, response.body).toBe(200);
    return (response.json() as { employee: { empCode: string; empName: string } | null }).employee;
  };
  it.each(['/rate-cut/entry-helps', '/wholesale-quotations/entry-helps'])(
    '%s proposes what Wh Sales does: 001, blank when mandatory, the user employee when EMP_AS_USER',
    async (url) => {
      expect(await proposedAt(url)).toEqual({ empCode: '001', empName: '' });
      await exec(`UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1`, tenantId);
      expect(await proposedAt(url)).toBeNull();
      await exec(
        `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01','E17','The User','wholesaler')`,
        tenantId,
      );
      await exec(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`, tenantId);
      expect(await proposedAt(url)).toEqual({ empCode: 'E17', empName: 'The User' });
    },
  );

  it('Tour Sales proposes 001, blank when mandatory, and ignores EMP_AS_USER (TR_TOUR_SALE.cs:9926-9934)', async () => {
    const url = '/tour-sales/entry-helps';
    expect(await proposedAt(url)).toEqual({ empCode: '001', empName: '' });
    await exec(
      `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME") VALUES ($1,'01','E17','The User','wholesaler')`,
      tenantId,
    );
    await exec(`UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1`, tenantId);
    expect(await proposedAt(url)).toEqual({ empCode: '001', empName: '' });
    await exec(`UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1`, tenantId);
    expect(await proposedAt(url)).toBeNull();
  });

  it('saves the opened defaults: EMP_CODE 001 on the voucher and its lines, CONV_PRC 99.5 (TR_WH_SALE.cs:12973, :13027, :13154; Ac_Stock.cs:146)', async () => {
    const response = await inject('POST', '/wholesale-sales', {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      empCode: '001',
      convPct: 99.5,
      lines: [{ tagNo: 'CHK00001' }],
      fineRate: 6500,
      settleCrFine: 9.16,
      pay: { cash: 59540 },
    });
    expect(response.statusCode, response.body).toBe(201);
    const vchNo = String((response.json() as { vchNo: number }).vchNo).padStart(5, '0');

    const [voucher] = await rows(
      `SELECT "EMP_CODE","CONV_PRC"::float8 AS conv_prc FROM "RATE_CUT_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
      tenantId,
      vchNo,
    );
    expect(voucher).toEqual({ EMP_CODE: '001', conv_prc: 99.5 });

    const issueLines = await rows(
      `SELECT "EMP_CODE" FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
      tenantId,
      vchNo,
    );
    expect(issueLines).toEqual([{ EMP_CODE: '001' }]);

    // MAIN_STOCK carries the issue line's EMP_CODE (Ac_Stock.Wh_Sale_Stk copies A.EMP_CODE).
    const stockLines = await rows(
      `SELECT "TR_TYPE","ITM_SIGN","EMP_CODE" FROM "MAIN_STOCK"
        WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      tenantId,
      vchNo,
    );
    expect(stockLines).toEqual([{ TR_TYPE: 'S', ITM_SIGN: '-', EMP_CODE: '001' }]);

    // Reopen reads both back, so a further Update keeps them (the web form reloads after Save).
    const view = await inject('GET', `/wholesale-sales/${vchNo}?coBook=WHS`);
    expect(view.statusCode, view.body).toBe(200);
    const saved = view.json() as { empCode?: string; convPct?: number };
    expect(saved.empCode).toBe('001');
    expect(saved.convPct).toBe(99.5);
  });
});
