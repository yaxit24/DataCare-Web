import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B157: on a Lite company a Sales row picked from an MRP tag saves the MRP as labour, as the desktop's Enter walk leaves
 * it (core saleLiteMrp.ts, TR_SALE.cs of the NextDm Lite build):
 * - COL_MAST 'SALES' Mrp `YES_NO = 'N'` (installer company 01, copied by seedCompany) gives the Mrp cell width 0
 *   (MSG_CLEAR :8963-8979); Lbr%, LDisc% and LDiscAmt are hidden too.
 * - The tag pick fills Mrp (:12481); the MRP branch of CommPassTotal makes TotAmt the MRP and blanks ItRate, ItAmt,
 *   LbrAmt, LbrRate and OthAmt (:11109-11165); MSG_EnterCell blanks the hidden Mrp (:9148-9154); the TotAmt leave
 *   with Mrp blank and Tax% 0 makes LbrAmt = TotAmt - OthAmt - ItAmt (:11245-11252); the save writes the cells
 *   (:15257-15271).
 * - Win(2)'s live Lite test (issue #480 D1 item 2): tag Mrp 25000, 5.000 g, saved SL_DETL ITM_RATE 0, ITM_AMT 0,
 *   LBR_RATE 0, LBR_AMT 25000, ITM_MRP 0, NET_AMT 25000; Net 25000, GST 3% 750, Total 25750.
 *
 * Hand-derived rows: line TOT_AMT = NET_AMT = LBR_AMT = 25000; bill tax 25000 x 3% = 750 (CGST 375 + SGST 375), total
 * 25750; ledger: sales income Cr 25000, tax Cr 750, party Dr 25750. A second tag with Lbr% 5, OthAmt 300 and the day's
 * rate 6000 on its row: Lbr% hidden is blanked by the walk (LBR_PRC 0), OthAmt and ItRate by the MRP branch, so it saves
 * LBR_AMT 12000 only.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'sale-lite-mrp-db';
const PASSWORD = 'Sale-Lite-Mrp!2026';
const SECRET = 'sale-lite-mrp-route-test-signing-secret-over-32-chars';
const LOGIN = 'counter';
const BOOK = 'SL';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)('Lite MRP tag prices into labour on Sales (B157)', () => {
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
  const inject = (method: 'POST' | 'GET', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie }, payload: payload as any });

  const stockTag = async (tagNo: string, serial: number, mrp: number) => {
    const vchSrno = 100315700000 + serial;
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME",
         "INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","TBL_CODE","EMP_ISU","LBR_TYPE","ITM_MRP")
       VALUES ($1,'01','01',$2,'TO','00006',$5,$3::date,'TAG OPENING','I',$4,$6,'ORGM',1,5,5,'001','N','G',$7)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      serial,
      vchSrno,
      mrp,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
         "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'TO','00006',$5,1,$3::date,'ORGM',$4,$6,'P','+',1,1,5,5)`,
      tenantId,
      YEAR,
      DAY,
      tagNo,
      serial,
      vchSrno,
    );
    return vchSrno;
  };
  /** The row the tag scan fills (GET /sales/tag-scan) as the page would send it without its own walk. */
  const tagLine = (tagNo: string, vchSrno: number, mrp: number, extra = {}) => ({
    itCode: 'ORGM',
    tagNo,
    vchSrno,
    pcs: 1,
    grossWt: 5,
    netWt: 5,
    labourBasis: 'G',
    mrp,
    ...extra,
  });
  const sell = async (lines: unknown[]) => {
    const saved = await inject('POST', '/sales', {
      coBook: BOOK,
      acCode: 'CUST01',
      vchDate: DAY,
      taxRatePct: 3,
      interState: false,
      lines,
    });
    expect(saved.statusCode, saved.body).toBe(201);
    return String((saved.json() as { vchNo: number }).vchNo).padStart(5, '0');
  };
  const detail = (vchNo: string) =>
    rows(
      `SELECT btrim("TAG_NO"::text) tag,"ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt,"LBR_PRC"::float8 pct,
              "LBR_RATE"::float8 lrate,btrim("LBR_TYPE"::text) ltype,"LBR_AMT"::float8 lamt,"OTH_AMT"::float8 oth,
              "ITM_MRP"::float8 mrp,"TOT_AMT"::float8 tot,"NET_AMT"::float8 net
         FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
      tenantId,
      BOOK,
      vchNo,
    );
  const header = async (vchNo: string) =>
    (
      await rows(
        `SELECT "NET_AMT"::float8 net,"TAX_AMT"::float8 tax,"CGST_TAX"::float8 cgst,"SGST_TAX"::float8 sgst,
                "TOT_AMT"::float8 tot
           FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        BOOK,
        vchNo,
      )
    )[0];
  /** The voucher's ledger, summed by account. */
  const ledger = async (vchNo: string) => {
    const legs = (await rows(
      `SELECT btrim("AC_CODE"::text) ac, sum("DR_AMT")::float8 dr, sum("CR_AMT")::float8 cr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 GROUP BY 1 ORDER BY 1`,
      tenantId,
      BOOK,
      vchNo,
    )) as Array<{ ac: string; dr: number; cr: number }>;
    return Object.fromEntries(legs.map((l) => [l.ac, { dr: l.dr, cr: l.cr }]));
  };
  const showMrp = (yes: 'Y' | 'N') =>
    exec(
      `UPDATE "COL_MAST" SET "YES_NO"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='SALES' AND "COL_NAME"='Mrp'`,
      tenantId,
      yes,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,'01','01','GOLD JEWELLERY','SALES','PURCHASE')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE") VALUES ($1,'01','ORGM','GOLD ORNAMENTS MRP','G','01','G')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR") VALUES ($1,'01','01','CUST01','D1 PARTY','L','30')`,
      tenantId,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('the installer setup hides the Sales Mrp, Lbr% and line discount cells (TR_SALE.cs:8963-8979)', async () => {
    const answer = await inject('GET', '/sales/entry-helps');
    expect(answer.statusCode, answer.body).toBe(200);
    const hidden = (answer.json() as { hiddenColumns: string[] }).hiddenColumns;
    expect(hidden).toEqual(expect.arrayContaining(['MRP', 'LBR%', 'LDISC%', 'LDISCAMT']));
    expect(hidden).not.toContain('LBRAMT');
  });

  it('an MRP tag saves LBR_AMT 25000, ITM_AMT 0, ITM_MRP 0; tax and ledger follow (Win(2) D1 item 2)', async () => {
    const serial = await stockTag('ORG00011', 1, 25000);
    const vchNo = await sell([tagLine('ORG00011', serial, 25000)]);
    expect(await detail(vchNo)).toEqual([
      {
        tag: 'ORG00011',
        rate: 0,
        amt: 0,
        pct: 0,
        lrate: 0,
        ltype: 'G',
        lamt: 25000,
        oth: 0,
        mrp: 0,
        tot: 25000,
        net: 25000,
      },
    ]);
    expect(await header(vchNo)).toEqual({
      net: 25000,
      tax: 750,
      cgst: 375,
      sgst: 375,
      tot: 25750,
    });
    const legs = await ledger(vchNo);
    expect(legs.SALES).toEqual({ dr: 0, cr: 25000 });
    expect(legs.CUST01).toEqual({ dr: 25750, cr: 0 });
    const taxCr = Object.entries(legs)
      .filter(([ac]) => ac !== 'SALES' && ac !== 'CUST01')
      .reduce((s, [, l]) => s + l.cr - l.dr, 0);
    expect(taxCr).toBeCloseTo(750, 2);
  });

  it('the MRP branch blanks the tag row rate and other amount, the walk its hidden Lbr%', async () => {
    const serial = await stockTag('ORG00012', 2, 12000);
    const vchNo = await sell([
      tagLine('ORG00012', serial, 12000, { rate: 6000, labourPct: 5, otherAmount: 300 }),
    ]);
    expect(await detail(vchNo)).toEqual([
      expect.objectContaining({ rate: 0, amt: 0, pct: 0, lrate: 0, lamt: 12000, oth: 0, mrp: 0 }),
    ]);
    expect(await detail(vchNo)).toEqual([expect.objectContaining({ tot: 12000, net: 12000 })]);
    expect(await header(vchNo)).toMatchObject({ net: 12000, tax: 360, tot: 12360 });
  });

  it('a company that shows the Mrp cell keeps the row as it came (the desktop gates the walk on COL_MAST)', async () => {
    await showMrp('Y');
    try {
      const answer = await inject('GET', '/sales/entry-helps');
      expect((answer.json() as { hiddenColumns: string[] }).hiddenColumns).not.toContain('MRP');
      const serial = await stockTag('ORG00013', 3, 25000);
      const vchNo = await sell([
        tagLine('ORG00013', serial, 25000, { rate: 6000, labourType: 'fixed', labourFixed: 500 }),
      ]);
      // Unchanged web pricing: 5 g x 6000 = 30000 item amount, the 500 labour, ITM_MRP kept.
      expect(await detail(vchNo)).toEqual([
        expect.objectContaining({ rate: 6000, amt: 30000, lamt: 500, mrp: 25000, net: 30500 }),
      ]);
    } finally {
      await showMrp('N');
    }
  });

  it('a tag row without an MRP is priced as before: only a non-zero hidden Mrp starts the walk', async () => {
    const serial = await stockTag('ORG00014', 4, 0);
    const vchNo = await sell([tagLine('ORG00014', serial, 0, { rate: 6000 })]);
    expect(await detail(vchNo)).toEqual([
      expect.objectContaining({ rate: 6000, amt: 30000, lamt: 0, mrp: 0, net: 30000 }),
    ]);
  });
});
