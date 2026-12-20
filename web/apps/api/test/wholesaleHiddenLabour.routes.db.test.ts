import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B248 (final QA Q2-02): Wh Sales does not charge a tag's labour when the company's column setup hides the labour cells.
 *
 * Desktop authority (TR_WH_SALE of the NextDm Lite build):
 * - MSG_CLEAR reads COL_MAST BOOK_NAME 'WH_ISU' and gives each `YES_NO = 'N'` column width 0 (:8228-8245). The installer
 *   company hides Lbr%, LType, LbrRate and LbrAmt (fixtures/desktop-template/COL_MAST.json), which seedCompany copies
 *   (desktopColumnSetup.ts, #469), so the Lite grid goes ItRate > ItAmt > OthAmt > NetAmt.
 * - The tag pick fills LType / LbrRate / LbrAmt from BAR_DETL (:10683-10685), but Enter moves one column on
 *   (:11358-11360) and MSG_EnterCell blanks every zero-width cell it passes (:8423-8449): walking ItAmt (col 32) to
 *   OthAmt (col 37) blanks cols 33-36. CommPassTotal then has no labour rate (:9741-9745) and NetAmt = LbrAmt + OthAmt
 *   + ItAmt (:9818-9819) = ItAmt. The save writes the blank cells: RATE_CUT_ISU LBR_TYPE / LBR_RATE / LBR_AMT
 *   (:13088-13090) and RATE_CUT_DATA SL_LBR_AMT = the LbrAmt total (:12967).
 * - The QA measured it on the Lite desktop: tag 5.5 g with labour G 100/g, Touch 92, ItRate 6000 → ItAmt 30,360,
 *   SL_LBR_AMT 0, SL_NET_AMT 30,360 (WIN2-QA-1 Q2-02, Q-whsales-3-desk.png).
 *
 * Hand-derived rows: fine = 5.5 x 92 / 100 = 5.060; ItAmt = Math.Round(5.060 x 6000, 0) = 30,360 (rate type G is the
 * default branch, fine x rate, :9647-9662); labour 0; net 30,360. With the cells shown, the tag's labour stands:
 * LbrAmt = Math.Round(GrWt 5.5 x LbrRate 100, 0) = 550 (default L Type branch, :9762-9763) and net 30,910.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-hidden-labour-db';
const PASSWORD = 'Wholesale-Labour!2026';
const SECRET = 'wholesale-hidden-labour-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('Wh Sales labour under the Lite column setup (B248)', () => {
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

  const stockTag = async (tagNo: string, serial: number) => {
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME",
         "INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE","TBL_CODE","EMP_ISU",
         "LBR_TYPE","LBR_RATE","LBR_AMT")
       VALUES ($1,'01','01',$2,'PR','00001',$5,$3::date,'PURCHASE','I',$4,$6,'LR916',1,5.5,5.5,0,0,'001','N','G',100,550)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      serial,
      100312000100 + serial,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
         "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','00001',$5,1,$3::date,'LR916',$4,$6,'P','+',1,1,5.5,5.5)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      serial,
      100312000100 + serial,
    );
  };
  const sell = async (tagNo: string) => {
    const response = await inject('POST', '/wholesale-sales', {
      coBook: 'WHS',
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      empCode: '001',
      convPct: 99.5,
      lines: [{ tagNo, touch: 92, rate: 6000 }],
      pay: { cash: 5000 },
    });
    expect(response.statusCode, response.body).toBe(201);
    return String((response.json() as { vchNo: number }).vchNo).padStart(5, '0');
  };
  const saved = async (vchNo: string) => ({
    header: (
      await rows(
        `SELECT "SL_ITM_AMT"::float8 itm,"SL_LBR_AMT"::float8 lbr,"SL_NET_AMT"::float8 net,"SL_TOT_AMT"::float8 tot
           FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        tenantId,
        vchNo,
      )
    )[0],
    lines: await rows(
      `SELECT "ITM_FINE"::float8 fine,"ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt,"LBR_TYPE" ltype,
              "LBR_RATE"::float8 lrate,"LBR_AMT"::float8 lamt,"NET_AMT"::float8 net
         FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      tenantId,
      vchNo,
    ),
    // Wh_Sales_Ledr legs 15/16: the sale labour (SL_LBR_AMT) to the book's labour account (rateCut.ts pair 15/16).
    labourLegs: await rows(
      `SELECT right(rtrim("LEDR_KEY"),2) leg,coalesce("DR_AMT",0)::float8 dr,coalesce("CR_AMT",0)::float8 cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2
          AND right(rtrim("LEDR_KEY"),2) IN ('15','16') ORDER BY 1`,
      tenantId,
      vchNo,
    ),
  });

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

  it('the template column setup hides LType, LbrRate and LbrAmt, and entry-helps says so (TR_WH_SALE.cs:8228-8245)', async () => {
    const hidden = await rows(
      `SELECT "COL_NAME" FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='WH_ISU'
          AND "COL_NAME" IN ('LType','LbrRate','LbrAmt') AND "YES_NO"='N' ORDER BY 1`,
      tenantId,
    );
    expect(hidden.map((row) => row.COL_NAME)).toEqual(['LType', 'LbrAmt', 'LbrRate']);
    for (const url of [
      '/wholesale-sales/entry-helps',
      '/rate-cut/entry-helps',
      '/wholesale-quotations/entry-helps',
    ]) {
      const answer = await inject('GET', url);
      expect(answer.statusCode, answer.body).toBe(200);
      const columns = (answer.json() as { issueHiddenColumns: string[] }).issueHiddenColumns;
      expect(columns).toEqual(expect.arrayContaining(['LTYPE', 'LBRRATE', 'LBRAMT', 'LBR%']));
      expect(columns).not.toContain('TOUCH');
    }
    // Tour Sales is TR_TOUR_SALE, not this grid.
    const tour = await inject('GET', '/tour-sales/entry-helps');
    expect(tour.statusCode, tour.body).toBe(200);
    expect((tour.json() as { issueHiddenColumns: string[] }).issueHiddenColumns).toEqual([]);
  });

  it('a tag with labour G 100/g saves no labour under the Lite setup: ItAmt 30,360, SL_LBR_AMT 0, net 30,360, no labour legs', async () => {
    await stockTag('LBR00001', 1);
    const vchNo = await sell('LBR00001');
    expect(await saved(vchNo)).toEqual({
      header: { itm: 30360, lbr: 0, net: 30360, tot: 30360 },
      lines: [{ fine: 5.06, rate: 6000, amt: 30360, ltype: '', lrate: 0, lamt: 0, net: 30360 }],
      labourLegs: [],
    });
  });

  it('a company that shows the labour cells keeps the tag labour: LbrAmt 550, SL_LBR_AMT 550, net 30,910', async () => {
    await exec(
      `UPDATE "COL_MAST" SET "YES_NO"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='WH_ISU'
          AND "COL_NAME" IN ('LType','LbrRate','LbrAmt')`,
      tenantId,
    );
    try {
      await stockTag('LBR00002', 2);
      const vchNo = await sell('LBR00002');
      const view = await saved(vchNo);
      expect(view.header).toEqual({ itm: 30360, lbr: 550, net: 30910, tot: 30910 });
      expect(view.lines).toEqual([
        { fine: 5.06, rate: 6000, amt: 30360, ltype: 'G', lrate: 100, lamt: 550, net: 30910 },
      ]);
      // The labour posts as legs 15/16 (Wh_Sales_Ledr), 550 each side.
      expect(view.labourLegs.map((leg) => Number(leg.dr) + Number(leg.cr))).toEqual([550, 550]);
    } finally {
      await exec(
        `UPDATE "COL_MAST" SET "YES_NO"='N' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='WH_ISU'
            AND "COL_NAME" IN ('LType','LbrRate','LbrAmt')`,
        tenantId,
      );
    }
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });
});
